import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
q=sys.argv[1]=='q'; s=reset(1320 if not q else 660,1000 if not q else 500,150 if not q else 32,exposure=.15,world=(.10,.13,.33),ws=.9)
wd=s.world.node_tree; bg=[n for n in wd.nodes if n.type=='BACKGROUND'][0]; tc=wd.nodes.new('ShaderNodeTexCoord'); sx=wd.nodes.new('ShaderNodeSeparateXYZ'); rr=wd.nodes.new('ShaderNodeValToRGB'); wd.links.new(tc.outputs['Generated'],sx.inputs[0]); wd.links.new(sx.outputs['Z'],rr.inputs[0]); e=rr.color_ramp.elements; e[0].position=.0; e[0].color=(.75,.28,.16,1); e[1].position=.55; e[1].color=(.035,.05,.17,1); m=e.new(.12); m.color=(.42,.20,.30,1); m=e.new(.28); m.color=(.12,.11,.30,1); wd.links.new(rr.outputs[0],bg.inputs[0])
pl=bump(mat('plaster','#cdb79a',.9),18,.18,8,.01); trim=bump(mat('trim','#efe6d4',.8),30,.1); iron=mat('iron','#101114',.4,.8); fr=wood('fr','#4a2d1a','#2c190d',6,.45,'X'); stone=bump(mat('stone','#8d8578',.9),9,.5,8,.02); brass=mat('br','#d9a648',.25,1)
def emit(n,c,p):
    m=mat(n,'#000000',1); b=bsdf(m); b.inputs['Emission Color'].default_value=(*rgb(c),1); b.inputs['Emission Strength'].default_value=p; return m
glass=mat('gl','#0c1220',.04,0,Coat_Weight=1); cur=mat('cur','#e8d2a8',.9,0,Transmission_Weight=.0); curt=bump(cur,1,.0)
W0,HX,HZ=12.4,2.75,2.55
box(W0,.5,13.0,pl,(0,.25,6.5),bev=0)
for z in (3.05,): box(W0+.3,.8,.22,trim,(0,.1,z),bev=.04)
box(W0+.5,1.0,.35,trim,(0,.1,13.05),bev=.05)
box(W0+.02,.56,2.95,stone,(0,.24,1.47),bev=0)
for i in range(12): box(W0+.04,.58,.02,mat('gv','#5c564c',.95) if i==0 else bpy.data.materials['gv'],(0,.24,.25*i),bev=0)
xs=[(-1.5+i)*2.85 for i in range(4)]; zs=[4.55+j*2.45 for j in range(3,-1,-1)]
zs=[4.45+j*2.5 for j in (3,2,1,0)]
wins=[];litobj=[];darkobj=[];pos=[]
warm=emit('warm','#ffb35a',5.2); wall2=mat('rm','#e2b273',.9)
for j,z in enumerate(zs):
    for i,x in enumerate(xs):
        w,h=1.25,1.65
        # hole look: a dark recessed room box in front of the wall
        box(w+.34,.16,h+.34,trim,(x,-.03,z),bev=.03); box(w+.6,.34,.12,trim,(x,-.12,z-h/2-.2),bev=.03); box(w+.5,.26,.14,trim,(x,-.08,z+h/2+.26),bev=.03)
        d=box(w,.02,h,glass,(x,-.118,z),bev=0); darkobj.append(d)
        dc=[]
        for sd in (-1,1): c=box(w*.24,.012,h*.98,mat('dc','#3b3a4a',.9) if not dc and i==0 and j==0 and sd==-1 else bpy.data.materials['dc'],(x+sd*w*.38,-.131,z),bev=0); darkobj.append(c)
        # lit room picture: warm wall, lamp glow, curtains
        g=mat('lit%d%d'%(i,j),'#000000',.9); t=g.node_tree; N=t.nodes.new; co=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); mp.inputs['Location'].default_value=(R.choice((-.3,.28)),0,.18); gr=N('ShaderNodeTexGradient'); gr.gradient_type='SPHERICAL'; mp.inputs['Scale'].default_value=(1.05,1,.85); t.links.new(co.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],gr.inputs[0]); ra=N('ShaderNodeValToRGB'); ra.color_ramp.elements[0].color=(*rgb('#a84e14'),1); ra.color_ramp.elements[1].color=(1,.66,.27,1); ra.color_ramp.elements[1].position=.8; t.links.new(gr.outputs[0],ra.inputs[0]); t.links.new(ra.outputs[0],bsdf(g).inputs['Emission Color']); bsdf(g).inputs['Emission Strength'].default_value=2.1
        l=box(w,.02,h,g,(x,-.118,z),bev=0); litobj.append(l)
        for sd in (-1,1):
            n=22; v=[];f=[]; cw=w*(.26+.10*R.random())
            for a in range(n+1):
                u=a/n; yy=-.150+.016*math.sin(u*n*1.35)
                for zz in (-h*.49,h*.49): v.append((x+sd*(w/2-u*cw),yy,z+zz))
            for a in range(n): f.append((a*2,a*2+2,a*2+3,a*2+1))
            cm=bpy.data.materials.get('cm') or mat('cm','#f3d6a0',.9); b=bsdf(cm); b.inputs['Emission Color'].default_value=(1,.55,.20,1); b.inputs['Emission Strength'].default_value=.75
            litobj.append(put(mesh('ct',v,f),cm))
        for dx in (0,): box(.05,.06,h,fr,(x+dx,-.175,z),bev=.008)
        box(w,.06,.05,fr,(x,-.175,z+h*.16),bev=.008); 
        for sd in (-1,1): box(.055,.07,h,fr,(x+sd*w/2,-.17,z),bev=.008); box(w,.07,.055,fr,(x,-.17,z+sd*h/2),bev=.008)
        for k in range(9): tube([(x-.68+k*.17,-.42,z-h/2-.10),(x-.68+k*.17,-.42,z-h/2+.38)],.011,iron)
        tube([(x-.74,-.16,z-h/2+.38),(x-.72,-.42,z-h/2+.38),(x+.72,-.42,z-h/2+.38),(x+.74,-.16,z-h/2+.38)],.018,iron); box(1.5,.38,.05,iron,(x,-.25,z-h/2-.12),bev=.01)
        pos.append(at((0,0,0)) if s.camera else (x,z,w,h))
        pt=bpy.data.lights.new('p','AREA'); pt.energy=9; pt.color=(1,.62,.28); pt.size=1.0; po=bpy.data.objects.new('p',pt); bpy.context.collection.objects.link(po); po.location=(x,-.22,z); po.rotation_euler=(math.pi/2,0,0); litobj.append(po)
        if R.random()<.45:
            for k in range(26): b=lathe([(0,0),(.07,.03),(.05,.09),(0,.11)],bpy.data.materials.get('lf') or mat('lf','#2e5a24',.8),(x+R.uniform(-.55,.55),-.38+R.uniform(-.06,.06),z-h/2+.02+R.uniform(0,.2)),6); b.scale=(R.uniform(.7,1.2),)*3
# ground floor
box(2.6,.2,2.35,emit('door','#ffa04a',1.7),(0,-.03,1.2),bev=0); 
for x in (-1.3,0,1.3): box(.09,.14,2.4,fr,(x,-.15,1.2),bev=.01)
box(2.8,.14,.12,fr,(0,-.15,2.42),bev=.01); box(2.7,.14,.10,fr,(0,-.15,.05),bev=.01)
aw=mesh('aw',[(-1.9,-.02,2.98),(1.9,-.02,2.98),(1.9,-1.25,2.55),(-1.9,-1.25,2.55),(1.9,-1.25,2.33),(-1.9,-1.25,2.33)],[(0,3,2,1),(3,5,4,2)]); put(aw,mat('aw','#7c1f2a',.8)); mod(aw,'SOLIDIFY',thickness=.02)
for x in (-4.3,4.3): box(2.2,.06,1.7,emit('sh%d'%x,'#ffac5c',1.2),(x,-.05,1.45),bev=0); box(2.4,.12,.1,fr,(x,-.1,.58),bev=.01); box(2.4,.12,.1,fr,(x,-.1,2.32),bev=.01); [box(.08,.12,1.75,fr,(x+dx,-.1,1.45),bev=.01) for dx in (-1.15,0,1.15)]
for x in (-2.3,2.3):
    lathe([(0,0),(.12,0),(.14,.3),(.10,.34),(0,.36)],emit('lp','#ffd08a',14) if x<0 else bpy.data.materials['lp'],(x,-.3,2.1),24); box(.05,.3,.05,iron,(x,-.12,2.5),bev=.01)
    lathe([(0,0),(.24,0),(.31,.55),(.28,.55),(.25,.5),(0,.5)],mat('pot','#6b3a24',.8),(x,-.9,0),32)
    for k in range(150): b=lathe([(0,0),(.09,.04),(.06,.12),(0,.15)],bpy.data.materials.get('lf') or mat('lf','#2e5a24',.8),(x+R.gauss(0,.20),-.9+R.gauss(0,.18),1.0+R.gauss(0,.25)),6)
mesh('gr',[(-20,-20,0),(20,-20,0),(20,.2,0),(-20,.2,0)],[(0,1,2,3)]).data.materials.append(bump(mat('pv','#3b3a3e',.35),3,.4,8,.03))
fc=bpy.data.curves.new('t','FONT'); fc.body='HOTEL'; fc.size=.52; fc.extrude=.03; fc.align_x='CENTER'; fc.space_character=1.25; fc.font=bpy.data.fonts.load('/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf'); fo=bpy.data.objects.new('t',fc); bpy.context.collection.objects.link(fo); fo.location=(0,-1.30,3.0); fo.rotation_euler=(math.pi/2,0,0); fc.materials.append(emit('sg','#ffe2b0',3.2))
area((-9,-14,12),(0,0,7),8,330,(.5,.62,1)); area((8,-10,3),(0,0,4),5,120,(1,.55,.4))
c=camera((0,-26,4.4),(0,0,7.05),50); c.rotation_euler=(math.pi/2,0,0); c.data.shift_y=.117; 
P=[]
for x,z,w,h in pos: a=at((x-w/2-.2,-.12,z+h/2+.2)); b=at((x+w/2+.2,-.12,z-h/2-.35)); P.append([a[0],a[1],round(b[0]-a[0],2),round(b[1]-a[1],2)])
print(P[0],P[-1]); json.dump(P,open('hotel.json','w'))
for n,on in ((0,0),(1,1)):
    if len(sys.argv)<3 or str(n) in sys.argv[2]:
        for o in litobj: o.hide_render=not on
        shoot(f'/home/claude/r3d/hotel{n}.png')
