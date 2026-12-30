import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
q=sys.argv[1]=='q'; what=sys.argv[2]
# seen from straight above, 22 m across
W,H=(1320,1000)
def car(paint):
    e=empty(); L=4.15
    glassm=mat('cg','#0b0f14',.06,0,Coat_Weight=1); body=mat('cp',paint,.28,.35,Coat_Weight=1,Coat_Roughness=.04); blk=mat('cb','#101113',.5); lamp=mat('cl','#e9eef2',.12,0,Coat_Weight=1); tail=mat('ct','#9b1010',.2,0,Coat_Weight=1); chrome=mat('cc','#cfd3d8',.15,1)
    # stations: x, half width, belt height, glass half width, roof height, roof half width
    S=[(-2.07,.60,.62,.55,.63,.50),(-2.02,.74,.72,.62,.73,.57),(-1.90,.82,.80,.66,.81,.60),(-1.62,.86,.86,.68,.88,.60),(-1.20,.875,.90,.70,1.28,.55),(-.85,.88,.91,.72,1.43,.58),(-.2,.88,.90,.73,1.47,.60),(.35,.88,.89,.72,1.44,.59),(.62,.878,.885,.70,1.33,.56),(1.05,.87,.87,.68,.92,.60),(1.45,.86,.83,.68,.85,.60),(1.80,.82,.76,.62,.77,.54),(2.0,.72,.68,.54,.69,.46),(2.08,.56,.60,.44,.61,.40)]
    v=[];f=[];mi=[];n=11
    for x,w,b,gw,r,rw in S:
        half=[(0,r+.0),(rw*.7,r-.004),(rw,r-.03),(gw,(b*.35+r*.65) if r>b+.1 else r-.03),(w*.90,b+.005),(w*.985,b-.07),(w,b-.24),(w*.985,.36),(w*.92,.22)]
        row=[(x,-y,z) for y,z in half[::-1]]+[(x,y,z) for y,z in half[1:]]; v+=row; n=len(row)
    for i in range(len(S)-1):
        for k in range(n-1):
            f.append((i*n+k,(i+1)*n+k,(i+1)*n+k+1,i*n+k+1)); x0,x1=S[i][0],S[i+1][0]; c=abs(k-(n-1)/2+.5); roofy=S[i][4]>S[i][2]+.1 or S[i+1][4]>S[i+1][2]+.1
            m=0
            if roofy and 2<=c<4.4 and -1.3<=x0<=.7: m=1
            if (x0>=.62-.01 and x1<=1.06) and c<4: m=1
            if (x0>=-1.63 and x1<=-1.19) and c<4: m=1
            mi.append(m)
    f.append(tuple(range(n))); mi.append(0); f.append(tuple((len(S)-1)*n+i for i in range(n))[::-1]); mi.append(0)
    o=mesh('car',v,f); o.data.materials.append(body); o.data.materials.append(glassm)
    for p,m in zip(o.data.polygons,mi): p.material_index=m; p.use_smooth=True
    mod(o,'SUBSURF',levels=1,render_levels=3); o.parent=e
    for sy in (1,-1):
        tube([(.42,sy*.565,1.425),(.72,sy*.61,1.22),(1.08,sy*.69,.90)],.034,body,e); tube([(-.92,sy*.56,1.405),(-1.25,sy*.60,1.17),(-1.60,sy*.67,.90)],.05,body,e)
        tube([(-.28,sy*.60,1.44),(-.28,sy*.70,1.2),(-.28,sy*.86,.90)],.022,blk,e); tube([(1.10,sy*.60,.925),(1.5,sy*.60,.852),(1.86,sy*.50,.765)],.005,blk,e); tube([(1.05,sy*.18,.952),(1.5,sy*.16,.885),(1.8,sy*.14,.80)],.012,body,e)
    for sx,sy in ((1,1),(1,-1),(-1,1),(-1,-1)): 
        t=lathe([(0,-.10),(.29,-.10),(.32,-.07),(.32,.07),(.29,.10),(0,.10)],blk,(sx*1.28,sy*.80,.32),40,e,rot=(math.pi/2,0,0))
    for sy in (1,-1):
        o=lathe([(0,0),(.13,0),(.15,.02),(.13,.04),(0,.045)],lamp,(1.84,sy*.62,.685),32,e); o.scale=(.95,.62,1); o.rotation_euler=(0,.25,sy*-.45)
        box(.10,.30,.09,tail,(-1.985,sy*.52,.70),(0,0,sy*-.18),bev=.03,parent=e); box(.14,.20,.10,body,(.70,sy*1.0,.92),(0,0,sy*.2),bev=.04,seg=5,parent=e)
        box(.16,.02,.02,chrome,(-.35,sy*.885,.80),bev=.006,parent=e); box(1.7,.012,.012,blk,(-.25,sy*.60,1.42),(0,0,0),bev=.003,parent=e)
        tube([(.98,sy*.12+.12,.945),(.86,sy*.12+.38,1.05)],.008,blk,e)
    box(.02,.34,.10,chrome,(2.075,0,.52),bev=.008,parent=e); box(.02,.9,.12,blk,(2.05,0,.42),bev=.02,parent=e)
    return e
def lights(p=1):
    for x,y,c in ((-5,4,(1,1,1)),(6,-3,(.8,.9,1))): area((x,y,14),(0,0,0),2.2,900*p,c,sy=9)
    d=bpy.data.lights.new('sun','SUN'); d.energy=3.2*p; d.angle=.06; d.color=(1,.93,.82); o=bpy.data.objects.new('sun',d); bpy.context.collection.objects.link(o); o.rotation_euler=(.62,-.38,0)
if what=='lot':
    s=reset(W if not q else W//2,H if not q else H//2,120 if not q else 24,exposure=.15,world=(.72,.82,1),ws=.75); lights()
    a=mat('asph','#4a4b4e',.92); t=a.node_tree; N=t.nodes.new; Lk=t.links.new; co=N('ShaderNodeTexCoord'); n1=N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=.28; n1.inputs['Detail'].default_value=8; n2=N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=95; n2.inputs['Detail'].default_value=3; Lk(co.outputs['Object'],n1.inputs[0]); Lk(co.outputs['Object'],n2.inputs[0])
    r=N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.3; r.color_ramp.elements[0].color=(*rgb('#47484c'),1); r.color_ramp.elements[1].position=.75; r.color_ramp.elements[1].color=(*rgb('#5c5d61'),1); Lk(n1.outputs[0],r.inputs[0]); r2=N('ShaderNodeValToRGB'); r2.color_ramp.elements[0].position=.32; r2.color_ramp.elements[0].color=(.55,.55,.55,1); r2.color_ramp.elements[1].position=.7; r2.color_ramp.elements[1].color=(1.25,1.25,1.25,1); Lk(n2.outputs[0],r2.inputs[0]); mx=N('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; Lk(r.outputs[0],mx.inputs[6]); Lk(r2.outputs[0],mx.inputs[7]); Lk(mx.outputs[2],bsdf(a).inputs['Base Color']); b=N('ShaderNodeBump'); b.inputs['Strength'].default_value=.5; b.inputs['Distance'].default_value=.01; Lk(n2.outputs[0],b.inputs['Height']); Lk(b.outputs[0],bsdf(a).inputs['Normal'])
    mesh('g',[(-14,-11,0),(14,-11,0),(14,11,0),(-14,11,0)],[(0,1,2,3)]).data.materials.append(a)
    paint=mat('line','#e9e7df',.8); tt=paint.node_tree; nn=tt.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value=9; nn.inputs['Detail'].default_value=10; cc=tt.nodes.new('ShaderNodeTexCoord'); tt.links.new(cc.outputs['Object'],nn.inputs[0]); rr=tt.nodes.new('ShaderNodeValToRGB'); rr.color_ramp.elements[0].position=.36; rr.color_ramp.elements[0].color=(*rgb('#6b6b6c'),1); rr.color_ramp.elements[1].position=.46; rr.color_ramp.elements[1].color=(*rgb('#e6e3d8'),1); tt.links.new(nn.outputs[0],rr.inputs[0]); tt.links.new(rr.outputs[0],bsdf(paint).inputs['Base Color'])
    yel=mat('yl','#e3b01b',.7)
    curb=bump(mat('curb','#b9b4a8',.9),30,.3); grass=bump(mat('grass','#43602a',.95),60,1,5,.05); 
    for sy in (1,-1):
        for i in range(5): box(.12,4.9,.006,paint,(-5.6+i*3.45,sy*5.05,.004),bev=0)
        box(14.0,.12,.006,paint,(1.3,sy*7.5,.004),bev=0); box(15,.25,.16,curb,(1.3,sy*7.75,.08),bev=.03); 
        g=box(30,3,.12,grass,(0,sy*9.4,.05),bev=0)
        for i in range(4): box(1.75,.16,.12,bump(mat('st%d%d'%(i,sy),'#c9b23a',.8),40,.3),(-3.87+i*3.45,sy*6.95,.06),bev=.03)
        for i in range(520 if not q else 120):
            x=R.uniform(-11,11); c=lathe([(0,.0),(.16,.05),(.12,.16),(0,.2)],[mat('b1','#3d6a25',.9),mat('b2','#567d2e',.9),mat('b3','#2d5320',.9)][i%3] if i<3 else bpy.data.materials[['b1','b2','b3'][i%3]],(x,sy*R.uniform(8.05,8.6),R.uniform(.1,.35)),6); c.scale=(R.uniform(.6,1.3),)*3
    for x in (-8,-4.5,-1,2.5,6): box(1.7,.13,.006,yel,(x+1.0,0,.004),bev=0)
    for k,(x,y) in enumerate(((-4.2,-1.55),(1.6,-1.55),(5.8,1.55),(0,1.55))):
        d=-1 if y>0 else 1; box(1.5,.12,.006,paint,(x,y,.004),bev=0); m=mesh('ar',[(x+d*.75,y-.38,.006),(x+d*1.45,y,.006),(x+d*.75,y+.38,.006)],[(0,1,2) if d>0 else (0,2,1)]); m.data.materials.append(paint)
    # booth
    box(1.9,2.0,.18,curb,(-9.3,3.6,.09),bev=.05); box(1.55,1.6,2.2,mat('booth','#d9d4c6',.6),(-9.3,3.6,1.2),bev=.04); box(1.9,1.95,.09,mat('roof','#b4431f',.5,0),(-9.3,3.6,2.36),bev=.03); box(.35,.35,.35,mat('bx','#e0a81a',.4),(-8.2,2.3,.5),bev=.04)
    camera((0,0,30),(0,0,0),ortho=22); bpy.context.scene.camera.rotation_euler=(0,0,0); shoot('/home/claude/r3d/lot.png')
    print({'slot':[at((-3.87+i*3.45,sy*5.05,0)) for sy in (1,-1) for i in range(4)],'gate':at((-8.2,2.3,.5))})
else:
    for n,c in (('red','#b0161c'),('white','#eef0f2'),('blue','#184fa8'),('silver','#8d949c'),('green','#1f6b46')):
        if len(sys.argv)>3 and n not in sys.argv[3]: continue
        s=reset(300 if not q else 300,620,110 if not q else 40,exposure=.15,world=(.72,.82,1),ws=.95,transparent=True); lights(.9); e=car(c); e.rotation_euler=(0,0,math.pi/2)
        camera((0,0,30),(0,0,0),ortho=22*620/1320*1.0); bpy.context.scene.camera.rotation_euler=(0,0,0); bpy.context.scene.camera.data.ortho_scale=4.9; shoot(f'/home/claude/r3d/car-{n}.png')
