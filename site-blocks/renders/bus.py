import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *; from people import *
q=sys.argv[1]=='q'; L=7.7; WW=1540; HH=600
s=reset(WW if not q else WW//2,HH if not q else HH//2,110 if not q else 28,exposure=.25,world=(.85,.92,1),ws=.7,transparent=True)
blue=mat('paint','#1e63bd',.25,.2,Coat_Weight=1); white=mat('wh','#eef1f4',.3,.0,Coat_Weight=.6); floor=wood('fl','#6d6a64','#55524d',5,.55,'X'); rub=mat('rub','#17181a',.6); chrome=mat('chr','#d5d8dc',.15,1); yel=mat('yel','#f0b51d',.4); glass=mat('gl','#a9c4d6',.05,0,Alpha=.35)
vel=mat('vel','#23418f',.9); t=vel.node_tree; co=t.nodes.new('ShaderNodeTexCoord'); v=t.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value=34; r=t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.interpolation='CONSTANT'; r.color_ramp.elements[0].color=(*rgb('#f0b51d'),1); r.color_ramp.elements[1].position=.13; r.color_ramp.elements[1].color=(*rgb('#27479c'),1); e2=r.color_ramp.elements.new(.52); e2.color=(*rgb('#1c3579'),1); t.links.new(co.outputs['Object'],v.inputs[0]); t.links.new(v.outputs[0],r.inputs[0]); t.links.new(r.outputs[0],bsdf(vel).inputs['Base Color'])
hr=mat('hr','#e9e4d6',.8)
BL,BW=7.2,2.55
box(BL,BW,.10,floor,(0,0,.45),bev=.0)
def rr(l,w,r,n=10):
    p=[]
    for cx,cy,a0 in ((l/2-r,w/2-r,0),(-l/2+r,w/2-r,90),(-l/2+r,-w/2+r,180),(l/2-r,-w/2+r,270)):
        for i in range(n+1): a=math.radians(a0+90*i/n); p.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    return p
def wall(l,w,r,th,z0,z1,m):
    a=rr(l,w,r); b=rr(l-2*th,w-2*th,max(.02,r-th)); n=len(a); v=[(*p,z) for z in (z0,z1) for p in a]+[(*p,z) for z in (z0,z1) for p in b]; f=[]
    for i in range(n):
        j=(i+1)%n; f+= [(i,j,n+j,n+i),(2*n+j,2*n+i,3*n+i,3*n+j),(n+i,n+j,3*n+j,3*n+i),(j,i,2*n+i,2*n+j)]
    o=mesh('w',v,f); mod(o,'BEVEL',width=.012,segments=3,limit_method='ANGLE',angle_limit=1); return put(o,m)
wall(BL+.12,BW+.12,.34,.075,.3,1.05,blue); wall(BL+.125,BW+.125,.34,.08,1.05,1.12,white); wall(BL+.10,BW+.10,.33,.03,1.12,1.55,glass)
for i in range(9):
    for sy in (-1,1): box(.05,.06,.5,white,(-3.3+i*.76,sy*1.29,1.33),bev=.01)
wall(BL+.12,BW+.12,.34,.07,1.55,1.62,white)
for sx in (-2.3,2.2):
    for sy in (-1,1): o=lathe([(0,-.12),(.40,-.12),(.44,-.08),(.44,.08),(.40,.12),(0,.12)],rub,(sx,sy*1.22,.42),40,rot=(math.pi/2,0,0))
def seat():
    e=empty(); box(.42,.42,.11,vel,(0,0,.86),bev=.045,seg=6,parent=e); box(.11,.42,.62,vel,(-.225,0,1.16),(0,-.16,0),bev=.045,seg=6,parent=e); box(.115,.30,.16,hr,(-.262,0,1.42),(0,-.16,0),bev=.03,seg=5,parent=e)
    for sy in (-1,1): box(.30,.045,.04,rub,(-.03,sy*.225,1.03),bev=.018,seg=5,parent=e)
    box(.05,.3,.36,chrome,(0,0,.66),bev=.01,parent=e); tube([(-.31,-.17,1.38),(-.34,0,1.40),(-.31,.17,1.38)],.012,yel,e); return e
S=seat(); ppl=[]; pos=[]
XS=[-2.95+i*.80 for i in range(6)]; YS=(.98,.51,-.51,-.98)
cl=('#c0392b','#e6e9ec','#2e7d5b','#d9a441','#6a4c93','#3b5b7a','#b5651d','#8a1c3c'); sk=('#8a5a3b','#a06a45','#6f452c','#b07a52'); hs=('#120c09','#120c09','#1b120d','#6e6660')
k=0
for i,x in enumerate(XS):
    for y in YS:
        c=copy_tree(S,None,(x,y,0)); c.parent=None
        p=person(R.choice(cl),R.choice(sk),R.choice(hs),girl=(k%6==4),seed=k+5); p.location=(x-.03,y,-.12); p.rotation_euler=(0,0,-math.pi/2+R.uniform(-.2,.2)); p.scale=(.94,.94,.94); ppl.append(p); k+=1
        pos.append((x-.02,y,1.2))
S.location=(0,0,-20)
# driver
d=copy_tree(S,None,(2.55,-.72,0)); d=person('#b98a4e','#8a5a3b',seed=99); d.location=(2.52,-.72,-.12); d.rotation_euler=(0,0,-math.pi/2); st=tube([(math.cos(a/16*6.283)*.21,math.sin(a/16*6.283)*.21,0) for a in range(16)],.017,rub,cyc=True); st.location=(3.0,-.72,1.12); st.rotation_euler=(0,.45,0); box(.40,2.2,.30,mat('dash','#2a2c30',.6),(3.33,0,.95),bev=.09,seg=6); box(.10,.16,.05,chrome,(3.05,-.72,1.08),bev=.01)
box(.62,.60,.012,rub,(2.65,.88,.51),bev=0); 
for i in range(5): box(.6,.012,.006,yel,(2.65,.66+i*.11,.52),bev=0)
for y in (.24,-.24): tube([(-3.2,y,1.6),(2.1,y,1.6)],.014,yel)
tube([(2.2,.35,.5),(2.2,.35,1.6)],.018,yel); 
for sy in (-1,1): box(.16,.26,.18,rub,(3.45,sy*1.47,1.2),(0,0,sy*.2),bev=.04)
for sy in (-1,1): box(.06,.30,.12,mat('lamp','#fff6df',.1,0,Coat_Weight=1),(3.66,sy*.85,.66),bev=.02); box(.05,.26,.14,mat('tl','#b01212',.2),(-3.66,sy*.9,.75),bev=.02)
sn=bpy.data.lights.new('sun','SUN'); sn.energy=3.0; sn.angle=.08; sn.color=(1,.93,.82); o=bpy.data.objects.new('sun',sn); bpy.context.collection.objects.link(o); o.rotation_euler=(.5,-.3,0); area((-3,3,9),(0,0,0),6,260)
camera((0,0,30),(0,0,0),ortho=L); s.camera.rotation_euler=(0,0,0); json.dump([at(p) for p in pos],open('bus.json','w'))
for n,on in ((0,0),(1,1)):
    if len(sys.argv)<3 or str(n) in sys.argv[2]: show(ppl,on); shoot(f'/home/claude/r3d/bus{n}.png')
