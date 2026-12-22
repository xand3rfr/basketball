# FBX -> npz of world joint positions + world rotation deltas (three.js axes: Y up, facing +Z)
import bpy,sys,os,numpy as np
from mathutils import Matrix
C=Matrix(((1,0,0),(0,0,1),(0,-1,0)))
for f in sys.argv[sys.argv.index('--')+1:]:
    n=os.path.basename(f)[:-4]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=f)
    o=[x for x in bpy.data.objects if x.type=='ARMATURE'][0]
    a=bpy.data.actions[0]; s=bpy.context.scene
    f0,f1=[int(round(v)) for v in a.frame_range]
    names=[b.name for b in o.data.bones]
    M=o.matrix_world
    rest=np.array([C@(M@b.head_local) for b in o.data.bones]); restt=np.array([C@(M@b.tail_local) for b in o.data.bones])
    RR=[(C@(M@b.matrix_local).to_3x3().normalized()@C.transposed()) for b in o.data.bones]
    P=[];Q=[]
    for fr in range(f0,f1+1):
        s.frame_set(fr); p=[];q=[]
        for i,nm in enumerate(names):
            m=M@o.pose.bones[nm].matrix
            p.append(C@m.translation)
            r=C@m.to_3x3().normalized()@C.transposed()@RR[i].transposed()
            q.append(tuple(r.to_quaternion()))
        P.append(p);Q.append(q)
    np.savez_compressed('mocap/npz/'+n+'.npz',names=names,rest=rest,P=np.array(P),Q=np.array(Q))
    print('OK',n,f1-f0+1)
