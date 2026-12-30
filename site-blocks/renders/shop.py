import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
from mathutils import noise
q=len(sys.argv)>1 and sys.argv[1]=='q'
s=reset(1320 if not q else 660,1000 if not q else 500,130 if not q else 28,exposure=1.05,world=(1,.95,.88),ws=.4)
pine=wood('pine','#c99a5e','#8f5f30',3.2,.45,'X',coat=.15); pinev=wood('pinev','#b5854a','#7d5128',3.2,.5,'X'); wall=bump(mat('wall','#d8cdb9',.9),40,.25,5,.004)
clear=mat('pet','#ffffff',.05,0,Transmission_Weight=1,IOR=1.4); oil=mat('oil','#f3b81a',.02,0,Transmission_Weight=.92,IOR=1.47); cap=mat('cap','#c22a1b',.35); white=mat('white','#f3f0ea',.5)
def film(n,rough=.24,coat=.5):
    m=img('m_'+n,f'/home/claude/r3d/l_{n}.png',rough,Coat_Weight=coat,Coat_Roughness=.18); return bump(m,38,.16,4,.006)
M={n:film(n,*((.24,.5) if n in('atta','rice','bisc') else (.42,.15))) for n in ('atta','rice','bisc','tea','soap')}
side={'atta':mat('sa','#e9a122',.3),'rice':mat('sr','#133b77',.3),'bisc':mat('sb','#6d1214',.25),'tea':mat('st','#0e4329',.42),'soap':mat('ss','#e88bb1',.42)}
def pillow(n,w,h,d,seed,flat=.16,horiz=False,nx=56,ny=76):
    v=[];f=[];uv=[]
    for sg in (1,-1):
        for j in range(ny+1):
            for i in range(nx+1):
                x=i/nx*2-1; y=j/ny*2-1
                ex=(1-abs(x)**(2.6 if not horiz else 9))**.55 if abs(x)<1 else 0; ey=(1-abs(y)**(9 if not horiz else 2.4))**.5 if abs(y)<1 else 0
                t=ex*ey
                wr=noise.noise((x*3.1+seed,y*2.3,sg*2.0))*.10+noise.noise((x*9+seed,y*7,sg*5.0))*.035
                edge=(abs(y)**5 if not horiz else abs(x)**5)
                wr+=edge*.10*math.sin((x if not horiz else y)*26+seed)*t**.4
                z=d/2*t*(1+wr*1.3); pin=1-.045*(1-abs(x)**2)*abs(y)**3 if not horiz else 1
                v.append((x*w/2*(1-.05*(1-t))*pin,-sg*z,(y+1)/2*h)); uv.append((i/nx if sg>0 else 1-i/nx,j/ny))
    N=(nx+1)*(ny+1); L=[]
    for k in (0,1):
        for j in range(ny):
            for i in range(nx):
                a=k*N+j*(nx+1)+i; q4=(a,a+1,a+nx+2,a+nx+1); q4=q4 if k==0 else q4[::-1]; f.append(q4); L+= [uv[c] for c in q4]
    o=mesh(n,v,f,L); mod(o,'WELD',merge_threshold=.0004); mod(o,'SUBSURF',levels=0,render_levels=1); put(o,M[n]); return o
def carton(n,w,h,d):
    e=empty(); box(w,d,h,side[n],(0,0,h/2),bev=.0022,parent=e)
    g=mesh('lab',[(-w/2+.001,-d/2-.0006,.001),(w/2-.001,-d/2-.0006,.001),(w/2-.001,-d/2-.0006,h-.001),(-w/2+.001,-d/2-.0006,h-.001)],[(0,1,2,3)],[(0,0),(1,0),(1,1),(0,1)]); put(g,M[n],parent=e); return e
def bottle():
    e=empty(); p=[(0,.004),(.030,.0),(.038,.004),(.0405,.012),(.0405,.055),(.0385,.062),(.0385,.150),(.0405,.157),(.0405,.185),(.034,.212),(.020,.235),(.0135,.248),(.0135,.262)]
    k=1.12; p=[(a*k,b*k) for a,b in p]
    lathe(p,clear,seg=72,parent=e); lathe([(0,.006)]+[(a-.0022,b+.0005) for a,b in p[2:11]]+[(0,.222*k)],oil,seg=72,parent=e)
    lathe([(0,.0),(.0165,0),(.017,.001),(.017,.024),(.0155,.0265),(0,.0265)],cap,(0,0,.258*k),64,e)
    for i in range(30):
        a=i/30*6.283; box(.0012,.0012,.021,cap,(math.cos(a)*.0171,math.sin(a)*.0171,.258*k+.0125),(0,0,a),bev=0,parent=e)
    r=.0392*k; n=72; v=[];f=[];L=[]
    for i in range(n+1):
        a=-math.pi/2-1.15+ i/n*2*math.pi
        for z in (.064*k,.148*k): v.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(n): f.append((i*2,i*2+2,i*2+3,i*2+1)); L+=[(i/n,0),((i+1)/n,0),((i+1)/n,1),(i/n,1)]
    o=mesh('ol',v,f,L); put(o,img('m_oil','/home/claude/r3d/l_oil.png',.35,Coat_Weight=.3),parent=e); return e
def tree(o,loc,rot=0,sc=1):
    n=copy_tree(o,None,loc,(0,0,rot)); n.scale=(sc,)*3; n.parent=None; return n
P={'atta':pillow('atta',.285,.405,.125,1.3),'rice':pillow('rice',.285,.42,.125,5.1),'bisc':pillow('bisc',.225,.13,.055,9,horiz=True,nx=80,ny=44),'tea':carton('tea',.135,.193,.075),'soap':carton('soap',.215,.137,.07),'oil':bottle()}
P2={'atta':pillow('atta',.285,.40,.125,33.3),'rice':pillow('rice',.285,.415,.125,71.1),'bisc':pillow('bisc',.225,.13,.055,44,horiz=True,nx=80,ny=44)}
Z1,Z0=.60,0
for z in (Z0,Z1,1.02): box(2.6,.44,.030,pine,(0,.10,z-.015),bev=.003)
for x in (-.70,.70): box(.028,.425,2.4,pinev,(x,.10,.4),bev=.003)
box(3,.02,3,wall,(0,.335,.5),bev=0)
hero={'atta':(-.44,-.035,Z0),'oil':(-.045,-.045,Z0),'rice':(.42,-.035,Z0),'tea':(-.49,-.05,Z1),'soap':(-.10,-.05,Z1),'bisc':(.41,-.055,Z1)}
for n,l in hero.items(): tree(P[n],l,R.uniform(-.04,.04))
# the stock behind and beside
tree(P2['atta'],(-.415,.13,Z0),.05); tree(P2['rice'],(.44,.13,Z0),-.06)
for i,(x,y) in enumerate(((-.155,.0),(.065,.01),(-.10,.12),(.01,.13),(.12,.11),(-.19,.12),(.155,.0),(.20,.12),(-.24,.03),(-.02,.2),(.09,.2))): tree(P['oil'],(x,y,Z0),R.uniform(-.5,.5))
for x,y,z in ((-.33,.02,0),(-.33,.02,.194),(-.49,.09,0),(-.335,.12,0),(-.49,.09,.194),(-.62,.06,0),(-.62,.06,.194)): tree(P['tea'],(x,y,Z1+z),R.uniform(-.05,.05))
for x,y,z in ((-.10,.05,0),(-.10,.03,.138),(.145,.03,0),(.145,.04,.138)): tree(P['soap'],(x,y,Z1+z),R.uniform(-.05,.05))
for x,y,z in ((.41,.03,0),(.405,.0,.127),(.42,.03,.254),(.62,.02,0),(.62,.03,.127)): tree(P2['bisc'],(x,y,Z1+z),R.uniform(-.05,.05))
for o in list(P.values())+list(P2.values()): o.location=(0,0,-30)
area((-1.6,-2.6,2.3),(0,0,.5),1.7,62,(1,.95,.88)); area((1.9,-2.2,1.2),(0,0,.4),1.4,22,(.9,.95,1)); area((0,-1.0,2.6),(0,0,.7),1.2,20,(1,.93,.82))
camera((.0,-2.72,.66),(0,0,.468),62,dof=2.7,fstop=7)
def zone(n,x,z,w,h,y):
    a=at((x-w/2,y,z+h)); b=at((x+w/2,y,z)); return [a[0],a[1],round(b[0]-a[0],2),round(b[1]-a[1],2)]
SZ={'atta':(.285,.405,.10,(520,1080,900,1300)),'rice':(.285,.42,.10,(530,1195,900,1350)),'bisc':(.225,.13,.08,(86,480,1100,640)),'tea':(.135,.193,.09,(330,790,700,1000)),'soap':(.215,.137,.085,(700,500,1100,700))}
out={}
for n,(x,y,z) in hero.items():
    if n=='oil': out[n]={'z':zone(n,x,z,.094,.32,y-.045),'b':None}; continue
    w,h,dy,(bx,by,iw,ih)=SZ[n]; m=3 if n!='bisc' else 2; bw=95*m; bh=110
    out[n]={'z':zone(n,x,z,w,h,y-dy/2),'b':zone(n,x-w/2+(bx+bw/2)/iw*w,z+h*(1-(by+bh)/ih),bw/iw*w,bh/ih*h,y-dy/2)}
json.dump(out,open('shop.json','w')); print(out)
shoot('/home/claude/r3d/shop.png')
