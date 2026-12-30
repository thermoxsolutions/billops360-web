"""One page for each kind of business, and the dealer page.

Run python3 site-blocks/business_pages.py: it writes business_pages.json, a list of
{url, name, title, description, arch}. Each goes into Odoo as a website page.
In the arch, {{css}} and {{js}} stand for pages.css and pages.js, kept in Odoo as public
attachments: /web/content/ID/tx-pages.css?unique=(start of its checksum). After a change,
make a new attachment and point the pages to it; writing over the old one loses its file type.
Write the arch in both languages, en_US and en_IN. Visitors see en_IN. The
enquiry form is the one from the home page; site.js runs it on every page."""
import html, json, os, re, urllib.parse
from xml.dom import minidom
HERE = os.path.dirname(os.path.abspath(__file__))
DEMO = 'https://tx360.thermoxsolutions.in/demo/'
IMG = {k: '/web/image/' + v for k, v in {
    'shop': '4716-2c4c856f/txb-shop.webp', 'restaurant': '4717-82845a88/txb-restaurant.webp',
    'takeaway': '4718-5b39ebc1/txb-takeaway.webp', 'parking': '4719-a460e02d/txb-parking.webp',
    'bus': '4720-0e367ba1/txb-bus.webp', 'hotel': '4721-6d1a51d4/txb-hotel.webp',
    'school': '4724-9795b8d4/txb-school-2.webp', 'machines': '4657-89a49e24/tx-door-hardware.webp',
    'g-portable': '4686-264b1ce0/tx-portable-hero.webp', 'g-two': '4655-a3df65ac/tx-printer-2-inch.webp', 'g-three': '4656-f0c62083/tx-printer-3-inch.webp',
    'machines-soft': '4659-0493562b/tx-door-software.webp', 'g-spares': '4658-3ef44934/tx-door-spares.webp', 's-shop': '4660-02c5498e/tx-tab-shop.webp', 's-restaurant': '4661-2355fb8a/tx-tab-restaurant.webp',
    's-parking': '4662-fdde1d58/tx-tab-parking.webp', 's-reports': '4663-1322a3aa/tx-tab-reports.webp'}.items()}
PRINTERS = {
    'TX103': ('Portable printer TX103', '₹2,499', '₹5,999', '/shop/portable-bluetooth-printer-2-inch-58mm-tx103-85'),
    'TX102': ('2 inch printer TX102', '₹2,999', '₹6,499', '/shop/thermal-printer-2-inch-58mm-tx102-84'),
    'TX101': ('3 inch printer TX101', '₹6,999', '₹10,499', '/shop/thermal-printer-3-inch-80mm-tx101-2')}
NAMES = ['Shop and kirana', 'Restaurant and cafe', 'Takeaway and delivery', 'Parking', 'Bus ticketing', 'Hotel rooms', 'School ERP', 'Another business']

def wa(text): return 'https://wa.me/917070372411?text=' + urllib.parse.quote(text)
def esc(t): return t.replace('&', '&amp;')
def sec(snippet, name, cls, inner, anchor=''):
    a = f' id="{anchor}" data-anchor="true"' if anchor else ''
    return f'<section class="{snippet} {cls} o_colored_level" data-snippet="{snippet}" data-name="{name}"{a}><div class="container">{inner}</div></section>'

GO = f'<a class="bt one" href="{DEMO}" target="_blank">Try the demo</a><a class="bt two" href="#enquiry">Get a price</a>'
TICK = '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M5 15l6 6L23 8"/></svg>'

def part(name, cls, inner, anchor=''):
    a = f' id="{anchor}" data-anchor="true"' if anchor else ''
    return f'<section class="s_text_block {cls} o_colored_level" data-snippet="s_text_block" data-name="{name}"{a}><div class="container">{inner}</div></section>'

# 480 px copies of the photos, for the row of links at the end of a page
SMALL = {'restaurant': '4739-95357737', 'shop': '4740-96375891', 'takeaway': '4741-80dc3116', 'parking': '4742-f22644e0',
         'bus': '4743-2d785a75', 'hotel': '4744-ff2480cb', 'school': '4745-44e6db69'}
def small(k): return f'/web/image/{SMALL[k]}/txs-{k}.webp'

def top(scene, h1, lead, img, alt, go, note, extra=''):
    """The big opening: words on one side, the working scene on the other. The photo
    inside the scene shows until pages.js has built it."""
    return part('Opening', 'top', f'''<div class="duo"><div class="o_colored_level"><h1>{h1}</h1><p class="say">{lead}</p>''' + (f'<p class="go">{go}</p><p class="mb-0"><small>{note}</small></p></div>') + f'''<div class="scene o_not_editable" data-scene="{scene}"{extra}><img src="{IMG[img]}" alt="{alt}"/></div></div>''')

def top_b(scene, h1, lead, img, alt, go, note, extra=''):
    return part('Opening', 'top', f'''<div class="duo"><h1 class="mb-0">{h1}</h1><div class="side"><p class="say">{lead}</p><p class="go">{go}</p><p class="mb-0"><small>{note}</small></p></div><div class="scene o_not_editable" data-scene="{scene}"{extra}><img src="{IMG[img]}" alt="{alt}"/></div></div>''')

def how(title, items, img, alt):
    li = ''.join(f'<li class="rise"><h3>{h}</h3><p>{p}</p></li>' for h, p in items)
    pic = f'<img class="pic rise" src="{IMG[img]}" alt="{alt}" loading="lazy"/>' if img else ''
    return part('How it works', 'how', f'<div class="duo"><div class="o_colored_level"><h2>{title}</h2><ol class="way3">{li}</ol></div>{pic}</div>')

KDS = part('Captain, KOT, KDS', 'how kds', '''<h2>Captain order, KOT and kitchen screen</h2><ol class="line3">
<li class="rise a"><div class="see"><div class="ph"><img src="{{rest-captain}}" alt="Captain order screen: table T3, dishes added, Send KOT button" width="640" height="1138" loading="lazy"/></div></div><h3>Captain order</h3><p>The captain or waiter opens the table on a phone, taps the dishes and adds a note such as less spicy.</p></li>
<li class="rise b"><div class="see"><div class="slip"><b>KOT</b><p><span>Table T3</span><span>4 guests</span></p><ul><li><b>1</b>Butter naan</li><li><b>1</b>Masala chai</li><li><b>1</b>Paneer butter masala</li><li><b>1</b>Veg thali</li></ul><p><span>Captain</span><span>Ravi</span></p></div></div><h3>KOT</h3><p>It prints by itself. Kitchen, tandoor and bar can each have their own printer.</p></li>
<li class="rise c"><div class="see"><div class="tab"><img src="{{rest-kds}}" alt="Kitchen screen with orders by table, Start cooking and Mark ready buttons" width="1235" height="720" loading="lazy"/></div></div><h3>Kitchen screen (KDS)</h3><p>The cook sees every order and how long it has waited, then taps Start cooking and Mark ready.</p></li></ol>
<p class="then">When the guest is done, every order of that table is already on the bill. Split it if friends pay separately.</p>''')

def can(title, items, shot=None, alt=''):
    li = ''.join(f'<li class="rise">{TICK}{x}</li>' for x in items)
    if not shot:
        return part('What it does', 'can2 cols2', f'<h2>{title}</h2><ul class="can">{li}</ul>')
    return part('What it does', 'can2', f'<div class="duo"><div class="o_colored_level"><h2>{title}</h2><ul class="can">{li}</ul></div><div class="shotbox rise"><img class="shot" src="{IMG[shot]}" alt="{alt}" loading="lazy"/></div></div>')

ONE = {'parking': ('Parking software', '{{url-parking}}'), 'bus': ('Ticketing software', '{{url-ticket}}')}
POS = '/shop/android-handheld-pos-tx501-with-printer-91'
def price(model, why, soft=None):
    if model == 'TX501':
        li = lambda n, x, p, u, b, c='': f'<li{c}><div><strong>{n}</strong>{x}</div><span class="amt">{p}</span><a class="buy" href="{u}">{b}</a></li>'
        return part('Price', 'cost', f'<h2>What it costs</h2><p class="lead">{why}</p><ul>'
            + li('Handheld and software', 'Handheld POS TX501 with TX360', 'On a call', '#enquiry', 'Get a price', ' class="best"')
            + li('Software only', f'{soft[0]}, 1 year. 2 years ₹1,799, lifetime ₹2,499', '₹999', soft[1], 'Buy software')
            + li('With a phone you have', 'Portable printer TX103 with TX360 for 2 years', '₹5,999', PRINTERS['TX103'][3] + '#attribute_values=2', 'Buy the set')
            + f'</ul><p class="mt-3 mb-0"><small>GST included. <a href="{POS}">See the handheld POS TX501</a></small></p>', 'price')
    name, alone, both, url = PRINTERS[model]
    li = lambda n, x, p, u, b, c='': f'<li{c}><div><strong>{n}</strong>{x}</div><span class="amt">{p}</span><a class="buy" href="{u}">{b}</a></li>'
    return part('Price', 'cost', f'<h2>What it costs</h2><p class="lead">{why}</p><ul>'
        + li('Printer and software', f'{name} with TX360 for 2 years', both, url + '#attribute_values=2', 'Buy the set', ' class="best"')
        + li('Software only', 'TX360 for 1 year, every feature', '₹1,999', '/shop/tx360-billing-software-1-year-81', 'Buy software')
        + li('Printer only', name, alone, url, 'Buy printer')
        + '</ul><p class="mt-3 mb-0"><small>GST included. <a href="/#plans">See monthly and lifetime plans</a></small></p>', 'price')

def faq(items, title='Before you buy'):
    d = ''.join(f'<details{" open=" + chr(34) + "open" + chr(34) if i == 0 else ""}><summary>{q}</summary><p>{a}</p></details>' for i, (q, a) in enumerate(items))
    return part('Questions', 'ask', f'<div class="duo"><h2>{title}</h2><div>{d}</div></div>')

def form(title, lead, options, chosen, needs, chat, who='Your business'):
    opts = ''.join(f'<option value="{v}"{" selected=" + chr(34) + "selected" + chr(34) if v == chosen else ""}>{t}</option>' for v, t in options)
    radios = ''.join(f'<label class="tx-opt"><input type="radio" name="need" value="{v}"{" checked=" + chr(34) + "checked" + chr(34) if i == 0 else ""}/><span>{t}</span></label>' for i, (v, t) in enumerate(needs))
    return part('Enquiry', 'want', f'''<div class="duo"><div class="o_colored_level"><h2>{title}</h2><p class="lead">{lead}</p><p class="talk mb-0"><a href="{wa(chat)}" target="_blank" class="btn btn-outline-primary">WhatsApp us</a><a href="tel:+919934408002" class="btn btn-outline-primary">Call us</a></p><p class="picked" aria-live="polite"></p></div><form class="tx-enq o_not_editable" novalidate="novalidate"><label for="tx_mobile">Your mobile number</label><input id="tx_mobile" name="mobile" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="98765 43210" maxlength="16"/><label for="tx_biz">{who}</label><select id="tx_biz" name="biz">{opts}</select><fieldset><legend>What do you need?</legend>{radios}</fieldset><p class="tx-msg" role="alert"></p><button type="submit" class="btn btn-primary btn-lg w-100">Ask for a call</button><p class="mt-2 mb-0"><small>We use your number only to talk to you about this.</small></p></form></div>''', 'enquiry')

NEEDS = [('Printer and software', 'Both'), ('Printer only', 'Printer'), ('Software only', 'Software')]
PAGES = [('/restaurant-billing-software', 'Restaurant', 'restaurant'), ('/kirana-shop-billing-software', 'Shop and kirana', 'shop'), ('/takeaway-delivery-billing-software', 'Takeaway and delivery', 'takeaway'),
         ('/parking-ticket-software', 'Parking', 'parking'), ('/bus-ticket-software', 'Bus ticketing', 'bus'), ('/hotel-software', 'Hotel', 'hotel'), ('/school-erp-software', 'School', 'school')]
def others(url, title='Another kind of business?', only=None):
    links = ''.join(f'<a href="{u}"><span class="cut"><img src="{small(k)}" alt="" loading="lazy" width="480" height="320"/></span>{n}</a>' for u, n, k in PAGES if u != url and (not only or k in only))
    return part('Other pages', 'rest', f'<h2>{title}</h2><div class="more">{links}</div>')

TRY = 'Free for 7 days. Works on your phone, tablet or computer.'
OFFLINE = ('Does it work without internet?', 'Yes. You can keep billing when the internet drops. The bills are saved online when it comes back.')
START = ('How do I get the software?', 'After you pay, our team sets up your account and sends you the login. Nothing is shipped for software.')
SEND = ('When will the printer reach me?', 'We pack it in 1 to 2 working days. Delivery takes 3 to 7 working days anywhere in India.')

LAY = {'restaurant': 'a', 'takeaway': 'c', 'shop': 'b', 'parking': 'b', 'bus': 'a', 'hotel': 'c', 'school': 'b'}

def ready(url, name, title, desc, h1, lead, img, alt, st, dtitle, ditems, shot, salt, model, why, qs, biz):
    opening = (top_b if LAY[img] == 'b' else top)(img, h1, lead, img, alt, GO, TRY)
    a, b = KDS if img == 'restaurant' else how(*st, img, alt), can(dtitle, ditems, shot, salt)
    return dict(url=url, name=name, title=title, description=desc, look=f't-{img} lay-{LAY[img]}', body=opening + (b + a if LAY[img] == 'c' else a + b)
        + price(model, why, ONE.get(img)) + faq(qs) + form('Get a price on a call', 'Leave your number. We tell you which printer and plan fit your work, and what they cost.',
        [(n, n) for n in NAMES], biz, NEEDS, f'Hello ThermoX, please tell me the price. My business is: {biz}') + others(url))

def made(url, name, title, desc, h1, lead, img, alt, items, qs, biz):
    opening = (top_b if LAY[img] == 'b' else top)(img, h1, lead, img, alt, '<a class="bt one" href="#enquiry">Talk to us</a>', 'Made to order. What you see here is an example of what we can make.')
    return dict(url=url, name=name, title=title, description=desc, look=f't-{img} lay-{LAY[img]}', body=opening
        + can('What it can have', items) + how('How we make it', [('You tell us how you work', 'We call you and write down what you do on paper today.'), ('We give you a plan and a price', 'You see what will be made, how long it takes and what it costs.'), ('We make it and set it up', 'It runs on your phone and computer, and prints on a bill printer.')], img, alt)
        + faq(qs) + form('Tell us what you need', 'Leave your number. We call you, listen and give you a price. There is no charge for this.', [(n, n) for n in NAMES], biz,
        [('Software only', 'Software'), ('Printer and software', 'Both')], f'Hello ThermoX, I want software for: {biz}') + others(url))

GOODS = [['Portable printer', IMG['g-portable']], ['2 inch printer', IMG['g-two']], ['3 inch printer', IMG['g-three']],
         ['Barcode scanner', '/web/image/product.template/3/image_512'], ['Cash drawer', '/web/image/product.template/6/image_512'], ['TX360 software', IMG['machines-soft']],
         ['Paper rolls', '/web/image/product.template/34/image_512'], ['Label printer', '/web/image/product.template/4/image_512'], ['Printer and rolls set', '/web/image/product.template/89/image_512']]
SHARE = '''<div class="share"><div class="you rise"><h2>What you do</h2><ul><li>Show the demo to shops you already know</li><li>Take the order and place it with us</li><li>Stay the customer’s person for the next printer, rolls and renewals</li></ul></div><div class="us rise"><h2>What we do</h2><ul><li>Give you the dealer rate on a call</li><li>Send the goods across India</li><li>Set up the software with your customer</li><li>Help when there is a question</li></ul></div></div>'''

OUT = [
 ready('/restaurant-billing-software', 'Restaurant billing software', 'Restaurant Billing Software: KOT, KDS, Captain Order | ThermoX', 'Restaurant billing software with captain order, KOT, kitchen screen (KDS) and GST. For phone and computer. Free for 7 days. Set with 3 inch printer ₹10,499.',
  'Restaurant billing software', 'The captain takes the order on a phone. The KOT reaches the kitchen at once. The bill is ready when the guest is.', 'restaurant', 'Restaurant cashier making a bill on a touch screen',
  ('One order, from the table to the bill', [('Take the order', 'Open the table on a phone and tap the dishes.'), ('Send it to the kitchen', 'The KOT prints in the kitchen, or shows on a kitchen screen.'), ('Make the bill', 'All the orders of that table are already on it. Take cash, UPI or card.')]),
  'What you can do', ['See which tables are free, seated or waiting for a bill', 'Split the bill when friends pay separately', 'Give each waiter a PIN to sign in', 'Bill dine-in, takeaway and delivery in one place', 'Reprint a KOT when the kitchen loses it', 'See the day’s sales and GST in one report'],
  's-restaurant', 'TX360 tables and kitchen display on two phones', 'TX101', 'The 3 inch printer is fast and cuts its own paper, so it suits a busy counter.',
  [('Can the kitchen have its own printer?', 'Yes. Bills print at the counter and KOTs print in the kitchen.'), OFFLINE, START, SEND], 'Restaurant and cafe'),
 ready('/kirana-shop-billing-software', 'Kirana and shop billing software', 'Kirana Shop Billing Software and Bill Printer | ThermoX', 'Billing software for kirana, grocery, medical and retail shops. Barcode, stock, khata and GST bills. Free for 7 days. Set with bill printer ₹6,499.',
  'Billing software for kirana and retail shops', 'Scan, bill and print. Your stock and khata stay right without a register.', 'shop', 'Kirana shop owner scanning an item at the counter',
  ('A sale takes three taps', [('Add the items', 'Scan the barcode with a scanner or your phone, or pick from the list.'), ('Take the money', 'Cash, UPI, card or khata. The UPI code shows the exact amount.'), ('Give the bill', 'Print it, or send it on WhatsApp.')]),
  'What you can do', ['Stock goes down with every sale', 'Get a warning when an item is running low', 'Keep batch number and expiry date', 'Keep khata for customers who pay later', 'Take back an item and fix the stock', 'See sales, profit and GST reports'],
  's-shop', 'TX360 billing and payment on two phones', 'TX102', 'The 2 inch printer is small, prints without ink and suits most shop counters.',
  [('Do I need a computer?', 'No. A phone and a Bluetooth printer are enough.'), ('Do I need a barcode scanner?', 'No. Your phone camera can scan. A scanner is quicker when you have many customers.'), OFFLINE, SEND], 'Shop and kirana'),
 ready('/takeaway-delivery-billing-software', 'Takeaway and delivery billing software', 'Takeaway and Home Delivery Billing Software | ThermoX', 'Software for takeaway counters, cloud kitchens and home delivery. Token numbers, riders, delivery charges and KOT. Free for 7 days.',
  'Takeaway and delivery billing software', 'Every order has a number and a rider, so nothing is missed when it gets busy.', 'takeaway', 'Takeaway counter handing over an order',
  ('From the call to the door', [('Take the order', 'Write the name, number and address with the order.'), ('Cook and pack', 'The kitchen gets a KOT with the token number.'), ('Send it out', 'Choose the rider and see which orders are still on the way.')]),
  'What you can do', ['Give a token number to each order', 'Choose the rider for each delivery', 'Add a delivery charge to the bill', 'Cancel an order and keep the reason', 'See the list of deliveries for any day', 'Take cash, UPI or card'],
  's-restaurant', 'TX360 orders and kitchen display on two phones', 'TX101', 'The 3 inch printer is fast and cuts its own paper, so it suits a busy counter.',
  [('Can I also bill tables with it?', 'Yes. Dine-in, takeaway and delivery are in the same app.'), OFFLINE, START, SEND], 'Takeaway and delivery'),
 ready('/parking-ticket-software', 'Parking ticket software', 'Parking Ticket Machine and Software in India | ThermoX', 'Parking software on a handheld POS that prints the slip itself. Hourly charge, monthly passes and collection report. Software from ₹999 a year.',
  'Parking tickets from one handheld machine', 'Type the number, and the slip comes out of the same machine. The charge is worked out for you at the exit.', 'parking', 'Parking attendant giving a slip to a driver',
  ('At the gate', [('Vehicle comes in', 'Type the number, choose car or bike, and print the slip.'), ('Vehicle is parked', 'You always see how many are inside and since when.'), ('Vehicle goes out', 'Find the vehicle, take the amount shown and let it go.')]),
  'What you can do', ['Set hourly rates for each kind of vehicle', 'See every vehicle that is inside now', 'Sell monthly passes', 'See which slots are free', 'Hand over the gate at the end of a shift', 'See the day’s collection'],
  's-parking', 'TX360 list of parked vehicles and dashboard on two phones', 'TX501', 'The handheld has the screen, the scanner and the printer in one, so the attendant carries only one thing.',
  [('Do I need a barrier or a big machine?', 'No. One handheld POS is enough to start. A phone with the portable printer also works.'), ('Can two people work at two gates?', 'Yes. Each person signs in on their own phone and both see the same vehicles.'), OFFLINE, SEND], 'Parking'),
 ready('/bus-ticket-software', 'Bus ticket software', 'Bus Ticket Machine and Software in India | ThermoX', 'Bus ticket software on a handheld POS that prints the ticket itself. Routes, stops, fares, seats and collection. From ₹999 a year.',
  'Bus tickets from one handheld machine', 'The conductor picks the stops, and the ticket comes out of the same machine. You see the collection of each trip.', 'bus', 'Bus conductor printing a ticket for a passenger',
  ('A ticket in the bus', [('Set the route once', 'Your own stops and the fare between them.'), ('Give the ticket', 'Choose where the passenger gets on and off, pick a seat and print.'), ('Close the trip', 'The tickets and the money of that trip are added up.')]),
  'What you can do', ['Keep your buses, routes, stops and fares', 'See which seats are taken', 'See the passenger list of a trip', 'Cancel a ticket', 'See the collection of each trip', 'Take cash or UPI'],
  's-reports', 'TX360 dashboard and sales report on two phones', 'TX501', 'The handheld has the screen and the printer in one, and runs on its own battery.',
  [('Does it work where there is no network?', 'Call us about your route. We will tell you what works without a network and what does not.'), ('Can I use it for more than one bus?', 'Yes. Add all your buses and give each conductor a sign-in.'), START, SEND], 'Bus ticketing'),
 made('/hotel-software', 'Hotel software', 'Hotel Software Made for Your Hotel or Lodge | ThermoX', 'Hotel software made to order for small hotels, lodges and guest houses. Room booking, check-in, check-out and one bill. Talk to us for a price.',
  'Hotel software, made for the way you work', 'For small hotels, lodges and guest houses that keep bookings in a register today.', 'hotel', 'Hotel reception with a guest checking in',
  ['Room booking', 'Check-in and check-out', 'Which rooms are free today', 'Guest details', 'One bill for the whole stay', 'GST bill and daily report'],
  [('Is it ready now?', 'No. We make it for you after we know what you need. That is why we talk first.'), ('My hotel has a restaurant. What about that?', 'Our <a href="/restaurant-billing-software">restaurant billing software</a> is ready. You can start with it today.')], 'Hotel rooms'),
 made('/school-erp-software', 'School ERP software', 'School ERP Software Made for Your School | ThermoX', 'School software made to order. Admissions, fees with printed receipts, attendance and reports. Talk to us for a price.',
  'School software, made for the way you work', 'For schools and coaching centres that keep fees and attendance in registers today.', 'school', 'School office staff at a computer',
  ['Admissions and student records', 'Fees and dues', 'Printed fee receipts', 'Attendance', 'Classes and sections', 'Daily collection report'],
  [('Is it ready now?', 'No. We make it for you after we know what you need. That is why we talk first.'), ('Can receipts print on a small printer?', 'Yes. They can print on a 2 inch or 3 inch bill printer, or on A4 paper.')], 'School ERP'),
 dict(url='/dealer', name='Become a dealer', title='Become a Dealer: Bill Printers and Billing Software | ThermoX', description='Sell ThermoX bill printers, barcode scanners, cash drawers and TX360 billing software from your shop. Ask for dealer rates.',
  look='t-dealer lay-a', body=top('dealer', 'Sell bill printers and software from your shop', 'For computer shops, CCTV and POS dealers, and anyone who already serves shops and restaurants. Choose what you want to sell and we call you with the dealer rate.', 'machines', 'Cash drawer, bill printer and barcode scanner', '<a class="bt one" href="#enquiry">Ask for dealer rates</a>', 'Your choice goes with your enquiry.', ' data-goods="' + html.escape(json.dumps(GOODS), quote=True) + '"')
  + others('', 'Who you can sell to', ('restaurant', 'shop', 'takeaway', 'parking', 'bus'))
  + part('Who does what', 'who', SHARE)
  + how('How to start', [('Leave your number', 'Tell us what kind of shop you have.'), ('We call you with the rates', 'You hear the dealer price, how payment works and how we send goods.'), ('Sell your first one', 'We set up the software with your customer on a call.')], None, '')
  + faq([('What do I show my customer?', f'Open the <a href="{DEMO}" target="_blank">live demo</a> on your phone. Make a sample bill with your customer and show how it prints.'), ('Do I need to know software?', 'No. We do the setup with your customer on a call.')], 'Common questions')
  + form('Ask for dealer rates', 'Leave your number and we will call you.', [('Dealer - Computer shop', 'Computer shop'), ('Dealer - CCTV or POS', 'CCTV or POS dealer'), ('Dealer - Stationery or mobile shop', 'Stationery or mobile shop'), ('Dealer - Other', 'Something else')], None,
    [('Printers and software', 'Both'), ('Printers', 'Printers'), ('Software', 'Software')], 'Hello ThermoX, I want to become a dealer. My shop is: ', 'Your shop'))]

# The catalogue of each page, public attachments in Odoo. Made by catalogue/gen.py.
CAT = {'restaurant': '4938/ThermoX-TX360-Software-for-Restaurants-Catalogue.pdf?unique=8c4a7757', 'takeaway': '4938/ThermoX-TX360-Software-for-Restaurants-Catalogue.pdf?unique=8c4a7757', 'shop': '4937/ThermoX-TX360-Software-for-Retail-Shops-Catalogue.pdf?unique=202880ca',
       'parking': '4941/ThermoX-TX360-Software-for-Parking-Catalogue.pdf?unique=88fe443c', 'bus': '4931/ThermoX-TX360-Software-for-Bus-Tickets-Catalogue.pdf?unique=1672f264', 'hotel': '4916/ThermoX-Software-Made-for-You-Catalogue.pdf?unique=09f420e7',
       'school': '4916/ThermoX-Software-Made-for-You-Catalogue.pdf?unique=09f420e7', 'dealer': '4915/ThermoX-Complete-Catalogue.pdf?unique=95b17032'}
REAL = json.load(open(os.path.join(HERE, 'real.json')))   # written by real_scenes.py
for p in OUT:
    key = 'website.' + p['url'].strip('/').replace('-', '_')
    p['key'] = key
    p['arch'] = f'<t t-name="{key}"><t t-call="website.layout"><link rel="stylesheet" href="{{{{css}}}}"/><div id="wrap" class="oe_structure oe_empty txp {p.pop("look")}">{esc(p.pop("body")).replace("&amp;quot;", "&quot;").replace("&amp;#x27;", "&#39;")}</div><script src="{{{{real}}}}" defer="defer"></script><script src="{{{{js}}}}" defer="defer"></script></t></t>'
    kind = re.search(r'data-scene="(\w+)"', p['arch']).group(1)
    p['arch'] = p['arch'].replace('</small></p>', '</small></p><p class="cat"><a class="tx-wa" href="' + esc(wa('Hello ThermoX, I want to know about: ' + p['name'])) + '" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i><span>70703 72411</span></a><a class="pdf" href="/web/content/' + CAT[kind] + '" target="_blank" rel="noopener">Download the catalogue (PDF)</a></p>', 1)
    p['arch'] = re.sub(r'data-scene="(\w+)"', lambda m: m.group(0) + ' data-real="' + html.escape(json.dumps(REAL[m.group(1)], separators=(',', ':')), quote=True) + '"', p['arch'])
    minidom.parseString(p['arch'].encode())
    assert len(p['title']) < 66 and len(p['description']) < 170, (p['url'], len(p['title']), len(p['description']))
json.dump(OUT, open(os.path.join(HERE, 'business_pages.json'), 'w'), ensure_ascii=False)
print(len(OUT), os.path.getsize(os.path.join(HERE, 'business_pages.json')))
