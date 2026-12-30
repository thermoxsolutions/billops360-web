"""The roll cover of the handheld: as high as the side of the machine, with its window and the paper cutter, so the machine
looks whole before a slip is printed. Usage: handheld_roll.py IN.webp OUT.webp"""
import sys
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from scipy import ndimage as nd
im=Image.open(sys.argv[1]).convert('RGBA');W,H=im.size
S=4;X0,Y0,CW,CH=360,0,640,360                       # the head, worked at four times its size
hd=im.crop((X0,Y0,X0+CW,Y0+CH)).resize((CW*S,CH*S),Image.BICUBIC);base=np.asarray(hd).astype(float)
k=S/2                                               # the numbers below are read off a picture at twice the size
yy,xx=np.mgrid[0:CH*S,0:CW*S];x=xx/k;y=yy/k
SPAN=628.;SL=.0175                                  # how far the cover runs to the left, and the slope of the slot
ry=np.array([38,46,56,70,90,112,152,200,250,300,360,420,470,520,560,600,650.]);rx=np.array([905,880,865,852,839,827,806,789,779,773,769,768,769,772,777,786,808.])
order=np.argsort(ry)
yr=y-SL*(x-800)*1.0                                 # the row, followed along the slot to the right hand edge
edge=np.interp(yr,ry[order],rx[order]);u=(x-(edge-SPAN))/SPAN
v=np.clip((640-yr)/590,0,1)
def row(f):return np.interp(yr,ROW,f)
# shade from the slot (0) to the top (1): dark at the slot, light where the cover turns to the sky, darker again on top
lum=np.interp(v,[0,.05,.14,.30,.46,.60,.74,.88,.96,1],[24,30,40,49,58,66,68,60,46,36])
lum=lum*np.interp(u,[0,.03,.075,.12,.5,.86,1],[.50,.62,.98,1.03,1.0,.92,.62])
lum=lum+10*np.exp(-((u-.082)/.010)**2)*np.interp(v,[0,.1,.8,1],[0,1,.8,0])                     # the light along the left bevel
rng=np.random.default_rng(3);lum=lum+nd.gaussian_filter(rng.normal(0,1,lum.shape),2)*2.2
cov=np.dstack([lum*1.0,lum*1.0,lum*1.02])
def aa(m,s=1.6):return nd.gaussian_filter(m.astype(float),s)
# the outline: left side, round shoulder, flat top
r=62.;top=46.;inside=(u>=0)&(yr<=640)&(yr>=top)
cx=np.interp(top+r,ry[order],rx[order])-SPAN+r;corner=(x<cx)&(yr<top+r);inside&=~(corner&((x-cx)**2+(yr-top-r)**2>r*r))
inside&=(x<=edge+np.interp(yr,[90,130],[44,6]))
# window
def rr(a,b,c,d,q):
    U=u*SPAN;dx=np.maximum(np.maximum(a-U+q,U-b+q),0);dy=np.maximum(np.maximum(c-yr+q,yr-d+q),0);return (dx*dx+dy*dy)<=q*q
win=aa(rr(66,SPAN+30,368,464,16));rim=aa(rr(62,SPAN+30,364,468,19))
cov=cov*(1-rim[...,None]*.45);glass=9+13*np.clip((u*SPAN-(yr-368)*1.2-150)/60,0,1)*np.clip((330-(u*SPAN-(yr-368)*1.2))/60,0,1);cov=cov*(1-win[...,None])+np.dstack([glass,glass,glass*1.08])*win[...,None]
# the slot and the teeth that cut the paper
bx=(x-172)/(806-172);slot=aa((yr>622)&(yr<646)&(bx>0)&(bx<1),1.2);cov=cov*(1-slot[...,None])+8*slot[...,None]
tooth=np.abs(((x/7.0)%1)-.5)*2;teeth=aa((yr>633-tooth*5)&(yr<641)&(bx>.012)&(bx<.988),.9);cov=cov*(1-teeth[...,None])+np.dstack([92,93,97])*teeth[...,None] if False else cov*(1-teeth[...,None])+np.array([92.,93,97])*teeth[...,None]
# put together: old roll out, new cover in, the side of the machine in front of it
al=base[...,3]/255;side=aa((x>=edge+1)&(yr<=650),1.4)*al
under=aa(yr>640,1.0)*al;wing=aa((x<235)&(yr>440)&(yr<=645),1.2)*al;keep=np.clip(side+under*(1-side),0,1)
c=aa(inside,1.5)
RGB=base[...,:3].copy()
# where side and cover meet: the pale fringe of the old picture goes, a fine dark joint stays
near=(x>=edge-2)&(x<=edge+16)&(yr<650);RGB[near&(RGB.mean(-1)>84)]=[30,30,31]
w=wing*(1-keep)*(1-c);dim=RGB*.8;dim[RGB.mean(-1)>84]=34
A=keep+c*(1-keep)+w;C=(RGB*keep[...,None]+cov*(c*(1-keep))[...,None]+dim*w[...,None])/np.maximum(A,1e-4)[...,None]
j=np.exp(-((x-edge)/3.2)**2)*(yr<645)*(yr>50);C=C*(1-.55*j[...,None])
out=Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A.clip(0,1)*255])),'RGBA').resize((CW,CH),Image.LANCZOS)
im.paste(out,(X0,Y0));im.save(sys.argv[2],quality=90,method=6)
