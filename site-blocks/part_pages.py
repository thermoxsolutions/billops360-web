"""What stands below each spare part in the shop: which machine, when to change it, who can fit it, and where to read more. Writes part_pages.json."""
import json
from xml.dom import minidom
import wep_pages as w
M, FIX = w.M, w.FIX
L = lambda *k: ', '.join(f'<a href="{M[x][0]}">{"WeP " + M[x][1]}</a>' for x in k)
ONLY = {14: ('85', 'BP 85T Plus'), 18: ('85', 'BP 85T Plus'), 20: ('85', 'BP 85T Plus with a paper cutter'), 22: ('85', 'BP 85T Plus'), 29: ('85', 'BP 85T Plus'), 28: ('25', 'BP 25T Plus'), 21: ('20', 'BP 20 and BP 50T')}
SELF, TECH, MAINS = 'You can change it yourself, with the machine off and unplugged.', 'Give this work to a technician, or ask us.', 'Only a technician should fit this. There are 230 volts inside the machine, even for a while after you pull out the plug.'
# id: machines, sure or to be checked, signs, check first, who fits it
D = {8: (('2100',), 1, 'A row of keys is dead, or many keys need a hard press.', 'If tea or water was spilled, let the machine dry for a day first. Also see if the cable of the keyboard sits tight.', 'The BP 2100 may have 230 volts inside. Let a technician fit it.'),
 9: (('85', 'ultra', 'upro', '2100', '2100j'), 0, 'White lines stay in the same place, even after cleaning and with a new roll.', 'Clean the head with a cotton bud and a little isopropyl alcohol. Try a fresh roll. Many faint prints end here, and you save the money.', TECH + ' Compare the cable and its plug with your old mechanism.'),
 10: (('2000',), 1, 'The machine beeps and prints, but the screen is blank, dim or has lines missing.', 'If there is no beep and no light, the fault is not the display. Look at the power supply.', MAINS),
 11: (('20', '85', '25', 'ultra', 'joy'), 1, 'The panel is cracked, or the marks on the keys are gone.', 'Count your keys. The BP 85T Plus has 30 keys and takes a different keypad.', SELF),
 12: (('25', 'em', 'joy', 'plus', 'pro', '1100'), 0, 'White lines stay in the same place, even after cleaning and with a new roll.', 'Clean the head with a cotton bud and a little isopropyl alcohol, and try a fresh 2 inch roll.', TECH + ' Compare the cable and its plug with your old mechanism.'),
 13: (('85', '25', 'joy', 'pro', 'plus', 'ultra'), 0, 'The machine does not start, or the battery does not charge.', 'See if the small light on your old adaptor is on. Try another wall socket.', 'Just plug it in. First match the volts and amps on the label of your old adaptor.'),
 14: (('85',), 1, 'Keys stay dead even with a new rubber keypad.', 'If the keys are only soft or sticky, the rubber keypad alone costs less.', TECH),
 15: (('2000',), 1, 'No beep and no light, with the mains connected.', 'Try another socket and another power wire.', MAINS),
 16: (('2100',), 1, 'The body is cracked, or the paper cover has nothing to lock into.', 'If only the paper cover is broken, you can buy just the cover.', 'The machine has to be opened. Let a technician do it, because there may be 230 volts inside.'),
 17: (('25', '85', 'plus', 'upro', '1100'), 0, 'The machine goes off as soon as the power goes, or after a few bills.', 'Charge it for some hours with the machine off. A machine that was kept away for months may only be empty.', 'It is a lithium battery. Let a technician change it. The volts, the plug and the size must match. A swollen battery must not be pressed or opened.'),
 18: (('85',), 1, 'The screen is blank, dim or has lines missing, but the machine prints.', 'A loose cable between the keypad and the main board can also make the light go off.', TECH),
 19: (('em',), 1, 'The panel is broken, or keys stay dead with new rubber.', 'If the keys only feel dead or sticky, try the rubber keypad first. It costs less.', TECH),
 20: (('85',), 1, 'The body of the machine is cracked.', 'This one is for the model with a paper cutter. Send a photo if yours has none.', TECH),
 21: (('20',), 1, 'A technician has found that this board is bad.', 'Read the number on your old board. It must be J1100036.', TECH),
 22: (('85',), 1, 'Keys feel soft, sticky or dead.', 'Count your keys. This keypad is for the 30 keys of the BP 85T Plus, not for the 16 keys of the older BP 85T.', SELF),
 23: (('85', 'ultra', 'upro'), 0, 'The cover is broken, or opens while printing.', 'A roll thicker than 75 mm pushes the cover open. Try a thinner roll first.', SELF + ' Compare the hinges and the lock with your old cover.'),
 24: (('em',), 1, 'Keys feel soft, sticky or dead.', 'Wipe the panel with a soft dry cloth. If the panel itself is broken, take the whole key panel.', SELF),
 25: (('20', '2000'), 0, 'Keys feel soft, sticky or dead.', 'Put your old keypad beside the photo, and compare the number and the place of the keys.', SELF),
 26: (('2100',), 1, 'The cover is broken or does not lock, and the machine says that it is open.', 'Press both sides until they click. A piece of paper under the sensor can also cause this.', SELF),
 28: (('25',), 1, 'The cover is broken or does not lock.', 'A roll thicker than 75 mm pushes the cover open. Try a thinner roll first.', SELF),
 29: (('85',), 1, 'The cover is broken or does not lock.', 'A roll thicker than 75 mm pushes the cover open. Try a thinner roll first.', SELF),
 30: (('2100',), 1, 'The roll jumps or falls, because the shaft has no support on one side.', 'See if the shaft is only sitting in the wrong place.', SELF + ' The price is for 1 piece. Count how many you need.'),
 32: (('85', '1100', '2100'), 0, 'The screen or the print works only when you press the machine.', 'Count the contacts on your old cable: 14. Measure it: 200 mm.', TECH),
 33: (('2100', '2100j', '1100', '2000'), 0, 'The screen shows half lines, or a part of the machine does not answer.', 'Count the pins on your old cable: 30. Measure it: 250 mm.', TECH),
 38: (('85', '25', 'joy', 'ultra'), 1, 'The paper feed button does nothing, but bills still print.', 'On the BP 85T and 25T the feed button works only when the Ready light is off.', TECH),
 39: (('85', '25', 'joy', 'pro'), 0, 'The machine starts only when you hold the wire.', 'Try another adaptor with the same volts and plug. Sometimes the wire is broken, not the socket.', 'It has to be soldered. ' + TECH),
 51: (('plus', '85', '25'), 0, 'Keys are missing, faded or broken.', 'Count your keys, and compare the frame with the photo.', SELF),
 53: (('2100', '25'), 0, 'The machine runs for too short a time on battery.', 'It is larger than our 2200 mAh pack. Measure the battery space before you order.', 'It is a lithium battery. Let a technician change it. The volts, the plug and the size must match.')}
ACC = {9: [34], 12: [35], 17: [13], 53: [13], 22: [34], 14: [34], 29: [34], 28: [35], 26: [30, 34], 30: [26], 8: [34], 18: [22], 24: [35], 19: [35]}
ALT = {22: [14], 14: [22], 24: [19], 19: [24], 17: [53], 53: [17], 16: [26], 32: [33], 33: [32]}
out = []
for i, (k, sure, sign, first, who) in D.items():
    fit = ('Made for: ' if sure else 'Used in: ') + (f'<a href="{M[ONLY[i][0]][0]}">WeP {ONLY[i][1]}</a>' if i in ONLY else L(*k)) + '. ' + ('' if sure else 'These machines were made in more than one version, so send us a photo of your old part before you order.')
    see = ''.join(f'<p>See also: <a href="{w.g.U[x]}">{w.g.NAME[x][0]}</a>.</p>' for x in ALT.get(i, []))
    h = f'<section class="s_text_block pt32 pb32" data-snippet="s_text_block" data-name="About the part"><div class="container"><h2>Is this the part you need?</h2><h3 class="h5">You need it when</h3><p>{sign}</p><h3 class="h5">Check this first</h3><p>{first}</p><h3 class="h5">Which machine</h3><p>{fit}</p><h3 class="h5">Fitting it</h3><p>{who}</p>{see}<p>Not sure what is wrong? <a href="{FIX}">See the common faults and what to do</a>.</p></div></section>'
    minidom.parseString(h)
    out.append(dict(id=i, html=h, acc=ACC.get(i, []), alt=[]))
json.dump(out, open('part_pages.json', 'w'), ensure_ascii=False); print(len(out))
