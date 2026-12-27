"""The pages of thermoxsolutions.in, in Odoo's own building blocks.

Every section here is one the Odoo website editor knows, so the whole page can
be changed by clicking on it. {{img:name}} is swapped for the picture's address
in Odoo's media library when a page is put up. Run: python3 site-blocks/build.py
"""
import json, os, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__))
wa = lambda text: 'https://wa.me/917070372411?text=' + urllib.parse.quote(text)
DEMO = 'https://thermoxsolutions.github.io/billops360-web/demo/'
APP = 'https://thermoxsolutions.github.io/billops360-web/'
PLAN = {'m': '/shop/tx360-billing-software-1-month-80', 'y': '/shop/tx360-billing-software-1-year-81',
        '2y': '/shop/tx360-billing-software-2-years-82', 'life': '/shop/tx360-billing-software-lifetime-83'}

def section(snippet, name, cls, inner, extra=''):
    return f'<section class="{snippet} {cls} o_colored_level" data-snippet="{snippet}" data-name="{name}"{extra}>\n{inner}\n</section>\n'

def anchor(name):
    return f' id="{name}" data-anchor="true"'

def button(text, href, cls='btn-primary', new=False):
    return f'<a href="{href}" class="btn {cls}"' + (' target="_blank"' if new else '') + f'>{text}</a>'

hero = lambda title, lead, small, buttons: section('s_text_image', 'Text - Image', 'pt48 pb48 o_cc o_cc1', f'''  <div class="container">
    <div class="row align-items-center">
      <div class="col-lg-6 pt16 pb16 o_colored_level">
        <h1><span class="display-4-fs"><strong>{title}</strong></span></h1>
        <p class="lead">{lead}</p>
        <p>{buttons}</p>
        <p>{small}</p>
      </div>
      <div class="col-lg-6 pt16 pb16 o_colored_level">
        <img src="{{{{img:hero.webp}}}}" class="img img-fluid mx-auto" alt="3 inch thermal printer with a printed bill, beside TX360 on a phone" loading="eager"/>
      </div>
    </div>
  </div>''')

def demo():
    frame = f'<div class="d-none d-lg-block"><iframe src="{DEMO}?embed=1" title="TX360 demo shop" loading="lazy" style="display:block;width:100%;height:800px;border:0"></iframe></div>'
    head = section('s_title', 'Title', 'pt64 pb24 o_cc o_cc5', f'''  <div class="container s_allow_columns">
    <h2 style="text-align:center"><strong>Make a bill now</strong></h2>
    <p class="lead" style="text-align:center">This is the real TX360 with a demo shop in it. Tap a few items, take payment, and watch the bill print.</p>
    <p style="text-align:center">{button('Open the demo full screen', DEMO, 'btn-primary', True)}</p>
  </div>''', anchor('demo'))
    embed = section('s_embed_code', 'Embed Code', 'text-center pt0 pb48 o_cc o_cc5', f'''  <template class="s_embed_code_saved">{frame}</template>
  <div class="s_embed_code_embedded container o_not_editable">{frame}</div>''')
    return head + embed

def printer(img, alt, name, price, who, facts, buy, ask):
    rows = ''.join(f'<li>{f}</li>' for f in facts)
    return f'''      <div class="col-lg-6 pt24 pb24 o_colored_level">
        <img src="{{{{img:{img}}}}}" class="img img-fluid mx-auto d-block" style="width:75%" alt="{alt}" loading="lazy"/>
        <h3><strong>{name}</strong></h3>
        <p class="h4-fs"><strong>{price}</strong></p>
        <p>{who}</p>
        <ul>{rows}</ul>
        <p>{button('Buy now', buy)} {button('Ask on WhatsApp', ask, 'btn-outline-primary', True)}</p>
      </div>'''

printers = section('s_three_columns', 'Columns', 'pt64 pb24 o_cc o_cc1', f'''  <div class="container">
    <h2><strong>Choose your printer</strong></h2>
    <p class="lead">Both print without ink. The only thing you buy again is the paper roll.</p>
    <div class="row d-flex align-items-stretch">
{printer('printer-2-inch.webp', '2 inch 58 mm thermal printer', '2 inch printer', '₹2,999', 'For kirana shops, chai stalls, medical stores and any small counter.',
         ['58 mm paper', 'Small enough to sit beside the cash box', 'GST bills, kitchen slips and parking slips'],
         '/shop/thermal-printer-2-inch-58mm-84', wa('Hello ThermoX, I want the 2 inch printer (₹2,999). Please tell me more.'))}
{printer('printer-3-inch.webp', '3 inch 80 mm thermal printer TX101', '3 inch printer TX101', '₹8,999', 'For restaurants, supermarkets and counters with a queue.',
         ['80 mm paper, 300 mm a second', 'Cuts the paper by itself', 'USB and LAN, and a port that opens the cash drawer'],
         '/shop/thermal-printer-2', wa('Hello ThermoX, I want the 3 inch printer (₹8,999). Please tell me more.'))}
    </div>
  </div>''', anchor('printers'))

def line(name, note, price, href):
    return f'''        <div class="row align-items-center border-bottom">
          <div class="col-8 pt8 pb8"><a href="{href}"><strong>{name}</strong></a><br/>{note}</div>
          <div class="col-4 pt8 pb8" style="text-align:right"><strong>{price}</strong></div>
        </div>'''

around = section('s_text_block', 'Text', 'pt24 pb64 o_cc o_cc1', f'''  <div class="container">
    <div class="row">
      <div class="col-lg-4 pt16 pb16 o_colored_level"><h3><strong>The rest of the counter</strong></h3><p>Prices include GST.</p><p>{button('See the whole shop', '/shop', 'btn-outline-primary')}</p></div>
      <div class="col-lg-8 pt16 pb16 o_colored_level">
{line('Barcode scanner, 2D, USB', 'Reads codes on packets and on phone screens', '₹2,000', '/shop/laser-barcode-scanner-usb-wired-barcode-reader-optical-laser-high-speed-for-pos-system-supermarket-hc-300-2d-7')}
{line('Cash drawer', 'Steel, with a lock. Opens when the bill prints', '₹3,500', '/shop/cash-drawer-cd-tx-basic-5')}
{line('Barcode label printer', '2 inch stickers for your own price labels', '₹8,500', '/shop/barcode-label-printer-gs2208d-4')}
{line('2 inch paper rolls, pack of 10', 'For the 2 inch printer', '₹599', '/shop/2-inch-paper-roll-10nos-35')}
{line('3 inch paper rolls', 'For the 3 inch printer', '₹650', '/shop/3-inch-paper-roll-34')}
      </div>
    </div>
  </div>''')

TABS = [('Shop', 'tab-shop.webp', 'TX360 billing counter and payment on a phone', 'Bill a customer in a few taps',
         ['Tap an item or scan its barcode', 'Cash, UPI, card, or on khata', 'Stock goes down with every bill, and tells you when it is low', 'Send the bill on WhatsApp if there is no paper']),
        ('Restaurant', 'tab-restaurant.webp', 'TX360 restaurant tables and kitchen screen', 'Orders go from the table to the kitchen',
         ['Waiters take orders on their own phones', 'KOT prints in the kitchen, or shows on a screen', 'Two parties at one table, each with their own bill', 'Takeaway tokens, and home delivery with a rider']),
        ('Parking', 'tab-parking.webp', 'TX360 parking screen on a phone', 'A slip on the way in, the charge on the way out',
         ['Type the number, print the slip', 'Charges by the hour and by the kind of vehicle', 'See every vehicle inside, and for how long', 'Monthly passes, and a handover sheet between shifts']),
        ('Reports', 'tab-reports.webp', 'TX360 dashboard and sales report on a phone', 'See the day from wherever you are',
         ['Today’s sale and what is still open', 'Sales by day, hour, item and staff', 'GST summary for your accountant', 'Print it, or send it as PDF or Excel'])]

def tabs():
    nav, panes = '', ''
    for i, (name, img, alt, head, points) in enumerate(TABS, 1):
        on = i == 1
        nav += f'''<li class="nav-item" role="presentation"><a class="nav-link{' active' if on else ''}" id="nav_tabs_link_36{i}" data-bs-toggle="tab" href="#nav_tabs_content_36{i}" role="tab" aria-controls="nav_tabs_content_36{i}" aria-selected="{'true' if on else 'false'}">{name}</a></li>'''
        panes += f'''<div class="tab-pane fade{' show active' if on else ''}" id="nav_tabs_content_36{i}" role="tabpanel" aria-labelledby="nav_tabs_link_36{i}"><div class="oe_structure oe_empty">
          <section class="s_text_image pt16 pb16 o_colored_level" data-snippet="s_image_text" data-name="Image - Text"><div class="container"><div class="row align-items-center">
            <div class="col-lg-7 pt16 pb16 o_colored_level"><img src="{{{{img:{img}}}}}" class="img img-fluid mx-auto d-block" alt="{alt}" loading="lazy"/></div>
            <div class="col-lg-5 pt16 pb16 o_colored_level"><h3><strong>{head}</strong></h3><ul>{''.join(f'<li><p>{p}</p></li>' for p in points)}</ul></div>
          </div></div></section></div></div>'''
    return section('s_title', 'Title', 'pt64 pb0 o_cc o_cc2', '''  <div class="container s_allow_columns">
    <h2><strong>What TX360 does in your shop</strong></h2>
    <p class="lead">One app. Switch on the parts your business uses.</p>
  </div>''', anchor('software')) + section('s_tabs', 'Tabs', 'pt16 pb64 o_cc o_cc2', f'''  <div class="container">
    <div class="s_tabs_main">
      <div class="s_tabs_nav mb-3" data-name="Tab Header"><ul class="nav nav-underline flex-nowrap overflow-y-hidden overflow-x-auto" role="tablist">{nav}</ul></div>
      <div class="s_tabs_content tab-content">{panes}</div>
    </div>
  </div>''', ' data-vcss="002" data-vxml="002"')

def plan(name, note, price, href, ask, best=False):
    return f'''        <div class="row align-items-center border-top">
          <div class="col-6 col-lg-5 pt16 pb16"><span class="h4-fs"><strong>{name}</strong></span><br/>{note}</div>
          <div class="col-6 col-lg-3 pt16 pb16" style="text-align:right"><span class="h3-fs"><strong>{price}</strong></span></div>
          <div class="col-12 col-lg-4 pb16 pt16" style="text-align:right">{button('Buy now', href, 'btn-primary' if best else 'btn-outline-primary')}</div>
        </div>'''

plans = section('s_text_block', 'Text', 'pt64 pb64 o_cc o_cc4', f'''  <div class="container">
    <div class="row">
      <div class="col-lg-8 offset-lg-2 o_colored_level">
        <img src="{{{{img:edge-top.png}}}}" class="img w-100 d-block" alt="" loading="lazy"/>
        <div class="o_cc o_cc1 px-3 px-lg-5 pt32 pb32">
          <h2 style="text-align:center"><strong>TX360 plans</strong></h2>
          <p style="text-align:center">Every plan has every feature. GST is included.</p>
{plan('1 month', 'Try it out first', '₹499', PLAN['m'], '')}
{plan('1 year', '₹167 a month', '₹1,999', PLAN['y'], '')}
{plan('2 years', '₹146 a month', '₹3,499', PLAN['2y'], '')}
{plan('Lifetime', 'Pay once, no renewal. Most popular', '₹4,999', PLAN['life'], '', True)}
          <p class="border-top pt16" style="text-align:center">Not sure which one? <a href="{wa('Hello ThermoX, please help me choose a TX360 plan.')}" target="_blank">Ask us on WhatsApp</a></p>
        </div>
        <img src="{{{{img:edge-bottom.png}}}}" class="img w-100 d-block" alt="" loading="lazy"/>
      </div>
    </div>
  </div>''', anchor('plans'))

PARTS = [(8, 'Keyboard for BP 2100', '/shop/keyboard-assy-bp2100-wep-solutions-ltd-8'), (12, '2 inch print head', '/shop/thermal-mechanism-2-inches-12'),
         (10, 'Display for BP 2000', '/shop/lcd-assy-bp-2000-10'), (14, 'Keyboard for BP 85T+', '/shop/keyboard-assy-bp85t-14'),
         (17, 'Battery 7.4 V', '/shop/rechargeable-li-ion-battery-7-4v-2200mah-17'), (13, 'Adaptor for BP series', '/shop/new-thermal-adaptor-for-bp-series-13')]
SPARES = '\n'.join(f'''          <div class="col-6 col-lg-4 pt8 pb8 o_colored_level" style="text-align:center"><a href="{u}"><img src="/web/image/product.template/{i}/image_512" class="img img-fluid mx-auto d-block" style="height:150px;object-fit:contain" alt="{n}" loading="lazy"/></a><p><a href="{u}">{n}</a></p></div>''' for i, n, u in PARTS)

spares = section('s_text_image', 'Text - Image', 'pt64 pb48 o_cc o_cc1', f'''  <div class="container">
    <div class="row align-items-center">
      <div class="col-lg-5 pt16 pb16 o_colored_level">
        <h2><strong>Spare parts for billing machines</strong></h2>
        <p class="lead">Keypads, displays, print heads, batteries, adaptors and paper covers for WeP BP 2100, BP 85T+, BP 2000, BP 20 and BP 50T.</p>
        <p>Not sure of the part? Send a photo of the machine and the broken piece.</p>
        <p>{button('Find a part', '/shop/category/wep-spare-parts-6')} {button('Send a photo', wa('Hello ThermoX, I need a spare part. I am sending a photo.'), 'btn-outline-primary', True)}</p>
      </div>
      <div class="col-lg-7 pt16 pb16 o_colored_level">
        <div class="row">
{SPARES}
        </div>
      </div>
    </div>
  </div>''', anchor('spares'))

FAQ = [('Does it work without internet?', 'Yes. You can go on billing when the connection drops, and the bills go up by themselves when it comes back. You need internet the first time you open it.'),
       ('Which printer should I buy?', 'The 2 inch is enough for a small counter with short bills. Take the 3 inch if you print many bills an hour or need a printer in the kitchen. It cuts the paper by itself and can open a cash drawer.'),
       ('Can I use a printer I already have?', 'Most 2 inch and 3 inch thermal printers work, over Bluetooth with an Android phone or USB with a computer. Send us a photo of its label on WhatsApp and we will tell you.'),
       ('Do I need a computer?', 'No. TX360 runs on a phone, a tablet or a computer. Your staff can use their own phones, each with their own PIN.'),
       ('Will the bill have GST on it?', 'Yes. Enter your GSTIN and the bill shows CGST and SGST, or IGST, with HSN codes. There is a GST summary for your accountant. A shop without GST can use it too.'),
       ('When will my order reach me?', 'We pack an order in 1 to 2 working days. Standard delivery takes 4 to 7 working days anywhere in India. Within Panki, orders above ₹2,000 are delivered free.'),
       ('Can I return it?', 'Tell us within 7 days of delivery. The item should be unused and in its box. Software usually cannot be returned, so try the demo first.')]

def faq():
    items = ''
    for i, (q, a) in enumerate(FAQ, 1):
        on = i == 1
        items += f'''<div class="accordion-item position-relative z-1" data-name="Accordion Item"><button type="button" class="accordion-header accordion-button{'' if on else ' collapsed'} justify-content-between gap-2 bg-transparent h6-fs fw-bold text-decoration-none text-reset transition-none" data-bs-toggle="collapse" aria-expanded="{'true' if on else 'false'}" id="accordion-button360_{i}" data-bs-target="#myCollapseTab360_{i}" aria-controls="myCollapseTab360_{i}"><span class="flex-grow-1">{q}</span></button><div class="accordion-collapse collapse{' show' if on else ''}" data-bs-parent="#myCollapse360" role="region" id="myCollapseTab360_{i}" aria-labelledby="accordion-button360_{i}"><div class="accordion-body"><p>{a}</p></div></div></div>'''
    return section('s_faq_collapse', 'FAQ', 'pt48 pb64 o_cc o_cc2', f'''  <div class="container"><div class="row align-items-start s_nb_column_fixed">
    <div class="col-lg-4 pt16 o_colored_level"><h2><strong>Before you buy</strong></h2><p class="lead">Something else? Ask us on WhatsApp.</p><p>{button('WhatsApp 70703 72411', wa('Hello ThermoX, I have a question.'), 'btn-outline-primary', True)}</p></div>
    <div class="col-lg-7 offset-lg-1 s_col_no_bgcolor" data-name="Accordion Box"><div data-name="Accordion" class="s_accordion"><div id="myCollapse360" class="accordion-flush accordion">{items}</div></div></div>
  </div></div>''', ' data-vcss="001"')

bye = section('s_text_block', 'Text', 'pt64 pb64 o_cc o_cc5', f'''  <div class="container">
    <div class="row align-items-center">
      <div class="col-lg-6 pt16 pb16 o_colored_level">
        <h2><span class="display-4-fs"><strong>Thank you. Visit again.</strong></span></h2>
        <p class="lead">Or come and see the printers. We are on Old Block Road, Ambedkar Chowk, Panki, Palamu. Open 10 am to 5 pm on working days.</p>
      </div>
      <div class="col-lg-5 offset-lg-1 pt16 pb16 o_colored_level">
        <p>{button('WhatsApp 70703 72411', wa('Hello ThermoX, I want to know about your printers and TX360.'), 'btn-primary btn-lg w-100', True)}</p>
        <p>{button('Call 99344 08002', 'tel:+919934408002', 'btn-outline-primary btn-lg w-100')}</p>
        <p>{button('Send a message', '/contactus', 'btn-outline-primary btn-lg w-100')}</p>
      </div>
    </div>
  </div>''')

home = (hero('The printer and the billing app, ready to work together',
             'Thermal printers from ₹2,999. TX360 billing software from ₹499 a month. For shops, restaurants and parking.',
             'We send across India in 4 to 7 working days. Returns within 7 days.',
             button('Try the demo', '#demo', 'btn-primary btn-lg') + ' ' + button('See the printers', '#printers', 'btn-outline-primary btn-lg'))
        + demo() + printers + around + tabs() + plans + spares + faq() + bye)

software = (hero('TX360, billing software for shops and restaurants',
                 'It bills, prints, keeps stock and khata, runs restaurant tables and parking, and shows you the day on your phone. In Hindi and English.',
                 f'Already use it? <a href="{APP}">Open TX360</a> or <a href="{APP}app.html">get the phone app</a>.',
                 button('Try the demo', '#demo', 'btn-primary btn-lg') + ' ' + button('See the plans', '#plans', 'btn-outline-primary btn-lg'))
            + demo() + tabs() + plans + faq() + bye)

def service(head, body):
    return f'''      <div class="col-lg-6 pt16 pb16 o_colored_level"><h3><strong>{head}</strong></h3><p>{body}</p></div>'''

services = section('s_title', 'Title', 'pt64 pb24 o_cc o_cc1', '''  <div class="container s_allow_columns">
    <h1><span class="display-4-fs"><strong>Help with your billing counter</strong></span></h1>
    <p class="lead">We sell the printer, the software and the spare parts, so one call is enough when something stops working.</p>
  </div>''') + section('s_three_columns', 'Columns', 'pt16 pb48 o_cc o_cc1', '''  <div class="container">
    <div class="row">
''' + '\n'.join([service('Choosing the right machine', 'Tell us what you sell and how many bills you make in a day. We will say which printer, scanner and cash drawer you need, and which you do not.'),
                 service('Setting it up', 'We help you connect the printer to your phone or computer and put your items, prices and GST details into TX360.'),
                 service('Repair and spare parts', 'Genuine WeP spare parts: print heads, keypads, displays, batteries, adaptors and paper covers. Send a photo on WhatsApp if you do not know the part’s name.'),
                 service('Support after you buy', 'Call or WhatsApp us when the printer will not print or a bill looks wrong. For a fault in the machine itself, the maker’s warranty applies.'),
                 service('Delivery across India', 'Orders are packed in 1 to 2 working days and reach you in 4 to 7. You get a tracking number. Within Panki, orders above ₹2,000 are delivered free.'),
                 service('Returns', 'If it is not right for you, tell us within 7 days of delivery. The item should be unused and in its box. <a href="/shipping">Read the full policy</a>.')]) + f'''
    </div>
    <p>{button('Ask on WhatsApp', wa('Hello ThermoX, I need help with my billing counter.'), 'btn-primary btn-lg', True)} {button('Find a spare part', '/shop/category/wep-spare-parts-6', 'btn-outline-primary btn-lg')}</p>
  </div>''') + bye

if __name__ == '__main__':
    for name, html in [('home', home), ('software', software), ('services', services)]:
        with open(os.path.join(HERE, name + '.html'), 'w') as f: f.write(html)
        import xml.dom.minidom as m
        m.parseString('<r>' + html.replace('{{', '').replace('}}', '') + '</r>')
        print(name, len(html))
