"""Shop texts for Google: product names, page titles, page descriptions and the
short text beside the price. Run: python3 site-blocks/seo/products.py -> products.json"""
import json, os
G = 'Genuine WeP spare part.'
ASK = 'Not sure it fits? Send us a photo of the part and the model label on the machine on WhatsApp, and we will check before you order.'
P = {}
def part(i, name, title, what, points, meta=None):
    P[i] = dict(name=name, title=title, meta=meta or what, desc='<p>%s</p><ul>%s</ul><p>%s</p>' % (what, ''.join('<li>%s</li>' % x for x in points), ASK))

part(8, 'WeP BP 2100 Keyboard Assembly', 'WeP BP 2100 Keyboard | Billing Machine Spare Part',
  'Replacement keyboard assembly for the WeP BP 2100 billing machine. Change it when keys stop responding or need hard presses.',
  ['Fits: WeP BP 2100', 'Complete keyboard assembly', G])
part(14, 'WeP BP 85T+ Keyboard Assembly', 'WeP BP 85T Plus Keyboard | Billing Machine Spare Part',
  'Replacement keyboard assembly for the WeP BP 85T Plus billing machine. Change it when keys stop responding or need hard presses.',
  ['Fits: WeP BP 85T Plus', 'Complete keyboard assembly', G])
part(11, 'WeP White Key Panel for BP 20 / BP 50T', 'WeP Key Panel for BP 20, BP 50T, BP 85T, BP 25T',
  'White key panel for WeP billing machines. A straight replacement for a worn or broken panel.',
  ['For: WeP BP 20 and BP 50T', 'Also compatible with BP 85T, BP 25T, BP Ultra and BP Joy', G])
part(51, 'WeP BP Plus Series Key Set with Frame', 'WeP BP Plus Series Key Set with Keypad Frame',
  'Full set of keys with the keypad frame for WeP BP Plus series billing machines. Use it when keys are missing, faded or broken.',
  ['For: WeP BP Plus series', 'All keys and the frame included', 'Use it with your existing machine'])
part(19, 'WeP Emerge Key Panel Assembly', 'WeP Emerge Key Panel | Billing Machine Spare Part',
  'Replacement key panel assembly for the WeP Emerge billing machine.',
  ['Fits: WeP Emerge', 'Key panel assembly', G])
part(10, 'WeP BP 2000 LCD Display Assembly', 'WeP BP 2000 LCD Display | Billing Machine Spare Part',
  'LCD display assembly for the WeP BP 2000 billing machine. Change it when the screen is blank, dim or has missing lines.',
  ['Fits: WeP BP 2000', 'Display with cable, as shown', G])
part(18, 'WeP BP 85T+ LCD Display Assembly (2 Line)', 'WeP BP 85T Plus LCD Display, 2 Line | Spare Part',
  '2 line LCD display assembly for the WeP BP 85T Plus billing machine. Change it when the screen is blank, dim or has missing lines.',
  ['Fits: WeP BP 85T Plus', '2 line display', G])
part(12, 'Thermal Print Head Mechanism 2 Inch (58mm)', '2 Inch Thermal Print Head Mechanism 58mm | WeP Spare',
  '2 inch (58mm) thermal printer mechanism with print head for billing machines. Change it when the print is faded or has white lines even after cleaning the head.',
  ['Paper width: 2 inch (58mm)', 'Print head with roller and cable, as shown', 'Genuine spare part'])
part(9, 'Thermal Print Head Mechanism 3 Inch (80mm)', '3 Inch Thermal Print Head Mechanism 80mm | WeP Spare',
  '3 inch (80mm) thermal printer mechanism with print head for WeP billing machines. Change it when the print is faded or has white lines even after cleaning the head.',
  ['Paper width: 3 inch (80mm)', 'Print head with roller and cable, as shown', 'For WeP 3 inch billing machines'])
part(13, 'WeP Power Adaptor for BP Series', 'WeP Billing Machine Adaptor for BP Series | Charger',
  'Power adaptor for WeP BP series billing machines. Change it when the machine does not start or the battery does not charge.',
  ['For: WeP BP series billing machines', 'Adaptor with cable', G])
part(15, 'WeP BP 2000 Power Supply', 'WeP BP 2000 Power Supply Board | Spare Part',
  'Internal power supply for the WeP BP 2000 billing machine. Change it when the machine is dead with the mains connected.',
  ['Fits: WeP BP 2000', 'Power supply board with wires, as shown', G, 'Works on mains voltage: have a technician fit it'])
part(17, 'WeP Billing Machine Battery 7.4V 2200mAh', 'WeP Billing Machine Battery 7.4V 2200mAh Li-ion',
  'Rechargeable Li-ion battery, 7.4V 2200mAh, for WeP billing machines. Change it when the machine switches off as soon as the power goes.',
  ['7.4V, 2200mAh, rechargeable Li-ion', 'With wire and connector, as shown', G, 'Match the connector and voltage with your old battery'])
part(53, 'Rechargeable Li-ion Battery Pack 7.4V', '7.4V Li-ion Battery Pack for Billing Machine',
  'Rechargeable 7.4V Li-ion battery pack for billing machines, larger than our 2200mAh pack.',
  ['7.4V, rechargeable Li-ion', 'With wire, as shown', 'Match the size, connector and voltage with your old battery'])
part(60, 'Tablet Li-ion Battery 3.7V 5000mAh', 'Tablet Battery 3.7V 5000mAh Li-ion | POS Tablet',
  'Rechargeable 3.7V 5000mAh Li-ion battery for tablets.',
  ['3.7V, 5000mAh, rechargeable Li-ion', 'Flat pack with wires, as shown', 'Match the size and voltage with your old battery'])
part(16, 'WeP BP 2100 Top Case', 'WeP BP 2100 Top Case Body | Billing Machine Spare',
  'Plastic top case for the WeP BP 2100 billing machine. Change it when the body is cracked or the cover no longer closes.',
  ['Fits: WeP BP 2100', 'Plastic top case assembly', G])
part(20, 'WeP BP 85T Plus Top Case (Model with Cutter)', 'WeP BP 85T Plus Top Case, Cutter Model | Spare Part',
  'Plastic top case for the WeP BP 85T Plus billing machine with cutter. This is the body part only, not the machine.',
  ['Fits: WeP BP 85T Plus with cutter', 'Body part only, as shown', G])
part(21, 'WeP BP 20 / BP 50T PCB Assembly PH (J1100036)', 'WeP BP 20 / BP 50T PCB Assembly J1100036 | Spare',
  'PCB assembly PH, part number J1100036, for WeP BP 20 and BP 50T billing machines.',
  ['Part number: J1100036', 'Fits: WeP BP 20 and BP 50T', G])
part(38, 'WeP Paper Feed PCB Assembly', 'WeP Paper Feed PCB for BP 85T, 25T, Joy | Spare Part',
  'Paper feed PCB assembly for WeP billing machines. Change it when the paper feed button does not work.',
  ['Fits: WeP BP 85T, BP 25T, BP Joy and Joy Ultra', 'Board with cable, as shown'])
part(22, 'WeP BP 85T+ Silicone Keypad 6x5 (P8240007)', 'WeP BP 85T Plus Silicone Keypad 6x5 P8240007',
  'Silicone rubber keypad, 6x5 keys, part number P8240007, for the WeP BP 85T Plus. Change it when keys feel dead or need hard presses.',
  ['Part number: P8240007', 'Fits: WeP BP 85T Plus', '6x5 key layout', G])
part(24, 'WeP Emerge Silicone Keypad (P8240016)', 'WeP Emerge Silicone Keypad P8240016 | Spare Part',
  'Silicone keypad, part number P8240016, for the WeP Emerge billing machine. Change it when keys feel dead or need hard presses.',
  ['Part number: P8240016', 'Fits: WeP Emerge', G])
part(25, 'WeP Silicone Rubber Keypad CG, New (P8140001)', 'WeP Silicone Rubber Keypad P8140001 | Spare Part',
  'Silicone rubber keypad (new CG), part number P8140001, for WeP billing machines.',
  ['Part number: P8140001', 'Match the key layout in the photo with your old keypad', G])
part(23, 'WeP Paper Cover 3 Inch Thermal (JH000050)', 'WeP 3 Inch Paper Cover JH000050 | Spare Part',
  '3 inch paper cover assembly, part number JH000050, for WeP thermal billing machines.',
  ['Part number: JH000050', 'Paper width: 3 inch', G])
part(26, 'WeP BP 2100 Paper Cover 3 Inch (PJD00020)', 'WeP BP 2100 Paper Cover 3 Inch PJD00020 | Spare',
  '3 inch paper cover assembly, part number PJD00020, for the WeP BP 2100. Change it when the cover is broken or does not lock.',
  ['Part number: PJD00020', 'Fits: WeP BP 2100', 'Paper width: 3 inch', G])
part(28, 'WeP BP 25T+ Paper Cover 2 Inch (PJD02011)', 'WeP BP 25T Plus Paper Cover 2 Inch PJD02011 | Spare',
  '2 inch paper cover, part number PJD02011, for the WeP BP 25T Plus. Change it when the cover is broken or does not lock.',
  ['Part number: PJD02011', 'Fits: WeP BP 25T Plus', 'Paper width: 2 inch', G])
part(29, 'WeP BP 85T+ Paper Cover 3 Inch (PJD02012)', 'WeP BP 85T Plus Paper Cover 3 Inch PJD02012 | Spare',
  '3 inch paper cover, part number PJD02012, for the WeP BP 85T Plus. Change it when the cover is broken or does not lock.',
  ['Part number: PJD02012', 'Fits: WeP BP 85T Plus', 'Paper width: 3 inch', G])
part(27, 'WeP TX40 Switch and Harness Assembly (JE900117)', 'WeP TX40 Switch and Harness JE900117 | Spare Part',
  'Switch with wiring harness, part number JE900117, for the TX40.',
  ['Part number: JE900117', 'Fits: TX40', G])
part(30, 'WeP BP 2100 Cup Holder, 1 Piece (PJC06017)', 'WeP BP 2100 Cup Holder PJC06017 | Spare Part',
  'Cup holder, part number PJC06017, for the WeP BP 2100 billing machine. Price is for 1 piece.',
  ['Part number: PJC06017', 'Fits: WeP BP 2100', 'Sold as 1 piece', G])
part(31, 'WeP Groove Shaft (PJA06003)', 'WeP Groove Shaft PJA06003 | Billing Machine Spare',
  'Groove shaft, part number PJA06003, for WeP billing machines.',
  ['Part number: PJA06003', 'Match the length and grooves in the photo with your old shaft', G])
part(32, 'WeP FFC Cable 14 Contact 200mm (MH000043)', 'FFC Cable 14 Pin 200mm MH000043 | WeP Spare Part',
  'Flat FFC cable with 14 contacts, 200mm long, part number MH000043, for WeP billing machines.',
  ['Part number: MH000043', '14 contacts, 200mm long', G])
part(33, 'WeP FFC Cable 30 Pin 250mm 1.25 Pitch (MH100038)', 'FFC Cable 30 Pin 250mm MH100038 | WeP Spare Part',
  'Flat FFC cable with 30 pins, 250mm long, 1.25 pitch, part number MH100038, for WeP billing machines.',
  ['Part number: MH100038', '30 pins, 250mm long, 1.25 pitch', G])
part(39, 'DC Barrel Jack Connector without Base Plate', 'DC Barrel Jack Connector for Billing Machine',
  'DC barrel jack connector without base plate, for the power socket of billing machines and printers.',
  ['Supports over 5,000 mating cycles', 'Insertion force up to 30N, withdrawal force 3 to 30N', 'Needs soldering'])
def item(i, name, title, meta, desc=None):
    P[i] = dict(title=title, meta=meta)
    if name: P[i]['name'] = name
    if desc: P[i]['desc'] = desc
def d(p, pts): return '<p>%s</p><ul>%s</ul>' % (p, ''.join('<li>%s</li>' % x for x in pts))
item(34, 'Thermal Paper Roll 3 Inch (80mm)', 'Thermal Paper Roll 3 Inch 80mm for Billing Printers',
  'Buy 3 inch (80mm) thermal paper rolls for billing machines, POS printers and kitchen printers. Delivered across India by ThermoX Solutions.',
  d('3 inch thermal receipt paper roll for billing machines, POS printers and kitchen order printers.', ['Width: 3 inch, for 80mm printers', 'Thermal paper: no ink or ribbon needed', 'Works with TX101 and other 3 inch thermal printers']))
item(35, 'Thermal Paper Roll 2 Inch (58mm), Pack of 10', 'Thermal Paper Roll 2 Inch 58mm, Pack of 10 | Billing Roll',
  'Buy 2 inch (58mm) thermal paper rolls in a pack of 10 for portable and counter billing printers. Delivered across India by ThermoX Solutions.',
  d('2 inch thermal receipt paper rolls for portable printers, handheld POS and billing machines.', ['Pack of 10 rolls', 'Width: 2 inch, for 58mm printers', 'Thermal paper: no ink or ribbon needed']))
item(2, 'Thermal Printer 3 Inch (80mm) TX101', None, None)
P[2] = {'name': 'Thermal Printer 3 Inch (80mm) TX101', 'title': 'Thermal Printer 80mm TX101 with Auto Cutter | ThermoX', 'meta': 'ThermoX TX101 80mm thermal printer: 300mm/s, auto cutter, Bluetooth, USB and LAN. Printer only ₹6,999, or with TX360 billing software from ₹10,499.'}
# Model names given by ThermoX: 1xx printers, 2xx scanners, 3xx cash drawers, 4xx label printers.
item(84, 'Thermal Printer 2 Inch (58mm) TX102', 'Bluetooth Thermal Printer 58mm 2 Inch TX102 | ThermoX',
  'ThermoX TX102 2 inch (58mm) Bluetooth thermal printer for shop counters. No ink. Printer only ₹2,999, or with TX360 billing software for 2 years ₹6,499.')
item(85, 'Portable Bluetooth Printer 2 Inch (58mm) TX103', 'Portable Bluetooth Thermal Printer 58mm TX103 | ThermoX',
  'ThermoX TX103 portable 2 inch (58mm) Bluetooth printer. Print bills from your phone, no ink. Printer only ₹2,499, or with TX360 billing software from ₹5,999.')
item(3, 'Handheld Barcode Scanner TX201', 'Barcode Scanner for Billing, Handheld TX201 | ThermoX',
  'ThermoX TX201 handheld barcode scanner for billing counters, ₹2,000. For retail billing, stock and inventory work. Delivered across India by ThermoX Solutions.')
item(7, '2D Barcode Scanner TX202, USB Wired (HC-300)', '2D Barcode Scanner TX202 USB Wired | QR and Barcode',
  'ThermoX TX202 (HC-300) 2D wired USB barcode scanner, ₹2,000. Plug and play for shops and supermarkets, over 100 scans per second. Delivered across India.')
item(4, 'Barcode Label Printer 2 Inch TX401 (GS2208D)', 'Barcode Label Printer 2 Inch TX401 | Sticker Printer',
  'TX401 (GS2208D) 2 inch barcode label printer, ₹8,500. Prints price labels and barcode stickers on label and sticker paper. Delivered across India.')
item(5, 'Cash Drawer TX301, Flip Top', 'Cash Drawer TX301, Flip Top Metal | ThermoX',
  'ThermoX TX301 flip top metal cash drawer for billing counters, ₹3,500. Works with thermal printers or opens by hand. Delivered across India.')
item(6, 'Cash Drawer TX302 with Coin Tray', 'Cash Drawer TX302, 5 Notes 8 Coins | POS Drawer',
  'ThermoX TX302 metal cash drawer with 5 note and 8 coin slots, ₹4,000. Opens by itself when the thermal printer prints a bill. Delivered across India.')
for i, t, pr, m in ((80, '1 Month', '499', 'Try it on your own shop for a month.'), (81, '1 Year', '1,999', 'One payment for a full year.'), (82, '2 Years', '3,499', 'One payment for two years.'), (83, 'Lifetime', '4,999', 'Pay once, no yearly fee.')):
    item(i, None, 'TX360 Billing Software %s ₹%s | GST Billing App' % (t, pr),
      'TX360 billing software for shops, restaurants and parking, ₹%s. %s GST bills, stock, reports, works on phone and computer.' % (pr, m))
for i, x in P.items():
    if len(x['title']) > 62: print('long title', i, len(x['title']))
    if not 60 <= len(x['meta']) <= 165: print('meta', i, len(x['meta']))
json.dump({str(k): v for k, v in P.items()}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'products.json'), 'w'), ensure_ascii=False, indent=1)
print(len(P))
