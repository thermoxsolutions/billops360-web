import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
q=sys.argv[1]=='q'; what=sys.argv[2]
kraft=bump(mat('kraft','#b98a55',.85),26,.35,6,.006); kd=mat('kd','#9c7142',.9); stick=mat('st','#fbf8f0',.6)
def bag():
    e=empty(); w,d,h=.30,.17,.36; v=[];f=[]; nx,ny=26,30
    # four sides with creases and a folded top
    ring=[]
    P=[(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]
    from mathutils import noise
    per=[]
    for a in range(4):
        x0,y0=P[a]; x1,y1=P[(a+1)%4]; n=22 if a%2==0 else 14
        for i in range(n): t=i/n; per.append((x0+(x1-x0)*t,y0+(y1-y0)*t,a,t))
    for j in range(ny+1):
        z=j/ny*h; k=j/ny
        for x,y,a,t in per:
            yy=y*(1-.28*k**3); xx=x*(1+.02*k)
            if a%2==1: xx*=1-.17*math.sin(t*math.pi)*k**1.4*1.0
            nn=noise.noise((x*9,y*9+3,z*7))*.010*(.4+k)+noise.noise((x*26,y*22,z*19))*.0035
            nx_=(0,-1) if a==0 else (1,0) if a==1 else (0,1) if a==2 else (-1,0)
            v.append((xx+nx_[0]*nn,yy+nx_[1]*nn,z))
    n=len(per)
    for j in range(ny):
        for i in range(n): f.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    f.append(tuple(range(n))[::-1]); o=mesh('bag',v,f); mod(o,'SOLIDIFY',thickness=.0012); mod(o,'SUBSURF',levels=0,render_levels=1); put(o,kraft,parent=e)
    for sy in (-1,1):
        y=sy*d/2*.72; pts=[(-.06,y,h-.05),(-.058,y,h+.02),(-.045,y+sy*.012,h+.085),(0,y+sy*.018,h+.10),(.045,y+sy*.012,h+.085),(.058,y,h+.02),(.06,y,h-.05)]; tube(pts,.0042,kd,e); box(.15,.002,.045,kraft,(0,y*1.005+sy*.002,h-.035),bev=0,parent=e)
    box(.17,.0012,.125,stick,(0,-d/2-.0065,.165),bev=0,parent=e)
    # food inside
    for i,(x,yy,c) in enumerate(((-.07,.01,'#e9e2d2'),(.07,.0,'#c9ccd1'))): box(.12,.10,.06,mat('f%d'%i,c,.3),(x,yy,h-.045),(.05,.1,.1),bev=.01,parent=e)
    return e
def lit():
    area((-2.2,-2.4,3),(0,0,.2),1.8,80,(1,.93,.82)); area((2.5,-1.5,2),(0,0,.2),1.5,26,(.85,.92,1)); area((0,1.5,2.6),(0,0,.1),1.6,34,(1,.85,.65))
if what=='bag':
    s=reset(420,560,150 if not q else 40,exposure=.55,world=(1,.95,.88),ws=.45,transparent=True); kraft=bump(mat('kraft','#b98a55',.85),26,.35,6,.006); kd=mat('kd','#9c7142',.9); stick=mat('st','#fbf8f0',.6); lit(); b=bag(); b.rotation_euler=(0,0,.10)
    g=mesh('g',[(-3,-3,0),(3,-3,0),(3,3,0),(-3,3,0)],[(0,1,2,3)]); g.is_shadow_catcher=True
    camera((0,-2.0,1.05),(0,0,.20),70); print(at((-.085,-.095,.225)),at((.085,-.095,.225)),at((.085,-.095,.105)),at((-.085,-.095,.105))); shoot('/home/claude/r3d/bag.png')
else:
    s=reset(1320 if not q else 660,900 if not q else 450,130 if not q else 30,exposure=.55,world=(1,.95,.88),ws=.4); lit()
    tile=mat('tile','#f1ece0',.18,0,Coat_Weight=.7); t=tile.node_tree; co=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(math.pi/2,0,0); br=t.nodes.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=.20; br.inputs['Row Height'].default_value=.10; br.inputs['Mortar Size'].default_value=.004; br.inputs['Color1'].default_value=(*rgb('#1f5a4a'),1); br.inputs['Color2'].default_value=(*rgb('#2a6c59'),1); br.inputs['Mortar'].default_value=(*rgb('#d8d2c2'),1); t.links.new(co.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],br.inputs['Vector']); t.links.new(br.outputs[0],bsdf(tile).inputs['Base Color'])
    o=mesh('wall',[(-3,.62,-.5),(3,.62,-.5),(3,.62,3),(-3,.62,3)],[(0,1,2,3)]); put(o,tile)
    steel=bump(mat('steel','#c9cccf',.26,1),(140),.03); iron=bump(mat('iron','#1a1a1c',.5,.8),80,.2); wd=wood('wd','#b9803f','#7a4a20',4,.35,'X',coat=.3); br_=mat('brass','#c8963e',.24,1)
    box(1.12,1.35,.06,steel,(-1.17,-.03,-.03),bev=.012); box(2.9,1.35,.06,wd,(.86,-.03,-.03),bev=.012)
    curry=bump(mat('cur','#b8420c',.18,0,Coat_Weight=.8),60,.5,4,.004); rice=bump(mat('rc','#e6b355',.6),220,1,3,.004); gr=mat('gn','#2c6e1f',.4); pn=mat('pn','#f3e2bf',.5)
    for x,y,liq,k in ((-1.40,.18,curry,1),(-.93,-.16,rice,0)):
        box(.40,.40,.05,iron,(x,y,.025),bev=.02); 
        for a in range(4): box(.36,.022,.03,iron,(x,y,.065),(0,0,a*math.pi/4),bev=.006)
        lathe([(.0,.085),(.09,.088),(.155,.13),(.185,.20),(.190,.202),(.182,.202),(.15,.135),(.088,.094),(0,.091)],steel if k else iron,(x,y,0),72); lathe([(0,.168),(.08,.170),(.166,.163)],liq,(x,y,0),48)
        for s_ in (-1,1): tube([(x+s_*.185,y-.03,.19),(x+s_*.235,y-.03,.20),(x+s_*.235,y+.03,.20),(x+s_*.185,y+.03,.19)],.008,steel if k else iron)
        for i in range(22):
            a=R.uniform(0,6.3); r=.14*math.sqrt(R.random()); box(.022,.022,.016,pn if (k and i%2) else gr,(x+r*math.cos(a),y+r*math.sin(a),.172),(R.uniform(-.4,.4),R.uniform(-.4,.4),a),bev=.004) if k or i%3==0 else box(.012,.004,.002,gr,(x+r*math.cos(a),y+r*math.sin(a),.172),(.3,0,a),bev=0)
        fl=mat('fl%d'%k,'#000000',1); bsdf(fl).inputs['Emission Color'].default_value=(.15,.35,1,1); bsdf(fl).inputs['Emission Strength'].default_value=7
        for i in range(16): a=i/16*6.283; lathe([(0,0),(.007,.008),(0,.03)],fl,(x+math.cos(a)*.085,y+math.sin(a)*.085,.055),8)
    tube([(-1.27,-.10,.26),(-1.55,.35,.42)],.008,steel)
    # ticket rail on the wall
    box(1.05,.035,.045,steel,(-1.17,.60,.92),bev=.008)
    # board and jars in the middle
    box(.92,.52,.03,wood('bd','#8a5a34','#54331b',5,.45,'X'),(-.02,-.10,.015),bev=.01)
    # insulated delivery box, open, on the right
    red=bump(mat('red','#b3221b',.7),240,.25); foil=bump(mat('foil','#d9dce0',.25,1),30,.6,4,.01); X=1.02; Y=-.02
    for a in ((.92,.03,.30,0,-.31),(.92,.03,.30,0,.31),(.03,.62,.30,-.46,0),(.03,.62,.30,.46,0)): box(a[0],a[1],a[2],red,(X+a[3],Y+a[4],.15),bev=.012); 
    for a in ((.86,.008,.28,0,-.285),(.86,.008,.28,0,.285),(.008,.57,.28,-.435,0),(.008,.57,.28,.435,0)): box(a[0],a[1],a[2],foil,(X+a[3],Y+a[4],.16),bev=0)
    box(.9,.6,.02,foil,(X,Y,.03),bev=0); box(.93,.03,.60,red,(X,Y+.36,.58),(-.18,0,0),bev=.012); box(.86,.006,.54,foil,(X,Y+.338,.58),(-.18,0,0),bev=0)
    box(.94,.006,.02,mat('ref','#f4f2e8',.3),(X,Y-.328,.24),bev=0)
    camera((-.10,-3.55,2.0),(-.10,.08,.27),38)
    print({k:at(v) for k,v in dict(rail0=(-1.45,.58,.90),rail1=(-1.0,.58,.90),b0=(-.26,-.1,.03),b1=(.22,-.1,.03),d0=(.80,-.02,.05),d1=(1.24,-.02,.05)).items()}); shoot('/home/claude/r3d/counter.png')
