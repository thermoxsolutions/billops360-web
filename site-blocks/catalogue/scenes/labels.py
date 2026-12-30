from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, random
G='/usr/share/fonts/truetype/google-fonts/'
import glob
def F(n,z):
    if n=='DMSerifDisplay-Regular': n='ArchivoBlack-Regular'; z=int(z*.8)
    if n=='Inconsolata*': n='AnonymousPro-Bold'
    c=glob.glob(G+n+'.ttf')+glob.glob(G+'ofl/*/'+n+'.ttf'); return ImageFont.truetype(c[0],z)
def ean(code):
    s=sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(code)); code+=str((10-s%10)%10)
    A=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011']
    Gc=[''.join('1' if c=='0' else '0' for c in a)[::-1] for a in A]; Rr=[''.join('1' if c=='0' else '0' for c in a) for a in A]
    par=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][int(code[0])]
    b='101'+''.join((A if p=='L' else Gc)[int(d)] for p,d in zip(par,code[1:7]))+'01010'+''.join(Rr[int(d)] for d in code[7:])+'101'
    return code,b
def bar(d,x,y,m,h,code):
    c,b=ean(code); q=9*m; w=len(b)*m
    d.rectangle((x-q-2*m,y-3*m,x+w+q,y+h+11*m),fill='white')
    for i,v in enumerate(b):
        if v=='1': d.rectangle((x+i*m,y,x+(i+1)*m-1,y+h+(5*m if i<3 or i>91 or 44<i<50 else 0)),fill='#0b0b0b')
    f=F('Inconsolata*',int(11*m)); 
    d.text((x-8*m,y+h+1*m),c[0],font=f,fill='#111'); 
    for i,ch in enumerate(c[1:7]): d.text((x+(6.5+7*i)*m,y+h+1*m),ch,font=f,fill='#111',anchor='ma')
    for i,ch in enumerate(c[7:]): d.text((x+(53.5+7*i)*m,y+h+1*m),ch,font=f,fill='#111',anchor='ma')
    return (x-q,y,x+w+q,y+h)
def grad(w,h,a,b):
    im=Image.new('RGB',(1,h)); 
    ca=[int(a[i:i+2],16) for i in (1,3,5)]; cb=[int(b[i:i+2],16) for i in (1,3,5)]
    for y in range(h): im.putpixel((0,y),tuple(int(p+(q-p)*y/h) for p,q in zip(ca,cb)))
    return im.resize((w,h))
def wheat(d,cx,cy,s,ang,col):
    for i in range(9):
        t=i/9; x=cx+math.sin(ang)*s*t; y=cy-math.cos(ang)*s*t
        for sd in (-1,1):
            a=ang+sd*.6; l=s*.17; pts=[]
            for k in range(13):
                u=k/12; r=math.sin(u*math.pi)*l*.28; 
                pts.append((x+math.sin(a)*l*u+math.cos(a)*r,y-math.cos(a)*l*u+math.sin(a)*r))
            for k in range(12,-1,-1):
                u=k/12; r=-math.sin(u*math.pi)*l*.28; pts.append((x+math.sin(a)*l*u+math.cos(a)*r,y-math.cos(a)*l*u+math.sin(a)*r))
            d.polygon(pts,fill=col)
    d.line((cx-math.sin(ang)*s*.5,cy+math.cos(ang)*s*.5,cx+math.sin(ang)*s,cy-math.cos(ang)*s),fill=col,width=max(2,int(s*.018)))
def atta():
    w,h=900,1300; im=grad(w,h,'#f4c24a','#e79a1c'); d=ImageDraw.Draw(im)
    for i in range(11): wheat(d,60+i*78,h-60+(i%2)*30,330+(i*37%90),(-5+i)*.075,'#c97a10')
    d.ellipse((90,210,w-90,870),fill='#7c1f12'); d.ellipse((112,232,w-112,848),outline='#f7d98a',width=6)
    d.text((w/2,330),'KHET',font=F('Poppins-Bold',84),fill='#f7d98a',anchor='mm'); d.text((w/2,500),'Atta',font=F('DMSerifDisplay-Regular',270),fill='white',anchor='mm'); d.text((w/2,665),'Whole wheat flour',font=F('Poppins-Bold',48),fill='#f7d98a',anchor='mm'); d.text((w/2,745),'chakki ground',font=F('Poppins-Medium',38),fill='white',anchor='mm')
    d.rounded_rectangle((60,60,300,170),50,fill='white'); d.text((180,115),'5 kg',font=F('Poppins-Bold',66),fill='#7c1f12',anchor='mm')
    bar(d,520,1080,3,110,'890100100123'); im.save('l_atta.png')
def rice():
    w,h=900,1350; im=grad(w,h,'#0f2f63','#174a8f'); d=ImageDraw.Draw(im); r=random.Random(2)
    d.polygon([(0,800),(w,640),(w,1040),(0,1190)],fill='#f7f2e6')
    for i in range(900):
        x=r.uniform(0,w); t=x/w; y=r.uniform(810-160*t,1180-150*t); a=r.uniform(0,3.14); l=17; d.line((x-math.cos(a)*l,y-math.sin(a)*l,x+math.cos(a)*l,y+math.sin(a)*l),fill=r.choice(['#ffffff','#e8dec5','#d8cba9','#fffaf0']),width=8)
    d.text((w/2,170),'HIMGIRI',font=F('Poppins-Bold',82),fill='#e9c46a',anchor='mm'); d.text((w/2,350),'Basmati',font=F('DMSerifDisplay-Regular',220),fill='white',anchor='mm'); d.text((w/2,515),'long grain rice',font=F('Poppins-Medium',54),fill='white',anchor='mm'); d.line((180,585,w-180,585),fill='#e9c46a',width=5)
    d.rounded_rectangle((60,1210,280,1310),46,fill='#e9c46a'); d.text((170,1260),'5 kg',font=F('Poppins-Bold',60),fill='#0f2f63',anchor='mm')
    bar(d,530,1195,3,96,'890100200456'); im.save('l_rice.png')
def tea():
    w,h=700,1000; im=grad(w,h,'#155c39','#0c3d26'); d=ImageDraw.Draw(im); r=random.Random(4)
    for i in range(16):
        a=i/16*6.283; cx,cy=w/2+math.cos(a)*250,420+math.sin(a)*250; pts=[]
        for k in range(21):
            u=k/20; pts.append((cx+math.cos(a)*(u-.5)*130-math.sin(a)*math.sin(u*3.14)*30,cy+math.sin(a)*(u-.5)*130+math.cos(a)*math.sin(u*3.14)*30))
        for k in range(20,-1,-1):
            u=k/20; pts.append((cx+math.cos(a)*(u-.5)*130+math.sin(a)*math.sin(u*3.14)*30,cy+math.sin(a)*(u-.5)*130-math.cos(a)*math.sin(u*3.14)*30))
        d.polygon(pts,fill='#3f9457' if i%2 else '#2c7a46')
    d.ellipse((130,200,w-130,640),fill='#f3ead2'); d.text((w/2,335),'UDAY',font=F('Poppins-Bold',62),fill='#0c3d26',anchor='mm'); d.text((w/2,460),'Chai',font=F('DMSerifDisplay-Regular',180),fill='#b3261e',anchor='mm'); d.text((w/2,570),'strong leaf tea',font=F('Poppins-Medium',36),fill='#0c3d26',anchor='mm')
    d.text((60,60),'250 g',font=F('Poppins-Bold',56),fill='#f3ead2'); bar(d,330,790,3,96,'890100300789'); im.save('l_tea.png')
def soap():
    w,h=1100,700; im=grad(w,h,'#f7c6d9','#e47aa6'); d=ImageDraw.Draw(im)
    for cx,cy,s in ((900,200,230),(1000,560,120)):
        for k in range(7):
            a=k/7*6.283; d.ellipse((cx+math.cos(a)*s*.42-s*.36,cy+math.sin(a)*s*.42-s*.36,cx+math.cos(a)*s*.42+s*.36,cy+math.sin(a)*s*.42+s*.36),fill='#fbe3ec' if k%2 else '#f9d3e1')
        d.ellipse((cx-s*.2,cy-s*.2,cx+s*.2,cy+s*.2),fill='#f2b84b')
    d.text((70,60),'GULAB',font=F('Poppins-Bold',64),fill='#8d1648'); d.text((64,110),'Soap',font=F('DMSerifDisplay-Regular',250),fill='#8d1648'); d.text((75,420),'rose and milk',font=F('Poppins-Medium',50),fill='#8d1648'); d.text((75,520),'4 bars',font=F('Poppins-Bold',56),fill='#8d1648')
    bar(d,700,500,3,110,'890100400012'); im.save('l_soap.png')
def oil():
    w,h=1400,620; im=grad(w,h,'#fff3c4','#ffd43b'); d=ImageDraw.Draw(im)
    for off in (0,700):
        cx=off+350
        for k in range(18):
            a=k/18*6.283; d.polygon([(cx+math.cos(a-.13)*105,205+math.sin(a-.13)*105),(cx+math.cos(a)*185,205+math.sin(a)*185),(cx+math.cos(a+.13)*105,205+math.sin(a+.13)*105)],fill='#f08c00')
        d.ellipse((cx-110,95,cx+110,315),fill='#5b2c06'); d.text((cx,205),'KIRAN',font=F('Poppins-Bold',52),fill='#ffd43b',anchor='mm')
    d.rectangle((0,370,w,620),fill='#c22a1b'); 
    d.text((350,455),'Sunflower oil',font=F('Poppins-Bold',76),fill='white',anchor='mm'); d.text((350,545),'1 litre',font=F('Poppins-Bold',62),fill='#ffd43b',anchor='mm')
    bar(d,790,410,3,120,'890100500345'); im.save('l_oil.png')
def bisc():
    w,h=1100,640; im=grad(w,h,'#8e1b1b','#5f0f12'); d=ImageDraw.Draw(im)
    d.polygon([(0,0),(650,0),(470,h),(0,h)],fill='#f2b632')
    for cx,cy,s in ((905,235,150),(765,430,135)):
        d.ellipse((cx-s+8,cy-s+14,cx+s+8,cy+s+14),fill='#3d0709'); d.ellipse((cx-s,cy-s,cx+s,cy+s),fill='#d99a4a'); d.ellipse((cx-s+14,cy-s+14,cx+s-14,cy+s-14),fill='#e8b266')
        for i in range(-2,3):
            for k in range(-2,3):
                if i*i+k*k<7: d.ellipse((cx+i*48-7,cy+k*48-7,cx+i*48+7,cy+k*48+7),fill='#a9682a')
    d.text((50,60),'MITHAAS',font=F('Poppins-Bold',58),fill='#7a1212'); d.text((42,110),'Glucose',font=F('DMSerifDisplay-Regular',150),fill='#7a1212'); d.text((50,290),'biscuits',font=F('Poppins-Bold',62),fill='#7a1212'); d.text((50,380),'200 g',font=F('Poppins-Bold',48),fill='#7a1212')
    bar(d,86,480,2.0 and 2,78,'890100600678'); im.save('l_bisc.png')
for f in (atta,rice,tea,soap,oil,bisc): f()
W=Image.new('RGB',(1900,900),'#888'); x=0
for n in ('atta','rice','tea'): i=Image.open(f'l_{n}.png'); i.thumbnail((400,560)); W.paste(i,(x,0)); x+=420
x=0
for n in ('soap','oil','bisc'): i=Image.open(f'l_{n}.png'); i.thumbnail((600,320)); W.paste(i,(x,580)); x+=620
W.save('labels.png')
