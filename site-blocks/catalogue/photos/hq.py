"""Each product photo: brought to its own size, made four times larger, and cut out with a matting model."""
import numpy as np, torch, onnxruntime as ort, sys, time
from PIL import Image
from spandrel import ModelLoader
T='/tmp/claude-tool-results/11206536-ece9-55d7-8d54-68ae7698dd05/mcp-claude-in-chrome-blob-'
S={'tx101':(T+'1798626075886-9vhxij-9ac80da9.png',569),'scan':(T+'1798626100369-op6l81-a2193f4f.png',500),'scanf':(T+'1798627906125-kycx6x-b3160eba.png',526),'scans':(T+'1798627906125-yppc3q-f1789c72.png',526),
 'tx102':('/home/claude/billops360-web/site-blocks/img/printer-2-inch.webp',760),'td302':(T+'1798627884668-7x5q3l-0d1d377b.png',366),'td301':(T+'1798627884669-06r7rx-9de83665.png',490),'td302b':(T+'1798627884669-ewzthh-557b6a45.png',290),'td301b':(T+'1798627884670-wmcqvs-871754f8.png',434)}
torch.set_num_threads(2); up=ModelLoader().load_from_file('m/RealESRGAN_x4plus.pth').eval()
def x4(i):
    a=torch.from_numpy(np.asarray(i,np.float32)/255).permute(2,0,1)[None]; H,W=a.shape[2:]; o=torch.zeros(1,3,H*4,W*4); t=192; p=12
    with torch.no_grad():
        for y in range(0,H,t):
            for x in range(0,W,t):
                y0,x0=max(0,y-p),max(0,x-p); y1,x1=min(H,y+t+p),min(W,x+t+p); r=up(a[:,:,y0:y1,x0:x1]); o[:,:,y*4:min(H,y+t)*4,x*4:min(W,x+t)*4]=r[:,:,(y-y0)*4:(y-y0)*4+(min(H,y+t)-y)*4,(x-x0)*4:(x-x0)*4+(min(W,x+t)-x)*4]
    return Image.fromarray(np.uint8(o[0].permute(1,2,0).clamp(0,1).numpy()*255+.5))
for k in (sys.argv[1:] or S):
    f,w=S[k]; t=time.time(); i=Image.open(f).convert('RGB'); W,H=i.size
    if 'claude-tool' in f: i=i.crop((4,4,W-4,H-4))
    i=i.resize((w,round(i.height*w/i.width)),Image.LANCZOS); big=x4(i); big.save(f'{k}-x4.png'); print(k,big.size,round(time.time()-t),flush=True)
