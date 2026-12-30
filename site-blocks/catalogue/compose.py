"""The cover pictures: a machine standing on a real counter, or the software on a laptop and a phone there."""
import numpy as np, cv2, json, sys, os
from PIL import Image, ImageFilter, ImageDraw
from scipy import ndimage as nd
R='/home/claude/r3d/'; H='hq/'; PX=1654/210
def rd(p): return Image.open(p).convert('RGB')
def back(k,h):
    f=R+f'plate-{k}.png'; f=f if os.path.exists(f) else R+f'plate-{k}-q.png'; i=rd(f); W=1654; hh=round(h*PX); i=i.resize((W,round(i.height*W/i.width)),Image.LANCZOS); return np.asarray(i.crop((0,0,W,hh)),float)
def stand(a,k,cx,foot,w,table,dark=.55,soft=1):
    """product k, w px wide, its lowest point at foot, with the shadow it throws on the counter"""
    o=Image.open(H+k+'-cut.png'); o=o.resize((round(w),round(o.height*w/o.width)),Image.LANCZOS); b=np.asarray(o,float); h=b.shape[0]; x0=round(cx-w/2); y0=round(foot-h); P=300
    al=np.zeros((a.shape[0]+2*P,a.shape[1]+2*P)); al[P+y0:P+y0+h,P+x0:P+x0+b.shape[1]]=b[...,3]/255; s=np.zeros_like(al); u=w/1000*soft
    ramp=np.clip((np.arange(al.shape[0])-P-(foot-h*.52))/(h*.30),0,1)[:,None]; base=al*ramp
    for dy,bl,st in ((7,5,.62),(20,18,.45),(46,55,.38),(80,130,.30)): s=1-(1-s)*(1-nd.gaussian_filter(nd.shift(base,(dy*u,dy*u*.35),order=1),bl*u)*st*dark/.55)
    s=s[P:-P,P:-P]; t=np.clip((np.arange(a.shape[0])-table)/6,0,1)[:,None]; a=a*(1-(s*t)[...,None]*np.array([.92,.96,1.0]))
    A=al[P:-P,P:-P][...,None]; C=np.zeros_like(a); ys,xs=max(0,y0),max(0,x0); ye,xe=min(a.shape[0],y0+h),min(a.shape[1],x0+b.shape[1]); C[ys:ye,xs:xe]=b[ys-y0:ye-y0,xs-x0:xe-x0,:3]; return a*(1-A)+C*A
def scrim(a,col,h,st=.93):
    # behind the words only; the place itself stays in its own colours
    y=np.arange(a.shape[0])/PX; h=96; w=np.clip((h-y)/(h-44),0,1); w=w*w*(3-2*w)*.79; c=np.array(col)*.42; return a*(1-w[:,None,None])+c*w[:,None,None]
def out(a,n,q=88): Image.fromarray(np.uint8(a.clip(0,255))).save('a/'+n,quality=q,subsampling=0,optimize=True); print(n,a.shape,os.path.getsize('a/'+n))
def warp(a,shot,c,glare=.0):
    s=rd('a/'+shot); h,w=a.shape[:2]; p=np.float32([(x*w/100-.5,y*h/100-.5) for x,y in c]); k=float(max(1,s.width/np.hypot(*(p[1]-p[0])))); s=s.filter(ImageFilter.GaussianBlur(.42*k)) if k>1.2 else s
    M=cv2.getPerspectiveTransform(np.float32([(0,0),(s.width,0),(s.width,s.height),(0,s.height)]),p); t=cv2.warpPerspective(np.asarray(s,np.float32),M,(w,h),flags=cv2.INTER_AREA if 0 else cv2.INTER_LINEAR); m=cv2.warpPerspective(np.ones((s.height,s.width),np.float32),M,(w,h)); m=cv2.erode(m,np.ones((3,3)))[...,None]; m=cv2.GaussianBlur(m,(0,0),.6)[...,None]
    t=t*.965; g=cv2.warpPerspective(np.tile(np.linspace(.05,0,s.width,dtype=np.float32),(s.height,1)),M,(w,h))[...,None]*255; return a*(1-m)+(t+g*.5)*m
J=lambda k:json.load(open(R+k))
def hard():
    h=226; T=lambda k:J(f'plate-{k}.json')['back'][1]/100*1340/1240*1654
    a=back('p101',h); a=stand(a,'tx101',850,1690,1010,T('p101'),.75); out(scrim(a,(48,14,6),112),'c-tx101.jpg')
    a=back('p102',h); a=stand(a,'tx102',830,1680,1080,T('p102')); out(scrim(a,(10,30,84),112),'c-tx102.jpg')
    a=back('p103',h); a=stand(a,'tx103b',860,1700,800,T('p103')); out(scrim(a,(24,28,34),112),'c-tx103.jpg')
    # the scanner points at the tea; the light falls on its real barcode
    a=back('pscan',h); a=scan(a,T('pscan')); out(scrim(a,(6,44,36),112),'c-scan.jpg')
    a=back('p102',h)[:,::-1].copy(); a=stand(a,'td302',830,1735,1090,T('p102')); out(scrim(a,(10,46,24),112),'c-draw.jpg')
    a=back('p102',h); t=T('p102'); a=stand(a,'td302',1130,1400,700,t); a=stand(a,'tx101',420,1330,560,t); a=stand(a,'tx102',1060,1690,560,t); a=stand(a,'tx103',330,1725,400,t); a=stand(a,'scan',1450,1735,330,t); out(scrim(a,(60,14,4),112),'c-all.jpg')
def scan(a,table):
    a=stand(a,'scan',1150,1700,820,table)
    g=np.zeros(a.shape[:2],np.float32); ov=Image.new('L',(a.shape[1]*2,a.shape[0]*2),0); d=ImageDraw.Draw(ov); s=a.shape[1]/1654
    M=BEAM; d.polygon([(x*2,y*2) for x,y in M],fill=255); g=np.asarray(ov.resize((a.shape[1],a.shape[0]),Image.LANCZOS).filter(ImageFilter.GaussianBlur(5)),float)/255
    (x0,y0),(x1,y1)=M[0],M[1]; (x3,y3),(x2,y2)=M[3],M[2]; Y,X=np.indices(g.shape); src=np.array([(x0+x1)/2,(y0+y1)/2]); dst=np.array([(x2+x3)/2,(y2+y3)/2]); v=dst-src; t=np.clip(((X-src[0])*v[0]+(Y-src[1])*v[1])/(v@v),0,1); w=g*(.50-.36*t); a=a*(1-w[...,None])+np.array([255,40,18])*w[...,None]
    ln=Image.new('L',(a.shape[1]*2,a.shape[0]*2),0); ImageDraw.Draw(ln).line([(M[3][0]*2,M[3][1]*2),(M[2][0]*2,M[2][1]*2)],fill=255,width=9); l=np.asarray(ln.resize((a.shape[1],a.shape[0]),Image.LANCZOS),float)/255; glow=np.clip(nd.gaussian_filter(l,11)*5,0,1)*.55; a=a*(1-glow[...,None])+np.array([255,50,25])*glow[...,None]; l=nd.gaussian_filter(l,.8)[...,None]; return a*(1-l)+np.array([255,28,8])*l
BEAM=[(792,1010),(985,1100),(560,1330),(395,1345)]
def soft():
    for k,l,p,c,b in (('retail','r-till.jpg','r-ph.jpg',(10,34,98),(16,44,120)),('restaurant','d-floor.jpg','d-ph2.jpg',(44,8,10),(62,14,18)),('bus','b-col.jpg','b-ph3.jpg',(4,52,62),(6,70,82)),('parking','p-now.jpg','p-ph.jpg',(30,20,86),(44,30,124))):
        f=R+f'desk-{k}.png'; f=f if os.path.exists(f) else R+f'desk-{k}-q.png'; a=np.asarray(rd(f).resize((1654,2339),Image.LANCZOS),float); j=J(f'desk-{k}.json'); a=warp(a,l,j['lap']); a=warp(a,p,j['ph']); a=scrim(a,c,104,.92)
        e=j['edge'][1]/100*2339+84; w=np.clip((np.arange(2339)-e)/5,0,1)[:,None,None]*.72; g=np.linspace(1.06,.86,2339)[:,None,None]; a=a*(1-w)+np.array(b)*g*w; out(a,f'c-{k}.jpg')
def small():
    for k in ('tx101','tx102','tx103','scan','td301','td302'):
        i=Image.open(H+k+'-cut.png'); w=780; h=round(i.height*w/i.width); i=i.resize((w,h),Image.LANCZOS); P=60; c=np.zeros((h+2*P,w+2*P,4)); b=np.asarray(i,float); al=np.zeros(c.shape[:2]); al[P:P+h,P:P+w]=b[...,3]/255
        ramp=np.clip((np.arange(al.shape[0])-P-h*.5)/(h*.3),0,1)[:,None]; s=np.zeros_like(al)
        for dy,bl,st in ((5,4,.5),(14,13,.30),(26,30,.20)): s=1-(1-s)*(1-nd.gaussian_filter(nd.shift(al*ramp,(dy,dy*.3),order=1),bl)*st)
        A=al+s*(1-al); c[P:P+h,P:P+w,:3]=b[...,:3]*(b[...,3:]/255); c[...,:3]/=np.maximum(A,1e-4)[...,None]; c[...,3]=A*255; o=Image.fromarray(np.uint8(c.clip(0,255)),'RGBA'); o.crop(o.getchannel('A').point(lambda v:255*(v>3)).getbbox()).save(f'a/i-{k}.png')
def thumbs():
    for k in ('retail','restaurant','bus','parking'): i=rd(f'a/c-{k}.jpg'); i.crop((60,560,1594,1601)).resize((448,304),Image.LANCZOS).save(f'a/t-{k}.jpg',quality=90)
    rd('a/hotel1.jpg').crop((120,250,1200,983)).resize((448,304),Image.LANCZOS).save('a/t-custom.jpg',quality=90)
def finish(a,col,n,cut):
    """the part of the picture that the new cover shows: 180 mm, dark behind the name at the top left"""
    a=a[round(cut*PX):round(cut*PX)+round(180.5*PX)]; Y,X=np.indices(a.shape[:2]); y=Y/PX; x=X/PX; w=np.clip((78-y)/52,0,1); w=w*w*(3-2*w)*.80*(1-.45*np.clip((x-80)/110,0,1)); a=a*(1-w[...,None])+np.array(col)*.42*w[...,None]; out(a,n)
def third():
    h=226; T=lambda k:J(f'plate-{k}.json')['back'][1]/100*1340/1240*1654; c=40
    a=back('p101',h); finish(stand(a,'tx101',1010,1620,960,T('p101'),.75),(48,14,6),'v-tx101.jpg',c)
    a=back('p102',h); finish(stand(a,'tx102',1010,1620,1040,T('p102')),(10,30,84),'v-tx102.jpg',c)
    a=back('p103',h); finish(stand(a,'tx103b',1130,1640,730,T('p103')),(24,28,34),'v-tx103.jpg',c)
    a=back('pscan',h); finish(scan(a,T('pscan')),(6,44,36),'v-scan.jpg',c)
    a=back('p102',h)[:,::-1].copy(); finish(stand(a,'td302',980,1640,1040,T('p102')),(10,46,24),'v-draw.jpg',c)
    a=back('p102',h); t=T('p102'); a=stand(a,'td302',1240,1370,660,t); a=stand(a,'tx101',560,1290,540,t); a=stand(a,'tx102',1010,1640,520,t); a=stand(a,'tx103',300,1650,360,t); a=stand(a,'tx401',670,1650,250,t) if os.path.exists(H+'tx401-cut.png') else a; a=stand(a,'scan',1450,1655,310,t); finish(a,(60,14,4),'v-all.jpg',c)
    if os.path.exists(R+'plate-p401.png'): i=rd(R+'plate-p401.png'); i=i.resize((1654,round(i.height*1654/i.width)),Image.LANCZOS); finish(np.asarray(i,float),(40,16,60),'v-tx401.jpg',(i.height/PX-180.5)*.93)
    for k,l,p,c2 in (('retail','r-till.jpg','r-ph.jpg',(10,34,98)),('restaurant','d-floor.jpg','d-ph2.jpg',(44,8,10)),('bus','b-col.jpg','b-ph3.jpg',(4,52,62)),('parking','p-now.jpg','p-ph.jpg',(30,20,86))):
        a=np.asarray(rd(R+f'desk-{k}.png').resize((1654,2339),Image.LANCZOS),float); j=J(f'desk-{k}.json'); a=warp(a,l,j['lap']); a=warp(a,p,j['ph']); finish(a,c2,f'v-{k}.jpg',0)
if __name__=='__main__': third()
