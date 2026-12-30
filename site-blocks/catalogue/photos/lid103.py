"""The lid of the TX103 under the paper, as in the photograph taken from the side: a dark curved cover with three grooves, and the slot in front."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
def lid(a,k,ox=0,oy=0):
    """a: picture, k: its pixels for one of the 1000-wide picture"""
    H,W=a.shape[:2]; P=lambda l:[((x*k+ox)*2,(y*k+oy)*2) for x,y in l]
    def pm(l,s):
        i=Image.new('L',(W*2,H*2),0); ImageDraw.Draw(i).polygon(P(l),fill=255); return np.asarray(i.resize((W,H),Image.LANCZOS).filter(ImageFilter.GaussianBlur(s*k)),float)/255
    m=pm([(334,33),(400,31),(669,32),(664,60),(657,100),(650,150),(641,198),(634,234),(613,304),(260,304),(259,250),(261,204),(267,165),(279,128),(299,80)],1.1)
    Y,X=np.indices((H,W),float); x=(X-ox)/k; y=(Y-oy)/k; v=(y-33)/271
    c=30+40*np.exp(-((v+.03)/.11)**2)+17*np.exp(-((v-.36)/.20)**2)-7*np.clip((v-.7)/.3,0,1)
    u=x+(y-33)*.30; c=c*(1-.20*np.clip((u-600)/90,0,1)-.18*np.clip((372-u)/60,0,1))
    for r in (421,531,643):
        d=u-r; f=np.clip(1-(v-.40)/.22,0,1); c=c+f*(-22*np.exp(-(d/2.2)**2)+15*np.exp(-((d-4.6)/2.6)**2))
    g=np.random.default_rng(5).normal(0,1,(H,W)); g=nd.gaussian_filter(g,.55*k); g/=g.std(); c=c+g*1.5
    slot=pm([(258,288),(616,288),(612,303),(260,303)],1.0); lip=pm([(259,284),(618,284),(617,288.5),(258,288.5)],.7); c=c*(1-slot*.86)+lip*26
    L=np.dstack([c,c*1.0,c*1.035]); return a*(1-m[...,None])+L.clip(0,255)*m[...,None]
if __name__=='__main__':
    i=Image.open('/home/claude/prev/tx-home-printer.webp').convert('RGBA'); a=np.asarray(i,float); b=lid(a[...,:3],1.0); o=Image.fromarray(np.uint8(np.dstack([b.clip(0,255),a[...,3]])),'RGBA'); o.save('/tmp/prn.png'); w=Image.new('RGB',o.size,(235,235,235)); w.paste(o,(0,0),o); w.save('/tmp/h.png')
