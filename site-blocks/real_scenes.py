"""Turns the renders in /home/claude/r3d into web pictures and writes real.json, the
data-real of each scene (positions in % of the picture). {{r-NAME}} stands for a picture."""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
D = "/home/claude/r3d/"; O = D + "out/"; J = lambda n: json.load(open(D + n + ".json"))
def put(src, name, crop=None, size=None, q=82):
    if not os.path.exists(D + src): print('missing', src); return None
    i = Image.open(D + src); i = i.convert('RGBA' if i.mode == 'RGBA' and i.getextrema()[3][0] < 255 else 'RGB')
    if crop: w, h = i.size; i = i.crop((round(w*crop[0]/100), round(h*crop[1]/100), round(w*crop[2]/100), round(h*crop[3]/100)))
    if size: i = i.resize((size, round(i.height*size/i.width)), Image.LANCZOS)
    i.save(O + f'txr-{name}.webp', quality=q, method=6); return i.size
R = lambda n: '{{r-%s}}' % n
for n in (0, 1, 2): put(f'rest{n}.png', f'rest{n}', (0, 5, 100, 97))
CUT = 2.5
put('shop.png', 'shop', (0, CUT, 100, CUT + 95), q=86)
for k in ('tea', 'soap', 'bisc', 'atta', 'oil', 'rice'):
    import re
    codes = json.load(open(D + 'codes.json')); b = codes[k]; i = Image.open(D + f'l_{k}.png').convert('RGB').crop(b); i = i.resize((360, round(i.height*360/i.width)), Image.LANCZOS); i.save(O + f'txr-code-{k}.webp', quality=88)
lot = np.asarray(Image.open(D + 'lot.png').convert('RGB'), float).copy(); g = np.random.default_rng(2)
road = (np.ptp(lot, axis=2) < 34) & (lot.mean(2) < 150); black = lot.max(2) < 24; black[80:920] = False; lot[black] = (214, 212, 208)
def rough(s, k): n = np.asarray(Image.fromarray(np.uint8(np.clip(g.normal(128, 42, lot.shape[:2]), 0, 255))).filter(ImageFilter.GaussianBlur(s)), float); return (n - n.mean())/n.std()*k
grit = rough(.5, 7) + rough(1.3, 5) + rough(5, 3); lot += (grit*(road*1. + ~road*.25))[..., None]
Image.fromarray(np.uint8(np.clip(lot, 0, 255))).save(O + 'lot.png'); put('out/lot.png', 'lot', q=78); cars = ['red', 'white', 'blue', 'silver', 'green']
for c in cars: put(f'car-{c}.png', f'car-{c}', size=200, q=86)
bus = None
for n in (0, 1):
    i = Image.open(D + f'bus{n}.png').convert('RGBA'); k = i.width/1540; box = [round(v*k) for v in (36, 30, 1505, 570)]   # nothing may show outside the rounded corners
    body = Image.new('L', (i.width*2, i.height*2), 0); ImageDraw.Draw(body).rounded_rectangle([v*2 for v in box], round(78*k)*2, fill=255); body = np.asarray(body.resize(i.size, Image.LANCZOS))
    a = np.asarray(i).copy(); inside = np.zeros(a.shape[:2], bool); inside[box[1]:box[3], box[0]:box[2]] = True; a[..., 3] = np.where(inside, np.minimum(a[..., 3], body), a[..., 3]); Image.fromarray(a).save(O + f'bus{n}.png')
    bus = put(f'out/bus{n}.png', f'bus{n}', q=84) or bus
    put(f'school{n}.png', f'school{n}'); put(f'hotel{n}.png', f'hotel{n}')
ct = put('counter.png', 'counter', (0, 2, 100, 82), q=84); put('bag.png', 'bag', q=86)
# the road: tar with a dashed line down the middle and a solid one at the edge; repeats every 660
rng = np.random.default_rng(4); W, H = 660, 800
f = rng.normal(0, 1, (H, W)); a = np.zeros((H, W))
for s, k in ((1, 7), (2, 5), (7, 4), (40, 5)):
    t = np.tile(f, (1, 3)); g = np.asarray(Image.fromarray(np.uint8(np.clip(t*40+128, 0, 255))).filter(ImageFilter.GaussianBlur(s)), float)[:, W:2*W]; a += (g - g.mean())/g.std()*k*.6
base = np.stack([72 + a, 74 + a, 78 + a], -1); im = Image.fromarray(np.uint8(np.clip(base, 0, 255))); m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
d.rectangle((130, 604, 470, 616), fill=225); d.rectangle((0, 14, W, 22), fill=215); m = m.filter(ImageFilter.GaussianBlur(1.2)); wear = np.clip(.86 + a/60, .3, 1)
m = Image.fromarray(np.uint8(np.asarray(m)*wear)); im.paste((238, 234, 224), (0, 0), m); im.save(O + 'txr-road.webp', quality=80)
S = {'restaurant': dict(a=R('rest0'), b=R('rest1'), c=R('rest2'), at=J('rest')),
     'shop': dict(a=R('shop'), at=J('shop'), cut=CUT, codes={k: R('code-' + k) for k in ('tea', 'soap', 'bisc', 'atta', 'oil', 'rice')}),
     'parking': dict(a=R('lot'), cars=[R('car-' + c) for c in cars], at=[[x, y] for y in (19.7, 80.3) for x in (32.41, 48.09, 63.77, 79.45)]),
     'bus': dict(a=R('bus0'), b=R('bus1'), road=R('road'), at=J('bus')),
     'hotel': dict(a=R('hotel0'), b=R('hotel1'), at=J('hotel')), 'school': dict(a=R('school0'), b=R('school1'), at=J('school')),
     'takeaway': dict(a=R('counter'), bag=R('bag'), ratio=round(ct[0]/ct[1], 4), **json.load(open(D + 'take.json'))), 'dealer': {}}
for v in S.values(): v['printer'] = '{{printer}}'
for k, n in (('bus', 'bus'), ('parking', 'park')): S[k].update(printer='{{pos-%s}}' % n, model='tx501')   # these two use the handheld POS
json.dump(S, open('real.json', 'w'), separators=(',', ':')); print('ok')
