"""Buying guides that answer what shop owners type into Google. Writes guide_pages.json.
Prices are read from the products when the page opens, so a page never shows an old price."""
import json, urllib.parse
from xml.dom import minidom
from html import escape
DEF = {2:6999,3:2000,4:8500,5:3500,6:4000,7:2000,34:650,35:599,80:499,81:1999,82:3499,83:4999,84:2999,85:2499,90:1399,91:0,92:999,93:999,9:2149,12:1099,13:1349,17:949}
R = lambda *i: '<t t-out="\'₹{:,.0f}\'.format(' + ' + '.join(str(x) if x > 200 else f'N.get({x}, {DEF[x]})' for x in i) + ')"/>'
SETUP = "<t t-set=\"N\" t-value=\"{p.id: p.list_price for p in request.env['product.template'].search([('website_published', '=', True)])}\"/>"
U = {2:'/shop/thermal-printer-3-inch-80mm-tx101-2',84:'/shop/thermal-printer-2-inch-58mm-tx102-84',85:'/shop/portable-bluetooth-printer-2-inch-58mm-tx103-85',91:'/shop/android-handheld-pos-tx501-with-printer-91',90:'/shop/barcode-scanner-1d-usb-wired-90',7:'/shop/2d-barcode-scanner-tx202-usb-wired-hc-300-7',3:'/shop/handheld-barcode-scanner-tx201-3',5:'/shop/cash-drawer-tx301-flip-top-5',6:'/shop/cash-drawer-tx302-with-coin-tray-6',4:'/shop/barcode-label-printer-2-inch-tx401-gs2208d-4',81:'/shop/tx360-billing-software-1-year-81',82:'/shop/tx360-billing-software-2-years-82',83:'/shop/tx360-billing-software-lifetime-83',35:'/shop/thermal-paper-roll-2-inch-58mm-pack-of-10-35',34:'/shop/thermal-paper-roll-3-inch-80mm-34',9:'/shop/thermal-print-head-mechanism-3-inch-80mm-9',12:'/shop/thermal-print-head-mechanism-2-inch-58mm-12'}
NAME = {2:('3 inch printer TX101','Prints fast and cuts the paper itself'),84:('2 inch printer TX102','Small, for a shop counter'),85:('Portable printer TX103','Battery and Bluetooth, for the pocket'),91:('Handheld POS TX501','Android, scanner and printer in one'),90:('1D barcode scanner','USB, reads packs and phone screens'),7:('2D barcode scanner TX202','Barcodes and QR codes'),3:('1D scanner TX201','In the hand, with a trigger'),5:('Cash drawer TX301','Lid opens upwards'),6:('Cash drawer TX302','5 notes, 8 coins'),4:('Label printer TX401','Your own barcode stickers'),81:('TX360 for 1 year','Billing software'),83:('TX360 lifetime','Pay once, no renewal'),35:('2 inch rolls, 10 pieces','58 mm thermal paper'),34:('3 inch paper roll','80 mm thermal paper'),9:('3 inch print head','For 80 mm machines'),12:('2 inch print head','For 58 mm machines')}
wa = lambda t: 'https://wa.me/917070372411?text=' + urllib.parse.quote(t)
A = lambda u, t: f'<a href="{u}">{t}</a>'
pr = lambda i, t=None: A(U[i], t or NAME[i][0])
def sec(name, cls, x): return f'<section class="s_text_block {cls} o_colored_level" data-snippet="s_text_block" data-name="{escape(name)}"><div class="container">{x}</div></section>'
def text(h, *x): return sec(h[:40], '', f'<div class="g-wrap"><h2>{h}</h2>' + ''.join(y if y.startswith('<') else f'<p>{y}</p>' for y in x) + '</div>')
def table(head, rows, price=None):
    c = lambda t, j, v: f'<{t}{" class=" + chr(34) + "p" + chr(34) if j == price else ""}>{v}</{t}>'
    return '<div class="g-t"><table><thead><tr>' + ''.join(c('th', j, h) for j, h in enumerate(head)) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(c('th' if j == 0 else 'td', j, v) for j, v in enumerate(r)) + '</tr>' for r in rows) + '</tbody></table></div>'
def buy(title, ids):
    return sec('Products', 'g-soft', f'<h2>{title}</h2><ul class="g-buy" style="--n:{3 if len(ids) in (3, 6) else len(ids)}">' + ''.join(f'<li><a href="{U[i]}"><img src="/web/image/product.template/{i}/image_512" alt="{escape(NAME[i][0])}" loading="lazy" width="300" height="170"/><b>{NAME[i][0]}</b><span>{NAME[i][1]}</span><i>{"Ask for the price" if i == 91 else R(i)}</i></a></li>' for i in ids) + '</ul>')
def ol(*x): return '<ol class="g-ol">' + ''.join(f'<li>{y}</li>' for y in x) + '</ol>'
def ul(*x): return ol(*x).replace('<ol', '<ul').replace('</ol', '</ul')
ALL = {}
P = []
def page(url, short, title, desc, h1, lead, pics, body, qs, more, end=('Not sure which one?', 'Tell us what you sell and how many bills you make in a day. We tell you what to buy, and what you do not need.'), hi=False):
    assert len(title) <= 62, (url, len(title)); assert 110 <= len(desc) <= 160, (url, len(desc))
    ALL[url] = short; P.append(dict(url=url, title=title, description=desc, name=short, more=more, parts=(h1, lead, pics, body, qs, end, hi)))
SOFT = '/tx360'; BM = '/billing-machine-in-india'; TP = '/thermal-printer-80mm-58mm'; POS = '/pos-machine-billing-pos-setup'; BS = '/barcode-scanner-for-billing'; WEP = '/wep-billing-machine-alternative-spare-parts'; KG = '/kirana-dukaan-ke-liye-billing-machine-kaunsi-lein-complete-guide-2026'; BP = '/billing-software-with-printer'; MED = '/medical-store-billing-software'; BT = '/bluetooth-thermal-printer-for-mobile'; GST = '/gst-billing-software'; JH = '/billing-machine-jharkhand'
KS = '/kirana-shop-billing-software'; RS = '/restaurant-billing-software'
ALL.update({KS: 'Kirana billing software', RS: 'Restaurant billing software', '/parking-ticket-software': 'Parking software', '/bus-ticket-software': 'Bus ticket machine', SOFT: 'TX360 billing software', '/dealer': 'Become a dealer', '/services': 'Repair and spare parts', '/wep-billing-machine-repair': 'WeP billing machine repair'})
SETS = lambda: table(['Set', 'Good for', 'Price'], [
    ['Your phone + ' + pr(85, 'portable printer') + ' + TX360 for 1 year', 'Small shop, stall, home delivery', R(85, 81)],
    ['Your phone + ' + pr(84, '2 inch printer') + ' + TX360 for 1 year', 'Kirana, medical, general store', R(84, 81)],
    ['Your computer + ' + pr(2, '3 inch printer') + ' + TX360 for 1 year', 'Busy counter, restaurant', R(2, 81)],
    ['3 inch printer + ' + pr(90, '1D scanner') + ' + ' + pr(6, 'cash drawer') + ' + TX360 for 1 year', 'Supermarket, full counter', R(2, 90, 6, 81)]], 2)

page(BM, 'Billing machine price', 'Billing Machine Price in India for Shops | ThermoX', 'Billing machine price in India with bill printer and GST software. Sets for kirana, medical, supermarket and restaurant. See what each part costs.',
 'Billing machine price in India', 'A billing machine for a small shop does not have to be one big box. A bill printer, your own phone and billing software do the same work, and cost less.', [84, 2],
 [text('What a full billing set costs', 'These are the prices on this website today, with GST. The printer is a one-time cost. The software is for one year.', SETS(), 'Not in the price: your phone or computer, and delivery if it is shown at checkout.'),
  text('Three kinds of billing machine', table(['Kind', 'How it works', 'Take it if'], [
    ['Phone and printer', 'The billing app is on your phone. The printer joins by Bluetooth.', 'You want to start small, or you have no computer.'],
    ['Computer and printer', 'The bill is made on a computer. A scanner and a cash drawer can be added.', 'You have many customers at one counter.'],
    ['Handheld POS', 'One Android machine with screen, scanner and printer inside.', 'You bill while walking: parking, bus, delivery, events.']])),
  text('Which one for your shop?', '<h3>Kirana and general store</h3>', 'The ' + pr(84, '2 inch printer') + ' is enough for most. Add a scanner when customers start to wait. Read more on ' + A(KS, 'kirana billing software') + '.', '<h3>Supermarket and grocery store</h3>', 'Take the ' + pr(2, '3 inch printer') + ', because the bills are long and it cuts the paper itself. A ' + pr(90, 'barcode scanner') + ' is a must here, and a ' + pr(6, 'cash drawer') + ' keeps the money in order.', '<h3>Medical store</h3>', 'You need batch number and expiry date in the software. See ' + A(MED, 'medical store billing software') + '.', '<h3>Restaurant and cafe</h3>', 'You need a printer that also prints the kitchen slip. See ' + A(RS, 'restaurant billing software') + '.'),
  buy('Billing machine parts and prices', [84, 85, 2, 90, 6, 91]),
  text('Before you pay, ask these five things', ol('Can I add and change items myself, or do I call someone each time?', 'Is the software price for a year, or for always?', 'Will it work when the internet stops?', 'What does the paper roll cost, and is it a common size? 58 mm and 80 mm rolls are sold everywhere.', 'Who do I call when it does not print?'))],
 [('What is the lowest price of a billing machine?', 'With a phone you already have, the portable printer is ' + R(85) + ' and TX360 is ' + R(80) + ' for one month. That is enough to give printed bills.'),
  ('Can I use a billing machine without a computer?', 'Yes. An Android phone or tablet and a Bluetooth printer are enough.'),
  ('Does it print GST bills?', 'Yes. TX360 prints your GSTIN, HSN code, CGST and SGST, or IGST. A shop without GST can use it too.'),
  ('Does it need ink?', 'No. Thermal printers print with heat. You only buy paper rolls.'),
  ('How soon does it reach me?', 'We pack it in 1 to 2 working days, and it takes 3 to 7 working days anywhere in India.')], [BP, TP, KS, BS, POS, KG])

page(TP, '58 mm or 80 mm printer', 'Thermal Printer Price: 58mm and 80mm Compared | ThermoX', '58mm (2 inch) or 80mm (3 inch) thermal printer? See the price of each, how they differ, and which one suits your shop, kitchen or delivery work.',
 'Thermal printer: 58 mm or 80 mm?', '58 mm is the 2 inch printer and 80 mm is the 3 inch one. The small one costs less. The big one is faster and cuts the paper. Here is how to choose.', [84, 2],
 [text('The two sizes side by side', table(['', '2 inch (58 mm)', '3 inch (80 mm)'], [
    ['Price', pr(85, 'Portable TX103') + ' ' + R(85) + '<br/>' + pr(84, 'Counter TX102') + ' ' + R(84), pr(2, 'TX101') + ' from ' + R(2)],
    ['Print width', '48 mm, 32 letters on a line', '72 mm, 48 letters on a line'],
    ['Cutting the paper', 'Tear by hand', 'Cuts by itself'],
    ['Joins with', 'Bluetooth, and USB on the portable one', 'USB and LAN. Bluetooth, Wi-Fi or serial if you choose it'],
    ['Opens a cash drawer', 'No', 'Yes'],
    ['Good for', 'Short bills, small counter, mobile billing', 'Long bills, GST details, kitchen, supermarket']])),
  text('Take the 2 inch if', ul('You make a few dozen bills a day, with few items on each.', 'You bill from a phone.', 'You have little space, or you move around. The ' + pr(85, 'portable printer') + ' weighs 288 g and runs on its own battery.')),
  text('Take the 3 inch if', ul('Customers stand in a queue. It prints up to 300 mm in a second.', 'You want long item names, HSN codes and tax on the bill without squeezing them.', 'You need a kitchen printer. With LAN or Wi-Fi it can stand far from the counter.', 'You want a cash drawer that opens with the bill.')),
  text('Which connection do you need?', 'The 3 inch printer TX101 comes in four kinds. You choose on the product page.', table(['Connection', 'For'], [['USB and LAN', 'A computer at the counter'], ['USB, LAN and Bluetooth', 'A phone and a computer together'], ['USB, LAN and Wi-Fi', 'A kitchen, or a place far from the counter'], ['USB, LAN, Bluetooth and serial', 'Older billing machines too']])),
  buy('Thermal printers and rolls', [85, 84, 2, 35, 34]),
  text('Will it work with my software?', 'All three bill printers understand ESC/POS, the language that most billing software uses. They also print your shop logo, barcodes and a UPI QR code. If you do not have software yet, look at ' + A(BP, 'printer and software sets') + '.')],
 [('Can an 80 mm printer use 58 mm rolls?', 'The TX101 takes both. A 2 inch printer takes only 58 mm rolls.'),
  ('Why does the print come out blank?', 'Most of the time the roll is the wrong way round. Thermal paper prints only on one side. Turn the roll and try again.'),
  ('Why does the print fade?', 'Thermal paper fades with heat and sunlight. Take a photo of a bill that you need to keep for long.'),
  ('Is it a label printer too?', 'No. For barcode stickers take the ' + pr(4, 'label printer TX401') + '.')], [BM, BT, BP, BS, RS])

page(POS, 'POS machine for billing', 'POS Machine for Billing: Price and Setup in India | ThermoX', 'POS machine for shop and restaurant billing in India. Handheld Android POS, phone with printer, or computer counter. Compare the price and the setup.',
 'POS machine for billing', 'Three ways to set up a POS counter: one handheld machine, your phone with a printer, or a full computer counter. See what each needs and costs.', [91],
 [text('Compare the three', table(['', 'Phone and printer', 'Computer counter', 'Handheld POS'], [
    ['You need', 'Android phone, Bluetooth printer', 'Computer, 3 inch printer, scanner', 'Only the machine'],
    ['Printer price', 'from ' + R(85), 'from ' + R(2), 'Printer is inside'],
    ['Scanning', 'Phone camera', 'USB scanner from ' + R(90), 'Scanner is inside'],
    ['Can you carry it?', 'Yes', 'No', 'Yes'],
    ['Good for', 'Small shop, food stall', 'Supermarket, restaurant', 'Parking, bus, delivery, events']])),
  text('The handheld POS TX501', 'It is an Android 13 machine with a 5.5 inch screen, a barcode and QR scanner, and a 2 inch printer. It takes a SIM and Wi-Fi, and has a 6400 mAh battery. It weighs 400 g.', 'Message us for the price. It changes with the quantity. ' + pr(91, 'See all the details of the TX501') + '.'),
  text('Is this the same as a card swipe machine?', 'No. A card machine comes from a bank or a payment company, and only takes payments. A billing POS makes the bill, keeps the stock and shows the day’s sales. With TX360 the UPI QR code with the exact amount comes on the screen and on the bill.'),
  text('How to set it up', ol('Install TX360 and write your shop’s name, address and GSTIN.', 'Add your items and prices. You can scan the barcode of each pack.', 'Join the printer: Bluetooth on a phone, USB on a computer.', 'Make a test bill. If anything looks wrong, message us and we help you on the call.')),
  buy('For your POS counter', [91, 85, 2, 90, 6])],
 [('What does POS mean?', 'Point of sale. It is the place where the customer pays. A POS machine makes the bill at that place.'),
  ('Can two people bill at the same time?', 'Yes. Each person signs in to TX360 on their own phone or computer, and the stock stays common.'),
  ('Does it work without internet?', 'Yes. You can go on billing, and the bills go up when the connection is back. You need internet the first time you open it.')], [BM, BP, '/parking-ticket-software', '/bus-ticket-software', RS, BT])

page(BS, 'Barcode scanner for billing', 'Barcode Scanner for Billing: Price and Types | ThermoX', 'Barcode scanner price for shop billing in India. 1D or 2D, USB, which one reads QR codes, and how to join it to your computer and billing software.',
 'Barcode scanner for billing', 'A scanner types the item code for you, so the bill is quicker and has fewer mistakes. For most shops the low-cost one is enough.', [90, 7],
 [text('1D or 2D scanner?', table(['', '1D scanner', '2D scanner'], [
    ['Reads', 'The striped barcode on packs', 'Striped barcodes and QR codes'],
    ['Price', R(90), R(7)],
    ['Good for', 'Kirana, supermarket, garments, books', 'Medical stores with small codes, QR passes, parcels'],
    ['Reads a phone screen', 'Yes, the ' + pr(90, 'USB model'), 'Yes']]), 'If you only sell packed goods, take the 1D. Take the 2D if QR codes are part of your work.'),
  text('How to join it to a computer', ol('Put the USB cable into the computer. It needs no driver.', 'Open your billing software and click in the box for the item.', 'Scan a pack. The code is typed there, as if by a keyboard.'), 'So it works with TX360, with Excel, and with any software that lets you type an item code.'),
  text('What if my items have no barcode?', 'Loose rice, garments and homemade food have none. Print your own stickers with the ' + pr(4, 'label printer TX401') + ' (' + R(4) + '). Or tap the item on the TX360 screen, where no barcode is needed.'),
  text('Can my phone be the scanner?', 'Yes. TX360 scans with the phone camera. It is fine for a small shop. A real scanner is much quicker when people stand in a queue.'),
  buy('Scanners and label printer', [90, 3, 7, 4])],
 [('What is the price of a barcode scanner for a shop?', 'Our 1D USB scanner is ' + R(90) + ' and the 2D scanner is ' + R(7) + ', with GST.'),
  ('Does the scanner show the price by itself?', 'No. It only reads the code. The billing software finds the item and its price.'),
  ('Does it need charging?', 'No. The USB scanners take power from the computer.')], [BM, BP, MED, KS, TP])

page(WEP, 'WeP spare parts', 'WeP Billing Machine Spare Parts and Alternatives | ThermoX', 'Keypads, displays, print heads, batteries, adaptors and paper covers for WeP BP billing machines. How to find the right part, and when to change it.',
 'WeP billing machine spare parts', 'Keys not working, faint print or a broken cover? Often one part is enough, and you do not have to buy a new machine.', [9, 12],
 [text('What is wrong, and which part it needs', table(['What you see', 'What it may be', 'Part'], [
    ['Some keys do not work', 'Worn keypad', 'Silicone keypad or keyboard assembly'],
    ['Print is faint, or has white lines', 'Dust on the print head, or a worn head', 'Clean it first. Then the ' + pr(9, '3 inch') + ' or ' + pr(12, '2 inch') + ' print head'],
    ['Screen is blank', 'Display or its cable', 'Display assembly or FFC cable'],
    ['Goes off when you pull the plug', 'Old battery', 'Battery pack'],
    ['Does not start at all', 'Adaptor or power supply', 'Power adaptor'],
    ['Paper does not hold or feed', 'Cover or feed part', 'Paper cover or paper feed PCB']]), A('/shop/category/wep-spare-parts-6', 'See all the parts with prices')),
  text('Parts for your model', 'Open your model to see the parts that fit it, and what to check first.', '<ul class="g-more">' + ''.join(f'<li>{A("/wep-bp-" + u + "-spare-parts", n)}</li>' for u, n in [('joy', 'BP Joy'), ('joy-plus', 'BP Joy Plus'), ('joy-pro', 'BP Joy Pro'), ('joy-ultra', 'BP Joy Ultra'), ('ultra-pro', 'BP Ultra Pro'), ('25t', 'BP 25T and 25T Plus'), ('85t-plus', 'BP 85T and 85T Plus'), ('emerge-25t', 'BP Emerge 25T'), ('2100', 'BP 2100'), ('2100-joy', 'BP 2100 Joy'), ('1100-joy', 'BP 1100 Joy'), ('20-bp-50t', 'BP 20 and BP 50T'), ('2000', 'BP 2000')]) + '</ul>'),
  text('How to order the right part', ol('Look at the label under the machine. The model is on it, such as BP 85T+, BP 2100, BP 2000, BP 25T+ or BP 50T.', 'Take a photo of the label and of the old part.', 'Send both to us on WhatsApp. We check before you pay.')),
  text('Clean the print head before you buy one', ol('Switch the machine off and let it cool.', 'Wipe only the thin line of the head with a cotton bud and a little isopropyl alcohol. Keep the alcohol off the plastic body and the keys.', 'Wait until it is dry, then print again.'), 'If the white lines stay in the same place, the head is worn.'),
  text('When a new machine is the better choice', 'If the main board has failed, or two or three parts are needed together, compare the cost with a new set. A ' + pr(84, '2 inch printer') + ' is ' + R(84) + ', and TX360 on your phone does the billing. See ' + A(BM, 'what a new billing set costs') + '.')],
 [('Can I change the part myself?', 'Keypads and covers are easy with a screwdriver. For a battery, a print head or a board, ask us or a local technician.'),
  ('Do you repair machines?', 'Yes. Send a photo or a short video on WhatsApp first. Often it is only a setting. See ' + A('/wep-billing-machine-repair', 'faults, fixes and how a repair goes') + '.'),
  ('Do you sell rolls for these machines?', 'Yes, 58 mm and 80 mm thermal rolls.')], ['/wep-billing-machine-repair', BM, TP, BP, JH], ('Do not know the name of the part?', 'Send a photo of the part and of the label under the machine. We tell you which one fits.'))

page(BP, 'Billing software with printer', 'Billing Software with Printer: Full Set and Price | ThermoX', 'Billing software and thermal printer as one set, from one shop. For kirana, medical, restaurant and takeaway. GST bills, stock and khata. See prices.',
 'Billing software with printer, as one set', 'When the printer and the software come from two shops, each one blames the other. Buy both from us, and there is one number to call.', [84, 85],
 [text('Sets and prices', 'You use your own phone or computer. Prices include GST.', SETS(), 'You can also choose the software on the page of each printer: for 2 years it adds ₹3,500, and for life ₹5,500.'),
  text('What the software does', ul('Makes GST bills and bills without GST, and prints them or sends them on WhatsApp.', 'Takes cash, UPI, card and khata. The UPI code shows the exact amount.', 'Brings the stock down with every sale, and tells you when an item is low.', 'Runs restaurant tables, kitchen slips, takeaway tokens and home delivery.', 'Shows the day’s sale on your phone, wherever you are.', 'Works in Hindi and English, and goes on billing when the internet stops.'), A(SOFT, 'See everything TX360 does') + ', or ' + A('https://tx360.thermoxsolutions.in/demo/', 'try the live demo') + '.'),
  text('How it starts', ol('Order the printer and the software here.', 'The printer reaches you in 3 to 7 working days. The login comes by message.', 'We help you on a call to join the printer and add your items.', 'You make the first bill.')),
  buy('Choose the printer', [85, 84, 2, 81, 83])],
 [('I already have a printer. Can I buy only the software?', 'Yes. Most 2 inch and 3 inch thermal printers work with TX360. Send us a photo of its label and we will tell you.'),
  ('Can I buy only the printer?', 'Yes. Our bill printers use ESC/POS, so they work with most billing software.'),
  ('Can I try the software first?', 'Yes. Use the demo on this website without any login, or start with 7 free days in your own shop’s name.'),
  ('What happens after one year?', 'You renew for ' + R(81) + ' a year, or take the lifetime plan for ' + R(83) + ' and never renew. We remind you before the plan ends.')], [BM, KS, MED, RS, TP, GST])

page(MED, 'Medical store software', 'Medical Store Billing Software with Batch and Expiry | ThermoX', 'Billing software for medical stores with batch number, expiry date, barcode, stock and GST bills. Works on phone and computer, with a bill printer.',
 'Medical store billing software', 'Batch number and expiry date go on the bill, and you see which medicine will expire soon, before it is a loss.', [84, 7],
 [text('What a medical store needs, and how TX360 does it', table(['You need', 'In TX360'], [
    ['Batch and expiry', 'Kept with the item, and printed on the bill'],
    ['Quick billing', 'Scan the pack, or type a few letters of the name'],
    ['Stock', 'Goes down with each sale. You get a warning when it is low'],
    ['Returns', 'Take back an item, and the stock is right again'],
    ['Suppliers', 'Keep purchases and what you have to pay'],
    ['Regular customers', 'Name, number, old bills and khata'],
    ['GST', 'HSN code, CGST and SGST on the bill, and a summary for your accountant']])),
  text('Which machine to take', 'A ' + pr(84, '2 inch printer') + ' is enough for a small store. If you want the full name, batch, expiry and HSN on one line, the ' + pr(2, '3 inch printer') + ' has more room.', 'Codes on strips are tiny. The ' + pr(7, '2D scanner TX202') + ' reads small codes better than a 1D scanner.', SETS()),
  text('Good to know', 'TX360 makes bills and keeps stock. Your drug licence, the prescription register and the rules for scheduled medicines stay your own responsibility. Please ask your chemist association or drug inspector what your state asks for.')],
 [('Can I see which medicines will expire?', 'Yes, when you write the expiry date with the item.'),
  ('Can I sell loose tablets from a strip?', 'Ask us on WhatsApp how you sell, and we show you the best way to set up the item.'),
  ('Will my old stock list come in?', 'Send us your list in Excel, and we tell you how to bring it in.'),
  ('Does it work without internet?', 'Yes. Billing goes on, and the bills go up when the connection is back.')], [BP, BS, GST, BM, KS])

page(BT, 'Bluetooth printer for mobile', 'Bluetooth Thermal Printer for Mobile Billing | ThermoX', 'Print bills from your Android phone with a Bluetooth thermal printer. Price, battery, how to connect it, and what to do when it does not connect.',
 'Bluetooth thermal printer for your phone', 'Make the bill on your phone, and it prints beside you. No computer and no cable.', [85],
 [text('Two printers that work with a phone', table(['', 'Portable TX103', 'Counter TX102'], [
    ['Price', R(85), R(84)], ['Power', 'Battery, 1800 mAh. You can print while it charges', 'Mains power'], ['Paper', '58 mm (2 inch)', '58 mm (2 inch)'], ['Weight', '288 g', 'Stays on the counter'], ['Take it if', 'You move: delivery, market stall, field sales', 'You sit at one counter']]), 'If you want a wide bill from a phone, choose the ' + pr(2, '3 inch TX101') + ' with Bluetooth. It costs ₹500 more than the model without it.'),
  text('How to connect it to an Android phone', ol('Switch the printer on, with paper inside.', 'On the phone open Settings, then Bluetooth, and choose the printer. If it asks for a PIN, try 0000 or 1234.', 'Open the TX360 app, go to Settings, Printers, and add the printer.', 'Press Test print.')),
  text('When it does not connect', ul('See that no other phone is joined to it. It talks to one phone at a time.', 'Charge it. A weak battery can stop it in the middle of a print.', 'Remove the printer from the Bluetooth list of the phone, and add it again.', 'If the paper comes out blank, turn the roll the other way round.')),
  buy('Printers for your phone', [85, 84, 2, 35])],
 [('Does it work with an iPhone?', 'We test with Android phones. Please ask us before you buy it for an iPhone.'),
  ('Can it print a UPI QR code?', 'Yes. TX360 prints the code with the exact amount on the bill.'),
  ('Can it print my shop’s logo?', 'Yes.'), ('Can I use it with another billing app?', 'Yes, if the app supports ESC/POS Bluetooth printers. Most do.')], [TP, BP, BM, POS])

page(GST, 'GST billing software', 'GST Billing Software for Small Shops in India | ThermoX', 'GST billing software for small shops and restaurants. HSN code, CGST, SGST and IGST on the bill, and a GST summary for your accountant. From ₹499.',
 'GST billing software for small shops', 'Write the tax rate once with the item. After that every bill has the right tax on it, and the month’s summary is ready.', [2],
 [text('What comes on the bill', ul('Your shop’s name, address and GSTIN', 'Bill number and date', 'Each item with its HSN code, quantity, rate and tax', 'CGST and SGST for a sale in your state, or IGST for a sale to another state', 'The total, and a UPI code to pay it'), 'It prints on a 2 inch or 3 inch roll. You can also send it on WhatsApp.'),
  text('What your accountant gets', 'A GST summary for the dates you choose, by tax rate and by HSN code. You can print it, or send it as PDF or Excel. TX360 does not file the return for you. Your accountant does that from this summary.'),
  text('My shop has no GST number', 'You can use it too. Leave the GSTIN empty and it prints a simple bill without tax. When you register later, add the number and go on.'),
  text('What it costs', table(['Plan', 'Price'], [['1 month', R(80)], [pr(81, '1 year'), R(81)], [pr(82, '2 years'), R(82)], [pr(83, 'Lifetime'), R(83)]], 1), 'Every plan has every feature, and GST is included in the price. You can start with 7 free days.', 'With a printer? See ' + A(BP, 'software and printer sets') + '.')],
 [('Are the tax rates filled in?', 'You choose the rate for each item. If you are not sure of the rate of an item, ask your accountant.'),
  ('Can I bill with the tax inside the price?', 'Yes. MRP prices with the tax inside are normal in a shop, and the bill shows the tax part.'),
  ('Does it work on a phone?', 'Yes. On a phone, a tablet or a computer.')], [BP, KS, RS, MED, SOFT, BM])

page(JH, 'Billing machine in Jharkhand', 'Billing Machine and POS Shop in Palamu, Jharkhand | ThermoX', 'Bill printers, billing software, barcode scanners and spare parts in Panki, Palamu. Visit the shop, or get delivery in Jharkhand and Bihar. 24x7 support.',
 'Billing machines in Jharkhand, from a shop you can visit', 'ThermoX is in Panki, Palamu. See the printers working, make a test bill, and take the one you like.', [2, 84],
 [text('Come and see', 'ThermoX Solutions<br/>Plot No 2772, Khata No 178, Old Block Road, Ambedkar Chowk<br/>Panki 822122, Palamu, Jharkhand', 'Open 10 am to 5 pm on working days. ' + A('https://www.google.com/maps/search/?api=1&amp;query=' + urllib.parse.quote('Old Block Road, Ambedkar Chowk, Panki, Palamu, Jharkhand 822122'), 'Open in Google Maps')),
  text('Delivery', ul('Within Panki: free for orders above ₹2,000.', 'You can also pick up your order from the shop. We tell you when it is ready.', 'Daltonganj, Garhwa, Latehar, Ranchi and the rest of Jharkhand, and Bihar: by courier, 3 to 7 working days.')),
  text('What we do for shops near us', ul('Help you choose, in Hindi or English', 'Set up the printer and the software with you', 'Repair billing machines, and sell the spare parts for them', 'Answer on WhatsApp and phone, 24x7')),
  text('What a set costs', SETS()), buy('Most shops start with these', [84, 2, 90, 6])],
 [('Do you repair old billing machines?', 'Yes. Send a photo or a short video on WhatsApp first, so we can tell you if it is worth repairing.'),
  ('Can I pay in cash?', 'At the shop, yes. For delivery you can choose cash on delivery at checkout, with a small charge.'),
  ('Can I see the software before I buy?', 'Yes. We show it to you at the shop, and you can also ' + A('https://tx360.thermoxsolutions.in/demo/', 'try the demo') + ' on your phone.')], [BM, WEP, BP, '/services', '/dealer'], ('Coming to the shop?', 'Send us a message first, so that we keep the machine ready for you.'))

page(KG, 'Kirana guide (Hinglish)', 'Kirana Dukaan Ke Liye Billing Machine Kaunsi Lein? | ThermoX', 'Kirana dukaan ke liye billing machine kaunsi lein: 58mm ya 80mm printer, scanner, software aur poora kharcha. Aasan bhasha mein, daam ke saath.',
 'Kirana dukaan ke liye billing machine kaunsi lein?', 'Seedha jawab: chhoti dukaan ke liye apna phone, 2 inch printer aur billing software kaafi hai. Bheed zyada ho to 3 inch printer aur scanner lein.', [84, 90],
 [text('Kitna kharcha aayega?', 'Ye daam GST ke saath hain. Software ek saal ka hai.', table(['Set', 'Kiske liye', 'Daam'], [
    ['Apna phone + ' + pr(84, '2 inch printer') + ' + TX360', 'Chhoti kirana dukaan', R(84, 81)], ['Upar wala set + ' + pr(90, 'barcode scanner') + ' (computer ke saath)', 'Jahan packet wala saaman zyada ho', R(84, 81, 90)], [pr(2, '3 inch printer') + ' + scanner + ' + pr(6, 'cash drawer') + ' + TX360', 'Badi dukaan, supermarket', R(2, 90, 6, 81)]], 2)),
  text('Billing machine se kya fayda hai?', ul('Bheed mein bill jaldi banta hai, aur jodne mein galti nahi hoti.', 'Kaunsa saaman khatam hone wala hai, pehle pata chal jata hai.', 'Udhaar ka khata phone mein rehta hai, register mein dhoondhna nahi padta.', 'Shaam ko cash aur UPI ka hisaab ek jagah mil jata hai.')),
  text('58 mm ya 80 mm printer?', table(['', '58 mm (2 inch)', '80 mm (3 inch)'], [['Daam', R(84), R(2) + ' se'], ['Bill', 'Chhota, 32 akshar ki line', 'Chauda, 48 akshar ki line'], ['Kagaz', 'Haath se faadein', 'Apne aap katta hai'], ['Kab lein', 'Din ke kuch darjan bill', 'Line lagti ho, ya bill lamba ho']])),
  text('Kya computer zaroori hai?', 'Nahi. Android phone aur Bluetooth printer se kaam ho jata hai. Scanner phone ke camera se bhi chalta hai. Computer tab lein jab ek counter par bahut graahak hon.'),
  text('GST bill banega?', 'Haan. GSTIN, HSN code, CGST aur SGST bill par aate hain. GST number nahi hai to bina GST ka saada bill banta hai.'),
  text('Lene se pehle ye poochh lein', ol('Item aur daam main khud badal sakta hu?', 'Software ka paisa har saal lagega ya ek baar?', 'Internet band ho to bill banega?', 'Kharab hone par kaun madad karega?')), buy('Kirana ke liye saaman', [84, 2, 90, 6, 35])],
 [('Sabse sasta tareeka kya hai?', 'Apna phone, portable printer (' + R(85) + ') aur TX360 ek mahine ke liye (' + R(80) + ').'),
  ('Kya Hindi mein chalta hai?', 'Haan. TX360 Hindi aur English dono mein hai.'),
  ('Cash on delivery milega?', 'Printer aur saaman par milta hai, thoda charge lagta hai jo checkout par dikhta hai. Software par COD nahi hai.'),
  ('Kharidne se pehle dekh sakte hain?', 'Haan. ' + A('https://tx360.thermoxsolutions.in/demo/', 'Demo yahan chala kar dekhein') + '.')], [KS, BM, TP, BS, BP], ('Phir bhi samajh nahi aaya?', 'WhatsApp par likhein: kya bechte hain aur din mein kitne bill bante hain. Hum sahi set bata denge.'), True)

HOST = 'https://www.thermoxsolutions.in'
def build(p):
    h1, lead, pics, body, qs, (e1, e2), hi = p['parts']
    ld = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': 1, 'name': 'Home', 'item': HOST + '/'}, {'@type': 'ListItem', 'position': 2, 'name': p['name'], 'item': HOST + p['url']}]}
    ask = wa('Hello ThermoX, I want to know about: ' + p['name'])
    x = sec('Opening', 'g-top', f'<div><h1>{h1}</h1><p class="lead">{lead}</p><p class="g-go mb-0"><a class="g-b w" href="{ask}" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i>WhatsApp 70703 72411</a><a class="g-b" href="/shop">{"Shop dekhein" if hi else "See the shop"}</a></p></div><div class="g-pic">' + ''.join(f'<img src="/web/image/product.template/{i}/image_1024" alt="{escape(NAME[i][0])}" width="420" height="420"/>' for i in pics) + '</div>')
    x += ''.join(body)
    x += sec('Questions', 'g-q', f'<div class="g-wrap"><h2>{"Aksar poochhe jaane wale sawaal" if hi else "Common questions"}</h2>' + ''.join(f'<details><summary>{a}</summary><p>{b}</p></details>' for a, b in qs) + '</div>')
    x += sec('Read next', 'g-soft', f'<h2>{"Aage padhein" if hi else "Read next"}</h2><ul class="g-more">' + ''.join(f'<li>{A(u, ALL[u])}</li>' for u in p['more']) + '</ul>')
    x += sec('Ask us', 'g-end', f'<h2>{e1}</h2><p>{e2}</p><p class="g-go mb-0"><a class="g-b w" href="{ask}" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i>WhatsApp 70703 72411</a><a class="g-b" href="tel:+919934408002">{"Call" if not hi else "Call karein"} 99344 08002</a></p>')
    return SETUP + f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script><div class="txg">{x}</div>'
out = []
for p in P:
    b = build(p); minidom.parseString(('<x xmlns:t="t">' + b.replace('&nbsp;', ' ') + '</x>').encode())
    out.append(dict(url=p['url'], title=p['title'], description=p['description'], name=p['name'], body=b))
json.dump(out, open('guide_pages.json', 'w'), ensure_ascii=False)
print(len(out), [(o['url'], len(o['body'])) for o in out])
