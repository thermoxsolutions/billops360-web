import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *; from people import *
q=sys.argv[1]=='q'; s=reset(1320 if not q else 660,1000 if not q else 500,100 if not q else 24,exposure=.12,world=(.95,.97,1),ws=.55)
W=8.35; H=W*1000/1320
fl=mat('fl','#b9a98e',.3); t=fl.node_tree; co=t.nodes.new('ShaderNodeTexCoord'); vo=t.nodes.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value=42; rr=t.nodes.new('ShaderNodeValToRGB'); rr.color_ramp.elements[0].color=(*rgb('#8f7f68'),1); rr.color_ramp.elements[1].color=(*rgb('#d8ccb6'),1); t.links.new(co.outputs['Object'],vo.inputs[0]); t.links.new(vo.outputs['Color'],rr.inputs[0]); t.links.new(rr.outputs[0],bsdf(fl).inputs['Base Color'])
mesh('f',[(-7,-6,0),(7,-6,0),(7,6,0),(-7,6,0)],[(0,1,2,3)]).data.materials.append(fl); gr=mat('gr','#7d6f5a',.8)
for i in range(-6,7): box(.012,12,.002,gr,(i*1.0,0,.001),bev=0); box(14,.012,.002,gr,(0,i*1.0,.001),bev=0)
top=wood('top','#c08a4e','#87552a',4,.35,'X',coat=.3); iron=mat('iron','#24262a',.45,.7); pap=mat('pap','#fbfaf4',.8); inks=[mat('bk%d'%i,c,.6) for i,c in enumerate(('#1f4e8c','#a8322a','#2f7a49','#d39a22','#5b3a86'))]; tq=mat('tan','#7a4a24',.6)
def desk():
    e=empty(); box(.92,.46,.03,top,(0,.40,.74),bev=.008,parent=e); box(.92,.28,.03,top,(0,-.10,.44),bev=.008,parent=e)
    box(.88,.03,.035,tq,(0,.605,.765),bev=.005,parent=e)
    for x in (-.42,.42): box(.03,.62,.03,iron,(x,.18,.05),bev=.004,parent=e); box(.03,.03,.70,iron,(x,.42,.38),bev=.004,parent=e); box(.03,.03,.42,iron,(x,-.10,.22),bev=.004,parent=e)
    return e
D=desk(); X=[(-2.5+i)*1.33 for i in range(6)]; Y=[1.72,.26,-1.20,-2.66]; ppl=[]; stuff=[]; pos=[]
skins=('#8a5a3b','#a06a45','#6f452c','#b07a52'); 
for j,y in enumerate(Y):
    for i,x in enumerate(X):
        copy_tree(D,None,(x,y,0)).parent=None; k=j*6+i; g=k%3==1
        p=person('#bcd3ea',skins[(k*7)%4],girl=g,seed=k); p.location=(x+R.uniform(-.05,.05),y-.06,-.16); ppl.append(p)
        b=empty((x,y,0)); stuff.append(b); c=inks[k%5]; a=R.uniform(-.15,.15)
        nb=empty((R.uniform(-.03,.03),.46,.757),(0,0,a),b)
        for sd in (-1,1):
            box(.15,.21,.008,pap,(sd*.077,0,.004),(0,-sd*.05,0),bev=.002,parent=nb)
            for l in range(9): box(.12,.0022,.0006,mat('ln','#6f7f9a',.8) if (k==0 and l==0 and sd==-1) else bpy.data.materials['ln'],(sd*.077,.075-l*.018,.0095),(0,-sd*.05,0),bev=0,parent=nb)
        box(.17,.12,.022,c,(.34,.45,.768),(0,0,R.uniform(-.3,.3)),bev=.004,parent=b); tube([(-.36,.36,.762),(-.28,.50,.762)],.005,inks[(k+2)%5],b); box(.16,.06,.035,inks[(k+3)%5],(-.34,.52,.775),(0,0,R.uniform(-.3,.3)),bev=.012,parent=b)
        pos.append(at((x,y+.18,.8)) if s.camera else (x,y+.18))
D.location=(0,0,-20)
bd=bump(mat('board','#1f4436',.7),6,.1); pass
area((-3.5,3,6),(0,0,0),5,330,(1,.96,.9)); area((5,-3,6),(0,0,0),4,120,(.9,.95,1))
d=bpy.data.lights.new('sun','SUN'); d.energy=3.0; d.angle=.12; d.color=(1,.9,.76); o=bpy.data.objects.new('sun',d); bpy.context.collection.objects.link(o); o.rotation_euler=(.5,.55,0)
camera((0,-.35,30),(0,-.35,0),ortho=W); s.camera.rotation_euler=(0,0,0)
print(json.dumps([at((x,y,.8)) for y in Y for x in X])); json.dump([at((x,y+.16,.8)) for y in Y for x in X],open('school.json','w'))
for n,on in ((0,0),(1,1)): show(ppl,on); show(stuff,on); shoot(f'/home/claude/r3d/school{n}.png') if (len(sys.argv)<3 or str(n) in sys.argv[2]) else None
