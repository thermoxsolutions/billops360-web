"""A laptop and a phone on the counter of each kind of shop, as one tall page.
python3 desk.py retail [q]. Writes desk-KIND.png and the corners of both screens."""
import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
from mathutils import noise
what=sys.argv[1]; q=len(sys.argv)>2
# the same places seen from higher up with an empty counter, for the machines to stand on
PLATE={'p101':'restaurant','p102':'retail','p103':'parking','pscan':'retail','pdraw':'retail','p401':'restaurant'}; ISP=what in PLATE; kind=PLATE.get(what,what)
A='/home/claude/kat/a/'
C=dict(retail=('#2c5fd8','#c79558','#8b5c2e','#173a94','r-till.jpg','r-ph.jpg'),restaurant=('#7d1f26','#6b4028','#2e180d','#5a141b','d-floor.jpg','d-ph2.jpg'),bus=('#0f7f92','#d3cbbb','#b9ae9a','#07444f','b-col.jpg','b-ph3.jpg'),parking=('#5b3fd6','#b4b2ae','#8f8d8a','#26166f','p-now.jpg','p-ph.jpg'))[kind]
W,H=(1160,1641) if not ISP else (930,1005)
s=reset(W if not q else W//3,H if not q else H//3,(40 if ISP else 60) if not q else 24,exposure={'retail':.15,'restaurant':.25,'bus':.10,'parking':.10}[kind],world={'retail':(1,.98,.95),'restaurant':(1,.84,.68),'bus':(.62,.78,1),'parking':(.62,.78,1)}[kind],ws={'retail':.55,'restaurant':.42,'bus':1.0,'parking':1.0}[kind])
s.cycles.adaptive_threshold=.015
wall=bump(mat('wall',C[0],.82),34,.10,5,.003)
if kind=='retail': top=wood('top',C[1],C[2],5,.36,'X',coat=.3)
elif kind=='restaurant': top=wood('top',C[1],C[2],5,.34,'X',coat=.45)
else: top=bump(mat('top',C[1],.42,0,Coat_Weight=.25),9,.05,8,.002)
front=mat('front',C[3],.55)
if ISP and what=='p102': top=wood('top2','#d9b27c','#a87b45',5,.36,'X',coat=.3)
if ISP and what=='pdraw': top=bump(mat('top3','#e9e4da',.38,0,Coat_Weight=.3),9,.05,8,.002)
YF,YB=(-.27,.30) if not ISP else (-.60,.42)
box(4,YB-YF,.034,top,(0,(YB+YF)/2,-.017),bev=.006,seg=5); box(4,.02,1.6,front,(0,YF+.030,-.83),bev=0)
KEEP=set(bpy.context.scene.objects)
alu=bump(mat('alu','#b9bcc2',.34,1),700,.03); blk=mat('blk','#07080a',.25,0,Coat_Weight=.4); keym=mat('key','#141518',.62); rub=mat('rub','#15161a',.8)
def scr(n,path,st):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=bsdf(m); t=m.node_tree; i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(path); b.inputs['Base Color'].default_value=(.004,.004,.005,1); b.inputs['Roughness'].default_value=.12; t.links.new(i.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=st; return m
def rbox(w,d,h,r,m,loc,parent,bev=.0015):
    n=10; pts=[]
    for cx,cy,a0 in ((w/2-r,d/2-r,0),(-w/2+r,d/2-r,90),(-w/2+r,-d/2+r,180),(w/2-r,-d/2+r,270)):
        for k in range(n+1): a=math.radians(a0+90*k/n); pts.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    N=len(pts); v=[(x,y,-h/2) for x,y in pts]+[(x,y,h/2) for x,y in pts]; f=[tuple(range(N))[::-1],tuple(range(N,2*N))]+[(i,(i+1)%N,N+(i+1)%N,N+i) for i in range(N)]
    o=mesh('rb',v,f); mod(o,'BEVEL',width=bev,segments=3,limit_method='ANGLE',angle_limit=.9); put(o,m,loc,None,True,parent); mod(o,'WEIGHTED_NORMAL',keep_sharp=True); return o
def corners(o,w,h,z):
    bpy.context.view_layer.update(); return [at(o.matrix_world@Vector(p)) for p in ((-w/2,h/2,z),(w/2,h/2,z),(w/2,-h/2,z),(-w/2,-h/2,z))]
def screen(parent,w,h,z,m):
    o=mesh('scr',[(-w/2,-h/2,z),(w/2,-h/2,z),(w/2,h/2,z),(-w/2,h/2,z)],[(0,1,2,3)],[(0,0),(1,0),(1,1),(0,1)]); put(o,m,parent=parent); return o
if not ISP:
  pass
# laptop: 1366 by 830 on the glass
LW,LD=.350,.236; lp=empty((-.055,.035,0),(0,0,.10)); rbox(LW,LD,.013,.012,alu,(0,0,.0085),lp,.003)
for x in (-1,1):
    for y in (-1,1): lathe([(0,0),(.007,0),(.007,.002),(0,.002)],rub,(x*(LW/2-.03),y*(LD/2-.025),0),20,lp)
rbox(LW-.044,.110,.0012,.004,mat('well','#8f929a',.4,1),(0,.040,.0150),lp,.0004)
kw=(LW-.052)/14
for r in range(6):
    x=-(LW-.052)/2; row=[1]*14 if r<5 else [1,1,1,1.2,5.6,1.2,1,1,1]; row=row if r<5 else [k*14/sum(row) for k in row]
    for k in row:
        w=kw*k; box(w-.0026,.0148 if r else .009,.0022,keym,(x+w/2,.088-r*.0176+(0 if r else .002),.0164),bev=.0009,seg=2,parent=lp); x+=w
rbox(.115,.068,.0006,.005,mat('pad','#a6a9b0',.28,1),(0,-.068,.0152),lp,.0002)
SH=.2126; SW=.350-.012; hin=empty((0,LD/2-.004,.0165),(math.radians(90+17),0,0),lp)   # the lid leans back 17 degrees
hin.rotation_euler=(math.radians(90-17),0,0); LH=SH+.021
lid=empty((0,LH/2,0),parent=hin); rbox(LW,LH,.0055,.011,alu,(0,0,-.0032),lid,.0018); rbox(LW-.003,LH-.003,.0012,.010,blk,(0,0,.0000),lid,.0004)
SW=.336; SH=SW*830/1366; screen(lid,SW,SH,.0009,scr('s1',A+C[4],1.0)); 
tube([(-LW/2+.03,LD/2-.004,.0165),(LW/2-.03,LD/2-.004,.0165)],.0045,mat('hinge','#6d7078',.35,1),lp)
# phone on a small stand
PW,PH=.0735,.1535; ps=empty((.190,-.120,0),(0,0,-.16)); wd=wood('st','#a9743f','#6b421f',9,.45,'X',coat=.1) if kind!='restaurant' else wood('st','#c08a50','#7d5128',9,.45,'X',coat=.1)
box(.086,.062,.013,wd,(0,.010,.0065),bev=.003,parent=ps); g=empty((0,-.004,.0125),(math.radians(90-19),0,0),ps); box(.070,.075,.007,wd,(0,.034,-.0105),bev=.002,parent=g)
ph=empty((0,PH/2+.001,0),parent=g); rbox(PW,PH,.0078,.0105,mat('ph','#1b1c20',.3,.8),(0,0,-.0030),ph,.0022); rbox(PW-.002,PH-.002,.0010,.0098,blk,(0,0,.0010),ph,.0004)
QW=PW-.0052; QH=QW*800/390; QH=min(QH,PH-.0052); screen(ph,QW,QH,.0017,scr('s2',A+C[5],1.0))
papr=lambda n,p: img(n,p,.62)
def slip(tex,w,L,loc,rot,curl=1):
    from PIL import Image as I
    im=I.open(tex); n=60; v=[];f=[];uv=[]; x=y=0; th=0; ds=L/n; P=[]
    for i in range(n+1):
        P.append((y,x+.0007+.0009*math.sin(i*.5)*(i/n))); u=(i/n); k=(max(0,u-.62)/.38)**1.4*58*curl; th+=k*ds; y+=math.cos(th)*ds; x+=math.sin(th)*ds
    for i,(yy,zz) in enumerate(P): v+=[(-w/2,yy,zz),(w/2,yy,zz)]
    for i in range(n): f.append((i*2,i*2+1,i*2+3,i*2+2)); uv+=[(0,i/n),(1,i/n),(1,(i+1)/n),(0,(i+1)/n)]
    o=mesh('slip',v,f,uv); put(o,papr('sl'+tex[-9:],tex),loc,(0,0,rot)); return o
# ---- what stands on this counter
if kind=='retail':
    src=open('shop.py').read(); a=src.index("pine=wood"); b=src.index("P2={"); keep=[l for l in src[a:b].split('\n')]; exec('\n'.join(keep))
    for o in P.values(): o.location=(0,0,-30)
    k=.72
    for n,x,y,r in (('atta',-.375,.225,.12),('oil',-.292,.060,.3),('oil',-.362,.075,1.0),('tea',.235,.215,-.08),('soap',.345,.20,-.2),('rice',.40,.25,-.1),('bisc',.312,.105,-.28)): tree(P[n],(x,y,0),r,k if n in('atta','rice') else .62)
    tree(P['soap'],(.345,.205,.137*.62),-.1,.62)
    slip(A+'sbill.png',.072,.106,(-.250,-.215,.0003),.35,.0)
elif kind=='restaurant':
    src=open('rest.py').read(); a=src.index("china=mat"); a=src.rindex('\n',0,a)+1; b=src.index("from PIL import Image, ImageDraw"); body=src[a:b]; body='\n'.join(l for l in body.replace('.762','.0').split('\n') if not l.startswith("mesh('floor'") and not l.startswith('floor=')); qq=q
    brass=mat('brass','#c8963e',.24,1); leather=mat('lth','#6e1f1c',.5); steel=mat('steel','#d2d3d6',.18,1); glass=mat('glass','#ffffff',.02,0,Transmission_Weight=1,IOR=1.45); q=False
    exec(body); q=qq; e=empty((-.340,.035,0)); biryani(e,0,0); e2=empty((-.315,.215,0)); bowl(e2,0,0,curry,8); e3=empty((.300,.085,0)); tumbler(e3,0,0,lassi); e4=empty((.378,.190,0)); bowl(e4,0,0,dal,0); cutlery(empty((-.215,-.075,0)),0,0,-.25)
    slip(A+'kot.png',.076,.058,(-.255,-.215,.0003),.30,.0)
elif kind=='bus':
    w1=mat('bb','#ffc21a',.3,0,Coat_Weight=1); gl=mat('bg','#0c1116',.08,0,Coat_Weight=1); wh=mat('bw','#f4f4f0',.35,0,Coat_Weight=.6); tyre=mat('ty','#111214',.7); ch=mat('hub','#c9ccd1',.25,1)
    slip(A+'b-paper0.png',.080,.055,(-.245,-.215,.0003),.32,.0); slip(A+'b-paper0.png',.080,.055,(-.305,-.165,.0003),-.12,.0)
    gold=mat('coin','#c9a24b',.3,1); sil=mat('coin2','#c4c6ca',.28,1)
    for x,y,n in ((.290,.03,5),(.322,.045,3),(.302,.072,7)):
        for i in range(n): lathe([(0,0),(.0118,0),(.0123,.0004),(.0123,.0015),(.0118,.0019),(0,.0017)],gold if (i+n)%3 else sil,(x+R.uniform(-.0008,.0008),y+R.uniform(-.0008,.0008),i*.0019),40)
elif kind=='parking':
    src=open('park.py').read(); a=src.index("def car(paint):"); b=src.index("def lights("); exec(src[a:b])
    slip(A+'p-paper0.png',.080,.042,(-.250,-.215,.0003),.32,.0); slip(A+'p-paper0.png',.080,.042,(-.310,-.172,.0003),-.10,.0)
    steel=mat('steel','#d2d3d6',.2,1); fob=mat('fob','#121316',.35,0,Coat_Weight=.4)
    k=empty((.30,.02,.004),(0,0,.7)); rbox(.034,.058,.011,.012,fob,(0,0,.002),k,.003); rbox(.014,.014,.001,.004,mat('btn','#2b2d33',.5),(0,.012,.008),k); rbox(.014,.014,.001,.004,bpy.data.materials['btn'],(0,-.004,.008),k)
    pts=[(.016*math.cos(t/20*6.283),.045+.016*math.sin(t/20*6.283),.002) for t in range(20)]; tube(pts,.0011,steel,k,cyc=True)
if ISP:
    keepk=set(o.name for o in (P.values() if kind=='retail' else []))
    for o in list(bpy.context.scene.objects):
        if o in KEEP or o.type in('CAMERA','LIGHT') or o.location.z<-20: continue
        r=o
        while r.parent: r=r.parent
        if r in KEEP or r.location.z<-20: continue
        o.hide_render=True
    if what=='pscan':
        for n,x,y,r,k in (('tea',-.215,-.02,.28,.95),('atta',-.42,.26,.25,.95),('oil',-.285,.24,.2,.9),('oil',-.36,.12,.9,.9)): tree(P[n],(x,y,0),r,k)
# ---------------- the place behind, on a floor 90 cm below the counter
FL=-.92
def bake(o,sub=0):
    # copies of a finished mesh cost almost nothing; copies of its modifiers cost all of it again
    for x in [o]+list(o.children_recursive):
        for m in x.modifiers:
            if m.type=='SUBSURF': m.levels=m.render_levels=sub
    dg=bpy.context.evaluated_depsgraph_get(); dg.update()
    for x in [o]+list(o.children_recursive):
        if x.type in('MESH','CURVE') and (x.modifiers or x.type=='CURVE'):
            if x.type=='CURVE': continue
            me=bpy.data.meshes.new_from_object(x.evaluated_get(dg)); x.modifiers.clear(); x.data=me
    return o
def glow(n,c,p): m=mat(n,'#000000',1); bsdf(m).inputs['Emission Color'].default_value=(*rgb(c),1); bsdf(m).inputs['Emission Strength'].default_value=p; return m
def ground(m,x=30,y0=.3,y1=40): mesh('gr',[(-x,y0,FL),(x,y0,FL),(x,y1,FL),(-x,y1,FL)],[(0,1,2,3)]).data.materials.append(m)
if kind=='retail':
    ti=mat('tile','#e9e6df',.12,0,Coat_Weight=.6); t=ti.node_tree; co=t.nodes.new('ShaderNodeTexCoord'); br=t.nodes.new('ShaderNodeTexBrick'); br.offset=0; br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=.6; br.inputs['Row Height'].default_value=.6; br.inputs['Mortar Size'].default_value=.004; br.inputs['Color1'].default_value=(*rgb('#ece9e2'),1); br.inputs['Color2'].default_value=(*rgb('#e2ded6'),1); br.inputs['Mortar'].default_value=(*rgb('#a9a49a'),1); t.links.new(co.outputs['Object'],br.inputs['Vector']); t.links.new(br.outputs[0],bsdf(ti).inputs['Base Color']); ground(ti,12,.3,14)
    steel2=mat('rack','#dfe1e4',.35,.5); redm=mat('strip','#d8281c',.4); wm=mat('mart','#efece5',.8); box(14,.05,4,wm,(0,11.5,.6),bev=0); box(14,14,.05,mat('ceil','#f4f2ee',.9),(0,6,2.05),bev=0)
    tubeM=glow('tubes','#fff6e8',16)
    for y in range(9):
        for x in (-2.6,0,2.6): box(.16,.95,.03,tubeM,(x,1.2+y*1.35,2.0),bev=0)
    def recolour(o,h,i):
        n=copy_tree(o,None,(0,0,-40),(0,0,0)); 
        def go(x):
            if x.type=='MESH' and x.data.materials:
                x.data=x.data.copy()
                for k,m in enumerate(x.data.materials):
                    m2=m.copy(); 
                    for nd_ in m2.node_tree.nodes:
                        if nd_.type=='TEX_IMAGE':
                            hs=m2.node_tree.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Hue'].default_value=h; hs.inputs['Saturation'].default_value=.88; l=[l for l in m2.node_tree.links if l.from_node==nd_][0]; sk=l.to_socket; m2.node_tree.links.new(nd_.outputs[0],hs.inputs['Color']); m2.node_tree.links.new(hs.outputs[0],sk)
                    x.data.materials[k]=m2
            for c in x.children: go(c)
        go(n); return n
    for k_ in list(P): P[k_]=bake(P[k_])
    KIT=[]
    for n,w,h in (('atta',.30,.41),('rice',.30,.42),('bisc',.24,.14),('tea',.15,.20),('soap',.23,.14),('oil',.105,.32)):
        for i,hu in enumerate((.5,.555,.45,.60,.41) if n!='oil' else (.5,.5)): KIT.append((P[n] if i==0 or n=='oil' else recolour(P[n],hu,i),w,h))
    def rack(x0,face,y0,y1,levels=(-.80,-.40,0.0,.40,.80)):
        d=.42; cx=x0; box(d,y1-y0,.06,redm,(cx,(y0+y1)/2,FL+.05),bev=0)
        for z in levels+(1.2,): box(d,y1-y0,.022,steel2,(cx,(y0+y1)/2,z-.012),bev=0); box(.012,y1-y0,.05,redm if z!=0 else mat('yl%f%f'%(x0,z),'#ffc629',.4),(cx+face*d/2,(y0+y1)/2,z-.012),bev=0)
        box(.02,y1-y0,2.1,steel2,(cx-face*d/2,(y0+y1)/2,.13),bev=0)
        for z in levels:
            y=y0+.1
            while y<y1-.2:
                o,w,h=R.choice(KIT); rep=R.randint(2,4) if w<.2 else R.randint(1,3)
                for k in range(rep):
                    y+=w*1.03
                    if y>y1-.05: break
                    for st in range(1 if h>.25 else 2): tree(o,(cx+face*.10+R.uniform(-.01,.01),y-w/2,z+st*h*1.0),(math.pi/2 if face>0 else -math.pi/2)+R.uniform(-.04,.04))
                y+=.015
    rack(-1.42,1,.75,8.5); rack(1.42,-1,.75,8.5)
    # the far end of the shop
    for z in (-.8,-.4,0,.4,.8):
        x=-1.3; box(2.8,.4,.022,steel2,(0,9.4,z-.012),bev=0)
        while x<1.25:
            o,w,h=R.choice(KIT); tree(o,(x+w/2,9.16,z),0); (h<.25) and tree(o,(x+w/2,9.16,z+h),0); x+=w*1.03
    for y in (1.6,4,6.5): area((0,y,1.9),(0,y,-1),1.6,36,(1,.97,.92))
elif kind=='restaurant':
    ns={k:v for k,v in globals().items() if not k.startswith('__')}; src=open('rest.py').read(); src2=src[src.index("oak=wood"):src.index("from PIL import Image, ImageDraw")]; src2='\n'.join(l for l in src2.split('\n') if not l.startswith("mesh('floor'")); ns['q']=True; exec(src2,ns); ground(ns['floor'],12,.3,16)
    T=bake(ns['table']()); Cc=bake(ns['chair']()); tt=[(-1.35,2.1),(1.45,2.3),(-.1,3.6),(-2.2,4.3),(2.2,4.6),(.2,5.9),(-1.9,6.9),(2.0,7.2)]
    for i,(x,y) in enumerate(tt):
        n=copy_tree(T,None,(x,y,FL),(0,0,R.uniform(-.05,.05))); n.parent=None
        for a in range(4):
            r=a*math.pi/2; c=copy_tree(Cc,None,(x+math.sin(r)*.62,y-math.cos(r)*.62,FL),(0,0,r+math.pi+R.uniform(-.15,.15))); c.parent=None
        if i%2==0: ns['plate'](n,-.18,-.18); ns['tumbler'](n,.2,-.2); ns['bowl'](n,.15,.18,ns['curry'],4)
    T.location=(0,0,-30); Cc.location=(0,0,-30)
    bw=mat('brick','#7c3a26',.9); t=bw.node_tree; co=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(math.pi/2,0,0); br=t.nodes.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=.24; br.inputs['Row Height'].default_value=.08; br.inputs['Mortar Size'].default_value=.008; br.inputs['Color1'].default_value=(*rgb('#8a4029'),1); br.inputs['Color2'].default_value=(*rgb('#6a2f1f'),1); br.inputs['Mortar'].default_value=(*rgb('#b9a797'),1); t.links.new(co.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],br.inputs['Vector']); t.links.new(br.outputs[0],bsdf(bw).inputs['Base Color'])
    box(16,.1,5,bw,(0,9.2,1.2),bev=0); bulb=glow('bulb','#ffb765',26); shade=mat('shade','#17171a',.35,.6); winm=glow('win','#ffe2b8',2.2)
    for x in (-2.7,0,2.7): box(1.1,.06,1.0,winm,(x,9.1,1.0),bev=0); box(1.2,.05,.06,shade,(x,9.05,1.0),bev=0); box(.05,.05,1.1,shade,(x,9.05,1.0),bev=0)
    for (x,y) in tt: 
        lathe([(.012,.0),(.03,-.02),(.15,-.13),(.165,-.17),(.16,-.17),(.03,-.03)],shade,(x,y,1.22),40); lathe([(0,-.045),(.032,-.02),(.04,.01),(.02,.045),(0,.05)],bulb,(x,y,1.06),24); tube([(x,y,1.22),(x,y,3)],.006,shade); area((x,y,1.0),(x,y,0),.3,26,(1,.76,.48))
    area((0,5,2.6),(0,5,0),4,190,(1,.80,.58))
else:
    src=open('park.py').read(); ns={k:v for k,v in globals().items() if not k.startswith('__')}; exec(src[src.index("def car(paint):"):src.index("def lights(")],ns)
    asp=mat('asph','#6d6e71',.9); t=asp.node_tree; co=t.nodes.new('ShaderNodeTexCoord'); n1=t.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=1.4; n1.inputs['Detail'].default_value=9; rr=t.nodes.new('ShaderNodeValToRGB'); rr.color_ramp.elements[0].position=.3; rr.color_ramp.elements[0].color=(*rgb('#5c5d60'),1); rr.color_ramp.elements[1].position=.75; rr.color_ramp.elements[1].color=(*rgb('#7a7b7e'),1); t.links.new(co.outputs['Object'],n1.inputs[0]); t.links.new(n1.outputs[0],rr.inputs[0]); t.links.new(rr.outputs[0],bsdf(asp).inputs['Base Color']); ground(asp,60,.35,90)
    white=mat('ln','#f0eee6',.7); yel=mat('yln','#f2b705',.6); conc=bump(mat('conc','#c3bfb5',.9),6,.2); lf=[bump(mat('lf%d'%i,c,.9),3,1,6,.3) for i,c in enumerate(('#3f6b2a','#567f33','#2f5522'))]
    def treeo(x,y,h):
        lathe([(0,0),(.16,0),(.11,h*.5),(0,h*.5)],mat('trk','#5b4433',.9),(x,y,FL),16)
        for i in range(9):
            a=R.uniform(0,6.3); r=R.uniform(0,h*.22); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3,radius=R.uniform(.16,.27)*h,location=(x+r*math.cos(a),y+r*math.sin(a),FL+h*R.uniform(.55,.95))); o=bpy.context.object; put(o,R.choice(lf)); tx=bpy.data.textures.new('c','CLOUDS'); tx.noise_scale=.35; mod(o,'DISPLACE',texture=tx,strength=.45)
    sun=bpy.data.lights.new('sun','SUN'); sun.energy=4.2; sun.angle=.03; sun.color=(1,.93,.82); so=bpy.data.objects.new('sun',sun); bpy.context.collection.objects.link(so); so.rotation_euler=(.72,.45,0)
    glz=mat('glz','#5f7f95',.08,.2,Coat_Weight=1)
    for x,w,h,c in ((-13,9,9,'#d9cdb8'),(-3,8,7,'#c98f63'),(6.5,9,10,'#e4ddd0'),(16,8,7.5,'#b9b3a6')):
        box(w,5,h,mat('bd%d'%int(x),c,.9),(x,40,FL+h/2),bev=0)
        for i in range(int(w/1.7)):
            for j in range(int(h/1.7)): box(.9,.1,1.0,glz,(x-w/2+1.1+i*1.65,37.45,FL+1.3+j*1.65),bev=0)
    for x in range(-15,16,4): treeo(x+R.uniform(-.8,.8),R.uniform(29,33),R.uniform(4.2,6))
    box(60,.3,.18,conc,(0,26.5,FL+.09),bev=0)
    if kind=='parking':
        cols=('#e8eaed','#b3151d','#1f3f7a','#8f959c','#f2f2ef','#2a2d31','#a8641f'); done={}
        def pc(c,x,y,rz):
            e=done.get(c) or ns['car'](c); done[c]=e; n=copy_tree(e,None,(x,y,FL),(0,0,rz)); n.parent=None
        for i in range(6): box(.11,4.8,.008,white,(-6.4+i*2.55,8.6,FL+.005),bev=0)
        for i in range(8): box(.11,4.8,.008,white,(-8.9+i*2.55,17.0,FL+.005),bev=0)
        for i,c in ((0,'#b3151d'),(1,'#e8eaed'),(3,'#1f3f7a'),(4,'#f2f2ef')): pc(c,-5.12+i*2.55,8.7+R.uniform(-.2,.2),-math.pi/2+R.uniform(-.03,.03))
        for i,c in ((0,'#8f959c'),(1,'#f2f2ef'),(2,'#2a2d31'),(3,'#b3151d'),(5,'#e8eaed'),(6,'#1f3f7a')): pc(c,-7.6+i*2.55,17+R.uniform(-.2,.2),-math.pi/2)
        for e in done.values(): e.location=(0,0,-60)
        # the barrier and its post
        rd=mat('rd','#d8281c',.4); box(.30,.30,1.05,yel,(2.15,3.6,FL+.52),bev=.03); 
        for i in range(12): box(.32,.05,.09,rd if i%2 else white,(1.95-i*.32,3.55,FL+.86),bev=0)
        for x in (-7,7): box(.10,.10,4.6,mat('pole%d'%x,'#55585e',.5,.6),(x,20,FL+2.3),bev=0); box(.9,.3,.1,glz,(x,20,FL+4.6),bev=0)
        sg=box(1.0,.06,1.0,mat('sg','#1c57c8',.5),(-2.6,6.0,FL+2.35),bev=.02); pf=bpy.data.curves.new('P','FONT'); pf.body='P'; pf.size=1.0; pf.align_x='CENTER'; pf.align_y='CENTER'; pf.extrude=.005; pf.font=bpy.data.fonts.load('/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf'); po=bpy.data.objects.new('P',pf); bpy.context.collection.objects.link(po); po.location=(-2.6,5.96,FL+2.35); po.rotation_euler=(math.pi/2,0,0); po.data.materials.append(white); box(.07,.07,1.9,mat('pp','#8a8d92',.4,.7),(-2.6,6.02,FL+.95),bev=0)
    else:
        def bigbus(c1,c2,x,y,rz):
            e=empty((x,y,FL),(0,0,rz)); m1=mat('bb'+c1,c1,.25,0,Coat_Weight=1); m2=mat('bw'+c1,c2,.3,0,Coat_Weight=.8); gl=mat('bg'+c1,'#1b2731',.06,0,Coat_Weight=1); ty=mat('bt'+c1,'#141517',.8); hb=mat('bh'+c1,'#c9ccd1',.3,.9); bk=mat('bk'+c1,'#1a1b1e',.5)
            box(9.6,2.45,1.25,m1,(0,0,.98),bev=.14,seg=5,parent=e); box(9.6,2.42,1.45,m2,(0,0,2.2),bev=.22,seg=6,parent=e); box(8.6,2.47,.80,gl,(-.25,0,2.12),bev=.04,parent=e); box(.08,2.15,1.12,gl,(4.79,0,2.05),bev=.04,parent=e); box(.06,1.5,.26,glow('ds'+c1,'#ffb300',3),(4.80,0,2.72),bev=0,parent=e)
            for i in range(8): box(.09,2.50,.82,m2,(-4.4+i*1.12,0,2.12),bev=.01,parent=e)
            box(9.4,2.48,.10,bk,(0,0,1.45),bev=.01,parent=e); box(.12,2.3,.28,bk,(4.80,0,.55),bev=.05,parent=e); box(1.6,.6,.12,m2,(-1.0,0,2.97),bev=.05,parent=e)
            for sx in (-2.9,2.9):
                for sy in (-1,1): lathe([(0,-.14),(.40,-.14),(.47,-.10),(.47,.12),(.40,.15),(0,.15)],ty,(sx,sy*1.08,.47),40,e,rot=(math.pi/2,0,0)); lathe([(0,0),(.24,.0),(.26,.03),(0,.05)],hb,(sx,sy*1.23,.47),32,e,rot=(-math.pi/2*sy,0,0)); lathe([(.50,-.2),(.62,-.2),(.62,.155),(.50,.155)],bk,(sx,sy*1.09,.49),40,e,rot=(math.pi/2,0,0))
            for sy in (-1,1): lathe([(0,0),(.15,0),(.13,.05),(0,.07)],glow('hl'+c1+str(sy),'#fff3d6',5),(4.83,sy*.85,.88),28,e,rot=(0,math.pi/2,0)); tube([(4.7,sy*1.2,2.5),(5.05,sy*1.42,2.55),(5.08,sy*1.45,2.2)],.03,bk,e); box(.07,.2,.42,bk,(5.08,sy*1.46,2.0),bev=.03,parent=e)
        bigbus('#f0a800','#fbfaf5',-2.9,16.5,-.78); bigbus('#c4201d','#fbfaf5',3.6,18.5,-.84); bigbus('#1d6fae','#f4f6f8',9.6,21.5,-.9)
        for i in range(7): box(.12,9,.008,white,(-9+i*3.6,13.5,FL+.005),(0,0,.55),bev=0)
        rf=mat('roof','#0f7f92',.5); box(15,2.6,.12,rf,(0,5.4,FL+3.25),(.05,0,0),bev=.02)
        for x in (-3.4,3.4): box(.12,.12,3.2,mat('ps%d'%x,'#e9e9e6',.4,.4),(x,5.6,FL+1.6),bev=.01)
if kind in('bus','parking'): area((-1.3,-1.6,1.5),(0,.05,.05),1.2,34,(1,.96,.9)); area((1.3,-1.2,1.0),(0,.1,.1),1.0,12,(.9,.95,1))
else: area((-1.3,-1.25,1.35),(0,.05,.05),1.0,24,(1,.95,.88)); area((1.25,-1.0,.9),(0,.1,.1),.9,7,(.86,.93,1))
if ISP:
    if what=='p401':
        import handheld as HH
        e=empty((.045,-.02,0),(0,0,-.30)); w2=wood('st4','#c08a50','#7d5128',9,.45,'X',coat=.15); box(.100,.085,.016,w2,(0,.016,.008),bev=.004,parent=e); g=empty((0,-.006,.0150),(math.radians(90-15),0,0),e); box(.080,.110,.009,w2,(0,.052,-.0145),bev=.003,parent=g)
        HH.handheld(g,A+'h-kot.png',A+'h-paper.png'); area((-.5,-.6,.6),(0,0,.15),.5,7,(1,.97,.93)); area((.7,-.3,.5),(0,0,.15),.5,4,(.9,.95,1))
        camera((0,-1.30,.33),(0,0,.150),122,dof=1.29,fstop=4.0); bpy.context.scene.camera.data.shift_y=.085; shoot(f'/home/claude/r3d/plate-{what}{"-q" if q else ""}.png'); sys.exit()
    camera((0,-1.22,.58),(0,0,.02),50,dof=1.33,fstop=2.4); bpy.context.scene.camera.data.shift_y=.22; area((-.9,-.7,1.3),(0,0,0),.8,10,(1,.97,.92))
    json.dump({'o':at((0,0,0)),'x':at((.1,0,0)),'y':at((0,.1,0)),'z':at((0,0,.1)),'back':at((0,YB,0)),'front':at((0,YF,0))},open(f'plate-{what}.json','w')); shoot(f'/home/claude/r3d/plate-{what}{"-q" if q else ""}.png'); sys.exit()
cam=camera((0,-1.36,.29),(0,0,.10),50,dof=1.37,fstop=3.4); bpy.context.scene.camera.data.shift_y=-.075; bpy.context.view_layer.update()
json.dump({'lap':corners(lid,SW,SH,.0009),'ph':corners(ph,QW,QH,.0017),'edge':at((0,YF,0)),'wall':at((0,YB,0))},open(f'desk-{kind}.json','w')); print(open(f'desk-{kind}.json').read())
shoot(f'/home/claude/r3d/desk-{kind}{"-q" if q else ""}.png')
