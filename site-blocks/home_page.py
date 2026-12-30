"""The five opening sections of the home page. Run python3 site-blocks/home_page.py;
it writes home_page.json {top: arch of the new sections}. home.css and home.js are
public attachments like pages.css and pages.js (see business_pages.py). The rest of
the page (demo, plans, enquiry form, spare parts, questions, address) is edited in Odoo."""
import json, os
from xml.dom import minidom
HERE = os.path.dirname(os.path.abspath(__file__))
P = [('Portable printer TX103', 'Carry it anywhere. Bluetooth and a battery.', '₹2,499|₹5,999|₹7,999', '/shop/portable-bluetooth-printer-2-inch-58mm-tx103-85', '/web/image/4686-264b1ce0/tx-portable-hero.webp'),
     ('2 inch printer TX102', 'For the counter of a small shop.', '₹2,999|₹6,499|₹8,499', '/shop/thermal-printer-2-inch-58mm-tx102-84', '/web/image/4655-a3df65ac/tx-printer-2-inch.webp'),
     ('3 inch printer TX101', 'Fast, and it cuts its own paper.', '₹6,999|₹10,499|₹12,499', '/shop/thermal-printer-3-inch-80mm-tx101-2', '/web/image/4656-f0c62083/tx-printer-3-inch.webp')]
WHO = [('Restaurants', 'Tables, KOT, bill', '/restaurant-billing-software', '4717-82845a88/txb-restaurant', '4739-95357737/txs-restaurant'),
       ('Kirana and retail', 'Barcode, stock, khata', '/kirana-shop-billing-software', '4716-2c4c856f/txb-shop', '4740-96375891/txs-shop'),
       ('Takeaway', 'Tokens and riders', '/takeaway-delivery-billing-software', '4718-5b39ebc1/txb-takeaway', '4741-80dc3116/txs-takeaway'),
       ('Parking', 'Slip in, charge out', '/parking-ticket-software', '4719-a460e02d/txb-parking', '4742-f22644e0/txs-parking'),
       ('Buses', 'Tickets on the way', '/bus-ticket-software', '4720-0e367ba1/txb-bus', '4743-2d785a75/txs-bus'),
       ('Hotels', 'Made to order', '/hotel-software', '4721-6d1a51d4/txb-hotel', '4744-ff2480cb/txs-hotel'),
       ('Schools', 'Made to order', '/school-erp-software', '4724-9795b8d4/txb-school-2', '4745-44e6db69/txs-school')]
def sec(name, cls, inner, anchor='', box=True):
    a = f' id="{anchor}" data-anchor="true"' if anchor else ''
    return f'<section class="s_text_block {cls} o_colored_level" data-snippet="s_text_block" data-name="{name}"{a}>' + (f'<div class="container">{inner}</div>' if box else inner) + '</section>'

print_ = sec('Print a bill', 'pb', '''<div class="in"><div class="say o_colored_level"><h1>See your shop’s name on a bill</h1><p class="lead">We sell bill printers and TX360, the billing software that runs them. Try the two together, right here.</p><div class="till o_not_editable" hidden="hidden"><label for="tx_shop">Your shop’s name</label><input id="tx_shop" type="text" maxlength="40" autocomplete="organization" placeholder="Type it here"/><div class="kinds" role="group" aria-label="Kind of business"></div><div class="goods4" role="group" aria-label="Tap to add to the bill"></div><div class="do"><button type="button" class="b1">Print</button><button type="button" class="wipe">Clear</button></div></div><p class="next"><a href="#enquiry" class="b1">Get a price</a><a href="#hardware" class="b2">See the printers</a></p></div><div class="set o_not_editable"><div class="feed" role="img" aria-label="Your bill, coming out of the printer"></div><img class="prn" src="{{printer}}" width="1000" height="912" alt="Portable bill printer TX103" loading="eager"/></div></div>''')
two = sec('Two ways in', 'two', '''<div class="half o_colored_level"><h2>I need a printer</h2><p>Bill printers, barcode scanners, cash drawers and paper rolls. Use them with the software you have, or with ours.</p><p class="go2"><a href="#hardware" class="b1">See printers</a><a href="#spares" class="b2">Spare parts</a></p><img src="/web/image/4657-89a49e24/tx-door-hardware.webp" alt="Cash drawer, bill printer and barcode scanner" loading="lazy"/></div><div class="half o_colored_level"><h2>I need software</h2><p>TX360 makes the bill, keeps the stock and the khata, and works on the phone you already have. Free for 7 days.</p><p class="go2"><a href="#demo" class="b1">Try it now</a><a href="#plans" class="b2">See plans</a></p><div class="scr"><img src="{{till}}" alt="TX360 billing screen on a phone" loading="lazy"/></div></div>''', 'need', False)
def one(p):
    n, x, c, u, i = p
    return f'<div class="rise2 o_colored_level" data-p="{c}"><a class="im" href="{u}"><img src="{i}" alt="{n}" loading="lazy"/></a><h3>{n}</h3><p>{x}</p><span class="cost3" aria-live="polite"><span>{c.split("|")[1]}</span></span><p class="inc">Printer and 2 years of TX360</p><a class="b1" href="{u}#attribute_values=2">Buy now</a></div>'
three = sec('Printers', 'pick3 hsec', f'''<h2 class="big">Pick a printer. Add the software if you want it.</h2><div class="sw o_not_editable" role="group" aria-label="What to buy" data-inc="The printer, ready to use with your own app|Printer and 2 years of TX360|Printer and TX360, with no renewal"><button type="button" data-at="0" aria-pressed="false">Printer only</button><button type="button" data-at="1" aria-pressed="true">With software, 2 years</button><button type="button" data-at="2" aria-pressed="false">With software, for life</button></div><div class="p3" id="set" data-anchor="true">{"".join(one(p) for p in P)}</div><p class="also"><span>GST is included.</span><a href="/shop/category/barcode-scanners-3">Barcode scanners</a><a href="/shop/category/cash-drawers-2">Cash drawers</a><a href="/shop/barcode-label-printer-2-inch-tx401-gs2208d-4">Label printer</a><a href="/shop/thermal-printer-2-inch-tx102-with-paper-rolls-89">Printer with paper rolls</a></p>''', 'hardware')
li = ''.join(f'<li><a href="{u}"{" class=" + chr(34) + "on" + chr(34) if k == 0 else ""}><img class="th" src="/web/image/{s}.webp" alt="" loading="lazy"/><span>{n}</span><small>{x}</small></a></li>' for k, (n, x, u, b, s) in enumerate(WHO))
ph = ''.join(f'<img src="/web/image/{b}.webp" alt="" loading="lazy"{" class=" + chr(34) + "on" + chr(34) if k == 0 else ""}/>' for k, (n, x, u, b, s) in enumerate(WHO))
who = sec('Who it is for', 'forwho hsec', f'<div class="g"><div class="o_colored_level"><h2 class="big">Who is TX360 for?</h2><ul>{li}</ul></div><div class="ph">{ph}</div></div>', 'business')
acct = sec('The day in one look', 'acct hsec', '''<div class="h"><h2 class="big">Shut the shop. The day’s account is on your phone.</h2><div class="o_colored_level"><p>What sold, who paid by UPI, who still owes you, and what will finish tomorrow.</p><p><a href="#demo"><strong>Open this screen in the demo</strong></a></p></div></div><div class="shots rise2"><img class="pcs" src="{{dash}}" alt="TX360 dashboard with sales, profit, khata and payments" loading="lazy"/><img class="phs" src="{{dashphone}}" alt="The same dashboard on a phone" loading="lazy"/></div>''')
top = print_ + two + three + who + acct
minidom.parseString('<x>' + top + '</x>')
json.dump({'top': top}, open(os.path.join(HERE, 'home_page.json'), 'w'), ensure_ascii=False)
print(len(top))
