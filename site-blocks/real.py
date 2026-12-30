"""Puts the traced sheet, its shadows and the shape of the curl into real.js."""
import base64, io, json, sys
from PIL import Image
D='/home/claude/r3d/'
def uri(p, size=None, q=80):
    i=Image.open(D+p).convert('RGBA')
    if size: i=i.resize(size, Image.LANCZOS)
    b=io.BytesIO(); i.save(b,'WEBP',quality=q,method=6); return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
g=json.load(open(D+'paper.json'))
A={'geo':g,'sheet':uri('sheet.png',q=84),'shade':[[L,uri(f'shade-{int(L*100)}.png',q=60)] for L in (.3,.6,.95,1.3,1.65,2.0)]}
s=open('real.src.js').read(); s=s.replace('/*ASSETS*/{}',json.dumps(A,separators=(',',':'))); open('real.js','w').write(s); print(len(s))
