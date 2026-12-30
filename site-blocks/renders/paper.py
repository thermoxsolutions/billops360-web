import sys; sys.path.insert(0,'/home/claude/r3d')
from lib import *
from mathutils import noise
# metres x 10. Paper 58 mm wide, mouth along X, viewer towards -Y.
W=.58; LMAX=2.05
def th(s): return math.radians(97+ 58*(1-math.exp(-s/1.15)) + 13*max(0,s-.55))
def curve(n=260):
    y=z=0; o=[(0,0,0)]
    for i in range(n):
        s=(i+.5)*LMAX/n; t=th(s); y+=-math.cos(t)*LMAX/n; z+=math.sin(t)*LMAX/n; o.append(((i+1)*LMAX/n,y,z))
    return o
C=curve()
def sheet(L,m):
    v=[];f=[];nx=28; rows=[c for c in C if c[0]<=L+1e-6]
    for s,y,z in rows:
        t=th(s); 
        for i in range(nx+1):
            u=i/nx*2-1; d=(.010*(u*u-.35)*min(1,s*3)+noise.noise((u*1.7,s*1.9,3))*.030*min(1,s*1.6)+noise.noise((u*5,s*4,8))*.0045)
            v.append((u*W/2,y+math.sin(t)*d,z+math.cos(t)*d))
    for j in range(len(rows)-1):
        for i in range(nx): a=j*(nx+1)+i; f.append((a,a+1,a+nx+2,a+nx+1))
    return put(mesh('p',v,f),m)
def world(tr,w,h,sm):
    s=reset(w,h,sm,exposure=0,world=(.96,.98,1),ws=.66,transparent=tr); s.view_settings.view_transform='Standard'; s.view_settings.look='None'
    area((-4.6,-.6,3.4),(0,.2,.6),1.3,138,(1,.98,.95)); area((3.4,-1.2,2.6),(0,.2,.6),2.2,20,(.93,.96,1))
    c=camera((-1.05,-6.0,7.0),(0,.44,.67),143); bpy.context.view_layer.update()
    a=at((-W/2,0,0)); b=at((W/2,0,0)); ang=math.atan2((b[1]-a[1])*h/100,(b[0]-a[0])*w/100); c.rotation_euler=(c.rotation_euler.to_matrix() @ Matrix.Rotation(-ang,3,'Z')).to_euler(); return s
def lid(m,catch):
    # what lies behind the mouth: the paper cover, a dark hump
    v=[];f=[];n=30
    for i in range(n+1):
        t=i/n; y=.03+t*1.35; z=-.03+.16*math.sin(min(1,t*1.15)*math.pi)**.8-(.35*max(0,t-.8))
        v+=[(-.62,y,z),(.62,y,z)]
    for i in range(n): f.append((i*2,i*2+1,i*2+3,i*2+2))
    o=put(mesh('lid',v,f),m); o.is_shadow_catcher=catch; q=box(1.5,.9,.1,m,(0,-.47,-.075),bev=.02); q.is_shadow_catcher=catch; return o
w,h=760,900
Q=len(sys.argv)>1; s=world(True,w//(2 if Q else 1),h//(2 if Q else 1),40 if Q else 200)
pm=bump(mat('paper','#fbfaf6',.55,0,Specular_IOR_Level=.35,Subsurface_Weight=.12),120,.05,8,.002); dk=mat('dk','#1a1a1c',.45)
p=sheet(LMAX,pm); l=lid(dk,False); l.hide_render=False
pts=[[round(sv,4)]+at((-W/2,y,z))+at((W/2,y,z)) for sv,y,z in C[::4]]
json.dump({'w':w,'h':h,'pts':pts},open('paper.json','w')); print(pts[0],pts[-1])
for o in bpy.data.objects:
    if o.type=='MESH' and o is not p: o.visible_camera=False
shoot('/home/claude/r3d/sheet.png')
if Q: sys.exit()
for L in (.3,.6,.95,1.3,1.65,2.0):
    s=world(True,w//2,h//2,90); d=mat('dk','#1a1a1c',.5); p=sheet(L,mat('paper','#fbfaf6',.6)); p.visible_camera=False; lid(d,True); shoot(f'/home/claude/r3d/shade-{int(L*100)}.png')
