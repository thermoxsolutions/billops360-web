import numpy as np, onnxruntime as ort, sys, time
from PIL import Image
o=ort.SessionOptions(); o.intra_op_num_threads=2
s=ort.InferenceSession('m/isnet-general-use.onnx',o,providers=['CPUExecutionProvider']); inp=s.get_inputs()[0]
for k in sys.argv[1:]:
    t=time.time(); i=Image.open(f'{k}-x4.png').convert('RGB'); a=np.asarray(i.resize((1024,1024),Image.BILINEAR),np.float32)/255-.5
    m=s.run(None,{inp.name:a.transpose(2,0,1)[None]})[0][0,0]; m=(m-m.min())/(m.max()-m.min()); Image.fromarray(np.uint8(m*255)).resize(i.size,Image.LANCZOS).save(f'{k}-m.png'); print(k,round(time.time()-t),flush=True)
