"""Skin/eye/hair textures for the web. usage: bake_textures.py <system_assets> <out>"""
import sys,numpy as np
from PIL import Image,ImageFilter
SYS,OUT=sys.argv[1:3]
def skin(n,f):
    im=Image.open(f'{SYS}/skins/{n}').convert('RGB').resize((2048,2048),Image.LANCZOS);a=np.asarray(im).astype(np.float32)
    # covered torso: plain blurred skin
    m=np.zeros((2048,2048),np.float32);m[560:1330,300:1260]=1;m[180:560,480:1080]=1;m[1280:1800,560:910]=1
    m=np.asarray(Image.fromarray((m*255).astype('u1')).filter(ImageFilter.GaussianBlur(18))).astype(np.float32)/255
    c=np.median(a[420:560,560:1000].reshape(-1,3),0);a=a*(1-m[...,None])+c*m[...,None]
    # remove the baked scalp hair so any style can be painted; keep fine skin grain
    hp=np.asarray(Image.open(OUT+'/headpos.png').resize((2048,2048))).astype(np.float32)/255;hk=np.asarray(Image.open(OUT+'/headmask.png').resize((2048,2048))).astype(np.float32)/255
    y,z=hp[...,1],hp[...,2]
    fore=(hk>.9)&(y>.74)&(y<.80)&(z>.86);col=np.median(a[fore],0)
    s=np.clip((y-.80)/.06,0,1)+np.clip((.60-z)/.10,0,1)*np.clip((y-.18)/.12,0,1);s=np.maximum(np.clip(s,0,1),np.clip((.74-z)/.05,0,1)*np.clip((y-.50)/.05,0,1))
    ear=(np.abs(hp[...,0]-.5)>.445)&(y>.30)&(y<.62)&(z>.36)&(hk>.5);s=np.where(ear,0,s);s[(hk<.5)&(np.arange(2048)[None,:]>1290)]=1
    s=np.asarray(Image.fromarray((s*255).astype('u1')).filter(ImageFilter.GaussianBlur(10))).astype(np.float32)/255
    g=np.asarray(im.convert('L')).astype(np.float32);arm=g[300:400,100:200];rng=np.random.default_rng(3)
    s*=(np.arange(2048)[None,:]>1290);grain=rng.normal(0,1.6,(2048,2048,1));a=a*(1-s[...,None])+(col+grain)*s[...,None]
    im=Image.fromarray(np.clip(a,0,255).astype('u1'));im.paste(tuple(int(q) for q in c),(1990,1500,2048,2048))
    arms=a[230:400,40:300].reshape(-1,3).mean(0);face=a[(hk>.9)&(z>.8)&(y>.3)&(y<.75)].mean(0);print(n,'arm',arms.round(),'face',face.round());return im
for k,n in {'african':'young_african_male/young_darkskinned_male_diffuse.png','caucasian':'young_caucasian_male/young_lightskinned_male_diffuse.png','asian':'young_asian_male/young_asian_male_diffuse.png'}.items():
    import glob
    n=glob.glob(f'{SYS}/skins/{n.split("/")[0]}/*diffuse*.png')[0].split('skins/')[1]
    skin(k,n).save(f'{OUT}/skin_{k}.jpg',quality=84,optimize=True) if False else skin(n,n).save(f'{OUT}/skin_{k}.jpg',quality=84,optimize=True)
def alpha(src,dst,sz,gray=True):
    im=Image.open(src).convert('RGBA').resize((sz,sz),Image.LANCZOS)
    if gray:
        a=np.asarray(im).astype(np.float32);l=a[...,:3].mean(-1);k=a[...,3]>128;l=np.clip(l/np.percentile(l[k],97),0,1)*255;im=Image.fromarray(np.stack([l,l,l,a[...,3]],-1).astype('u1'))
    im.save(dst,quality=80,method=6)
alpha(SYS+'/eyebrows/eyebrow012/'+[f for f in __import__('os').listdir(SYS+'/eyebrows/eyebrow012') if f.endswith('.png')][0],OUT+'/brows.webp',256)
alpha(SYS+'/eyebrows/eyebrow010/'+[f for f in __import__('os').listdir(SYS+'/eyebrows/eyebrow010') if f.endswith('.png')][0],OUT+'/brows2.webp',256)
alpha(SYS+'/eyelashes/eyelashes01/'+[f for f in __import__('os').listdir(SYS+'/eyelashes/eyelashes01') if f.endswith('.png')][0],OUT+'/lashes.webp',256)
for n in('short01','short02','short03','short04'):alpha(f'{SYS}/hair/{n}/{n}_diffuse.png',f'{OUT}/{n}.webp',1024)
Image.open(SYS+'/eyes/materials/brown_eye.png').convert('RGB').resize((512,512),Image.LANCZOS).save(OUT+'/eye.jpg',quality=88)
