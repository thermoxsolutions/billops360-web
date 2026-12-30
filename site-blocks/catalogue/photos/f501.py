"""TX501: the photographed machine. The paper is the photograph's own sheet with our bill printed along it. python3 f501.py [screen.png name]"""
import re,sys; exec(open('final.py').read().split('# TX101')[0])
SCR=sys.argv[1] if len(sys.argv)>1 else '../a/h-kot.png'; NAME=sys.argv[2] if len(sys.argv)>2 else 'tx501'
a=rd('tx501-x4.png'); S=(a.shape[1],a.shape[0]); m=mt('tx501-m.png'); L=a.mean(2); q=lambda P:[(x*4,y*4) for x,y in P]
e=lambda P:[(1000+x*2800/2576,y*2800/2576) for x,y in P]
# the edges of the sheet, foot first, and how far along the paper each pair is
LE=[(172,708),(150,652),(128,600),(113,530),(110,485),(111,438),(113,390),(117,345),(124,300),(135,260),(150,225),(170,190),(197,157),(228,129),(262,109)]
RE=[(742,718),(722,660),(711,600),(706,530),(706,485),(709,438),(713,390),(719,345),(728,300),(739,260),(753,225),(768,190),(785,160),(801,134),(820,114)]
fs=[.78,.86,.93,.97,1,1,1,1,.97,.92,.85,.72,.55,.38]; t=[0]
for i in range(14): t.append(t[-1]+((LE[i][1]-LE[i+1][1])+(RE[i][1]-RE[i+1][1]))/2/fs[i]/595)
from scipy.interpolate import PchipInterpolator, splprep, splev
def smooth(P,n=90):
    P=np.array(P,float); d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; k,_=splprep(P.T,u=d,s=len(P)*3.0,k=3); return [tuple(p) for p in np.array(splev(np.linspace(0,d[-1],n),k)).T]
t=list(PchipInterpolator(np.linspace(0,1,15),t)(np.linspace(0,1,90)))
LE,RE=smooth(e(LE)),smooth(e(RE)); top=e([(300,97),(420,90),(560,89),(700,93),(780,102)])
face=poly(S,LE+top+RE[::-1],1.2)
body=nd.binary_fill_holes(m>.5); out=poly(S,e([(-40,-60),(-40,560),(60,560),(112,532)])+LE[25:]+top+e([(800,120),(803,60),(800,-60)]),.8)
al=np.where(nd.binary_erosion(body,iterations=10),1,np.clip((226-L)/60,0,1)*np.clip((m-.1)/.25,0,1)); scr_=poly(S,q([(255,245),(449,253.5),(277,687),(80,618)]),.8)
al=np.maximum(al,scr_)*(1-out*(1-face)); al=nd.gaussian_filter(big(al),.8)
s=np.asarray(Image.open(SCR).convert('RGB').resize((1170,2080),Image.LANCZOS),np.float32); M=cv2.getPerspectiveTransform(np.float32([(0,0),(1170,0),(1170,2080),(0,2080)]),np.float32(q([(254.5,244.8),(449.2,253.3),(277.2,687.2),(79.6,617.8)])))
tt=cv2.warpPerspective(s,M,S,flags=cv2.INTER_AREA); w=cv2.GaussianBlur(cv2.erode(cv2.warpPerspective(np.ones((2080,1170),np.float32),M,S),np.ones((3,3))),(0,0),1)[...,None]
Y,X=np.indices(L.shape); g=np.clip(1.0-.07*(Y/S[1]),0,1)[...,None]; a=clean(a,al)*(1-w)+tt*g*w
# without paper: the cover over the roll, between its two cheeks
lid=poly(S,smooth(e([(172,716),(150,652),(122,590),(116,500),(140,420),(200,350),(290,300),(420,268),(560,252),(700,240)]))+e([(738,235),(716,330),(704,480),(712,620),(746,724)]),1.2); yy=np.clip((Y-240*1.087)/(480*1.087),0,1); xx=np.clip((X-1100)/760,0,1)
lc=(26+34*np.exp(-((yy-.30-.12*(1-xx))/.17)**2)+10*xx)*(1-.55*np.clip((yy-.86)/.14,0,1)); base=a*(1-lid[...,None])+np.dstack([lc,lc,lc*1.05])*lid[...,None]; bal=np.maximum(al*(1-face),lid)
cheek=(m>.5)&(L<140)&(lid>0); 
def cut(col,A,n):
    o=Image.fromarray(np.uint8(np.dstack([col.clip(0,255),A*255])),'RGBA'); o.save(n+'.png'); return o
cut(base,np.maximum(bal,al*(1-face)),NAME+'-bare')
# the sheet
qp=[];v=[]
for (lx,ly),(rx,ry),k in zip(LE,RE,t):
    for u in np.linspace(0,1,33): bow=-14*np.sin(np.pi*u)*max(0,(k-.95))/.5; qp.append((lx+(rx-lx)*u,ly+(ry-ly)*u+bow)); v.append((u,k))
x0,x1,y0,y1=1080,1920,60,800; gy,gx=np.mgrid[y0:y1,x0:x1]; uu=griddata(np.array(qp),np.array(v)[:,0],(gx,gy),'cubic'); kk=griddata(np.array(qp),np.array(v)[:,1],(gx,gy),'cubic'); kk=np.where(np.isnan(kk),1.45,kk); uu=np.where(np.isnan(uu),.5,uu)
sh=1-.30*np.exp(-kk/.035)-.10*np.exp(-kk/.16)-.26*np.clip((kk-1.05)/.42,0,1)**1.5-.05*np.clip((.12-uu)/.12,0,1)-.10*np.clip((uu-.86)/.14,0,1)*np.clip(1-kk/.9,0,1); sh=nd.gaussian_filter(sh,2)
P=np.dstack([sh*252,sh*251.5,sh*250])
B=np.asarray(Image.open(sys.argv[3] if len(sys.argv)>3 else 'ink3.png').getchannel('A'),float)/255; bh,bw=B.shape; print('sheet',t[-1],'bill',bh/bw*384/464)
mx=((uu-.5)*464/384+.5)*bw; my=bh-(kk-(.20 if len(sys.argv)>3 else .075))*464/384*bw; k_=max(1,bw/700); Bs=nd.gaussian_filter(B,k_*.45)
ink=cv2.remap(Bs.astype(np.float32),mx.astype(np.float32),my.astype(np.float32),cv2.INTER_LINEAR,borderValue=0)[...,None]; P=P*(1-ink*.9)+np.array([34,32,42])*ink*.9
f=face[y0:y1,x0:x1,None]; a[y0:y1,x0:x1]=a[y0:y1,x0:x1]*(1-f)+P*f; al=np.maximum(al,face)
o=cut(a,al,'/tmp/x'); o=o.crop(o.getchannel('A').point(lambda v:255*(v>10)).getbbox()); o.save(NAME+'-cut.png'); print(o.size)
