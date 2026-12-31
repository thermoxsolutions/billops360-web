"""Puts the map and the pictures into the tracking page and the dispatch desk."""
import json,re
P='/home/claude/ic/node_modules/@phosphor-icons/core/assets/fill/%s-fill.svg'
ic=lambda ns:json.dumps({k:re.sub(r'^<svg[^>]*>|</svg>$','',open(P%f).read().strip()) for k,f in ns.items()})
import os
open('track.js','w').write(open('track.src.js').read().replace('__GEO__',open('track-geo.json').read()).replace('__ICONS__',ic(dict(receipt='receipt',package='package',truck='truck',moped='moped',house='house-line',warning='warning',check='check-fat'))))
if os.path.exists('desk.src.js'):open('desk.js','w').write(open('desk.src.js').read().replace('__TOWNS__',json.dumps(sorted(json.load(open('track-geo.json'))['town']))).replace('__SCRIPT__',json.dumps(open('amazon-mail/Code.gs').read()).replace('</','<\\/')).replace('__SETTINGS__',json.dumps(open('amazon-mail/appsscript.json').read())))
