"""TX102: the roll that came with the photo goes, the lid behind it is filled in, and the new bill goes over."""
exec(open('final.py').read().split('# TX101')[0])
a=rd('tx102-x4.png'); S=(a.shape[1],a.shape[0])
old=poly(S,[(1225,795),(1255,660),(1285,540),(1322,430),(1385,310),(1475,212),(1560,150),(1610,122),(1665,114),(1712,128),(2085,352),(2165,392),(2208,440),(2226,520),(2212,610),(2160,708),(2095,785),(2012,820),(1935,812),(1870,760),(1838,705),(1795,740),(1742,865),(1700,965),(1664,1092),(1640,1090)],2)
lid=poly(S,[(1225,800),(1262,560),(1318,440),(1560,325),(1660,292),(1730,290),(1800,310),(2230,538),(2300,585),(2300,1000),(1640,1100)],1.2)
ex=(old>.02); ok=(~ex&(np.indices(ex.shape)[1]>1690)&(a[...,2]-a[...,0]>25)&(a.mean(2)<190)).astype(float)
f=np.zeros_like(a); W=np.zeros(ex.shape)
for s in (300,150,80,40,18):
    g=nd.gaussian_filter(ok,s); v=np.dstack([nd.gaussian_filter(a[...,c]*ok,s) for c in range(3)])/np.maximum(g,1e-5)[...,None]; w=np.clip(g/.12,0,1)[...,None]; f=v if s==300 else f*(1-w)+v*w
Y,X=np.indices(ex.shape); edge=np.clip((X-1300)/900,0,1); f=f*(.80+.20*edge)[...,None]
# the rim of the lid catches a little light, as it does beside the paper
rimv=np.clip(lid-nd.gaussian_filter(lid,9),0,1)*2.2; f=f+(rimv*46)[...,None]*np.array([.5,.7,1.2])
w=nd.gaussian_filter(ex.astype(float),1.2)[...,None]; b=a*(1-w)+f*w
m=mt('tx102-m.png'); L=b.mean(2); hard=nd.binary_fill_holes(m>.5)&~ex; al=np.where(nd.binary_erosion(nd.binary_fill_holes(m>.5),iterations=12)&~ex,1,np.clip((205-L)/80,0,1)*np.clip((m-.15)/.3,0,1)); al=np.where(ex,lid,al); al=nd.gaussian_filter(big(al),.8); b=clean(b,al,5)
P=np.asarray(Image.open('p102.png'),float); H,WW=S[1]+400,3300; B=np.zeros((H,WW,4)); B[400:,:S[0],:3]=b; B[400:,:S[0],3]=al; p=np.zeros((H,WW,4)); q=min(H,P.shape[0]); p[:q]=P[:q]; pa=p[...,3]/255
sh=nd.gaussian_filter(np.roll(np.roll(pa,70,1),66,0),30)*.55+nd.gaussian_filter(np.roll(np.roll(pa,16,1),14,0),9)*.35; col=B[...,:3]*(1-np.clip(sh,0,.8)[...,None]); A=pa+B[...,3]*(1-pa); C=(p[...,:3]*pa[...,None]+col*(B[...,3]*(1-pa))[...,None])/np.maximum(A,1e-4)[...,None]
o=Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A*255])),'RGBA'); o=o.crop(o.getchannel('A').point(lambda v:255*(v>10)).getbbox()); o.save('tx102-cut.png'); print(o.size)
