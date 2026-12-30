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
# TX101
a=rd('tx101p-x4.png'); S=(a.shape[1],a.shape[0]); m=np.clip((mt('tx101p-m.png')-.3)/.45,0,1); L=a.mean(2); hard=nd.binary_fill_holes(m>.5)
lim=poly(S,[(6,700),(130,655),(420,545),(690,524),(934,441),(1000,410),(1170,345),(1290,319),(1380,325),(2150,650),(2246,760),(2246,900),(2100,1500),(2012,1874),(1912,1891),(1888,1885),(1840,1891),(1700,1923),(1500,1977),(1000,2092),(760,2147),(655,2160),(638,2152),(240,1728),(172,1650),(156,1625),(151,1452),(124,1418),(60,1100),(6,800)])
al=np.where(nd.binary_erosion(hard,iterations=10),1,np.clip((222-L)/90,0,1)*np.clip((mt('tx101p-m.png')-.15)/.3,0,1)); al=nd.gaussian_filter(big(al),.7)*lim
P=Image.open('p101.png'); PA=np.asarray(P,float); T=800; H=S[1]+T; W=max(S[0],P.width); body=np.zeros((H,W,4)); body[T:,:S[0],:3]=clean(a,al); body[T:,:S[0],3]=al
p=np.zeros((H,W,4)); h=min(H,P.height); p[:h,:P.width]=PA[:h]; pa=p[...,3]/255
sh=nd.gaussian_filter(np.roll(np.roll(pa,95,1),70,0),34)*.55+nd.gaussian_filter(np.roll(np.roll(pa,16,1),14,0),9)*.35
lip=np.zeros((H,W)); lip[T:,:S[0]]=poly(S,[(470,640),(556,722),(860,914),(905,890),(1100,1100),(300,1000),(300,640)],1.2)   # the front of the slot stands before the paper
pa=pa*(1-lip); col=body[...,:3]*(1-np.clip(sh,0,.8)[...,None]*(1-lip[...,None]*.8)); A=pa+body[...,3]*(1-pa); C=(p[...,:3]*pa[...,None]+col*(body[...,3]*(1-pa))[...,None])/np.maximum(A,1e-4)[...,None]
o=Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A*255])),'RGBA'); bb=o.getchannel('A').point(lambda v:255*(v>10)).getbbox(); o=o.crop(bb); o.save('tx101-cut.png'); print('tx101',o.size)
# TX102: a proper bill on the paper that is already there
a=rd('tx102-x4.png'); S=(a.shape[1],a.shape[0])
lp=[(1236,790),(1262,665),(1290,560),(1330,440),(1390,320),(1480,225),(1560,165),(1610,146)]; rp=[(1655,1078),(1690,960),(1722,850),(1768,730),(1838,615),(1925,500),(2010,428),(2060,408)]
face=poly(S,lp[:]+[(1660,140),(1690,142),(2080,392),(2060,408)]+rp[::-1][1:],1.0); near=poly(S,[(1790,700),(1850,585),(1872,600),(1870,760),(1850,760)],1.0)
ink=(nd.gaussian_filter(a.min(2),30)-a.min(2)>7)&((face>.98)|(near>.98)); ink=nd.binary_dilation(ink,iterations=7); fr=(face>.5)|(near>.5); ok=(fr&~ink).astype(float)
g=lambda v,s:nd.gaussian_filter(v,s); f=np.dstack([g(a[...,c]*ok,22)/np.maximum(g(ok,22),1e-3) for c in range(3)]); w=np.clip(g(ink.astype(float),3)*1.6,0,1)*fr; a=a*(1-w[...,None])+f*w[...,None]
B=np.asarray(Image.open('b2.png').getchannel('A').resize((768,int(Image.open('b2.png').height*2)),Image.LANCZOS),float)/255; bh,bw=B.shape
u=np.linspace(0,1,41); q=[]; v=[]; vs=[0,.17,.32,.50,.70,.87,.965,1.0]
span=bh/768*384/464*1.0                                                   # height of the bill in widths of paper
for (lx,ly),(rx,ry),t in zip(lp,rp,vs):
    for k in u: q.append((lx+(rx-lx)*k,ly+(ry-ly)*k)); v.append((k,t))
q=np.array(q); v=np.array(v); yy,xx=np.mgrid[130:1090,1220:2090]; uu=griddata(q,v[:,0],(xx,yy),'cubic'); tt=griddata(q,v[:,1],(xx,yy),'cubic')
mx=((uu-.5)*464/384+.5)*bw; my=(1-tt/.93)*bh+0; ink=cv2.remap(B.astype(np.float32),np.nan_to_num(mx,nan=-9).astype(np.float32),np.nan_to_num(my,nan=-9).astype(np.float32),cv2.INTER_AREA if 0 else cv2.INTER_LINEAR,borderValue=0); ink=cv2.GaussianBlur(ink,(0,0),1.0)*face[130:1090,1220:2090]
r=a[130:1090,1220:2090]; a[130:1090,1220:2090]=r*(1-ink[...,None]*.88)+np.array([34,32,42])*ink[...,None]*.88
pz=poly(S,[(1236,790),(1290,560),(1330,440),(1390,320),(1480,225),(1560,165),(1610,138),(1660,130),(1700,140),(2080,370),(2150,400),(2190,440),(2212,520),(2200,600),(2150,700),(2090,770),(2010,808),(1940,800),(1880,750),(1840,690),(1790,730),(1735,860),(1690,960),(1655,1078)],1.5); lum=a.mean(2,keepdims=True); br=np.clip((lum-120)/70,0,1); n_=np.clip(lum*1.035+3,0,252)*np.array([1.0,.998,.99]); a=a*(1-pz[...,None]*br)+n_*pz[...,None]*br
m=mt('tx102-m.png'); L=a.mean(2); hard=nd.binary_fill_holes(m>.5); al=np.where(nd.binary_erosion(hard,iterations=12),1,np.clip((205-L)/80,0,1)*np.clip((m-.15)/.3,0,1)); al=np.maximum(al,poly(S,[(1236,790),(1290,560),(1330,440),(1390,320),(1480,225),(1560,165),(1610,138),(1660,130),(1700,140),(2080,370),(2150,400),(2190,440),(2212,520),(2200,600),(2100,760),(1900,900),(1600,1000)],1.1)); save('tx102',a,nd.gaussian_filter(big(al),.8),7)
# scanner
a=rd('scan-x4.png'); m=mt('scan-m.png'); L=a.mean(2); hard=m>.5; f=nd.binary_fill_holes(hard); k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(91,91)); solid=cv2.morphologyEx(np.uint8(hard),cv2.MORPH_OPEN,k)>0; solid=nd.binary_erosion(solid,iterations=5)
al=np.where(solid,1,np.clip((176-L)/76,0,1)*np.clip((m-.1)/.2,0,1)); al=np.maximum(al,poly((a.shape[1],a.shape[0]),[(430,1738),(534,1776),(528,1804),(466,1866),(367,1820),(371,1791)],1.2)); al=np.where(solid|(al>.9),al,al); save('scan',a,nd.gaussian_filter(big(al),.8),3)
# cash drawers: straight steel, straight cuts
f=1464/952; z=lambda P:[((x-4)*f,(y-4)*f) for x,y in P]
a=rd('td302-x4.png'); S=(a.shape[1],a.shape[0]); al=poly(S,z([(273,50),(700,37),(705,41),(815,234),(803,316),(803,338),(823,379),(932,638),(949,650),(949,668),(915,751),(516,761),(487,762),(85,768),(39,672),(63,652),(79,640),(181,345),(162,258),(163,252)]),1.0)
key=np.clip((mt('td302-m.png')-.35)/.3,0,1)*(np.indices(al.shape)[0]>755*f)*np.clip((215-a.mean(2)+90*(a.max(2)-a.min(2)>18))/50,0,1); save('td302',a,np.maximum(al,nd.gaussian_filter(key,.8)),4)
a=rd('td301-x4.png'); S=(a.shape[1],a.shape[0]); al=poly(S,[(152,386),(1000,330),(1560,294),(1610,308),(1586,560),(1561,812),(1512,806),(1512,822),(1822,914),(1826,984),(1840,990),(1834,1204),(1812,1212),(374,1486),(366,1484),(186,1282),(172,1062),(178,1000),(190,1000),(188,972),(176,984),(168,960),(160,700)],1.0)
key=np.clip((mt('td301-m.png')-.35)/.3,0,1); Y,X=np.indices(al.shape); key=key*(X>1160)*(X<1250)*(Y>1200)*(Y<1430); save('td301',a,np.maximum(al,nd.gaussian_filter(key,.8)),4)
# TX103 without the shadow of the studio
a=rd('tx103-x4.png'); m=mt('tx103-m.png'); L=a.mean(2); hard=nd.binary_fill_holes(m>.5); al=np.where(nd.binary_erosion(hard,iterations=6),1,np.clip((190-L)/70,0,1)*np.clip((m-.25)/.3,0,1)); print('tx103 box',save('tx103',a,nd.gaussian_filter(big(al),.6),4))
# TX103 at twice its size, with the bill curling out of it
b=Image.open('tx103-big.png').resize((2500,2280),Image.LANCZOS); a=np.asarray(b.convert('RGB'),float); al1=np.zeros((1140,1250)); c=np.asarray(Image.open('tx103-cut.png').getchannel('A'),float)/255; al1[18:18+c.shape[0],102:102+c.shape[1]]=c
al=np.asarray(Image.fromarray(np.uint8(al1*255)).resize((2500,2280),Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2)),float)/255; al=np.clip((al-.25)/.6,0,1); col=clean(a,al,8)
for n,out in (('p103','tx103'),('p103b','tx103b')):
    PA=np.asarray(Image.open(n+'.png'),float); H,W=2280+1100,2800; body=np.zeros((H,W,4)); body[1100:,:2500,:3]=col; body[1100:,:2500,3]=al; p=np.zeros((H,W,4)); p[:min(H,PA.shape[0])]=PA[:H,:W]; pa=p[...,3]/255
    sh=nd.gaussian_filter(np.roll(np.roll(pa,60,1),40,0),30)*.6+nd.gaussian_filter(np.roll(np.roll(pa,18,1),14,0),9)*.4; cc=body[...,:3]*(1-np.clip(sh,0,.8)[...,None]); A=pa+body[...,3]*(1-pa); C=(p[...,:3]*pa[...,None]+cc*(body[...,3]*(1-pa))[...,None])/np.maximum(A,1e-4)[...,None]
    o=Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A*255])),'RGBA'); o=o.crop(o.getchannel('A').point(lambda v:255*(v>10)).getbbox()); o.save(out+'-cut.png'); print(out,o.size)
