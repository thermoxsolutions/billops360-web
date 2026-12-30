from PIL import Image, ImageFilter, ImageDraw
import numpy as np, glob
from scipy import ndimage as nd
T='/tmp/claude-tool-results/11206536-ece9-55d7-8d54-68ae7698dd05/mcp-claude-in-chrome-blob-'
def cut(src,out,thr=150,keep=None,sc=2,edge=5,big=False,soft=1.0,holes=True):
    i=Image.open(src).convert('RGB'); w,h=i.size; i=i.crop((edge,edge,w-edge,h-edge)); i=i.resize((int(i.width*sc),int(i.height*sc)),Image.LANCZOS).filter(ImageFilter.UnsharpMask(2,60,2)); a=np.asarray(i,float); g=a.min(2)
    d=g<thr
    if keep:
        m=Image.new('L',i.size,0); ImageDraw.Draw(m).polygon([((x-edge)*sc,(y-edge)*sc) for x,y in keep],fill=255); d|=np.asarray(m)>0
    d=nd.binary_closing(d,iterations=2)|d
    if holes: d=nd.binary_fill_holes(d)
    lb,k=nd.label(d); sz=nd.sum(d,lb,range(1,k+1)); d=lb==1+int(np.argmax(sz)) if not big else np.isin(lb,[1+n for n,s in enumerate(sz) if s>max(sz)*.004])
    al=np.asarray(Image.fromarray(np.uint8(nd.binary_erosion(d,iterations=1)*255)).filter(ImageFilter.GaussianBlur(soft)))
    o=Image.fromarray(np.uint8(np.dstack([a.clip(0,255),al])),'RGBA'); o=o.crop(o.getchannel('A').point(lambda v:255*(v>40)).getbbox()); o.save('a/'+out+'.png'); print(out,o.size)
import shutil
shutil.copy('/home/claude/med/printer.png','a/tx101.png'); shutil.copy('/home/claude/med/scanner.png','a/scan.png')
i=Image.open('a/tx103.png'); i=i.crop(i.getchannel('A').point(lambda v:255*(v>10)).getbbox()); i.save('a/tx103.png'); print(i.size)
cut('/home/claude/billops360-web/site-blocks/img/printer-2-inch.webp','tx102',170,keep=[(403,265),(420,190),(433,153),(449,115),(480,85),(500,66),(525,47),(545,41),(560,45),(600,72),(660,103),(700,132),(718,148),(722,180),(715,215),(700,240),(670,262),(645,267),(620,258),(605,240),(580,240),(560,290),(540,345),(510,345)],edge=3,sc=1.8)
cut(T+'1798627884668-7x5q3l-0d1d377b.png','td302',1,keep=[(272,49),(702,35),(816,234),(803,318),(802,338),(822,380),(932,640),(949,648),(949,668),(915,752),(500,761),(512,785),(515,800),(525,815),(527,842),(512,858),(502,895),(486,895),(492,858),(484,848),(476,832),(480,805),(474,790),(486,761),(84,769),(38,672),(62,652),(78,640),(181,345),(161,258)],sc=2,edge=14)
cut(T+'1798627884669-06r7rx-9de83665.png','td301',236,sc=2,edge=14)
im=Image.open(T+'1798627906126-rgt04j-ed4a79ba.png').convert('RGB'); im.crop((190,130,936,850)).save('a/scanuse.jpg',quality=90)

for f,o,b in (('1798627884669-ewzthh-557b6a45.png','td302b',(16,20,940,900)),('1798627884670-wmcqvs-871754f8.png','td301b',(40,200,940,710)),('1798627906125-kycx6x-b3160eba.png','scanf',(150,40,850,900)),('1798627906125-yppc3q-f1789c72.png','scans',(120,40,880,870))):
    a=np.asarray(Image.open(T+f).convert('RGB').crop(b),float); a=np.clip((a-6)*255/232,0,255); i=Image.fromarray(np.uint8(a)); i=i.resize((int(i.width*1.5),int(i.height*1.5)),Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6,60,2)); i.save('a/'+o+'.jpg',quality=88)
import os
R='/home/claude/r3d/out/'
for n in ('rest1','rest2','rest0','shop','lot','bus1','hotel1','school1','counter'):
    i=Image.open(R+'txr-'+n+'.webp'); (i.convert('RGBA').save('a/'+n+'.png') if n=='bus1' else i.convert('RGB').save('a/'+n+'.jpg',quality=88))
S='/home/claude/med/s/'
for f in os.listdir(S):
    i=Image.open(S+f).convert('RGB'); 
    if 'paper' in f: j=Image.new('RGB',(i.width,i.height+26),'white'); j.paste(i,(0,22)); j.save('a/'+f)
    else: i.save('a/'+f[:-4]+'.jpg',quality=90)
for a,b in (('kot','kot'),('bill','rbill')): i=Image.open('/home/claude/cat/shots/%s.png'%a).convert('RGB'); j=Image.new('RGB',(i.width,i.height+26),'white'); j.paste(i,(0,22)); j.save('a/'+b+'.png')
shutil.copy('/home/claude/med/paper.png','a/mbill.png'); shutil.copy('/home/claude/med/expiry2.png','a/expiry.png'); shutil.copy('/home/claude/site/logo.png','a/logo.png')
for k in (3,4):
    Image.open('/home/claude/billops360-web/site-blocks/img/portable-%d.jpg'%k).convert('RGB').save('a/port%d.jpg'%k,quality=88)
