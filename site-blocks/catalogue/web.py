"""The product pages of the shop, from the same words and pictures as the catalogues. Writes web/products.json and web/*.jpg."""
import sys, json, os, re, io
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
os.makedirs('web',exist_ok=True); sys.argv=['gen4.py','no such name']
src=open('gen4.py').read(); REC={}
src=src.replace("def near4(k,h,feats): return","def near4(k,h,feats):\n    REC.setdefault(k,{})['near']=(h,feats); return").replace("def use4(k,h,l): return","def use4(k,h,l):\n    REC.setdefault(k,{})['use']=(h,l); return").replace("def spec4(d):","def spec4(d):\n    REC.setdefault('spec',{})[d['title']]=d")
src=src.replace("def end4(d,mid=None):","def end4(d,mid=None):\n    REC.setdefault('end',{})[d['url']]=(d,mid)")
exec(src)
import studio as S
P=[(2,'tx101','TX101 specifications','tx101','thermal-printer-3-inch-80mm-tx101-2'),(84,'tx102','TX102 specifications','tx102','tx102-84'),(85,'tx103','TX103 specifications','tx103','tx103-85'),(91,'tx501','TX501 specifications','tx501','tx501'),(90,'scan','Barcode scanner specifications','scanner','reads-phone-screens-90'),(3,'tx201','TX201 specifications','tx201','handheld-barcode-scanner-tx201-3'),(7,'tx202','TX202 specifications','tx202','hc-300-7'),(5,'tx301','TX301 specifications','tx301','flip-top-5'),(6,'tx302','TX302 specifications','tx302','coin-tray-6'),(4,'label','TX401 specifications','tx401','gs2208d-4')]
esc=lambda t:t.replace('&','&amp;'); sec=lambda c,x:f'<section class="s_text_block tx-b {c}" data-snippet="s_text_block" data-name="Text"><div class="container-fluid p-0">{x}</div></section>'
def table(g):
    n=[len(r)+1 for _,r in g]; k=min(range(1,len(g)),key=lambda i:abs(sum(n[:i])-sum(n[i:]))) if len(g)>1 else 1
    t=lambda g:'<table class="table tx-spec"><tbody>'+''.join(f'<tr><th colspan="2">{esc(h)}</th></tr>'+''.join(f'<tr><td>{esc(a)}</td><td>{esc(b)}</td></tr>' for a,b in r) for h,r in g)+'</tbody></table>'
    return f'<div class="two"><div>{t(g[:k])}</div><div>{t(g[k:])}</div></div>'
br=lambda t:t.replace('<br>',' ')
VAR='<h2>Four models. Choose by connection.</h2><div class="scroll"><table class="table tx-mod"><thead><tr><th>Model</th><th>USB</th><th>LAN</th><th>Bluetooth</th><th>Serial</th><th>Wi-Fi</th><th>Good for</th></tr></thead><tbody>'+''.join('<tr><td>TX101-'+m+'</td>'+''.join(f'<td class="{"y" if m_ else "n"}">{"Yes" if m_ else "No"}</td>' for m_ in f)+f'<td>{g}</td></tr>' for m,f,g in (('UE',(1,1,0,0,0),'Computer at the counter'),('UEB',(1,1,1,0,0),'Phone and computer'),('UEBS',(1,1,1,1,0),'Older billing machines too'),('UEW',(1,1,0,0,1),'Kitchen, or far from the counter')))+'</tbody></table></div>'
OUT={}
for pid,k,sp,cat,u in P:
    f=f_(k); h,fe=REC[k]['near']; uh,us=REC[k]['use']; e=[v for a,v in REC['end'].items() if a.rstrip('/').endswith(u) or u in a][0][0]; key=COV[k]['key']; st,ls=e['st']
    if k=='scan': key=[('1D','All common barcodes'),('USB','Plug in and scan'),('No driver','Works at once'),('2 years','Warranty')]
    b=sec('dk',f'<div class="pic"><img src="{{{{{f}-near}}}}" alt="{esc(CV[k][7])}, close up" loading="lazy" width="1400" height="1000"/><h2>{h}</h2></div><div class="six">'+''.join(f'<div><h3>{esc(a)}</h3><p>{esc(t)}</p></div>' for a,t in fe)+'</div><div class="nums">'+''.join(f'<div><b>{esc(a)}</b><span>{esc(t)}</span></div>' for a,t in key)+'</div>')
    if k=='tx101': b+=sec('lt',VAR)
    b+=sec('lt','<h2>Specifications</h2>'+table(REC['spec'][sp]['groups']))
    b+=sec('dk',f'<div class="pic"><img src="{{{{{f}-use}}}}" alt="{esc(CV[k][7])} at work" loading="lazy" width="1400" height="1130"/><h2>{uh}</h2></div><div class="six">'+''.join(f'<div><h3>{esc(a)}</h3><p>{esc(t)}</p></div>' for a,t in us)+'</div>')
    b+=sec('lt',f'<h2>{esc(st)}</h2><div class="three">'+''.join(f'<div><h3>{esc(a)}</h3><p>{esc(t)}</p></div>' for a,t in ls)+'</div><h2 class="mt">People ask us</h2><div class="two qa">'+''.join(f'<div><h3>{esc(a)}</h3><p>{esc(t)}</p></div>' for a,t in e['qa'])+'</div>')
    OUT[pid]=dict(k=f,cat=cat,html=b,big=CV[k][0])
    for w,n,q in ((1400,'near',80),(1400,'use',80)):
        i=Image.open(f's/{f}-{n}.jpg'); i=i.resize((w,round(i.height*w/i.width)),Image.LANCZOS); i.save(f'web/{f}-{n}.jpg',quality=q,optimize=True,progressive=True)
    # the shop picture: the machine alone, in soft light
    c=Image.open(f'hq/{f}-cut.png'); W=1400; r=min(W*.80/c.width,W*.78/c.height); c=c.resize((round(c.width*r),round(c.height*r)),Image.LANCZOS); Y,X=np.indices((W,W),float); a=np.zeros((W,W,3)); g=np.clip(1-np.hypot((X-W/2)/(W*.75),(Y-W*.45)/(W*.75)),0,1)[...,None]; a[:]=np.array([228,229,231])*(1-g)+np.array([250,250,250])*g
    x,y=(W-c.width)//2,round(W*.52-c.height/2); B=np.asarray(c,float); al=np.zeros((W,W)); al[y:y+c.height,x:x+c.width]=B[...,3]/255; yy=np.arange(W); low=al*np.clip((yy-y-c.height*.55)/(c.height*.3),0,1)[:,None]
    s=1-(1-nd.gaussian_filter(nd.shift(low,(10,0),order=1),10)*.55)*(1-nd.gaussian_filter(nd.shift(low,(34,6),order=1),36)*.42); a*=1-s[...,None]*.8; q=al[...,None]; col=np.zeros((W,W,3)); col[y:y+c.height,x:x+c.width]=B[...,:3]; a=a*(1-q)+col*q; Image.fromarray(np.uint8(a.clip(0,255))).save(f'web/{f}-main.jpg',quality=88,optimize=True)
    if f+'-bg.jpg' in os.listdir('s'):
        d=Image.open(f's/{f}-bg.jpg').convert('RGB'); l=Image.open(f's/{f}-p.png'); x,fl={'tx101':(34,205),'tx102':(26,203),'tx103':(56,210),'tx501':(58,214),'scan':(50,208),'td302':(30,209),'td301':(21,196),'tx202':(58,208),'tx401l':(36,206),'tx201':(60,208)}[f]; d.paste(l,(round(x*S.MM),round(fl*S.MM)-l.height),l); t=min(round(fl*S.MM)+170-1654,2339-1654); t=max(0,t); d.crop((0,t,1654,t+1654)).resize((1400,1400),Image.LANCZOS).save(f'web/{f}-dark.jpg',quality=86,optimize=True)
# the four plans of the software
font=lambda sz,w: ImageFont.truetype(f'web/m{w}.ttf',sz)
base=Image.open('s/retail-near.jpg').convert('RGB')
for pid,a,t in ((83,'Lifetime','Pay once'),(82,'2 years','TX360 billing software'),(81,'1 year','TX360 billing software'),(80,'1 month','TX360 billing software')):
    im=np.asarray(S.room('#d9481c' if pid==83 else '#2c62e8',620,1500,1654,1654,r=.7,p=.6)); im=Image.fromarray(np.uint8(im.clip(0,255))); n=base.crop((90,300,1654,1180)); n=n.resize((1500,round(n.height*1500/n.width)),Image.LANCZOS)
    import compose as C
    j=Image.open('a/r-till.jpg').convert('RGB'); j=j.resize((1240,round(j.height*1240/j.width)),Image.LANCZOS); m=Image.new('L',j.size,0); ImageDraw.Draw(m).rounded_rectangle((0,0,j.width-1,j.height-1),16,fill=255); fr=Image.new('RGBA',(j.width+28,j.height+28),(0,0,0,0)); ImageDraw.Draw(fr).rounded_rectangle((0,0,fr.width-1,fr.height-1),28,fill=(32,34,40,255)); fr.paste(j,(14,14),m)
    im.paste(fr,((1654-fr.width)//2,690),fr); d=ImageDraw.Draw(im); d.text((827,300),a,font=font(270 if len(a)>7 else 290,800),fill='#fff',anchor='mm'); d.text((827,545),t if pid==83 else 'TX360 billing software',font=font(76,600),fill='#d9dbe0',anchor='mm'); im.resize((1400,1400),Image.LANCZOS).save(f'web/plan-{pid}.jpg',quality=88,optimize=True)
json.dump(OUT,open('web/products.json','w'),ensure_ascii=False); print({k:len(v['html']) for k,v in OUT.items()})
