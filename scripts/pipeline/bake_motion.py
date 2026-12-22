"""Retarget extracted CMU mocap (see extract.py) to the game skeleton.
usage: bake_motion.py <npz dir> <player.bin> <out file>"""
import sys,json,struct,numpy as np
from scipy.ndimage import gaussian_filter1d
D,PB,OUT=sys.argv[1:4]
raw=open(PB,'rb').read();n=struct.unpack('<I',raw[:4])[0];H=json.loads(raw[4:4+n]);BN=[b[0] for b in H['bones']];J=np.array(H['joints'])
MAP=[('hips','hip',None),('spine','abdomen','hips'),('chest','chest','spine'),('neck','neck','chest'),('head','head','neck')]
for s,c in(('L','l'),('R','r')):
    MAP+=[('clav'+s,c+'Collar','chest'),('arm'+s,c+'Shldr','clav'+s),('fore'+s,c+'ForeArm','arm'+s),('hand'+s,c+'Hand','fore'+s),('thigh'+s,c+'Thigh','hips'),('shin'+s,c+'Shin','thigh'+s),('foot'+s,c+'Foot','shin'+s)]
names=[m[0] for m in MAP];par=[names.index(m[2]) if m[2] else -1 for m in MAP]
def qm(a,b):
    aw,ax,ay,az=np.moveaxis(a,-1,0);bw,bx,by,bz=np.moveaxis(b,-1,0)
    return np.stack([aw*bw-ax*bx-ay*by-az*bz,aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw],-1)
qc=lambda q:q*np.array([1,-1,-1,-1])
def qv(q,v):
    v=np.broadcast_to(v,q.shape[:-1]+(3,));return qm(qm(q,np.concatenate([0*v[...,:1],v],-1)),qc(q))[...,1:]
def between(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);q=np.r_[1+a@b,np.cross(a,b)];return q/np.linalg.norm(q)
def yq(a): return np.stack([np.cos(a/2),0*a,np.sin(a/2),0*a],-1)
CH={'arm':'fore','fore':'hand','thigh':'shin','shin':'foot'}
j=lambda b:J[BN.index(b)]
clips=['06_%02d'%i for i in range(2,16)]+['102_%02d'%i for i in range(1,34) if i!=9]+['124_03','124_05','124_06','86_14','127_17','127_18','127_19','127_20','127_03','143_02','143_03','90_18','118_01','13_10']
rng={'86_14':(3,420),'13_10':(3,120)}
blob=b'';meta=[]
tl=np.linalg.norm(j('thighL')-j('shinL'))+np.linalg.norm(j('shinL')-j('footL'))
for c in clips:
    z=np.load(f'{D}/{c}.npz');P=z['P'];Q=z['Q'];nm=list(z['names'])
    a,b=rng.get(c,(2,len(P)));P0=P[0];Q0=Q[0]
    sl=np.linalg.norm(P[1,nm.index('lThigh')]-P[1,nm.index('lShin')])+np.linalg.norm(P[1,nm.index('lShin')]-P[1,nm.index('lFoot')]);k=tl/sl
    G=[]
    for t,s,_ in MAP:
        i=nm.index(s);d=qm(Q[:,i],qc(Q0[i])[None]);A=np.array([1.,0,0,0]);base,side=t[:-1],t[-1]
        if base in CH:
            kid=nm.index({'arm':'ForeArm','fore':'Hand','thigh':'Shin','shin':'Foot'}[base] and side.lower()+{'arm':'ForeArm','fore':'Hand','thigh':'Shin','shin':'Foot'}[base]);A=between(j(CH[base]+side)-j(t),P0[kid]-P0[i])
        elif base=='hand':A=between(j('f3a'+side)-j(t),P0[nm.index(side.lower()+'Mid1')]-P0[i])
        G.append(qm(d,A[None]))
    G=np.stack(G,1)[a:b];hip=P[a:b,0]*k
    # forward kinematics on the game skeleton for feet
    pos={}
    pos['hips']=hip
    for t,_,p in MAP[1:]:
        pos[t]=pos[p]+qv(G[:,names.index(p)],j(t)-j(p))
    fl=np.minimum(pos['footL'][:,1],pos['footR'][:,1]);off=np.percentile(fl,8)-j('footL')[1];hip=hip-[0,off,0]
    lat=(pos['thighL']-pos['thighR'])*1+(pos['armL']-pos['armR'])*.35
    yaw=np.unwrap(np.arctan2(-lat[:,2],lat[:,0]));yaw=gaussian_filter1d(yaw,3,mode='nearest')
    root=gaussian_filter1d(hip[:,[0,2]],2.5,axis=0,mode='nearest')
    inv=yq(-yaw);r3=np.stack([root[:,0],0*yaw,root[:,1]],1)
    lp=qv(inv,hip-r3)
    loc=[]
    for i,(t,_,p) in enumerate(MAP):
        g=G[:,i];q=qm(inv,g) if p is None else qm(qc(G[:,par[i]]),g)
        for f in range(1,len(q)):
            if q[f]@q[f-1]<0:q[f]=-q[f]
        loc.append(q[:,[1,2,3,0]])
    loc=np.stack(loc,1);N=len(loc)
    foot=[qv(inv,pos[f]-[0,off,0]-r3) for f in('footL','footR')]
    vel=lambda x:np.gradient(gaussian_filter1d(x,1,axis=0,mode='nearest'),axis=0)*30
    fv=[qv(inv,vel(pos[f])) for f in('footL','footR')];hv=qv(inv,vel(r3))
    tr=[]
    rv=vel(r3)
    for h in(8,16,26):
        i=np.arange(N)+h;m=np.minimum(i,N-1);ex=(i-m)[:,None]/30
        tr.append(qv(inv,r3[m]+rv[np.maximum(m-1,0)]*ex-r3)[:,[0,2]])
    for h in(8,16,26):
        m=np.minimum(np.arange(N)+h,N-1);d=yaw[m]-yaw;tr.append(np.stack([np.sin(d),np.cos(d)],1))
    feat=np.concatenate(foot+fv+[hv[:,[0,2]]]+tr,1) # 6+6+2+6+6=26
    meta.append({'n':c,'len':N,'o':len(blob)})
    blob+=np.round(np.clip(loc,-1,1)*32767).astype('<i2').tobytes()
    blob+=np.concatenate([lp,root,yaw[:,None]],1).astype('<f4').tobytes()
    blob+=feat.astype('<f4').tobytes()
    if N%1:pass
js=json.dumps({'bones':names,'clips':meta,'nf':26},separators=(',',':')).encode();js+=b' '*(-len(js)%4)
open(OUT,'wb').write(struct.pack('<I',len(js))+js+blob);print(len(blob)//1024,'KB',sum(m['len'] for m in meta),'frames')
