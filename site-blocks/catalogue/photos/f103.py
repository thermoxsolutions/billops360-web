"""The finished products: cut out along their real edges, the slip put in, ready for any background."""
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.interpolate import griddata
def poly(size,pts,soft=.7):
    p=Image.new('L',(size[0]*2,size[1]*2),0); ImageDraw.Draw(p).polygon([(x*2,y*2) for x,y in pts],fill=255); return np.asarray(p.resize(size,Image.LANCZOS).filter(ImageFilter.GaussianBlur(soft)),float)/255
def big(m):
    l,n=nd.label(m>.3); return m if n<2 else np.where(l==1+int(np.argmax(nd.sum(m>.3,l,range(1,n+1)))),m,0)
def clean(a,al,e=5):
    """edge pixels take the colour of the thing itself, a little way in, so no white of the studio stays"""
    core=nd.binary_erosion(al>.98,iterations=e); i=nd.distance_transform_edt(~core,return_distances=False,return_indices=True); near=a[i[0],i[1]]; d=nd.distance_transform_edt(al>.98); w=np.clip(1-(d-1)/e,0,1)*(al>0); return a*(1-w[...,None])+near*w[...,None]
def save(k,a,al,e=5):
    o=Image.fromarray(np.uint8(np.dstack([clean(a,al,e).clip(0,255),al*255])),'RGBA'); bb=o.getchannel('A').point(lambda v:255*(v>10)).getbbox(); o=o.crop(bb); o.save(k+'-cut.png'); print(k,o.size,bb,flush=True); return bb
rd=lambda f:np.asarray(Image.open(f).convert('RGB'),float); mt=lambda f:np.asarray(Image.open(f).convert('L'),float)/255
from lid103 import lid
# TX103 without the shadow of the studio
a=rd('tx103-x4.png'); m=mt('tx103-m.png'); L=a.mean(2); hard=nd.binary_fill_holes(m>.5); al=np.where(nd.binary_erosion(hard,iterations=6),1,np.clip((190-L)/70,0,1)*np.clip((m-.25)/.3,0,1)); print('tx103 box',save('tx103',a,nd.gaussian_filter(big(al),.6),4))
# TX103 at twice its size, with the bill curling out of it
b=Image.open('tx103-big.png').resize((2500,2280),Image.LANCZOS); a=lid(np.asarray(b.convert('RGB'),float),2.5); al1=np.zeros((1140,1250)); c=np.asarray(Image.open('tx103-cut.png').getchannel('A'),float)/255; al1[18:18+c.shape[0],102:102+c.shape[1]]=c
al=np.asarray(Image.fromarray(np.uint8(al1*255)).resize((2500,2280),Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2)),float)/255; al=np.clip((al-.25)/.6,0,1); col=clean(a,al,8)
for n,out in (('p103','tx103'),('p103b','tx103b')):
    PA=np.asarray(Image.open(n+'.png'),float); H,W=2280+1100,2800; body=np.zeros((H,W,4)); body[1100:,:2500,:3]=col; body[1100:,:2500,3]=al; p=np.zeros((H,W,4)); p[:min(H,PA.shape[0])]=PA[:H,:W]; pa=p[...,3]/255
    sh=nd.gaussian_filter(np.roll(np.roll(pa,60,1),40,0),30)*.6+nd.gaussian_filter(np.roll(np.roll(pa,18,1),14,0),9)*.4; cc=body[...,:3]*(1-np.clip(sh,0,.8)[...,None]); A=pa+body[...,3]*(1-pa); C=(p[...,:3]*pa[...,None]+cc*(body[...,3]*(1-pa))[...,None])/np.maximum(A,1e-4)[...,None]
    o=Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A*255])),'RGBA'); o=o.crop(o.getchannel('A').point(lambda v:255*(v>10)).getbbox()); o.save(out+'-cut.png'); print(out,o.size)
