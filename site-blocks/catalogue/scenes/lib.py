import bpy, math, random, json, os
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
R=random.Random(7)
def reset(w,h,samples=96,exposure=0.0,world=(.9,.93,1.0),ws=.35,transparent=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.max_bounces=8
    s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=.02
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.film_transparent=transparent
    s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'; s.view_settings.exposure=exposure
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True
    bg=[n for n in wd.node_tree.nodes if n.type=='BACKGROUND'][0]; bg.inputs[0].default_value=(*world,1); bg.inputs[1].default_value=ws
    return s
def rgb(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c)
def mat(name,color='#888888',rough=.5,metal=0,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=[n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'][0]
    b.inputs['Base Color'].default_value=(*rgb(color),1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    for a,v in k.items():
        b.inputs[a.replace('_',' ')].default_value=v
    return m
def bsdf(m): return [n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'][0]
def bump(m,scale=200,strength=.1,detail=6,dist=.002):
    t=m.node_tree; n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail
    c=t.nodes.new('ShaderNodeTexCoord'); t.links.new(c.outputs['Object'],n.inputs['Vector'])
    b=t.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value=strength; b.inputs['Distance'].default_value=dist
    t.links.new(n.outputs[0],b.inputs['Height']); t.links.new(b.outputs[0],bsdf(m).inputs['Normal']); return m
def wood(name,a,b,scale=1.0,rough=.38,axis='X',planks=None,coat=.0):
    m=mat(name,a,rough); t=m.node_tree; L=t.links.new; N=t.nodes.new
    co=N('ShaderNodeTexCoord'); mp=N('ShaderNodeMapping'); L(co.outputs['Object'],mp.inputs[0])
    st=(1,14,14) if axis=='X' else (14,1,14)
    mp.inputs['Scale'].default_value=[x*scale for x in st]
    vec=mp.outputs[0]
    if planks:
        br=N('ShaderNodeTexBrick'); br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=planks[0]; br.inputs['Row Height'].default_value=planks[1]; br.inputs['Mortar Size'].default_value=.0016; br.inputs['Bias'].default_value=0
        br.inputs['Color1'].default_value=(0,0,0,1); br.inputs['Color2'].default_value=(1,1,1,1); br.inputs['Mortar'].default_value=(.5,.5,.5,1)
        m2=N('ShaderNodeMapping'); m2.inputs['Rotation'].default_value=(0,0,0 if axis=='X' else math.pi/2); L(co.outputs['Object'],m2.inputs[0]); L(m2.outputs[0],br.inputs['Vector'])
        ad=N('ShaderNodeVectorMath'); ad.operation='ADD'; sc=N('ShaderNodeVectorMath'); sc.operation='SCALE'; sc.inputs[3].default_value=37; L(br.outputs[0],sc.inputs[0]); L(mp.outputs[0],ad.inputs[0]); L(sc.outputs[0],ad.inputs[1]); vec=ad.outputs[0]
    n=N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=1.6; n.inputs['Detail'].default_value=9; n.inputs['Roughness'].default_value=.62; n.inputs['Distortion'].default_value=.7; L(vec,n.inputs['Vector'])
    r=N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.33; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=(*rgb(b),1); r.color_ramp.elements[1].color=(*rgb(a),1); L(n.outputs[0],r.inputs[0])
    out=r.outputs[0]
    if planks:
        hs=N('ShaderNodeHueSaturation'); L(out,hs.inputs['Color']); mr=N('ShaderNodeMapRange'); mr.inputs[3].default_value=.72; mr.inputs[4].default_value=1.18; L(br.outputs[0],mr.inputs[0]); L(mr.outputs[0],hs.inputs['Value']); out=hs.outputs[0]
        mx=N('ShaderNodeMix'); mx.data_type='RGBA'; L(br.outputs['Fac'],mx.inputs[0]); L(out,mx.inputs[6]); mx.inputs[7].default_value=(*rgb('#120a06'),1); out=mx.outputs[2]
    L(out,bsdf(m).inputs['Base Color'])
    bp=N('ShaderNodeBump'); bp.inputs['Strength'].default_value=.12; bp.inputs['Distance'].default_value=.002; L(n.outputs[0],bp.inputs['Height']); L(bp.outputs[0],bsdf(m).inputs['Normal'])
    if coat: bsdf(m).inputs['Coat Weight'].default_value=coat; bsdf(m).inputs['Coat Roughness'].default_value=.12
    return m
def img(name,path,rough=.5,**k):
    m=mat(name,'#ffffff',rough,**k); t=m.node_tree; i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(path); i.interpolation='Cubic'; t.links.new(i.outputs[0],bsdf(m).inputs['Base Color']); return m
def put(o,m=None,loc=None,rot=None,smooth=True,parent=None):
    if m is not None:
        o.data.materials.clear(); o.data.materials.append(m)
    if loc is not None: o.location=loc
    if rot is not None: o.rotation_euler=rot
    if smooth and o.type=='MESH':
        for p in o.data.polygons: p.use_smooth=True
    if parent: o.parent=parent
    return o
def mesh(name,v,f,uv=None):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    if uv:
        l=me.uv_layers.new(name='UVMap')
        for i,c in enumerate(uv): l.data[i].uv=c
    return o
def mod(o,kind,**k):
    m=o.modifiers.new(kind,kind)
    for a,v in k.items(): setattr(m,a,v)
    return m
def box(sx,sy,sz,m,loc=(0,0,0),rot=(0,0,0),bev=.004,seg=3,parent=None):
    x,y,z=sx/2,sy/2,sz/2
    o=mesh('box',[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    if bev: mod(o,'BEVEL',width=bev,segments=seg,limit_method='ANGLE'); 
    put(o,m,loc,rot,True,parent); mod(o,'WEIGHTED_NORMAL',keep_sharp=True); return o
def lathe(prof,m,loc=(0,0,0),seg=64,parent=None,sub=False,rot=(0,0,0)):
    v=[];f=[];n=len(prof)
    for i in range(seg):
        a=2*math.pi*i/seg
        for r,z in prof: v.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(seg):
        j=(i+1)%seg
        for k in range(n-1): f.append((i*n+k,j*n+k,j*n+k+1,i*n+k+1))
    o=mesh('lathe',v,f); 
    if sub: mod(o,'SUBSURF',levels=1,render_levels=2)
    return put(o,m,loc,rot,True,parent)
def tube(pts,r,m,parent=None,cyc=False,res=5,taper=None,loc=(0,0,0),rot=(0,0,0)):
    c=bpy.data.curves.new('tube','CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=res; c.resolution_u=16; c.use_fill_caps=True
    s=c.splines.new('NURBS'); s.points.add(len(pts)-1)
    for i,p in enumerate(pts): s.points[i].co=(*p,1); s.points[i].radius=(taper[i] if taper else 1)
    s.use_endpoint_u=not cyc; s.use_cyclic_u=cyc; s.order_u=min(4,len(pts))
    o=bpy.data.objects.new('tube',c); bpy.context.collection.objects.link(o); o.data.materials.append(m); o.location=loc; o.rotation_euler=rot
    if parent: o.parent=parent
    return o
def empty(loc=(0,0,0),rot=(0,0,0),parent=None):
    o=bpy.data.objects.new('e',None); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=rot
    if parent: o.parent=parent
    return o
def copy_tree(o,parent=None,loc=None,rot=None):
    n=o.copy(); bpy.context.collection.objects.link(n)
    if parent is not None: n.parent=parent
    if loc is not None: n.location=loc
    if rot is not None: n.rotation_euler=rot
    for c in o.children: copy_tree(c,n)
    return n
def area(loc,look,size,power,color=(1,1,1),sy=None):
    d=bpy.data.lights.new('a','AREA'); d.energy=power; d.color=color; d.size=size
    if sy: d.shape='RECTANGLE'; d.size_y=sy
    o=bpy.data.objects.new('a',d); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def camera(loc,look,lens=50,dof=None,fstop=5.6,ortho=None):
    d=bpy.data.cameras.new('c'); d.lens=lens; o=bpy.data.objects.new('c',d); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.camera=o
    if ortho: d.type='ORTHO'; d.ortho_scale=ortho
    if dof: d.dof.use_dof=True; d.dof.focus_distance=dof; d.dof.aperture_fstop=fstop
    return o
def at(p):
    s=bpy.context.scene; bpy.context.view_layer.update(); c=world_to_camera_view(s,s.camera,Vector(p)); return [round(c.x*100,2),round((1-c.y)*100,2)]
def shoot(path,samples=None):
    s=bpy.context.scene
    if samples: s.cycles.samples=samples
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA' if s.render.film_transparent else 'RGB'; s.render.filepath=path; bpy.ops.render.render(write_still=True)
def show(objs,on):
    for o in objs:
        o.hide_render=not on
        show(o.children,on)
