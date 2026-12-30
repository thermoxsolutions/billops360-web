import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
q=len(sys.argv)>1 and sys.argv[1]=='q'
s=reset(1320 if not q else 660,1000 if not q else 500,110 if not q else 24,exposure=.85,world=(1,.86,.72),ws=.22)
oak=wood('oak','#b9803f','#7a4a20',6,.34,'X',coat=.35); dark=wood('walnut','#5a3420','#2a160c',7,.4,'X',coat=.25); darky=wood('walnuty','#5a3420','#2a160c',7,.4,'Y',coat=.25)
floor=wood('floor','#6d4a33','#3b2517',2.4,.42,'X',planks=(1.5,.16),coat=.1)
iron=bump(mat('iron','#17171a',.42,.9),300,.05); brass=mat('brass','#c8963e',.24,1); china=mat('china','#f6f3ec',.16,0,Coat_Weight=.6); leather=bump(mat('leather','#6e1f1c',.48),420,.35,3,.0015)
steel=mat('steel','#d2d3d6',.18,1); glass=mat('glass','#ffffff',.02,0,Transmission_Weight=1,IOR=1.45); paper=mat('paper','#fbf8f0',.75); cloth=bump(mat('napkin','#8e2320',.85),500,.4,2)
mesh('floor',[(-8,-8,0),(8,-8,0),(8,8,0),(-8,8,0)],[(0,1,2,3)]).data.materials.append(floor)
def chair():
    e=empty()
    seat=mesh('seat',[(x*.21*(1-.07*(y>0)),y*.205,z) for z in (0,.022) for x,y in ((-1,-1),(1,-1),(1,1),(-1,1))],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    mod(seat,'BEVEL',width=.045,segments=6,affect='EDGES',limit_method='ANGLE',angle_limit=1.4); put(seat,dark,(0,0,.44),parent=e)
    pad=box(.37,.36,.045,leather,(0,0,.476),bev=.021,seg=6,parent=e)
    for x in (-1,1):
        tube([(x*.17,-.165,.44),(x*.178,-.172,.25),(x*.19,-.19,0)],.0165,dark,e,taper=(1.15,1,.75))
        tube([(x*.19,.215,0),(x*.175,.175,.25),(x*.168,.17,.46),(x*.172,.195,.65),(x*.178,.25,.86)],.0165,dark,e,taper=(.75,1,1.15,1,.8))
        tube([(x*.18,-.175,.2),(x*.18,.185,.2)],.009,dark,e)
    tube([(-.18,-.02,.2),(.18,-.02,.2)],.009,dark,e)
    for z,b in ((.83,.052),(.70,.042),(.585,.036)):
        n=13; v=[];f=[]
        for i in range(n):
            t=i/(n-1)*2-1; y=.243-(.86-z)*.21+.03*(1-t*t)
            for dy,dz in ((-.008,-b/2),(.008,-b/2),(.008,b/2),(-.008,b/2)): v.append((t*.176,y+dy,z+dz))
        for i in range(n-1):
            for k in range(4): f.append((i*4+k,i*4+(k+1)%4,i*4+4+(k+1)%4,i*4+4+k))
        o=mesh('slat',v,f); mod(o,'BEVEL',width=.006,segments=3,limit_method='ANGLE',angle_limit=.9); put(o,dark,parent=e)
    return e
def table():
    e=empty()
    box(.82,.82,.034,oak,(0,0,.745),bev=.012,seg=5,parent=e)
    lathe([(0,0),(.235,0),(.24,.006),(.236,.014),(.06,.032),(.036,.05),(.032,.10),(.032,.66),(.045,.70),(.13,.722),(0,.722)],iron,parent=e)
    # condiments
    c=empty((.0,.0,.762),parent=e)
    lathe([(0,0),(.022,0),(.024,.004),(.024,.05),(.018,.056),(0,.056)],glass,(-.05,.02,0),40,c); lathe([(0,.0565),(.02,.0565),(.021,.062),(.019,.076),(.010,.084),(0,.086)],steel,(-.05,.02,0),40,c); lathe([(0,.003),(.021,.003),(.021,.036),(0,.036)],mat('salt','#f4f2ee',.9),(-.05,.02,0),32,c)
    lathe([(0,0),(.022,0),(.024,.004),(.024,.05),(.018,.056),(0,.056)],glass,(.0,.028,0),40,c); lathe([(0,.0565),(.02,.0565),(.021,.062),(.019,.076),(.010,.084),(0,.086)],steel,(.0,.028,0),40,c); lathe([(0,.003),(.021,.003),(.021,.032),(0,.032)],bump(mat('masala','#7a2c12',.95),900,1,2),(.0,.028,0),32,c)
    lathe([(0,0),(.034,0),(.037,.003),(.037,.075),(.034,.078),(.032,.075),(.032,.006),(0,.006)],brass,(.058,.02,0),48,c)
    for i in range(9): box(.026,.004,.085,paper,(.058+R.uniform(-.012,.012),.02+(i-4)*.0055,.055+R.uniform(0,.008)),(R.uniform(-.08,.08),R.uniform(-.12,.12),R.uniform(-.1,.1)),bev=.001,seg=1,parent=c)
    return e
def plate(e,x,y,r=.125): return lathe([(0,.004),(r*.55,.004),(r*.62,.0),(r*.66,.003),(r*.98,.019),(r,.0225),(r*.97,.0235),(r*.66,.0085),(r*.58,.0075),(0,.0075)],china,(x,y,.762),72,e)
curry=mat('curry','#b8420c',.18,0,Coat_Weight=.8,Subsurface_Weight=.25); curry=bump(curry,60,.5,4,.004); dal=bump(mat('dal','#d49a1e',.2,0,Coat_Weight=.7),80,.5,4,.003)
def nn():
    m=mat('naan','#e6c48b',.7); t=m.node_tree; c=t.nodes.new('ShaderNodeTexCoord'); n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=34; n.inputs['Detail'].default_value=5; t.links.new(c.outputs['Object'],n.inputs[0]); r=t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.36; r.color_ramp.elements[0].color=(*rgb('#6b3410'),1); r.color_ramp.elements[1].position=.52; r.color_ramp.elements[1].color=(*rgb('#ecd09b'),1); t.links.new(n.outputs[0],r.inputs[0]); t.links.new(r.outputs[0],bsdf(m).inputs['Base Color']); b=t.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value=.6; b.inputs['Distance'].default_value=.006; t.links.new(n.outputs[0],b.inputs['Height']); t.links.new(b.outputs[0],bsdf(m).inputs['Normal']); return m
naan=nn(); paneer=mat('paneer','#f3e2bf',.5,0,Subsurface_Weight=.3); chil=mat('green','#2c6e1f',.4); red=mat('tom','#b3200f',.3,0,Coat_Weight=.5); rice=[mat('r%d'%i,c,.55,0,Subsurface_Weight=.2) for i,c in enumerate(('#f0d9a0','#eab95a','#d98324','#f3e6c4'))]
def bowl(e,x,y,liq,bits):
    lathe([(0,0),(.032,0),(.036,.006),(.058,.030),(.066,.052),(.0675,.054),(.064,.054),(.056,.032),(.034,.010),(0,.009)],brass,(x,y,.762),64,e)
    lathe([(0,.0455),(.03,.0465),(.061,.044)],liq,(x,y,.762),48,e)
    for i in range(bits):
        a=R.uniform(0,6.3); r=R.uniform(.0,.044); box(.017,.017,.012,paneer,(x+r*math.cos(a),y+r*math.sin(a),.762+.047),(R.uniform(-.4,.4),R.uniform(-.4,.4),a),bev=.003,parent=e)
    for i in range(5):
        a=R.uniform(0,6.3); r=R.uniform(0,.05); box(.009,.004,.0014,chil,(x+r*math.cos(a),y+r*math.sin(a),.762+.054),(R.uniform(-.5,.5),0,a),bev=0,parent=e)
grain=[]
def biryani(e,x,y):
    plate(e,x,y,.125)
    lathe([(0,.036),(.03,.034),(.062,.02),(.08,.008)],rice[0],(x,y,.762),40,e)
    if not grain:
        for m in rice:
            g=lathe([(0,-.0052),(.0011,-.004),(.0014,0),(.0011,.004),(0,.0052)],m,(0,0,-5),8); grain.append(g)
    for i in range(900 if not q else 200):
        a=R.uniform(0,6.3); r=.083*math.sqrt(R.random()); z=.004+.034*(1-(r/.085)**2)
        o=R.choice(grain).copy(); bpy.context.collection.objects.link(o); o.parent=e; o.location=(x+r*math.cos(a),y+r*math.sin(a),.762+z+R.uniform(0,.004)); o.rotation_euler=(R.uniform(1.1,2),R.uniform(-.5,.5),R.uniform(0,6.3))
    for i in range(9):
        a=R.uniform(0,6.3); r=R.uniform(0,.06); box(.014,.005,.002,R.choice([chil,red]),(x+r*math.cos(a),y+r*math.sin(a),.762+.04-.004*(r/.03)),(R.uniform(-.5,.5),R.uniform(-.4,.4),a),bev=.0006,parent=e)
def tumbler(e,x,y,liq=None):
    lathe([(0,0),(.028,0),(.030,.003),(.035,.105),(.0338,.105),(.0285,.008),(0,.008)],glass,(x,y,.762),48,e)
    lathe([(0,.0085),(.0283,.0085),(.0331,.082),(0,.082)],liq or mat('water','#ffffff',.0,0,Transmission_Weight=1,IOR=1.33),(x,y,.762),40,e)
lassi=mat('lassi','#f7ecd6',.35,0,Subsurface_Weight=.3)
def cutlery(e,x,y,a):
    c=empty((x,y,.7635),(0,0,a),e); box(.004,.10,.0016,steel,(0,-.035,0),bev=.0008,parent=c); o=lathe([(0,.001),(.011,.003),(.0125,.0045),(.011,.004),(0,.002)],steel,(0,.028,0),28,c); o.scale=(1,1.6,1)
def folder(e):
    f=empty((.02,-.15,.765),(0,0,.12),e); box(.125,.215,.007,leather,(0,0,0),bev=.003,parent=f)
    b=mesh('bill',[(-.034,-.085,.0045),(.034,-.085,.0045),(.034,.075,.0045),(-.034,.075,.0045),(.034,.112,.012),(-.034,.112,.012)],[(0,1,2,3),(3,2,4,5)],[(0,0),(1,0),(1,.81),(0,.81),(0,.81),(1,.81),(1,1),(0,1)]); put(b,img('billm','/home/claude/r3d/bill.png',.6),parent=f)
    pen=tube([(.048,-.08,.009),(.048,.055,.009)],.0035,mat('pen','#101012',.2,.3),f)
    lathe([(0,0),(.02,.0),(.022,.002),(.0225,.006),(0,.006)],brass,(-.13,.02,.762),40,e)
from PIL import Image, ImageDraw, ImageFont
im=Image.new('RGB',(400,1160),'#fdfbf5'); d=ImageDraw.Draw(im); F=lambda z,b='Bold':ImageFont.truetype(f'/usr/share/fonts/truetype/google-fonts/Poppins-{b}.ttf',z)
d.text((200,60),'BILL',font=F(62),fill='#222',anchor='mm'); y=140
for a,b in (('Paneer tikka','220'),('Butter naan','80'),('Veg biryani','160'),('Sweet lassi','120'),('Dal fry','160')): d.text((22,y),a,font=F(34,'Regular') if os.path.exists('/usr/share/fonts/truetype/google-fonts/Poppins-Regular.ttf') else F(34),fill='#333'); d.text((378,y),b,font=F(34),fill='#333',anchor='ra'); y+=66
d.line((20,y+10,380,y+10),fill='#333',width=4); d.text((22,y+30),'Total',font=F(48),fill='#111'); d.text((378,y+30),'740',font=F(48),fill='#111',anchor='ra'); im.save('bill.png')
T=table(); C=chair(); tabs=[]; food=[]; bill=[]
X=(-1.62,0,1.62); Y=(.92,-.92)
for j,y in enumerate(Y):
    for i,x in enumerate(X):
        e=empty((x,y,0),(0,0,R.uniform(-.03,.03))); t=copy_tree(T,e,(0,0,0)); tabs.append(e)
        for a,dd in ((0,.56),(math.pi,.56),):
            copy_tree(C,e,(math.sin(a)*-dd+0,(-math.cos(a))*dd*-1 if False else (dd if a==0 else -dd),0),(0,0,(0 if a==0 else math.pi)+R.uniform(-.13,.13)))
        for sx in (-1,1): copy_tree(C,e,(sx*.56,R.uniform(-.03,.03),0),(0,0,(-math.pi/2 if sx>0 else math.pi/2)+R.uniform(-.13,.13)))
        f=empty((x,y,0),e.rotation_euler); food.append(f); biryani(f,0,-.235); plate(f,-.235,.03,.11); 
        n=lathe([(0,.010),(.07,.011),(.088,.007),(.092,.002),(0,0)],naan,(-.235,.03,.772),48,f); n.scale=(1.0,.78,1); n2=lathe([(0,.010),(.07,.011),(.088,.007),(.092,.002),(0,0)],naan,(-.222,.05,.781),48,f,rot=(.05,.03,.8)); n2.scale=(.95,.74,1)
        bowl(f,.2,-.05,curry,9); bowl(f,.17,.14,dal,0); tumbler(f,-.17,-.24,lassi); tumbler(f,.3,.2); tumbler(f,-.2,.26,lassi); cutlery(f,.155,-.25,.1)
        box(.09,.09,.006,cloth,(.27,-.27,.765),(0,0,.2),bev=.002,parent=f)
        b=empty((x,y,0),e.rotation_euler); bill.append(b); folder(b)
show([T,C],False)
area((-3.6,3.2,4.2),(0,0,.6),2.6,190,(1,.9,.76)); area((3.8,-2.2,3.6),(0,0,.6),2.2,70,(1,.8,.62)); area((0,0,5),(0,0,0),5,70,(1,.93,.85))
for x in X:
    for y in Y:
        d=bpy.data.lights.new('sp','SPOT'); d.energy=34; d.color=(1,.80,.55); d.spot_size=1.25; d.spot_blend=.9; d.shadow_soft_size=.09; o=bpy.data.objects.new('sp',d); bpy.context.collection.objects.link(o); o.location=(x,y,2.5)
camera((0,-4.6,5.25),(0,-.16,.42),42.5)
pos=[at((x,y,.76)) for y in Y for x in X]; json.dump(pos,open('rest.json','w')); print(pos)
only=sys.argv[2] if len(sys.argv)>2 else '012'
for n,(a,b) in enumerate(((0,0),(1,0),(0,1))):
    if str(n) in only: show(food,a); show(bill,b); shoot(f'/home/claude/r3d/rest{n}.png')
