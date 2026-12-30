"""TX401, the handheld billing machine: 82 mm wide, 254.5 mm tall, 17 mm thick, printer at the top, 5.5 inch screen."""
from lib import *
A='/home/claude/kat/a/'
def rb(w,d,h,r,m,loc,parent,bev=.0015):
    n=14; pts=[]
    for cx,cy,a0 in ((w/2-r,d/2-r,0),(-w/2+r,d/2-r,90),(-w/2+r,-d/2+r,180),(w/2-r,-d/2+r,270)):
        for k in range(n+1): a=math.radians(a0+90*k/n); pts.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    N=len(pts); v=[(x,y,-h/2) for x,y in pts]+[(x,y,h/2) for x,y in pts]; f=[tuple(range(N))[::-1],tuple(range(N,2*N))]+[(i,(i+1)%N,N+(i+1)%N,N+i) for i in range(N)]
    o=mesh('rb',v,f); mod(o,'BEVEL',width=bev,segments=5,limit_method='ANGLE',angle_limit=.9); put(o,m,loc,None,True,parent); mod(o,'WEIGHTED_NORMAL',keep_sharp=True); return o
def smooth(P,n=8):
    N=len(P); o=[]
    for i in range(N):
        a,b,c,d=(Vector(P[(i+k)%N]) for k in (-1,0,1,2))
        for k in range(n): t=k/n; o.append(tuple(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3)))
    return o
def pris(P,w,m,parent,bev):
    N=len(P); v=[(-w/2,*p) for p in P]+[(w/2,*p) for p in P]; f=[tuple(range(N)),tuple(range(N,2*N))[::-1]]+[(i,N+i,N+(i+1)%N,(i+1)%N) for i in range(N)]
    o=mesh('pr',v,f); mod(o,'BEVEL',width=bev,segments=6,limit_method='ANGLE',angle_limit=1.0); put(o,m,None,None,True,parent); mod(o,'WEIGHTED_NORMAL',keep_sharp=True); return o
def handheld(parent,shot,paper=None,L=.135):
    shell=bump(mat('shell','#0f1013',.42,.0,Coat_Weight=.12),900,.05); lidm=bump(mat('lid','#17181c',.34,.0,Coat_Weight=.25),900,.04); blk=mat('hblk','#050506',.10,0,Coat_Weight=1); dark=mat('hdark','#020203',.7); sil=mat('sil','#b9bcc2',.28,1)
    g=empty((0,0,0),parent=parent)
    rb(.082,.196,.0165,.013,shell,(0,.098,0),g,.0045); rb(.0785,.171,.0016,.0105,blk,(0,.0885,.0080),g,.0006)
    # the head: printer lid in front, roll of paper behind
    pris(smooth([(.176,.0060),(.180,.0118),(.196,.0158),(.216,.0162),(.236,.0120),(.2515,.0010),(.2545,-.0120),(.248,-.0270),(.228,-.0355),(.200,-.0355),(.172,-.0260),(.150,-.0095),(.160,.0010)]),.088,lidm,g,.0085)
    box(.066,.0046,.004,dark,(0,.1768,.0078),bev=.0006,parent=g); box(.064,.0010,.0022,sil,(0,.1745,.0092),bev=.0002,parent=g)
    rb(.056,.011,.0010,.002,blk,(0,.1905,.0152),g,.0003).rotation_euler=(.16,0,0)
    # the maker's mark
    t=img('mk',A+'tx-mark.png',.4); n=t.node_tree; i=[x for x in n.nodes if x.type=='TEX_IMAGE'][0]; n.links.new(i.outputs['Alpha'],bsdf(t).inputs['Alpha']); o=mesh('mark',[(-.0115,-.0085,0),(.0115,-.0085,0),(.0115,.0085,0),(-.0115,.0085,0)],[(0,1,2,3)],[(0,0),(1,0),(1,1),(0,1)]); put(o,t,(0,.2135,.01685),(-.035,0,0),True,g)
    for sx,ys in ((1,((.150,.026),(.118,.013),(.086,.030))),(-1,((.110,.018),))):
        for y,l in ys: box(.0022,l,.0052,sil if sx>0 else dark,(sx*.0412,y,.0),bev=.001,parent=g)
    # the back: battery cover, grip, camera with its light, and the speaker
    rb(.066,.118,.0010,.006,lidm,(0,.074,-.0084),g,.0003)
    for k in range(9): box(.050,.0012,.0008,shell,(0,.030+k*.0045,-.0092),bev=.0002,parent=g)
    lathe([(0,.0012),(.0052,.0012),(.0062,.0004),(.0066,0)],blk,(-.012,.1375,-.0092),40,g,rot=(math.pi,0,0)); lathe([(0,.0008),(.0024,.0008),(.0028,0)],sil,(.004,.1375,-.0092),30,g,rot=(math.pi,0,0))
    for k in range(6): box(.0012,.007,.0006,dark,(.016+k*.0024,.1375,-.0086),bev=0,parent=g)
    for k in range(5): box(.0016,.0022,.0022,dark,(-.010+k*.005,.0004,0),bev=0,parent=g)
    m=bpy.data.materials.new('hs'); m.use_nodes=True; b=bsdf(m); T=m.node_tree; im=T.nodes.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(shot); im.interpolation='Cubic'; b.inputs['Base Color'].default_value=(.004,.004,.005,1); b.inputs['Roughness'].default_value=.14; T.links.new(im.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.96
    w,h=.0685,.1218; y=.034; o=mesh('scr',[(-w/2,y,.00895),(w/2,y,.00895),(w/2,y+h,.00895),(-w/2,y+h,.00895)],[(0,1,2,3)],[(0,0),(1,0),(1,1),(0,1)]); put(o,m,parent=g)
    ic=glow2('nav','#cfd2d8',.7)
    tube([(-.004,.0205,.0089),(0,.0238,.0089),(.004,.0205,.0089),(.004,.0170,.0089),(-.004,.0170,.0089)],.00028,ic,g,cyc=True,res=2)
    for k in (-1,0,1): box(.0075,.0005,.0002,ic,(-.0215,.0202+k*.0024,.0089),bev=0,parent=g)
    tube([(.0185,.0222,.0089),(.0245,.0222,.0089),(.0245,.0180,.0089),(.0200,.0180,.0089)],.00028,ic,g,res=2)
    if paper:
        from PIL import Image as I
        n=120; ds=L/n; y,z,th=.1772,.0085,.82; P=[(y,z)]
        for i in range(n):
            u=i/n; s=L*(1-u); k=(-3 if u<.35 else 0)+ (1/(.0135+.02*s))*(1/(1+math.exp((s-.052)/.006))); th+=-abs(k)*ds if k>0 else k*ds; y+=math.cos(th)*ds; z+=math.sin(th)*ds; P.append((y,z))
        W=.0575; v=[];f=[];uv=[]; iw,ih=I.open(paper).size; frac=(L*iw)/(W*ih)
        for p in P: v+=[(-W/2,*p),(W/2,*p)]
        for i in range(n): f.append((i*2,i*2+1,i*2+3,i*2+2)); a,b_=i/n,(i+1)/n; uv+=[(0,a*frac),(1,a*frac),(1,b_*frac),(0,b_*frac)]
        o=mesh('paper',v,f,uv); pm=img('hp',paper,.6); [x for x in pm.node_tree.nodes if x.type=='TEX_IMAGE'][0].extension='EXTEND'; put(o,pm,parent=g)
    return g
def glow2(n,c,p): m=mat(n,'#000000',1); bsdf(m).inputs['Emission Color'].default_value=(*rgb(c),1); bsdf(m).inputs['Emission Strength'].default_value=p; return m
if __name__=='__main__':
    import sys; v=sys.argv[1]; q=len(sys.argv)>2; W,H=900,1300
    reset(W//(3 if q else 1),H//(3 if q else 1),24 if q else 90,exposure=.35,world=(.95,.97,1),ws=.55,transparent=True)
    S={'a':(A+'h-bill.png',A+'h-paper.png',(0,0,0),(.22,-.34,.62)),'f':(A+'h-pay.png',None,(0,0,0),(0,0,.70)),'b':(A+'h-pay.png',None,(0,0,0),(-.30,.22,-.62)),'s':(A+'h-pay.png',None,(0,0,0),(.62,-.10,.28))}[v]
    e=empty(); handheld(e,S[0],S[1]); c=(0,.128 if v!='a' else .148,0); d=S[3]
    cam=camera(tuple(c[i]+d[i]*1.6 for i in range(3)),c,85); cam.data.sensor_fit='VERTICAL'; cam.data.lens=96 if v!='a' else 92
    # keep the machine upright in the picture
    f=(Vector(c)-cam.location).normalized(); up=Vector((0,1,0)); r=f.cross(up).normalized(); u=r.cross(f); cam.rotation_euler=Matrix((r,u,-f)).transposed().to_euler()
    if v=='a': cam.rotation_euler=(Matrix((r,u,-f)).transposed()@Matrix.Rotation(.24,3,'Z')).to_euler()
    for p,w in (((-.7,.5,.8),9),((.8,.7,.5),6),((0,-.5,.9),3),((-.5,.6,-.9),7),((.7,.1,-.7),4)): area(p,(0,.13,0),.7,w)
    shoot(f'/home/claude/r3d/h-{v}{"-q" if q else ""}.png')
