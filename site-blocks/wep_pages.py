"""One page for each WeP BP model: how to know it, the parts that fit, and what to check when it stops. And one repair page.
What fits what is taken from our own products. The facts on the machines come from the public user manual and sellers' public pages;
where those did not agree, the fact is left out. Writes wep_pages.json."""
import json
from xml.dom import minidom
from html import escape
import guide_pages as g
from guide_pages import A, R, sec, text, table, buy, ol, ul, pr, WEP, BM, TP
g.P.clear()
S = lambda i, slug, name, what, price: (g.U.__setitem__(i, '/shop/' + slug + '-' + str(i)), g.NAME.__setitem__(i, (name, what)), g.DEF.__setitem__(i, price))
S(8, 'wep-bp-2100-keyboard-assembly', 'BP 2100 keyboard assembly', 'Keys are dead or need a hard press', 3199)
S(10, 'wep-bp-2000-lcd-display-assembly', 'BP 2000 display', 'Screen is blank, dim or has lines missing', 2599)
S(11, 'wep-white-key-panel-for-bp-20-bp-50t', 'White key panel', 'For BP 20 and 50T, also fits 85T, 25T, Ultra and Joy', 2900)
S(13, 'wep-power-adaptor-for-bp-series', 'Power adaptor for BP series', 'Machine does not start, or does not charge', 1349)
S(14, 'wep-bp-85t-keyboard-assembly', 'BP 85T Plus keyboard assembly', 'The whole keyboard, ready to fit', 1349)
S(15, 'wep-bp-2000-power-supply', 'BP 2000 power supply', 'Dead with the mains connected', 1449)
S(16, 'wep-bp-2100-top-case', 'BP 2100 top case', 'Body is cracked', 1799)
S(17, 'wep-billing-machine-battery-7-4v-2200mah', 'Battery 7.4V 2200mAh', 'Goes off as soon as the power goes', 949)
S(18, 'wep-bp-85t-lcd-display-assembly-2-line', 'BP 85T Plus display', '2 lines. For a blank or dim screen', 1549)
S(19, 'wep-emerge-key-panel-assembly', 'Emerge key panel assembly', 'The whole panel, ready to fit', 1499)
S(20, 'wep-bp-85t-plus-top-case-model-with-cutter', 'BP 85T Plus top case', 'Only for the model with a cutter', 1499)
S(21, 'wep-bp-20-bp-50t-pcb-assembly-ph-j1100036', 'BP 20 / 50T PCB assembly PH', 'Part number J1100036', 449)
S(22, 'wep-bp-85t-silicone-keypad-6x5-p8240007', 'BP 85T Plus rubber keypad', '6x5 keys, part number P8240007', 499)
S(23, 'wep-paper-cover-3-inch-thermal-jh000050', '3 inch paper cover JH000050', 'For 80 mm machines', 229)
S(24, 'wep-emerge-silicone-keypad-p8240016', 'Emerge rubber keypad', 'Part number P8240016', 599)
S(25, 'wep-silicone-rubber-keypad-cg-new-p8140001', 'Rubber keypad P8140001', 'Match the key layout with the photo', 649)
S(26, 'wep-bp-2100-paper-cover-3-inch-pjd00020', 'BP 2100 paper cover', 'Cover is broken or does not lock', 349)
S(28, 'wep-bp-25t-paper-cover-2-inch-pjd02011', 'BP 25T Plus paper cover', 'Cover is broken or does not lock', 299)
S(29, 'wep-bp-85t-paper-cover-3-inch-pjd02012', 'BP 85T Plus paper cover', 'Cover is broken or does not lock', 249)
S(30, 'wep-bp-2100-cup-holder-1-piece-pjc06017', 'BP 2100 cup holder', 'Holds the paper roll shaft. 1 piece', 59)
S(32, 'wep-ffc-cable-14-contact-200mm-mh000043', 'Flat cable, 14 contacts', '200 mm, part number MH000043', 249)
S(33, 'wep-ffc-cable-30-pin-250mm-1-25-pitch-mh100038', 'Flat cable, 30 pins', '250 mm, part number MH100038', 319)
S(38, 'wep-paper-feed-pcb-assembly', 'Paper feed board', 'Feed button does not work. For 85T, 25T, Joy and Ultra', 399)
S(39, 'dc-barrel-jack-connector-without-base-plate', 'DC power socket', 'Plug is loose. Needs soldering', 10)
S(51, 'wep-bp-plus-series-key-set-with-frame', 'Key set for the Plus series', 'All keys with the frame', 1399)
S(53, 'rechargeable-li-ion-battery-pack-7-4v', 'Larger battery pack 7.4V', 'Match the size and the plug', 1499)
g.NAME[9] = ('3 inch print head', 'White lines stay after cleaning'); g.NAME[12] = ('2 inch print head', 'White lines stay after cleaning')
g.NAME[34] = ('3 inch paper roll', '80 mm thermal paper'); g.NAME[35] = ('2 inch rolls, 10 pieces', '58 mm thermal paper')

def buy(title, ids):
    c = lambda i: f'<li><a href="{g.U[i]}"><img src="/web/image/product.template/{i}/image_512" alt="{escape(g.NAME[i][0])} for WeP billing machine" loading="lazy" width="300" height="170"/><b>{g.NAME[i][0]}</b><span>{g.NAME[i][1]}</span><i>{R(i)}</i></a><form action="/shop/cart/update" method="post"><input type="hidden" name="csrf_token" t-att-value="request.csrf_token()"/><input type="hidden" name="product_id" value="{i}"/><input type="hidden" name="add_qty" value="1"/><button type="submit" aria-label="Add {escape(g.NAME[i][0])} to cart">Add to cart</button></form></li>'
    return sec('Parts', 'g-soft', f'<h2>{title}</h2><ul class="g-buy g-cart" style="--n:{3 if len(ids) in (3, 6) else max(len(ids), 3)}">' + ''.join(c(i) for i in ids) + '</ul>')
M = {'joy': ('/wep-bp-joy-spare-parts', 'BP Joy'), 'plus': ('/wep-bp-joy-plus-spare-parts', 'BP Joy Plus'), 'pro': ('/wep-bp-joy-pro-spare-parts', 'BP Joy Pro'), 'ultra': ('/wep-bp-joy-ultra-spare-parts', 'BP Joy Ultra'), 'upro': ('/wep-bp-ultra-pro-spare-parts', 'BP Ultra Pro'),
     '25': ('/wep-bp-25t-spare-parts', 'BP 25T and 25T Plus'), '85': ('/wep-bp-85t-plus-spare-parts', 'BP 85T and 85T Plus'), 'em': ('/wep-bp-emerge-25t-spare-parts', 'BP Emerge 25T'), '2100': ('/wep-bp-2100-spare-parts', 'BP 2100'), '2100j': ('/wep-bp-2100-joy-spare-parts', 'BP 2100 Joy'), '1100': ('/wep-bp-1100-joy-spare-parts', 'BP 1100 Joy'),
     '20': ('/wep-bp-20-bp-50t-spare-parts', 'BP 20 and BP 50T'), '2000': ('/wep-bp-2000-spare-parts', 'BP 2000')}
FIX = '/wep-billing-machine-repair'
g.ALL.update({u: 'WeP ' + n for u, n in M.values()}); g.ALL[FIX] = 'WeP billing machine repair'; g.ALL[WEP] = 'All WeP spare parts'
ml = lambda k, t=None: A(M[k][0], t or 'WeP ' + M[k][1])
part = lambda i, t=None: A(g.U[i], t or g.NAME[i][0])
def faults(*r): return text('What you see, and what to check', table(['What you see', 'Check this first', 'If it stays, the part is'], list(r)))
def maybe(*r): return text('Other parts that go in this kind of machine', 'These are not made for one model only. Send a photo of your old part first, and we tell you if it fits.', table(['Part', 'When you need it', 'What to match'], [[part(i) + '<br/>' + R(i), g.NAME[i][1], m] for i, m in r]))
WARN = 'Is the machine still under warranty? Go to the maker’s own service first. Opening it yourself can end the warranty.'
CLEAN = lambda i: ['White lines, or faint on one side', 'Clean the print head. ' + A(FIX + '#clean', 'See how'), part(i)]
ROLL = ['Paper comes out blank', 'The roll is the wrong way round. Scratch it with a nail: the side that turns dark must face the print head', 'None']
END = ('Not sure which part it is?', 'Send a photo of the label under the machine and of the old part. We tell you what fits before you pay. Want us to do the work? <a href="/repair">Book a repair with pickup from home</a>.')
def model(k, title, desc, h1, lead, pics, body, qs, more):
    shop = [x for x in body if 'g-cart' in x]; assert shop, k
    body = [shop[0].replace('<section ', '<section id="parts" ', 1)] + shop[1:] + [x for x in body if 'g-cart' not in x]
    g.page(M[k][0], 'WeP ' + M[k][1] + ' spare parts', title, desc, h1, lead, pics, body, qs, more, END)

model('85', 'WeP BP 85T and 85T Plus Spare Parts and Repair | ThermoX', 'Spare parts for WeP BP 85T and BP 85T Plus: keypad, keyboard, display, paper cover, battery, adaptor and print head. Prices, and what to check first.',
 'WeP BP 85T and 85T Plus spare parts', 'Keypad, display, cover, battery and print head for the 3 inch BP 85T. Find your fault below, and the one part it needs.', [22, 18],
 [text('Is it the 85T or the 85T Plus?', 'Look at the keys, because the keypads are not the same.', table(['', 'BP 85T', 'BP 85T Plus'], [['Keys', '16 keys', '30 keys in 6 by 5, and 26 hot keys'], ['Display', '2 lines, 16 letters each', '2 lines, 16 letters each'], ['Paper', '80 mm roll, up to 75 mm thick', '80 mm roll, up to 75 mm thick'], ['Keypad to order', part(11), part(22) + ' or ' + part(14, 'the whole keyboard')]])),
  buy('Made for the BP 85T Plus', [22, 14, 18, 29, 20]),
  buy('Also for the 85T and the 85T Plus', [11, 38, 9, 34]),
  maybe((17, 'Plug, size and 7.4V'), (13, 'Volts and amps on the old adaptor. This model is listed at 8.8V, 2.6A'), (32, '14 contacts, 200 mm'), (39, 'Size of the hole')),
  faults(['Some keys do not work', 'Wipe the keypad with a soft dry cloth', part(22) + '. If the board under it is bad, ' + part(14, 'the whole keyboard')],
   ['Screen has no light', 'The cable between keypad and main board is loose', part(18)], CLEAN(9), ROLL,
   ['Cover opens while printing', 'Is the roll thicker than 75 mm?', part(29)], ['Feed button does nothing', 'Feed works only when the Ready light is off', part(38)]),
  text('These are not faults', ul('<b>It beeps every 5 minutes.</b> The battery has come down to about 60%. Put it on charge.', '<b>The Paper Out light blinks.</b> The machine is running on its battery.', '<b>“SOME KOT BILLS ARE PENDING”.</b> The power went in the middle of a kitchen order. Press 1 to keep the orders, 2 to clear them, or 3 to print the details.', '<b>It does not take data from the computer.</b> That works only on mains power, not on battery.'))],
 [('Will the 85T Plus keypad fit my old 85T?', 'No. The Plus has 30 keys and the 85T has 16. Take the ' + part(11, 'white key panel') + ' for the 85T.'), ('Rubber keypad or whole keyboard?', 'If the keys feel soft or dead, the ' + part(22, 'rubber keypad') + ' at ' + R(22) + ' is often enough. If a full row is dead even with new rubber, take the keyboard.'), ('My machine has a paper cutter. Does the case fit?', 'The ' + part(20, 'top case') + ' we sell is for the model with a cutter. Send a photo if yours has none.')], [M['25'][0], M['ultra'][0], FIX, WEP])

model('25', 'WeP BP 25T and 25T Plus Spare Parts and Repair | ThermoX', 'Spare parts for WeP BP 25T and BP 25T Plus: paper cover, key panel, paper feed board, battery, adaptor and 2 inch print head. Prices and checks.',
 'WeP BP 25T and 25T Plus spare parts', 'The 2 inch machine with a battery inside. We keep its paper cover, key panel, feed board and print head.', [28, 12],
 [text('Is this your machine?', table(['', 'BP 25T and 25T Plus'], [['Paper', '58 mm roll, up to 75 mm thick'], ['Print', '48 mm wide'], ['Display', '2 lines, 16 letters each'], ['Battery', 'Li-ion, 2 cells, 2200 mAh'], ['Power', 'Adaptor listed at 8.8V, 2.6A']]), 'If the label says <b>Emerge 25T</b>, it is another machine with its own keypad. See ' + ml('em') + '. If your roll is 3 inch wide, you have the ' + ml('85') + '.'),
  buy('Parts for the BP 25T', [28, 11, 38, 12, 35]),
  maybe((17, 'Plug, size and 7.4V'), (53, 'It must go inside the battery space'), (13, 'Volts and amps on the old adaptor'), (51, 'For the 25T Plus. Count the keys')),
  faults(['Goes off when the power goes', 'Charge it for some hours first. A machine that was kept away for months may be fully empty', part(17)], ['Paper folds or goes to one side', 'Open the cover, bring the paper to the middle, and close it until it locks', part(28)], CLEAN(12), ROLL, ['Does not start at all', 'Is the light on the adaptor on? If not, try another socket', part(13)], ['Feed button does nothing', 'Feed works only when the Ready light is off', part(38)]),
  text('How long should the battery last?', 'The manual gives about 90 minutes of non-stop printing. In a normal shop it lasts for hours, because the machine is waiting most of the time. When a full charge gives only a few bills, the battery is old. If it is swollen, stop using it, and do not press or open it.')],
 [('Which roll does the BP 25T take?', '58 mm (2 inch) thermal rolls, up to 75 mm thick. We sell a ' + part(35, 'pack of 10') + ' for ' + R(35) + '.'), ('Can I change the battery myself?', 'Better not. It is a lithium battery, and the maker’s manual says not to take it out yourself. Let a technician do it, or send the machine to us. The new one must have the same rating.'), ('Why does it beep again and again?', 'On battery it beeps every 5 minutes when the charge is down to about 60%. It stops when you charge it.')], [M['em'][0], M['85'][0], M['pro'][0], FIX])

model('em', 'WeP BP Emerge 25T Spare Parts and Repair | ThermoX', 'WeP BP Emerge 25T spare parts: key panel assembly, silicone keypad P8240016, 2 inch print head and battery. What to check when Wi-Fi or SMS stops.',
 'WeP BP Emerge 25T spare parts', 'The Emerge is the 2 inch machine with Wi-Fi and SMS. It has its own 16 key panel, and we keep both the panel and the rubber.', [24, 19],
 [text('Is this your machine?', table(['', 'BP Emerge 25T'], [['Keys', '16 soft keys'], ['Display', '4 lines'], ['Paper', '58 mm roll'], ['Items', 'Up to 5,000'], ['Special', 'Wi-Fi, and SMS to the customer and the manager']]), 'A display with 2 lines means you have the ' + ml('25') + '. There is also a 3 inch BP 2100 Emerge. It is a different machine, so send us a photo of its label.'),
  buy('Made for the Emerge', [24, 19, 12, 35]),
  text('Rubber keypad or the whole panel?', table(['', 'Rubber keypad', 'Key panel assembly'], [['Price', R(24), R(19)], ['Take it if', 'Keys feel dead or sticky, and the panel is fine', 'The panel is broken, or keys stay dead with new rubber'], ['Part number', 'P8240016', 'Match with the photo']])),
  maybe((17, 'Plug, size and 7.4V'), (13, 'Volts and amps on the old adaptor'), (39, 'Size of the hole')),
  faults(['Bills print, but no SMS goes', 'The SMS pack. The free messages end, and after that they are bought from WeP', 'None'], ['Wi-Fi does not connect', 'Did you change the router or its password? Enter the new one in the machine', 'If it still fails, show it to a technician'], ['Some keys do not work', 'Wipe the keys with a soft dry cloth', part(24)], CLEAN(12), ROLL)],
 [('Will the BP 25T keypad fit the Emerge?', 'We keep separate parts for the Emerge. Order the one that says Emerge, and match the photo.'), ('Do you sell SMS packs?', 'They come from the maker. Ask us on WhatsApp, and we tell you how to go about it.'), ('Can I bill when Wi-Fi is off?', 'Yes. It is a standalone machine, so it makes and prints bills by itself. Only the messages wait for the network.')], [M['25'][0], M['2100'][0], FIX, WEP])

model('joy', 'WeP BP Joy Spare Parts and Repair: 2 Inch Machine | ThermoX', 'WeP BP Joy spare parts: key panel, paper feed board, 2 inch print head, adaptor and rolls. How to tell Joy from Joy Plus and Joy Pro, with prices.',
 'WeP BP Joy spare parts', 'The small 2 inch billing machine for bakeries, juice shops and tea stalls. First see which Joy you have, then pick the part.', [11, 12],
 [text('Which Joy do you have?', 'The name is on the label under the machine. If the label is gone, this table helps.', table(['Model', 'Paper', 'Items it can keep', 'What is different'], [['BP Joy', '2 inch', '700', 'The first and simplest one'], [ml('pro'), '2 inch', '1,100', 'USB for a pen drive'], [ml('plus'), '2 inch', '2,000', '30 keys and 26 hot keys'], [ml('ultra'), '<b>3 inch</b>', '1,000', 'Wide bill'], [ml('upro'), '<b>3 inch</b>', '', 'Battery inside, 16 keys']])),
  buy('Parts for the BP Joy', [11, 38, 12, 35]),
  maybe((13, 'Volts and amps on the old adaptor'), (17, 'Only if your Joy has a battery. Match the plug'), (39, 'Size of the hole')),
  faults(['Goes off when the power goes', 'The basic BP Joy was sold without a battery. Look at the label: does it say “with battery”?', 'If it has one, ' + part(17)], ['Plug is loose, and it starts only when you hold the wire', 'Try another adaptor with the same volts and plug', part(39, 'DC power socket') + ', to be soldered'], CLEAN(12), ROLL, ['Feed button does nothing', 'Open and close the cover once', part(38)])],
 [('Is it worth repairing an old BP Joy?', 'For a keypad, a feed board or an adaptor, yes. If the print head and the main board are both gone, compare with ' + A(BM, 'a new billing set') + ' first.'), ('How many items can the BP Joy keep?', 'Up to 700. If you need more, a new keypad will not change that. You need a bigger model, or billing on your phone.'), ('Which roll does it take?', '2 inch (58 mm) thermal rolls.')], [M['plus'][0], M['pro'][0], M['ultra'][0], FIX])

model('plus', 'WeP BP Joy Plus Spare Parts and Repair | ThermoX', 'Spare parts for the WeP BP Joy Plus with battery: key set, 2 inch print head, battery, adaptor and rolls. Know the right part before you order.',
 'WeP BP Joy Plus spare parts', 'The 2 inch Joy with 30 keys, 26 hot keys and a battery. Match the part with yours before you pay.', [51, 17],
 [text('Is this your machine?', table(['', 'BP Joy Plus'], [['Paper', '58 mm roll'], ['Keys', '30 keys, and 26 of them work as hot keys'], ['Items', 'Up to 2,000'], ['Users', '15 logins'], ['Battery', 'Yes. More than 100 bills on one charge when it is new']]), 'Fewer keys? Then it may be a ' + ml('joy') + ' or a ' + ml('pro') + ', and the keypad is not the same.'),
  buy('Parts people change in the Joy Plus', [12, 35]),
  maybe((51, 'Count the keys, and compare the frame with the photo'), (17, 'Plug, size and 7.4V'), (53, 'It must go inside the battery space'), (38, 'Made for the Joy. Compare the board'), (13, 'Volts and amps on the old adaptor')),
  faults(['A hot key gives the wrong item', 'The item set on that key was changed. Set the hot key again in the menu', 'None'], ['Only the much used keys are dead', 'Wipe the keypad with a soft dry cloth', part(51)], ['Much fewer than 100 bills on battery', 'Charge it fully once, with the machine off', part(17)], CLEAN(12), ROLL),
  text('Save your items before a repair', 'The Joy Plus keeps up to 2,000 items. Typing them again takes days. If the machine still starts, copy its reports to a pen drive and print the item list before you send it anywhere.')],
 [('How do I know the battery is finished?', 'On a full charge the machine is made to print more than 100 bills. If it goes off after a few, the battery is old.'), ('Can I work with the adaptor when the battery is dead?', 'Mostly yes. But a power cut in the middle of a bill will then switch it off. If the battery is swollen, have it taken out first.'), ('Do you have the full keyboard for the Joy Plus?', 'Send a photo. We keep a ' + part(51, 'key set for the Plus series') + ', and we check it against your machine.')], [M['joy'][0], M['85'][0], M['pro'][0], FIX])

model('pro', 'WeP BP Joy Pro Spare Parts and Repair | ThermoX', 'WeP BP Joy Pro spare parts: 2 inch print head, paper feed board, battery, adaptor and paper rolls. Fixes for pen drive, faint print and power.',
 'WeP BP Joy Pro spare parts', 'The low cost 2 inch machine with a USB port. Before you buy a part, try the quick checks below.', [12, 38],
 [text('Is this your machine?', table(['', 'BP Joy Pro'], [['Paper', '58 mm roll'], ['Items', 'Up to 1,100'], ['Users', '15 logins'], ['USB', 'Copies reports to a pen drive, and takes items from it'], ['Size', '127 x 142 x 242 mm']]), 'The ' + ml('upro', 'BP Ultra Pro') + ' has a similar name, but it prints on 3 inch paper. Measure your roll before you order a print head.'),
  buy('Parts people change in the Joy Pro', [12, 35]),
  maybe((38, 'Made for the Joy. Compare the board'), (11, 'Count the keys, and compare with the photo'), (17, 'Only if your machine has a battery. Match the plug'), (13, 'Volts and amps on the old adaptor'), (39, 'Size of the hole')),
  faults(['Pen drive is not read', 'Try an older, smaller pen drive, formatted as FAT32', 'USB port, by a technician'], ['A new item is not saved', 'It holds 1,100 items. Delete the old ones', 'None'], CLEAN(12), ROLL, ['Dead on the adaptor', 'Is the light on the adaptor on? Try another socket', part(13)], ['Feed button does nothing', 'Open and close the cover once', part(38)])],
 [('Does the Joy Pro have a battery?', 'It has been sold both ways. Look at the label, or pull out the adaptor and see if it stays on.'), ('Is the print head of the Joy Pro and the Ultra Pro the same?', 'No. The Joy Pro needs the ' + part(12, '2 inch head') + ' and the Ultra Pro needs the ' + part(9, '3 inch head') + '.'), ('Can I move my items to a new machine?', 'If yours still starts, copy its data to a pen drive first. Then ask us on WhatsApp, and tell us the name of the new machine.')], [M['upro'][0], M['joy'][0], M['plus'][0], FIX])

model('ultra', 'WeP BP Joy Ultra Spare Parts and Repair: 3 Inch | ThermoX', 'WeP BP Joy Ultra spare parts: key panel, paper feed board, 3 inch print head, battery, adaptor and rolls. Prices, and what to check before buying.',
 'WeP BP Joy Ultra spare parts', 'It looks like the small Joy, but it prints on 3 inch paper. So it takes the 3 inch print head and roll.', [11, 9],
 [text('Is this your machine?', table(['', 'BP Joy Ultra'], [['Paper', '80 mm roll (3 inch)'], ['Items', 'Up to 1,000'], ['Battery', 'Sold with and without one'], ['Weighing scale', 'Can be joined'], ['Size', '127 x 142 x 242 mm']]), 'If the label says <b>Ultra Pro</b>, read ' + ml('upro', 'the BP Ultra Pro page') + '.'),
  buy('Parts for the BP Joy Ultra', [11, 38, 9, 34]),
  maybe((23, 'Hinges and lock of the old cover'), (17, 'Only if yours has a battery. Match the plug'), (13, 'Volts and amps on the old adaptor'), (39, 'Size of the hole')),
  faults(['Weight does not come from the scale', 'Plug the cable again at both ends, and weigh with the scale switched on first', 'Cable, or the port by a technician'], CLEAN(9), ['Right side of a wide bill is missing', 'Is it a 3 inch roll, and is it in the middle?', part(9)], ROLL, ['Feed button does nothing', 'Open and close the cover once', part(38)], ['Dead on the adaptor', 'Is the light on the adaptor on? Try another socket', part(13)])],
 [('Can I use 2 inch rolls in the Joy Ultra?', 'It is made for 3 inch paper. With a narrow roll a part of the bill would not print.'), ('Is the key panel the same as the BP Joy?', 'Our ' + part(11, 'white key panel') + ' is listed for both the Joy and the Ultra. Compare the photo with your machine.'), ('Is it cheaper to repair or to buy new?', 'One part is nearly always cheaper. For the main board, compare with ' + A(BM, 'a new billing set') + ' first.')], [M['upro'][0], M['joy'][0], M['85'][0], FIX])

model('upro', 'WeP BP Ultra Pro Spare Parts and Repair | ThermoX', 'WeP BP Ultra Pro (Joy Ultra Pro) spare parts: 3 inch print head, battery, adaptor and rolls. Check battery, password and print faults first.',
 'WeP BP Ultra Pro spare parts', 'Also called BP Joy Ultra Pro. A 3 inch machine with a battery inside and a password at the start.', [9, 17],
 [text('Is this your machine?', table(['', 'BP Ultra Pro'], [['Paper', '80 mm roll (3 inch)'], ['Keys', '16'], ['Battery', '2200 mAh, up to 90 minutes of non-stop use'], ['Ports', 'USB, and serial for a weighing scale'], ['Start', 'Asks for a password']])),
  buy('Parts people change in the Ultra Pro', [9, 34]),
  maybe((17, 'Plug, size and 7.4V'), (11, 'Listed for the BP Ultra. Compare with the photo'), (38, 'Listed for the Joy Ultra. Compare the board'), (23, 'Hinges and lock of the old cover'), (13, 'Volts and amps on the old adaptor')),
  faults(['It asks for a password you do not know', 'Ask the person who set up the machine. Many passwords tried one after another do not help', 'None. Have the bill of the machine with you when you ask for help'], ['Goes off within minutes on battery', 'Charge it fully once, with the machine off', part(17)], CLEAN(9), ROLL, ['Paper comes out, but the cover opens', 'Is the roll too thick? Press both sides of the cover until they lock', part(23)]),
  text('A newer machine, so ask about the warranty', 'Many Ultra Pro machines are not old. ' + WARN + ' After that, we can help.')],
 [('Is the Ultra Pro the same as the Joy Ultra?', 'No. Both print on 3 inch paper, but the Pro is the newer one. Tell us the exact name on the label.'), ('Is BP Joy Ultra Pro another model?', 'Shops use both names, Ultra Pro and Joy Ultra Pro. The label under the machine decides.'), ('How many minutes should the battery run?', 'Up to 90 minutes of non-stop use when it is new. In a shop it feels much longer, because it is not printing all the time.')], [M['ultra'][0], M['pro'][0], M['85'][0], FIX])

model('2100', 'WeP BP 2100 Spare Parts and Repair: All Models | ThermoX', 'WeP BP 2100 spare parts: keyboard assembly, top case, paper cover, cup holder, 3 inch print head. Also for BP 2100 Joy, Emerge, Hindi and Tamil.',
 'WeP BP 2100 spare parts', 'The big 3 inch machine with a full keyboard. We keep its keyboard, top case, paper cover and cup holder.', [8, 16],
 [text('Which BP 2100 do you have?', table(['Name on the label', 'What to know before you order'], [['BP 2100', '59 keys, 51 hot keys and an 8 line display. The parts below are made for it'], [ml('2100j'), 'Sold as a separate model. Compare each part with the photo first'], ['BP 2100 Emerge', 'With Wi-Fi. Compare each part with the photo first'], ['BP 2100 Hindi or Tamil', 'The letters printed on the keys may differ. Send a photo of your keyboard']])),
  buy('Made for the BP 2100', [8, 16, 26, 30]),
  buy('You may also need', [9, 34]),
  maybe((53, 'The BP 2100 is listed with a 4400 mAh battery. Match the plug and the size'), (33, '30 pins, 250 mm'), (32, '14 contacts, 200 mm')),
  faults(['A row of keys is dead', 'Was water or tea spilled? Switch it off, and do not use it until it is dry', part(8)], ['It says the cover is open, and does not print', 'Press the cover until it clicks. There is a sensor under it', part(26)], ['Roll jumps or does not turn', 'See if the shaft sits in both cup holders', part(30)], CLEAN(9), ['Cash drawer does not open', 'Is the drawer cable in the right port? Is the drawer locked with its key?', 'Cable or drawer'], ROLL),
  text('Do not open this one at home', 'Many BP 2100 machines take the mains wire straight in, so there is 230 volts inside. The paper cover and the cup holder are safe to change from outside. For the keyboard, the case, the display or the board, pull out the plug and give it to a technician, or ' + A(FIX, 'send it to us') + '.')],
 [('Does the BP 2100 keyboard fit the 2100 Joy?', 'They look alike, but we do not promise it without a photo. Send us both sides of your machine.'), ('I need only one key. Do you sell it?', 'We sell the complete ' + part(8, 'keyboard assembly') + '. Sometimes one dead key only needs cleaning, so show us first.'), ('Is it worth repairing?', 'Mostly yes. A BP 2100 costs much more than its keyboard (' + R(8) + ') or its print head (' + R(9) + ').')], [M['2100j'][0], M['2000'][0], M['1100'][0], FIX])

model('2100j', 'WeP BP 2100 Joy Spare Parts and Repair | ThermoX', 'WeP BP 2100 Joy spare parts and repair: 3 inch print head, paper cover, battery, flat cable and rolls. See how it differs from the BP 2100 first.',
 'WeP BP 2100 Joy spare parts', 'A 3 inch machine with 59 keys and an 8 line display. It shares a name with the BP 2100, so match the part before you pay.', [9, 26],
 [text('Is this your machine?', table(['', 'BP 2100 Joy'], [['Paper', '80 mm roll, up to 75 mm thick'], ['Print', '72 mm wide'], ['Keys', '59 keys and 51 hot keys'], ['Display', '8 lines'], ['For kitchens', '8 keys that send the order to 8 kitchens'], ['Battery', 'Inside']])),
  buy('Parts people change in the 2100 Joy', [9, 34]),
  maybe((26, 'Made for the BP 2100. Compare the hinges and the lock'), (30, 'Made for the BP 2100. Compare the shape'), (8, 'Made for the BP 2100. Compare the plug and the key layout'), (17, 'Plug, size and 7.4V'), (33, '30 pins, 250 mm')),
  faults(['Kitchen slip goes to the wrong printer', 'Check which kitchen is set for that item', 'None'], ['Display shows half lines', 'Switch it off for a minute, then start again', 'Flat cable first, for example ' + part(33)], ['It does not print, and the paper is in', 'Press the cover until it clicks. There is a sensor under it', part(26)], CLEAN(9), ROLL, ['Second printer does not print', 'Is that printer on, with paper, and is its cable in?', 'Cable']),
  text('Before you send it', 'This machine may hold thousands of items and a year of sales. If it still starts, copy the reports to a pen drive, and print the item list.')],
 [('What is the difference between the BP 2100 and the 2100 Joy?', 'Both are 3 inch with the same number of keys. They are sold as separate models, so a case or a keyboard must be compared before you buy.'), ('Which print head does it need?', 'The ' + part(9, '3 inch mechanism') + ' at ' + R(9) + '. Send a photo of the old one with its cable.'), ('Does the battery decide if it starts?', 'With the plug in, it should start. If it does not, the fault is in the power part, and that is work for a technician.')], [M['2100'][0], M['1100'][0], FIX, WEP])

model('1100', 'WeP BP 1100 Joy Spare Parts and Repair: 2 Inch | ThermoX', 'WeP BP 1100 Joy spare parts and repair: 2 inch print head, battery, adaptor, flat cable and rolls. Full keyboard machine, 2 inch bill. Prices here.',
 'WeP BP 1100 Joy spare parts', 'It has the full keyboard of the big machines, but prints a 2 inch bill. So the print head and the roll are the small ones.', [12, 17],
 [text('Is this your machine?', table(['', 'BP 1100 Joy'], [['Paper', '58 mm roll, up to 75 mm thick'], ['Keys', '59 keys and 51 hot keys'], ['Display', '8 lines'], ['Items', 'Up to 10,000'], ['Battery', '2200 mAh, inside'], ['Weight', 'About 1.8 kg']]), 'The ' + ml('2100j', 'BP 2100 Joy') + ' looks nearly the same, but takes a 3 inch roll. Measure the roll, and you know which one you have.'),
  buy('Parts people change in the 1100 Joy', [12, 35]),
  maybe((17, 'Plug, size and 7.4V'), (13, 'Volts and amps on the old adaptor'), (32, '14 contacts, 200 mm'), (33, '30 pins, 250 mm'), (39, 'Size of the hole')),
  faults(['USB barcode scanner does not read', 'Try the scanner on a computer. If it types there, the scanner is fine', 'USB port, by a technician'], ['Weight does not come from the scale', 'Plug the cable again at both ends', 'Cable'], ['Goes off when the power goes', 'Charge it for some hours first', part(17)], CLEAN(12), ROLL),
  text('The keyboard of the 1100 Joy', 'We do not have a keyboard on this website that is made for the 1100 Joy. Do not order the one for the BP 2100 by guess. Send us a photo, and we look for the right one.')],
 [('Can I change it to print 3 inch bills?', 'No. The body and the print head are made for 2 inch paper.'), ('Which scanner works with it?', 'It takes a USB scanner. Ask us before you buy one, and tell us the model of your machine.'), ('Do you have all the parts of the 1100 Joy?', 'Not all. The print head, the battery and the cables are here. For the rest, send a photo and we tell you honestly if we can get it.')], [M['2100j'][0], M['2100'][0], M['pro'][0], FIX])

model('20', 'WeP BP 20 and BP 50T Spare Parts and Repair | ThermoX', 'WeP BP 20, BP 20T and BP 50T spare parts: white key panel, PCB assembly J1100036, battery and adaptor. Messages on the screen and what they mean.',
 'WeP BP 20 and BP 50T spare parts', 'Old machines that still do their work in many shops. We keep the key panel and the small board for them.', [11, 21],
 [buy('Made for the BP 20 and BP 50T', [11, 21]),
  maybe((17, 'For the BP 50T. Plug, size and 7.4V'), (13, 'Volts and amps on the old adaptor'), (25, 'The key layout'), (32, '14 contacts, 200 mm'), (9, 'For a 3 inch roll. Compare the cable'), (12, 'For a 2 inch roll. Compare the cable')),
  text('What the screen is telling you', table(['On the screen', 'What it means'], [['PROGRAMMING... or WAIT...', 'Items or the shop name are coming from the computer. Do not switch it off'], ['ARE YOU SURE? ENTER / CANCEL', 'You are about to delete an item or reset. Press CANCEL if you did not mean it'], ['SOME KOT BILLS ARE PENDING', 'The power went in the middle of an order. 1 keeps it, 2 clears it, 3 prints the details'], ['G.TOTAL >> LIMIT CANT PRINT TOTAL'.replace('>>', '&gt;&gt;'), 'The total in the item report is too big to print. Take the report more often']])),
  faults(['Keys do not work', 'On these machines an outside keyboard works only on mains power, not on battery', part(11)], ['Items do not come from the computer', 'Use mains power, and check the port set on the computer', 'Serial cable'], ['Paper folds', 'Bring it to the middle, and close the cover until it locks', 'Send a photo of the cover'], ['Does not start', 'Is the light on the adaptor on?', part(13)], ROLL)],
 [('Are parts still made for the BP 20?', 'What we have is on this page. For other parts, send a photo and we look for it.'), ('What is the PCB assembly PH?', 'A small board inside the machine, part number J1100036. Read the number on your old board before you order.'), ('Should I repair it or change it?', 'A key panel is ' + R(11) + '. If it also needs a print head, ' + A(BM, 'a phone and printer set') + ' may be the better use of the money.')], [M['25'][0], M['2000'][0], FIX, WEP])

model('2000', 'WeP BP 2000 Spare Parts: Display and Power Supply | ThermoX', 'WeP BP 2000 spare parts: LCD display assembly and internal power supply, with price. How to tell if the display or the power part has failed.',
 'WeP BP 2000 spare parts', 'For this older machine we keep the display and the power supply. Here is how to tell which one you need.', [10, 15],
 [buy('Made for the BP 2000', [10, 15]),
  text('Display or power supply?', table(['What happens when you switch it on', 'The part'], [['You hear a beep, and it even prints, but the screen is dark', part(10)], ['The screen has lines missing, or is very dim', part(10)], ['No beep, no light, nothing at all', 'First try another socket and wire. Then the ' + part(15, 'power supply')], ['It starts, then goes off again', 'The ' + part(15, 'power supply') + ', or a loose wire near it']])),
  text('Be careful: 230 volts inside', 'The power supply of the BP 2000 sits inside the machine and is joined to the mains. It can give a shock even after you pull out the plug. Please let a technician change it. The display is low voltage, but it is under the same cover.'),
  maybe((33, '30 pins, 250 mm'), (32, '14 contacts, 200 mm'), (25, 'The key layout'))],
 [('Does the BP 2100 display fit the BP 2000?', 'They are different machines. Order the one that says BP 2000.'), ('I have no technician near me.', 'Write to us on WhatsApp. We tell you how to send the machine.'), ('Is a BP 2000 worth a new display?', 'The display is ' + R(10) + '. If the keys and the print are still good, it is. If it has other faults too, ask us first.')], [M['2100'][0], M['20'][0], FIX, WEP])

g.page(FIX, 'WeP billing machine repair', 'WeP Billing Machine Repair: Faults and Fixes | ThermoX', 'WeP billing machine repair for BP Joy, 85T, 25T, 2100 and more. No power, faint print, dead keys, blank screen: check at home, or send it to us.',
 'WeP billing machine repair', 'Often it is only the paper, the plug or a setting. Try these checks, then send us a short video on WhatsApp.', [9, 22],
 [text('Find your fault', table(['What you see', 'Do this first', 'If it stays'], [['Nothing comes on', 'Another socket. See if the light on the adaptor is on', part(13) + ' or the ' + part(39, 'power socket')], ['Works on the plug, dies without it', 'Charge it for some hours with the machine off', part(17)], ['Bill is blank', 'Turn the roll the other way round', 'Print head or its cable'], ['Bill is faint everywhere', 'Try a good new roll. Old or cheap paper prints light', part(12) + ' or ' + part(9)], ['White line from top to bottom', A('#clean', 'Clean the print head'), 'The head is worn: ' + part(12) + ' or ' + part(9)], ['Paper folds, or does not come out', 'Bring it to the middle, and lock the cover', 'Paper cover or ' + part(38)], ['Some keys are dead', 'Wipe with a soft dry cloth', 'Keypad of your model'], ['Screen is dark, but it prints', 'Switch it off for a minute', 'Display or flat cable'], ['It starts again and again', 'Pull out the pen drive, scanner and other cables, and try again', 'Battery or adaptor']])),
  sec('Clean the head', '', '<div class="g-wrap" id="clean"><h2>How to clean the print head</h2>' + ol('Switch the machine off, and pull out the adaptor. If you have just printed, wait 10 minutes. The head gets hot.', 'Open the paper cover and take out the roll.', 'Put a little isopropyl alcohol on a cotton bud. Wipe only the thin dark line of the head, from one end to the other.', 'Keep the alcohol away from the plastic body, the keys and the screen. It can spoil them.', 'Do not scratch the head with a pin or a blade, and do not touch the cutter.', 'Wait 5 minutes, put in a new roll, and print a bill.') + '</div>'),
  text('Which model do you have?', 'The name is on the label under the machine. Each page shows the parts that fit it.', '<ul class="g-more">' + ''.join(f'<li>{A(u, n)}</li>' for u, n in M.values()) + '</ul>'),
  text('What you can do yourself', table(['Work', 'Who'], [['Cleaning the head, changing the roll or the paper cover', 'You'], ['Rubber keypad, with the machine off and unplugged', 'You, if you are used to a screwdriver'], ['Battery, print head, display, flat cable', 'A technician, or us'], ['Power supply, main board, anything inside a BP 2000 or BP 2100', 'Only a technician. There may be 230 volts inside']])),
  text('How a repair with us goes', ol('Send a short video of the fault, and a photo of the label under the machine, on WhatsApp.', 'We tell you if it is a setting, a part you can change, or a repair.', 'If you buy a part, it reaches you in 3 to 7 working days. If the machine must come to us, <a href="/repair">book a pickup</a>: the courier collects it from you. You see the price before we repair anything.', 'You can also bring it to our shop in Panki, Palamu, from 10 am to 5 pm on working days. Send a message first.')),
  text('Before you send the machine', ul('Copy the reports to a pen drive, and print the item list, if it still starts.', 'Take out the paper roll. Put in the adaptor, because the fault may be there.', 'Pack it with soft paper on all sides, and take a photo of it in the box.', 'A swollen battery must not travel by courier. Tell us first.')),
  text('Warranty', WARN + ' ThermoX does its own repairs. We are not the maker’s service centre.')],
 [('How much does a repair cost?', 'It depends on the part, and the prices of the parts are on this website. Send a video first. After we have checked the machine, you see the price and say yes or no.'), ('Do you repair machines from other states?', 'Yes. The courier collects it where your PIN code allows a pickup. <a href="/repair">Book it here</a>.'), ('Will I lose my items and bills?', 'They can be lost when the main board is changed. So copy the reports and print the item list first.'), ('Meri WeP machine on nahi ho rahi, kya karu?', 'Pehle doosra socket lagayein, aur dekhein ki adaptor ki light jal rahi hai ya nahi. Phir WhatsApp par machine ka chhota video bhejein. Hum bata denge ki kya kharab hai.'), ('Print halka aa raha hai. Head badalna padega?', 'Zaroori nahi. Pehle naya achha roll lagayein, aur head saaf karein. Safed line phir bhi usi jagah aaye, tab head badalna padega.')],
 [WEP, M['85'][0], M['2100'][0], BM], ('Machine is down right now?', 'Send a short video of it on WhatsApp. We answer 24x7.'))

out = []
for p in g.P:
    b = g.build(p); assert b.count('href="/shop">See the shop') == 1
    top, rest = b.split('</section>', 1)
    i, j = top.index('<p class="g-go mb-0">'), top.index('</p></div><div class="g-pic">')
    ask = g.wa('Hello ThermoX, I need a part or a repair for: ' + p['name'] + '. I am sending a photo.')
    first = '<a class="g-b" href="#parts">See parts and prices</a>' if 'id="parts"' in rest else '<a class="g-b" href="/repair">Book a pickup from home</a>'
    top = top[:i] + '<p class="g-go mb-0">' + first + f'<a class="g-b w" href="{ask}" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i>Send a photo</a></p><ul class="g-yes"><li>Cash on delivery, or pay by UPI and card</li><li>Free delivery from ₹599 when you pay online</li><li>Reaches you in 3 to 7 working days</li><li>Unused part? 7 days to return it</li>' + '</ul>' + top[j + 4:]
    b = top + '</section>' + rest
    if 'id="parts"' not in rest: b = b.replace('<h2>Find your fault</h2>', '<h2 id="fault">Find your fault</h2>')
    minidom.parseString(('<x xmlns:t="t">' + b + '</x>').encode())
    assert b.count('<h1>') == 1
    out.append(dict(url=p['url'], title=p['title'], description=p['description'], name=p['name'], body=b))
assert len({o['title'] for o in out}) == len(out) == 14
json.dump(out, open('wep_pages.json', 'w'), ensure_ascii=False)
print(len(out), sum(len(o['body']) for o in out))
