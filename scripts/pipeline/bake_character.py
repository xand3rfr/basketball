"""MakeHuman (CC0) -> compact game character.
usage: python bake_character.py <makehuman/data> <system_assets dir> <out dir>
Every rendered mesh is stored as references to body points, so one set of body
morphs drives skin, clothes, hair and shoes."""
import json,sys,os,re,struct,numpy as np
from PIL import Image,ImageFilter
from scipy.spatial import cKDTree
MH,SYS,OUT=sys.argv[1:4]; os.makedirs(OUT,exist_ok=True)
U=0.1 # decimetres -> metres
# ---------- base mesh
V=[];VT=[];F=[];FT=[];G=[];g=None
for l in open(MH+'/3dobjs/base.obj'):
    t=l.split()
    if not t: continue
    if t[0]=='v':V.append([float(x) for x in t[1:4]])
    elif t[0]=='vt':VT.append([float(x) for x in t[1:3]])
    elif t[0]=='g':g=t[1]
    elif t[0]=='f' and not g.startswith('joint'):
        a=[x.split('/') for x in t[1:]]; F.append([int(x[0])-1 for x in a]);FT.append([int(x[1])-1 for x in a]);G.append(g)
V=np.array(V);VT=np.array(VT);NV=len(V)
def target(p,s=1.):
    d=np.zeros((NV,3))
    for l in open(MH+'/targets/'+p+'.target'):
        t=l.split()
        if len(t)==4 and t[0]!='#':d[int(t[0])]=[float(x)*s for x in t[1:]]
    return d
M='macrodetails/'
race={r:target(M+r+'-male-young') for r in('african','asian','caucasian')}
uni=lambda m,w:target(f'{M}universal-male-young-{m}muscle-{w}weight')
avg=uni('average','average')
base=V+sum(race.values())/3+avg+target(M+'proportions/male-young-averagemuscle-averageweight-idealproportions')*.7
mr=sum(race.values())/3
morphs={'african':race['african']-mr,'asian':race['asian']-mr,'caucasian':race['caucasian']-mr,
 'muscle':uni('max','average')-avg,'thin':uni('min','average')-avg,'heavy':uni('average','max')-avg,'lean':uni('average','min')-avg}
def pair(n,a,b=None): morphs[n+'+']=target(a); morphs[n+'-']=target(b) if b else None
for n,a in {'noseW':'nose/nose-scale-horiz','noseLen':'nose/nose-scale-vert','noseD':'nose/nose-scale-depth','nostril':'nose/nose-flaring','noseHump':'nose/nose-hump',
  'chinW':'chin/chin-width','chinH':'chin/chin-height','chinP':'chin/chin-prominent','jaw':'chin/chin-bones','headW':'head/head-scale-horiz','headD':'head/head-scale-depth','headFat':'head/head-fat',
  'mouthW':'mouth/mouth-scale-horiz','upperLip':'mouth/mouth-upperlip-volume','lowerLip':'mouth/mouth-lowerlip-volume'}.items():
    for s,q in(('+','-incr'),('-','-decr')): morphs[n+s]=target(a+q)
for n,a in {'eyeSize':'eye-scale','cheekbone':'cheek-bones'}.items():
    dr={'eyeSize':'eyes','cheekbone':'cheek'}[n]
    for s,q in(('+','-incr'),('-','-decr')): morphs[n+s]=target(f'{dr}/l-{a}{q}')+target(f'{dr}/r-{a}{q}')
for n in('square','oval','round','rectangular','triangular'): morphs['head_'+n]=target('head/head-'+n)
# ---------- skeleton
K=json.load(open(MH+'/rigs/default.mhskel'));J=K['joints'];W=json.load(open(MH+'/rigs/default_weights.mhw'))['weights']
sides=['L','R']
B=[('hips',None,'root____tail'),('spine','hips','spine04____head'),('chest','spine','spine02____head'),('neck','chest','neck01____head'),('head','neck','head____head')]
for s in sides:
    B+=[(f'clav{s}','chest',f'clavicle.{s}____head'),(f'arm{s}',f'clav{s}',f'upperarm01.{s}____head'),(f'fore{s}',f'arm{s}',f'lowerarm01.{s}____head'),(f'tw{s}',f'fore{s}',f'lowerarm02.{s}____head'),(f'hand{s}',f'fore{s}',f'wrist.{s}____head')]
    for i in range(1,6): B+=[(f'f{i}a{s}',f'hand{s}',f'finger{i}-1.{s}____head'),(f'f{i}b{s}',f'f{i}a{s}',f'finger{i}-2.{s}____head')]
    B+=[(f'thigh{s}','hips',f'upperleg01.{s}____head'),(f'shin{s}',f'thigh{s}',f'lowerleg01.{s}____head'),(f'foot{s}',f'shin{s}',f'foot.{s}____head'),(f'toe{s}',f'foot{s}',f'toe2-1.{s}____head'),(f'short{s}','hips',f'upperleg01.{s}____head')]
BN=[b[0] for b in B];BI={n:i for i,n in enumerate(BN)}
def mapbone(n):
    m=re.match(r'(.*?)\.([LR])$',n);b,s=(m.group(1),m.group(2)) if m else(n,'')
    if b in('root','spine05','pelvis'):return 'hips'
    if b in('spine04','spine03'):return 'spine'
    if b in('spine02','spine01','breast'):return 'chest'
    if b.startswith('neck'):return 'neck'
    if b in('clavicle','shoulder01'):return 'clav'+s
    if b.startswith('upperarm'):return 'arm'+s
    if b=='lowerarm01':return 'fore'+s
    if b=='lowerarm02':return 'tw'+s
    if b=='wrist' or b.startswith('metacarpal'):return 'hand'+s
    m=re.match(r'finger(\d)-(\d)',b)
    if m:return f"f{m.group(1)}{'a' if m.group(2)=='1' else 'b'}{s}"
    if b.startswith('upperleg'):return 'thigh'+s
    if b.startswith('lowerleg'):return 'shin'+s
    if b=='foot':return 'foot'+s
    if b.startswith('toe'):return 'toe'+s
    return 'head'
SW=np.zeros((NV,len(B)))
for n,l in W.items():
    i=BI[mapbone(n)]
    for v,w in l: SW[int(v),i]+=w
SW/=np.maximum(SW.sum(1,keepdims=True),1e-9)
jp=lambda X:np.array([X[J[b[2]]].mean(0) for b in B])
P0=base.copy(); foot=P0[:13380,1].min(); 
joints=jp(P0)
hidx=BI['hips'] # centre hips between the leg joints, slightly up
def hipfix(j): j=j.copy(); j[hidx]=(j[BI['thighL']]+j[BI['thighR']])/2; return j
joints=hipfix(joints)
tris=np.array([t for f,gg in zip(F,G) if gg=='body' for t in((f[0],f[1],f[2]),(f[0],f[2],f[3])) if len(set(t))==3])
def vnorm(P,T,n=None):
    N=np.zeros((n or len(P),3));c=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
    for k in range(3):np.add.at(N,T[:,k],c)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
Nb=vnorm(P0,tris)
bodyv=np.unique(tris)
meshes={}
# ---------- garments cut out of the body surface
xs=abs(joints[BI['armL']][0]);ysh=joints[BI['armL']][1];yneck=joints[BI['neck']][1];yhip=joints[hidx][1];yknee=joints[BI['shinL']][1]
def seed():
    p=P0
    return p[:,0],p[:,1],p[:,2]
x,y,z=seed();ax=np.abs(x)
armw=SW[:,[i for n,i in BI.items() if re.match(r'(arm|fore|tw|hand|f\d[ab])[LR]$',n)]].sum(1)
yp=ysh-1.05 # armpit level (dm)
def edge(yv): # strap outline in the frontal plane
    t=np.clip((yv-yp)/(ysh+.35-yp),0,1); return xs*(1.04-.20*np.sin(np.minimum(t*1.35,1)*np.pi/2)+.03*t)
f_arm=np.where(y>yp-.25,np.minimum(edge(y)-ax,9),9)
f_arm=np.minimum(f_arm,(.35-armw)*2.2)
top=ysh+.62; bz=np.where(z>joints[BI['neck']][2],1.12,.55)
r=np.sqrt((ax/(xs*.47))**2+(np.maximum(top-y,0)/bz)**2); f_neck=(r-1)*np.minimum(bz,xs*.47)
f_neck=np.where(y>top,np.minimum(f_neck,(ax-xs*.47)),f_neck)
headw=SW[:,[BI['head'],BI['neck']]].sum(1)
f_j=np.minimum.reduce([f_arm,f_neck,(y-(yhip-.35)),(.75-headw)*3])
ywaist=yhip+.95; yhem=yknee+.62
f_s=np.minimum(ywaist-y,y-yhem); f_s=np.where(armw>.05,-1,f_s)
def cut(f,T):
    """marching cut of triangles at f=0; new points are (i,j,t) pairs"""
    pts=[];key={}
    def pt(i,j,t):
        k=(i,j) if i<j else(j,i)
        if i==j:k=(i,i)
        if k not in key:
            key[k]=len(pts); pts.append((i,j,t))
        return key[k]
    out=[]
    for a,b,c in T:
        poly=[];q=[a,b,c]
        for k in range(3):
            i,j=q[k],q[(k+1)%3]
            if f[i]>=0:poly.append(pt(i,i,0))
            if(f[i]>=0)!=(f[j]>=0):
                poly.append(pt(i,j,f[i]/(f[i]-f[j])))
        for k in range(1,len(poly)-1):
            if len({poly[0],poly[k],poly[k+1]})==3: out.append((poly[0],poly[k],poly[k+1]))
    return pts,np.array(out)
def subdiv(P,T,attrs):
    E={};P=list(P);A=[list(a) for a in attrs];o=[]
    def m(i,j):
        k=(min(i,j),max(i,j))
        if k not in E:
            E[k]=len(P);P.append((P[i]+P[j])/2)
            for a in A:a.append((a[i]+a[j])/2)
        return E[k]
    for a,b,c in T:
        x,y_,z_=m(a,b),m(b,c),m(c,a);o+=[(a,x,z_),(x,b,y_),(z_,y_,c),(x,y_,z_)]
    return np.array(P),np.array(o),[np.array(a) for a in A]
def largest(T,n):
    p=list(range(n))
    def fnd(a):
        while p[a]!=a:p[a]=p[p[a]];a=p[a]
        return a
    for a,b,c in T:p[fnd(a)]=fnd(b);p[fnd(b)]=fnd(c)
    r=np.array([fnd(t[0]) for t in T]);u,c=np.unique(r,return_counts=True);return T[r==u[c.argmax()]]
def compact(P,T,attrs):
    u,inv=np.unique(T,return_inverse=True);return P[u],inv.reshape(T.shape),[a[u] for a in attrs]
def border(T):
    from collections import Counter
    c=Counter((min(a,b),max(a,b)) for t in T for a,b in((t[0],t[1]),(t[1],t[2]),(t[2],t[0])))
    return [e for e,n in c.items() if n==1]
def lap(P,T,it,lam,bw):
    import scipy.sparse as sp
    n=len(P);I=np.concatenate([T[:,0],T[:,1],T[:,2]]);Jx=np.concatenate([T[:,1],T[:,2],T[:,0]])
    A=sp.csr_matrix((np.ones(len(I)*2),(np.r_[I,Jx],np.r_[Jx,I])),shape=(n,n));A.data[:]=1
    be=border(T);bv=np.unique(np.array(be).ravel())
    i=np.array(be);Ab=sp.csr_matrix((np.ones(len(i)*2),(np.r_[i[:,0],i[:,1]],np.r_[i[:,1],i[:,0]])),shape=(n,n))
    D=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1));Db=sp.diags(1/np.maximum(np.asarray(Ab.sum(1)).ravel(),1))
    isb=np.zeros(n,bool);isb[bv]=1
    for _ in range(it):
        Q=D@A@P;Q[isb]=(Db@Ab@P)[isb]
        P=P+(Q-P)*np.where(isb,lam*bw,lam)[:,None]
    return P,isb
bt=cKDTree(P0[tris].mean(1))
trisN=np.cross(P0[tris[:,1]]-P0[tris[:,0]],P0[tris[:,2]]-P0[tris[:,0]]);trisN/=np.maximum(np.linalg.norm(trisN,axis=1,keepdims=True),1e-9)
def bary(p,a,b,c):
    v0,v1,v2=b-a,c-a,p-a;d00,d01,d11,d20,d21=[(m*n).sum(-1) for m,n in((v0,v0),(v0,v1),(v1,v1),(v2,v0),(v2,v1))]
    d=np.maximum(d00*d11-d01*d01,1e-12);v=(d11*d20-d01*d21)/d;w=(d00*d21-d01*d20)/d;return np.stack([1-v-w,v,w],-1)
def pushout(P,mn,T=tris,side=None):
    """keep cloth outside the body"""
    for _ in range(3):
        _,k=bt.query(P,12); a,b,c=P0[tris[k][...,0]],P0[tris[k][...,1]],P0[tris[k][...,2]]
        w=np.clip(bary(P[:,None],a,b,c),0,1);w/=w.sum(-1,keepdims=True)
        q=a*w[...,0:1]+b*w[...,1:2]+c*w[...,2:3];d=np.linalg.norm(P[:,None]-q,axis=2);i=d.argmin(1);r_=np.arange(len(P))
        s=((P-q[r_,i])*trisN[k[r_,i]]).sum(1);need=np.maximum(mn-s,0);P=P+trisN[k[r_,i]]*need[:,None]
    return P
def refs(P,smoothn=1):
    """bind points to nearest body triangle: 3 idx, 3 weights, offset"""
    _,k=bt.query(P,16);a,b,c=P0[tris[k][...,0]],P0[tris[k][...,1]],P0[tris[k][...,2]]
    w=np.clip(bary(P[:,None],a,b,c),0,1);w/=w.sum(-1,keepdims=True)
    q=a*w[...,0:1]+b*w[...,1:2]+c*w[...,2:3];d=np.linalg.norm(P[:,None]-q,axis=2);i=d.argmin(1);r_=np.arange(len(P))
    return tris[k[r_,i]],w[r_,i],P-q[r_,i]
def garment(name,f,shape):
    T=tris[(f[tris]>-9).all(1)];pts,T=cut(f,T)
    P=np.array([P0[i]*(1-t)+P0[j]*t for i,j,t in pts]);w=np.array([SW[i]*(1-t)+SW[j]*t for i,j,t in pts])
    T=largest(T,len(P));P,T,(w,)=compact(P,T,[w]);P,T,(w,)=subdiv(P,T,[w])
    return shape(P,T,w)
def shape_j(P,T,w):
    P,isb=lap(P,T,30,.5,.9)
    N=vnorm(P,T);low=np.clip((ysh-1.2-P[:,1])/2.2,0,1);tuck=np.clip((P[:,1]-ywaist+.05)/.35,0,1)
    P=P+N*(.035+tuck*(.05+.10*low))[:,None]
    ch=np.clip(1-np.abs(P[:,1]-(ywaist+.38))/.42,0,1);P=P+N*(ch*.11)[:,None] # blouse above the waistband
    P,isb=lap(P,T,5,.5,.3);P=pushout(P,.035);isb=isb&(P[:,1]>yhip+.4)
    th=np.arctan2(P[:,0],P[:,2]-joints[BI['spine']][2]);v=(P[:,1]-(yhip-.35))/(ysh+.7-(yhip-.35))
    return P,T,w,np.stack([th/(2*np.pi)+.5,v],1),isb
def shape_s(P,T,w):
    P,isb=lap(P,T,40,.5,.9);side=np.sign(P[:,0]);
    t=np.clip((yhip+.1-P[:,1])/(yhip+.1-yhem),0,1)
    cx=np.where(P[:,0]>0,1,-1)*abs((joints[BI['thighL']][0]*(1-t)+joints[BI['shinL']][0]*t));cz=joints[BI['thighL']][2]*(1-t)+joints[BI['shinL']][2]*t
    N=vnorm(P,T);rad=np.stack([P[:,0]-cx,0*cx,P[:,2]-cz],1);rad/=np.maximum(np.linalg.norm(rad,axis=1,keepdims=True),1e-6)
    d=N*(1-t[:,None])+rad*t[:,None];P=P+d*(.15+.42*t**.8)[:,None]
    P,isb=lap(P,T,10,.5,.6)
    leg=P[:,1]<yhip-.75;P[leg&(side>0),0]=np.maximum(P[leg&(side>0),0],.02);P[leg&(side<0),0]=np.minimum(P[leg&(side<0),0],-.02)
    P=pushout(P,.11)
    # cloth bones follow the thigh with lag
    for s in sides:
        k=BI['thigh'+s];m=w[:,k]*np.clip(t*1.1,0,.75);w[:,BI['short'+s]]+=m;w[:,k]-=m
        w[:,k]+=w[:,BI['shin'+s]];w[:,BI['shin'+s]]=0
    legv=np.arctan2(rad[:,0]*np.where(P[:,0]>0,1,-1),rad[:,2]) # 0 front, +out
    th=np.arctan2(P[:,0],P[:,2]-joints[hidx][2])
    return P,T,w,np.stack([th/(2*np.pi)+.5,(P[:,1]-yhem)/(ywaist-yhem)],1),isb
def wrapuv(P,T,w,uv,extra):
    """duplicate vertices on the u seam"""
    P,w,uv=list(P),list(w),[tuple(q) for q in uv];ex=[list(e) for e in extra];T=T.copy();dup={}
    for t in T:
        u=[uv[i][0] for i in t]
        if max(u)-min(u)>.5:
            for k in range(3):
                if uv[t[k]][0]<.5:
                    i=t[k]
                    if i not in dup:
                        dup[i]=len(P);P.append(P[i]);w.append(w[i]);uv.append((uv[i][0]+1,uv[i][1]))
                        for e in ex:e.append(e[i])
                    t[k]=dup[i]
    return np.array(P),T,np.array(w),np.array(uv),[np.array(e) for e in ex]
for name,f,sh in(('jersey',f_j,shape_j),('shorts',f_s,shape_s)):
    P,T,w,uv,isb=garment(name,f,sh)
    be=cKDTree(P[isb]);ed=be.query(P)[0]
    N=vnorm(P,T)
    P,T,w,uv,(ed,N)=wrapuv(P,T,w,uv,[ed,N])
    i,b,o=refs(P);meshes[name]=dict(idx=i,w=b,off=o,uv=uv,tri=T,sw=w,edge=ed*U,nrm=N)
    print(name,len(P),len(T))
# ---------- body skin (what clothes and shoes always cover is dropped)
hid=(f_j>.42)|(f_s>.5)|((f_j>.05)&(f_s>.05))|((f_s>.12)&(y>yhip))
shoe_y=joints[BI['footL']][1]+.55
hid|=(P0[:,1]<shoe_y-.12)&(SW[:,[BI['footL'],BI['footR'],BI['toeL'],BI['toeR'],BI['shinL'],BI['shinR']]].sum(1)>.5)
key={};bi=[];bu=[];T=[]
for fa,ft,gg in zip(F,FT,G):
    if gg!='body' or all(hid[i] for i in fa):continue
    q=[]
    for i,t in zip(fa,ft):
        if(i,t) not in key:key[(i,t)]=len(bi);bi.append(i);bu.append(VT[t])
        q.append(key[(i,t)])
    T+=[(q[0],q[1],q[2]),(q[0],q[2],q[3])]
bi=np.array(bi);T=np.array([t for t in T if len(set(t))==3])
meshes['body']=dict(idx=np.stack([bi]*3,1),w=np.tile([1.,0,0],(len(bi),1)),off=np.zeros((len(bi),3)),uv=np.array(bu),tri=T,sw=SW[bi],nrm=Nb[bi])
print('body',len(bi),len(T))
# ---------- fitted MakeHuman assets
def proxy(name,path,rigid=None,flt=None,mask=None):
    d=os.path.join(SYS,path);b=os.path.basename(path);fn=[q for q in os.listdir(d) if q.endswith('.mhclo')][0];L=open(d+'/'+fn).read().split('\n')
    sc=[1,1,1];ref=[];on=False;obj=None
    for l in L:
        t=l.split()
        if not t:continue
        if t[0] in('x_scale','y_scale','z_scale'):
            k='xyz'.index(t[0][0]);sc[k]=abs(P0[int(t[1])][k]-P0[int(t[2])][k])/float(t[3])
        elif t[0]=='obj_file':obj=t[1]
        elif t[0]=='verts':on=True
        elif t[0]=='delete_verts':on=False
        elif on:
            if len(t)==9:ref.append([float(q) for q in t])
            elif len(t)==1 and t[0].isdigit():ref.append([float(t[0])]*3+[1,0,0,0,0,0])
    ref=np.array(ref);idx=ref[:,:3].astype(int);w=ref[:,3:6];off=ref[:,6:9]*np.array(sc)
    P=(P0[idx]*w[...,None]).sum(1)+off
    vt=[];fs=[]
    for l in open(d+'/'+obj):
        t=l.split()
        if not t:continue
        if t[0]=='vt':vt.append([float(q) for q in t[1:3]])
        elif t[0]=='f':
            a=[q.split('/') for q in t[1:]];a=[(int(q[0])-1,int(q[1])-1) for q in a];fs+=[(a[0],a[k],a[k+1]) for k in range(1,len(a)-1)]
    if flt:fs=[f for f in fs if flt(P[[a[0] for a in f]].mean(0))]
    key={};vi=[];uv=[];T=[]
    for f in fs:
        q=[]
        for a in f:
            if a not in key:key[a]=len(vi);vi.append(a[0]);uv.append(vt[a[1]])
            q.append(key[a])
        if len({vi[k] for k in q})==3:T.append(q)
    vi=np.array(vi);T=np.array(T)
    sw=(SW[idx]*np.maximum(w,0)[...,None]).sum(1)
    if rigid:sw=np.zeros_like(sw);sw[:,BI[rigid]]=1
    sw/=np.maximum(sw.sum(1,keepdims=True),1e-9)
    Tt=vi[T];N=vnorm(P,Tt)
    meshes[name]=dict(idx=idx[vi],w=w[vi],off=off[vi],uv=np.array(uv),tri=T,sw=sw[vi],nrm=N[vi]);print(name,len(vi),len(T));return P,Tt
proxy('eyes','eyes/low-poly','head');proxy('brows','eyebrows/eyebrow012','head');proxy('brows2','eyebrows/eyebrow010','head');proxy('lashes','eyelashes/eyelashes01','head')
proxy('shoes','clothes/shoes05')
m=meshes['shoes'];k=m['sw'][:,[BI['shinL'],BI['shinR'],BI['footL'],BI['footR'],BI['toeL'],BI['toeR']]].sum(1)
for n in('short01','short02','short03','short04'):proxy(n,'hair/'+n,'head')
# ---------- reduce source points to the ones referenced
used=np.unique(np.concatenate([m['idx'].ravel() for m in meshes.values()]));rm=-np.ones(NV,int);rm[used]=np.arange(len(used))
O=np.array([0,foot,0])
blob=bytearray();hdr={'bones':[[b[0],BI[b[1]] if b[1] else -1] for b in B],'meshes':{},'morphs':{}}
def put(a):
    while len(blob)%4:blob.append(0)
    o=len(blob);blob.extend(a.tobytes());return o
hdr['joints']=((joints-O)*U).round(5).tolist();hdr['nsrc']=len(used)
hdr['src']=put(((P0[used]-O)*U).astype('<f4'))
for n,d in morphs.items():
    D=d[used]*U;jd=hipfix(jp(d))*U;nz=np.where(np.abs(D).max(1)>1e-5)[0];s=float(np.abs(D).max()) or 1.
    q=np.round(D[nz]/s*32767).astype('<i2');hdr['morphs'][n]={'n':len(nz),'i':put(nz.astype('<u2')),'d':put(q),'s':s,'j':[[i,*[round(float(c),5) for c in r_]] for i,r_ in enumerate(jd) if np.abs(r_).max()>1e-5]}
for n,m in meshes.items():
    sw=m['sw'];o=np.argsort(-sw,1)[:,:4];w=np.take_along_axis(sw,o,1);w/=w.sum(1,keepdims=True);q=np.round(w*255).astype(int);q[:,0]+=255-q.sum(1)
    h={'nv':len(m['idx']),'nt':len(m['tri']),'idx':put(rm[m['idx']].astype('<u2')),'w':put(m['w'].astype('<f4')),'off':put((m['off']*U).astype('<f4')),
       'uv':put(m['uv'].astype('<f4')),'tri':put(m['tri'].astype('<u2')),'bi':put(o.astype('u1')),'bw':put(q.astype('u1'))}
    if 'edge' in m:h['edge']=put(m['edge'].astype('<f4'))
    hdr['meshes'][n]=h
hdr['landmarks']={k:round(float((v-foot)*U),4) for k,v in dict(shoulder=ysh,neck=yneck,hip=yhip,knee=yknee,waist=ywaist,hem=yhem).items()}
head=P0[bodyv];hm=head[SW[bodyv][:,BI['head']]>.6];hdr['headBox']=[((hm.min(0)-O)*U).round(4).tolist(),((hm.max(0)-O)*U).round(4).tolist()]
js=json.dumps(hdr,separators=(',',':')).encode()
while len(js)%4:js+=b' '
open(OUT+'/player.bin','wb').write(struct.pack('<I',len(js))+js+bytes(blob));print('bytes',len(js)+len(blob),'height',(P0[bodyv,1].max()-foot)*U)
# ---------- head position map (lets the game paint hair and beards in 3D space)
SZ=1024;pm=np.zeros((SZ,SZ,4),np.float32);lo,hi=map(np.array,hdr['headBox'])
for fa,ft,gg in zip(F,FT,G):
    if gg!='body' or SW[fa][:,BI['head']].mean()+SW[fa][:,BI['neck']].mean()<.3:continue
    for a in((0,1,2),(0,2,3)):
        t=VT[[ft[k] for k in a]]*[SZ,-SZ]+[0,SZ];p=((P0[[fa[k] for k in a]]-O)*U-lo)/(hi-lo)
        x0,y0=np.floor(t.min(0)-1).astype(int);x1,y1=np.ceil(t.max(0)+1).astype(int);X,Y=np.meshgrid(np.arange(max(x0,0),min(x1,SZ)),np.arange(max(y0,0),min(y1,SZ)));
        q=np.stack([X+.5,Y+.5],-1);b=bary(np.concatenate([q,0*q[...,:1]],-1),*[np.r_[c,0] for c in t]);ok=(b>-.06).all(-1)
        pm[Y[ok],X[ok],:3]=b[ok]@p;pm[Y[ok],X[ok],3]=1
Image.fromarray((np.clip(pm,0,1)*255).astype('u1')[...,:3]).save(OUT+'/headpos.png');Image.fromarray((pm[...,3]*255).astype('u1')).save(S:=OUT+'/headmask.png')
