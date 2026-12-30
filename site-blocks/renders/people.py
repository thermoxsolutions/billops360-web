from lib import *
_c={}
def pm(n,*a,**k):
    if n not in _c: _c[n]=mat(n,*a,**k)
    return _c[n]
def clear(): _c.clear()
def person(shirt,skin='#8a5a3b',hair='#120c09',girl=False,desk=False,scale=1,seed=0):
    """Seen from above: head of hair, collar, shoulders, arms."""
    r=random.Random(seed); e=empty(); sk=pm('sk'+skin,skin,.5,0,Subsurface_Weight=.15); cl=pm('cl'+shirt,shirt,.85)
    if 'b' not in cl: bump(cl,55,.5,5,.012); cl['b']=1
    hm=pm('h'+hair,hair,.42)
    if 'b' not in hm:
        hm['b']=1; t=hm.node_tree; c=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(90,7,7); n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=3; n.inputs['Detail'].default_value=8; b=t.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value=.9; b.inputs['Distance'].default_value=.01; t.links.new(c.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],n.inputs[0]); t.links.new(n.outputs[0],b.inputs['Height']); t.links.new(b.outputs[0],bsdf(hm).inputs['Normal'])
    def ball(rx,ry,rz,m,loc,rot=(0,0,0)):
        o=lathe([(math.sin(i/20*math.pi),-math.cos(i/20*math.pi)) for i in range(21)],m,loc,40,e,rot=rot); o.scale=(rx,ry,rz); return o
    ball(.215,.125,.20,cl,(0,0,1.02)); ball(.10,.095,.09,cl,(-.165,.0,1.10)); ball(.10,.095,.09,cl,(.165,0,1.10))
    for s in (-1,1):
        tube([(s*.185,.0,1.10),(s*.225,.12,.98),(s*.19,.25,.86)],.052,cl,e); tube([(s*.19,.25,.86),(s*.13,.34,.82),(s*.07,.40,.80)],.036,sk,e,taper=(1.05,.9,.75)); ball(.034,.05,.02,sk,(s*.055,.43,.805),(0,0,s*.4))
    ball(.058,.055,.07,sk,(0,.0,1.20)); tube([(-.075,-.04,1.215),(-.06,.055,1.20),(0,.085,1.185),(.06,.055,1.20),(.075,-.04,1.215)],.017,cl,e)
    ball(.082,.103,.118,sk,(0,.022,1.335)); ball(.0905,.108,.108,hm,(0,-.004,1.358)); ball(.012,.03,.03,sk,(-.086,.01,1.325)); ball(.012,.03,.03,sk,(.086,.01,1.325))
    if girl:
        for s in (-1,1): tube([(s*.075,-.06,1.32),(s*.125,-.10,1.24),(s*.13,-.10,1.12),(s*.12,-.06,1.02)],.026,hm,e,taper=(1,1.1,.9,.6)); box(.05,.022,.03,pm('rib','#b3202a',.5),(s*.118,-.095,1.25),(0,0,.4*s),bev=.008,parent=e)
    e.rotation_euler=(0,0,r.uniform(-.16,.16)); return e
