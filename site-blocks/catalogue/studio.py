"""Studio pictures: a machine lit on a dark floor, for covers and close-ups. python3 studio.py [name]"""
import numpy as np, sys, os
from PIL import Image, ImageFilter
from scipy import ndimage as nd
W,H=1654,2339; MM=W/210; H_='hq/'
def hx(c): c=c.lstrip('#'); return np.array([int(c[i:i+2],16) for i in (0,2,4)],float)
G=lambda a,s:nd.gaussian_filter(a,s)
def room(glow,cy,fy,w=W,h=H,r=.52,p=.62,cx=.5):
    Y,X=np.indices((h,w),float); a=np.zeros((h,w,3)); a[:]=(9,10,13); a+=np.clip(1-abs(Y-fy)/(h*.9),0,1)[...,None]**2*9
    d=np.sqrt(((X-w*cx)/(w*r))**2+((Y-cy)/(w*r*.92))**2); g=np.exp(-d*d*1.35)*p; wall=np.clip((fy-Y)/70+.5,0,1); a+=g[...,None]*hx(glow)*(.35+.65*wall)[...,None]
    fl=np.clip((Y-fy)/60,0,1)*np.exp(-np.clip(Y-fy,0,None)/(h*.13)); fx=np.exp(-((X-w*cx)/(w*.42))**2); a+=(fl*fx*.36)[...,None]*hx(glow)+(fl*fx*14)[...,None]
    return a
def rim(b,glow,st=1.0):
    al=b[...,3]/255; H0=al.shape[0]; k=H0/1500; inn=G(al,7*k); e=np.clip(al-inn*1.0,0,1); gy,gx=np.gradient(G(al,5*k)); n=np.hypot(gx,gy)+1e-6; lt=np.clip((gx*.8+gy*.6)/n,0,1); rt=np.clip((-gx*.9+gy*.35)/n,0,1); band=np.clip((al-G(al,9*k))*2.4,0,1)*al
    dark=np.clip((150-b[...,:3].mean(2))/110,0,1); c=b[...,:3]; lm=np.clip((c.mean(2,keepdims=True)-120)/90,0,1); c=c*(1.12-.155*lm)+4*(1-lm); c=c+(band*lt*dark*st*120)[...,None]*np.array([1,1,1.02])+(band*rt*dark*st*150)[...,None]*hx(glow)/200; o=b.copy(); o[...,:3]=np.clip(c,0,255); return o
def prod(k,w,glow,st=1.0):
    i=Image.open(H_+k+'-cut.png'); i=i.resize((round(w),round(i.height*w/i.width)),Image.LANCZOS); return rim(np.asarray(i,float),glow,st)
def put(a,b,x,y,foot=True,ref=.20):
    """floor shadow, a soft reflection, then the machine; returns the picture and the machine alone as a layer"""
    h,w=b.shape[:2]; HH,WW=a.shape[:2]; P=400; x,y=round(x),round(y)
    if foot:
        al=np.zeros((HH+2*P,WW+2*P)); al[P+y:P+y+h,P+x:P+x+w]=b[...,3]/255
        yy=np.arange(al.shape[0])-P-y; low=al*np.clip((yy-h*.55)/(h*.3),0,1)[:,None]; s=1-(1-G(nd.shift(low,(16,0),order=1),14)*.8)*(1-G(nd.shift(low,(60,8),order=1),60)*.75); s=s[P:-P,P:-P]; a=a*(1-s[...,None]*.88)
        f=b[::-1].copy(); L=np.zeros((HH+h,WW,4)); y2=y+h-round(h*.09); xs=max(0,x); xe=min(WW,x+w); L[y2:y2+h,xs:xe]=f[:L[y2:y2+h].shape[0],xs-x:xe-x]; L=L[:HH]; fa=L[...,3]/255*np.clip(1-(np.arange(HH)-(y+h))/(h*.34),0,1)[:,None]*(np.arange(HH)>y+h*.80)[:,None]; pm=G(np.dstack([L[...,:3]*fa[...,None],fa]),(9,7,0)); a=a*(1-pm[...,3:]*ref)+pm[...,:3]*ref
    ys,ye,xs,xe=max(0,y),min(HH,y+h),max(0,x),min(WW,x+w); m=b[ys-y:ye-y,xs-x:xe-x]; q=m[...,3:]/255; c=a.copy(); c[ys:ye,xs:xe]=c[ys:ye,xs:xe]*(1-q)+m[...,:3]*q; return a,c
def jpg(a,n,q=90): rng=np.random.default_rng(3); a=a+rng.normal(0,1.1,a.shape[:2])[...,None]; Image.fromarray(np.uint8(a.clip(0,255))).save('s/'+n,quality=q,subsampling=0,optimize=True)
def png(b,n): Image.fromarray(np.uint8(b.clip(0,255)),'RGBA').save('s/'+n)
C=dict(tx101='#e2562a',tx102='#2f6df0',tx103='#e79a1c',tx501='#8a55e8',scan='#e0301e',td302='#2f9e63',td301='#2f9e63',tx202='#16a3bd',tx401l='#17a884',tx201='#e0b010')
# where each one stands on the cover: width mm, left mm, floor mm
COV=dict(tx101=('tx101',148,34,205),tx102=('tx102',158,26,203),tx103=('tx103',100,56,210),tx501=('tx501',94,58,214),scan=('scan',112,50,208),td302=('td302',150,30,209),td301=('td301',168,21,196),tx202=('tx202',92,58,208),tx401l=('tx401l',138,36,206),tx201=('tx201',92,60,208))
def cover(k):
    f,w,x,fl=COV[k]; b=prod(f,w*MM,C[k]); h=b.shape[0]; y=fl*MM-h; bg=room(C[k],(fl-62)*MM,(fl-20)*MM); a,_=put(bg,b,x*MM,y); jpg(a,f'{k}-bg.jpg'); png(b,f'{k}-p.png'); print(k,'layer',x,round(y/MM,1),w,round(h/MM,1),flush=True)
# close-ups: which part of the machine fills 210 x 150 mm: centre as a share of the machine, and how wide the page is on it
NEAR=dict(tx101=('tx101',.42,.27,.80),tx102=('tx102',.60,.26,.86),tx103=('tx103',.33,.27,.86),tx501=('tx501',.60,.17,.95),scan=('scan',.31,.26,.98),td302=('td302',.50,.42,1.02),td301=('td301',.40,.26,.90),tx202=('tx202',.27,.24,.92),tx401l=('tx401l',.36,.46,.94),tx201=('tx201',.30,.22,.92))
def near(k):
    f,cx,cy,z=NEAR[k]; w=W/z; b=prod(f,w,C[k],.7); hh=round(150*MM); bg=room(C[k],hh*.45,hh*1.6,W,hh,r=.62,p=.55,cx=.62); x=W*.56-cx*w; y=hh*.56-cy*b.shape[0]; _,c=put(bg,b,x,y,False)
    Y,X=np.indices((hh,W),float); v=np.clip((Y/hh-.62)/.38,0,1)**1.6; l=np.clip(1-X/W/.46,0,1)*np.clip(1-Y/hh/.62,0,1); c=c*(1-v*.95-0)[...,None]*(1-l*.72)[...,None]+v[...,None]*np.array([9,10,13]); jpg(c,f'{k}-near.jpg'); print(k,'near',flush=True)
def group():
    bg=room('#c9502c',150*MM,186*MM,r=.62,p=.55); a=bg
    for f,w,x,fl in (('td302',84,108,186),('tx101',88,16,190),('tx102',70,100,212),('tx103',42,24,216),('tx501',42,66,217),('scan',44,160,218)): b=prod(f,w*MM,'#c9502c'); _,a=put(a,b,x*MM,fl*MM-b.shape[0],ref=.12)
    jpg(a,'all.jpg')
def small():
    for f in ('tx101','tx102','tx103','tx501','scan','td301','td302','tx202','tx401l','tx201'): png(np.asarray(Image.open(H_+f+'-cut.png').resize((760,round(Image.open(H_+f+'-cut.png').height*760/Image.open(H_+f+'-cut.png').width)),Image.LANCZOS),float),f'i-{f}.png')
if __name__=='__main__':
    ks=[k for k in sys.argv[1:] if k in C] or list(C)
    for k in ks: cover(k); near(k)
    if len(sys.argv)<2: group(); small()
