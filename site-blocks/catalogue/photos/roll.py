"""The bill as real paper: it rises from the slot, bends back and lies in a loose roll. python3 roll.py NAME [q]"""
import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
import numpy as np
from PIL import Image as PI
k464=432/464
P=dict( # canvas, foot of the paper, one unit across / away / up on the picture, paper width, ink, straight part, first radius, turns
 p101=((2700,3000),(566,1512),(.462,.294),(1.0,-.43),(-.10,-.90),640,'ink3',1.40,.62,.40,34),
 p103=((2800,3400),(656,1842),(2*k464,0),(.33*2*k464,-.67*2*k464),(.07*2*k464,-.86*2*k464),464,'ink3',1.40,.66,.38,26),
 p103b=((2800,3400),(656,1842),(2*k464,0),(.33*2*k464,-.67*2*k464),(.07*2*k464,-.86*2*k464),464,'ink2',1.40,.92,.36,26),
 p102=((3300,3100),(1236,1190),(.903,.621),(1.03,-.50),(.10,-1.08),464,'ink3',1.40,.62,.40,26),
 p501=((3200,3600),(1188,1170),(1.2586,.0151),(.5286,-.5286),(.0378,-1.158),464,'ink3',1.36,.60,.30,10))
n=sys.argv[1]; q=len(sys.argv)>2; (CW,CH),(fx,fy),w,d,h,wide,ink,lean,s1,rr,pad=P[n]
dot=lambda a,b:a[0]*b[0]+a[1]*b[1]; wd,dh,wh=-dot(w,d),-dot(d,h),-dot(w,h)
if wd*dh*wh>0 and dh!=0: rw=math.sqrt(wd*wh/dh); rd=wd/rw; rh=wh/rw
else: rw=0; rd=-math.sqrt(abs(dot(d,h))); rh=-dot(d,h)/rd
if rd>0: rw,rd,rh=-rw,-rd,-rh
U=1000.
# paper texture: ink on a white strip with margins
im=PI.open(ink+'.png').getchannel('A'); sc=3; iw=round(wide*sc*384/464); ih=round(im.height*iw/im.width); m=im.resize((iw,ih),PI.LANCZOS); flat=ih/sc+pad+wide*.10; tw=round(wide*sc)
flat=ih/sc+pad
SEG=[(s1,-.10/s1),(rr*(lean-.10+1.32),-1/rr),(.30,-.12),(.13*2.05,1/.13),(.25*1.55,-1/.25),(.16,-.3)]   # up, over, down behind, and the wave where it folds
if n.startswith('p103'): SEG=[(s1,-.10/s1),(.92,-2.75),(.24,-.12),(.22,7.4),(.26,-4)]
L=sum(x for x,_ in SEG)*wide; th=round(L*sc); T=PI.new('RGB',(tw,th),(250,249,243)); T.paste(PI.new('RGB',m.size,(33,32,40)),((tw-iw)//2,th-round(pad*sc)-ih),m); T.save(f'/tmp/{n}-t.png')
reset(CW//(4 if q else 1),CH//(4 if q else 1),32 if q else 72,exposure=.24,world=(.93,.96,1.0),ws=.62,transparent=True); s=bpy.context.scene; s.view_settings.view_transform='Standard'; s.view_settings.look='None'
N=620; ds=L/N; KK=[]
for i in range(N):
    u=(i+.5)*ds/wide; t=0
    for x,k in SEG:
        t+=x
        if u<=t: break
    KK.append(k/wide)
bw=int(.045*wide/ds); KK=np.convolve(np.pad(np.array(KK),bw,mode='edge'),np.hanning(2*bw+3)[1:-1]/np.hanning(2*bw+3).sum(),'valid')
a=lean; x=y=0; pts=[(0,0)]
for i in range(N): a+=KK[i]*ds; x+=math.cos(a)*ds; y+=math.sin(a)*ds; pts.append((x,y))
M=25; V=[];F=[];uv=[]
rng=random.Random(4)
for i,(dd,hh) in enumerate(pts):
    t=i/N; f=min(1,t*6)
    for j in range(M):
        c=j/(M-1); X_=c*wide
        # paper is never dead flat: a slight cup across and a lazy wave along it
        cup=(((c-.5)*2)**2)*wide*.010*f+math.sin(t*9+c*1.7)*wide*.0035*f+math.sin(t*21+c*4)*wide*.0010*f; tw_=(c-.5)*wide*.012*max(0,t-.55)
        dd2=dd+cup*.8+tw_; hh2=hh+cup*.35
        V.append(((fx+X_*w[0]+dd2*d[0]+hh2*h[0]-CW/2)/U,-(fy+X_*w[1]+dd2*d[1]+hh2*h[1]-CH/2)/U,(X_*rw+dd2*rd+hh2*rh)/U))
for i in range(N):
    for j in range(M-1):
        F.append((i*M+j,i*M+j+1,(i+1)*M+j+1,(i+1)*M+j)); a0,a1=i/N,(i+1)/N; b0,b1=j/(M-1),(j+1)/(M-1); uv+=[(b0,a0),(b1,a0),(b1,a1),(b0,a1)]
o=mesh('paper',V,F,uv); mod(o,'SOLIDIFY',thickness=.0022*wide/464,offset=0)
pm=img('pp',f'/tmp/{n}-t.png',.62); t=pm.node_tree; b=bsdf(pm); out=[k for k in t.nodes if k.type=='OUTPUT_MATERIAL'][0]; tr=t.nodes.new('ShaderNodeBsdfTranslucent'); mx=t.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.16; tex=[k for k in t.nodes if k.type=='TEX_IMAGE'][0]
geo=t.nodes.new('ShaderNodeNewGeometry'); mc=t.nodes.new('ShaderNodeMix'); mc.data_type='RGBA'; L_=t.links.new; L_(geo.outputs['Backfacing'],mc.inputs[0]); 
fade=t.nodes.new('ShaderNodeMix'); fade.data_type='RGBA'; fade.inputs[0].default_value=.93; L_(tex.outputs[0],fade.inputs[6]); fade.inputs[7].default_value=(.94,.94,.93,1)
flip=FLIP=0; L_(tex.outputs[0],mc.inputs[6]); L_(fade.outputs[2],mc.inputs[7]); L_(mc.outputs[2],b.inputs['Base Color']); L_(tex.outputs[0],tr.inputs[0]); L_(b.outputs[0],mx.inputs[1]); L_(tr.outputs[0],mx.inputs[2]); L_(mx.outputs[0],out.inputs[0])
nz=t.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=60; nz.inputs['Detail'].default_value=6; bp=t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.05; bp.inputs['Distance'].default_value=.004; co=t.nodes.new('ShaderNodeTexCoord'); L_(co.outputs['Object'],nz.inputs[0]); L_(nz.outputs[0],bp.inputs['Height']); L_(bp.outputs[0],b.inputs['Normal'])
put(o,pm); o.data.materials[0]=pm
c=((fx-CW/2)/U+wide*w[0]/2/U,-(fy-CH/2)/U+s1*wide*abs(h[1])/U*.7,0); S=wide/464
area((c[0]-1.6*S,c[1]+1.3*S,2.2*S),c,1.1*S,38*S*S,(1,.985,.96)); area((c[0]+1.9*S,c[1]+.5*S,1.0*S),c,1.0*S,9*S*S,(.92,.96,1)); area((c[0]+.4*S,c[1]+2.0*S,-1.2*S),c,1.0*S,12*S*S,(1,1,1))
cam=camera((0,0,8),(0,0,0),50,ortho=max(CW,CH)/U); cam.rotation_euler=(0,0,0); cam.data.clip_end=50
s.cycles.max_bounces=10; shoot(f'/home/claude/kat/hq/{n}{"-q" if q else ""}.png'); print('depth',rw,rd,rh,'flat',flat)
