import re; exec(open('final.py').read().split('# TX101')[0])
a=rd('tx501-x4.png'); S=(a.shape[1],a.shape[0]); m=mt('tx501-m.png'); L=a.mean(2); q=lambda P:[(x*4,y*4) for x,y in P]
out=poly(S,q([(279,143),(287,170),(296,193),(451,196),(446,170),(441,140),(441,112),(447,84),(456,62),(468,39),(478,20),(250,10),(250,100)]),.8)
body=nd.binary_fill_holes(m>.5); al=np.where(nd.binary_erosion(body,iterations=10),1,np.clip((226-L)/60,0,1)*np.clip((m-.1)/.25,0,1)); scr_=poly(S,q([(255,245),(449,253.5),(277,687),(80,618)]),.8)
al=np.maximum(al,scr_)*(1-out); al=nd.gaussian_filter(big(al),.8)
s=np.asarray(Image.open('../a/h-kot.png').convert('RGB').resize((1170,2080),Image.LANCZOS),np.float32); M=cv2.getPerspectiveTransform(np.float32([(0,0),(1170,0),(1170,2080),(0,2080)]),np.float32(q([(254.5,244.8),(449.2,253.3),(277.2,687.2),(79.6,617.8)])))
t=cv2.warpPerspective(s,M,S,flags=cv2.INTER_AREA); w=cv2.GaussianBlur(cv2.erode(cv2.warpPerspective(np.ones((2080,1170),np.float32),M,S),np.ones((3,3))),(0,0),1)[...,None]
Y,X=np.indices(L.shape); g=np.clip(1.0-.07*(Y/S[1]),0,1)[...,None]; a=clean(a,al)*(1-w)+t*g*w
P=np.asarray(Image.open('p501.png'),float); H,W=S[1]+400,3200; B=np.zeros((H,W,4)); B[400:,:S[0],:3]=a; B[400:,:S[0],3]=al; p=P[:H]; pa=p[...,3]/255
sh=nd.gaussian_filter(np.roll(np.roll(pa,26,1),20,0),16)*.6; col=B[...,:3]*(1-np.clip(sh,0,.75)[...,None]*(1-np.pad(w[...,0],((400,0),(0,W-S[0])))[...,None])); A=pa+B[...,3]*(1-pa); C=(p[...,:3]*pa[...,None]+col*(B[...,3]*(1-pa))[...,None])/np.maximum(A,1e-4)[...,None]
o=Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A*255])),'RGBA'); o=o.crop(o.getchannel('A').point(lambda v:255*(v>10)).getbbox()); o.save('tx501-cut.png'); print(o.size)
