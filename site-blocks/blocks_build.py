"""Puts the account pages and the buying pages into one block for the site's head."""
import json,re,os
P='/home/claude/ic/node_modules/@phosphor-icons/core/assets/duotone/%s-duotone.svg'
ic=lambda ns:json.dumps({n:re.sub(r'^<svg[^>]*>|</svg>$','',open(P%n).read().strip()).replace(' opacity="0.2"',' opacity=".2"') for n in ns})
j=open('portal.src.js').read().replace('__ICONS__',ic(['house','package','file-text','receipt','user-circle','lock-key','credit-card','truck','whatsapp-logo']))
b=open('buy.src.js').read().replace('__ICONS__',ic(['truck','shield-check','whatsapp-logo','credit-card','money','check-circle']))
open('portal.js','w').write(j);open('buy.js','w').write(b);p,c=open('portal.css').read(),open('buy.css').read()
assert '</' not in p+c and '</script' not in j+b
o='/home/claude/kat/up13';os.makedirs(o,exist_ok=True)
json.dump({'block':'<!-- ThermoX account --><style>'+p+c+'</style><script>'+j+b+'</script>\n','css':c,'js':b},open(o+'/block.txt','w'))
