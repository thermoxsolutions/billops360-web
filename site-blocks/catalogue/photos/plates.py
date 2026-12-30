import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
# --- TX101: the old slip taken off the lid
i=Image.open('tx101-x4.png').convert('RGB'); a=np.asarray(i).copy()
p=Image.new('L',i.size,0); ImageDraw.Draw(p).polygon([(560,725),(556,650),(590,590),(640,545),(690,520),(930,432),(1050,420),(1240,405),(1335,388),(1360,398),(1720,565),(1700,590),(1560,612),(1420,628),(1260,628),(1150,665),(1060,725),(970,815),(905,880),(858,912)],fill=255); m=np.asarray(p)>0
g=a.min(2); paper=m&nd.binary_dilation(g>118,iterations=9)&~((np.indices(g.shape)[1]<700)&(np.indices(g.shape)[0]>700)&(g<60)); paper=nd.binary_closing(paper,iterations=8)
paper|=np.asarray(p.filter(ImageFilter.MinFilter(9)))>0
s=4; small=cv2.resize(a,None,fx=1/s,fy=1/s,interpolation=cv2.INTER_AREA); ms=cv2.resize(np.uint8(paper)*255,(small.shape[1],small.shape[0]),interpolation=cv2.INTER_AREA)>8
# the lid is one smooth sheet: a low-order surface through what can still be seen of it
Y,X=np.indices(ms.shape); lid=Image.new('L',(small.shape[1],small.shape[0]),0); ImageDraw.Draw(lid).polygon([(x/s,y/s) for x,y in [(950,440),(1200,350),(1330,332),(1480,370),(1700,470),(1760,560),(1700,690),(1300,860),(1030,960),(985,850),(1080,730),(1160,668)]],fill=255); L=(np.asarray(lid)>0)&~nd.binary_dilation(ms,iterations=5)
def F(x,y): x=x/300-1.0; y=y/160-1.0; return np.stack([x**0,x,y,x*y,x*x,y*y],-1)
c=np.linalg.lstsq(F(X[L],Y[L]),small[L].astype(float),rcond=None)[0]; fill=(F(X,Y)@c).clip(38,120)
big=cv2.resize(fill.astype(np.float32),(a.shape[1],a.shape[0]),interpolation=cv2.INTER_CUBIC); w=nd.gaussian_filter(nd.binary_dilation(paper,iterations=4).astype(float),4)[...,None]
rng=np.random.default_rng(1); b=a*(1-w)+(big+rng.normal(0,1.2,a.shape[:2])[...,None])*w
Image.fromarray(np.uint8(b.clip(0,255))).save('tx101p-x4.png'); 
# its outline, with the lid's own edge where the slip used to cross it
k=np.asarray(Image.open('tx101-m.png')).copy(); q=Image.fromarray(k); d=ImageDraw.Draw(q); d.polygon([(690,522),(935,440),(1000,470),(900,700),(640,700)],fill=255); d.polygon([(560,440),(930,440),(690,521),(640,540)],fill=0); q.save('tx101p-m.png')
# --- TX102: its own roll stays, the garbled print goes
i=Image.open('tx102-x4.png').convert('RGB'); a=np.asarray(i); 
p=Image.new('L',i.size,0); ImageDraw.Draw(p).polygon([(1236,790),(1290,560),(1330,440),(1390,320),(1480,225),(1600,150),(1660,140),(2080,395),(2020,415),(1960,455),(1880,560),(1838,620),(1770,740),(1715,880),(1668,1040),(1650,1075)],fill=255); m=np.asarray(p)>0
p2=Image.new('L',i.size,0); ImageDraw.Draw(p2).polygon([(1800,690),(1850,585),(1868,600),(1862,740)],fill=255); m2=np.asarray(p2)>0
clean=cv2.medianBlur(cv2.dilate(a,np.ones((25,25),np.uint8)),51).astype(float); clean=nd.gaussian_filter(clean,(12,12,0))-6
ink=nd.binary_dilation((a.min(2)<nd.gaussian_filter(clean.min(2),3)-9)&(m|m2),iterations=4)&(m|m2); w=nd.gaussian_filter(ink.astype(float),2)[...,None]; b=a*(1-w)+clean*w
Image.fromarray(np.uint8(b.clip(0,255))).save('tx102p-x4.png'); Image.open('tx102-m.png').save('tx102p-m.png')
