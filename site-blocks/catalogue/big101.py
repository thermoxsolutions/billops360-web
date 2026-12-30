"""TX101 with an empty slot, standing on its own soft shadow, for the paper that prints on the website. python3 big101.py OUT.webp"""
import sys
src=open('final.py').read(); exec(src.split('P=Image.open')[0])
W,H=S[0],S[1]+120; c=clean(a,al); body=np.zeros((H,W,4)); body[:S[1],:,:3]=c; body[:S[1],:,3]=al
def sh(p,s,o): return nd.gaussian_filter(poly((W,H),p,1),s)*o
g=np.maximum(sh([(240,1700),(655,2175),(1500,2010),(2020,1905),(2060,1800),(800,1700)],34,.62),sh([(260,1720),(650,2230),(1500,2060),(2130,1900),(2150,1700),(800,1650)],70,.34))
A=body[...,3]+g*(1-body[...,3]); C=(body[...,:3]*body[...,3:]+np.array([14,13,16])*(g*(1-body[...,3]))[...,None])/np.maximum(A,1e-4)[...,None]
Image.fromarray(np.uint8(np.dstack([C.clip(0,255),A*255])),'RGBA').resize((1100,round(1100*H/W)),Image.LANCZOS).save(sys.argv[1],quality=88,method=6); print(W,H)
