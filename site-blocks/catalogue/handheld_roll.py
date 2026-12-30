"""The roll cover of the handheld photo: closes the pale gap beside it and smooths its edge. Usage: handheld_roll.py IN.webp OUT.webp"""
import sys
from PIL import Image,ImageDraw,ImageFilter,ImageChops
import numpy as np
im=Image.open(sys.argv[1]).convert('RGBA');W,H=im.size;S=4
def mask(*polys):
    m=Image.new('L',(W*S,360*S),0);d=ImageDraw.Draw(m)
    for p in polys:d.polygon([((x/2+360)*S,y/2*S) for x,y in p],fill=255)
    o=Image.new('L',(W,H),0);o.paste(m.resize((W,360),Image.LANCZOS),(0,0));return o
R=[(770,190),(790,157),(812,150),(818,150),(800,200),(790,300),(790,400),(800,540),(824,560),(824,646),(790,646),(765,540),(758,400),(764,260)]
L=[(160,446),(176,470),(196,560),(232,642),(176,642),(168,560),(152,474)]
a=np.asarray(im).astype(float);lum=a[...,:3].mean(-1)
band=np.asarray(mask(R,L).filter(ImageFilter.MaxFilter(5)))>20
a[band&(lum>104)]=[20,20,21,0]
soft=band&(a[...,3]<250);a[soft,:3]=20
top=Image.fromarray(a.round().clip(0,255).astype('uint8'),'RGBA')
under=Image.new('RGBA',(W,H),(19,19,20,0));under.putalpha(mask(R,L));out=Image.alpha_composite(under,top)
sh=mask([(790,157),(806,150),(790,260),(782,400),(792,540),(808,636),(796,636),(774,540),(766,400),(772,260)]).filter(ImageFilter.GaussianBlur(5))
A=out.getchannel('A');dark=Image.composite(Image.new('RGB',(W,H),(12,12,13)),out.convert('RGB'),sh.point(lambda v:int(v*.75)));dark.putalpha(A);out=dark
def smooth(box,k):
    A=out.getchannel('A');al=A.crop(box).filter(ImageFilter.GaussianBlur(k)).point(lambda v:max(0,min(255,int((v-150)*5)))).filter(ImageFilter.GaussianBlur(.6))
    A.paste(ImageChops.darker(al,A.crop(box)),box[:2]);out.putalpha(A)
smooth((440,60,752,222),2.2);smooth((752,15,800,80),2.2)
out.save(sys.argv[2],quality=90,method=6)
