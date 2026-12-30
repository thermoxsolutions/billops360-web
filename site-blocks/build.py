"""The pages of thermoxsolutions.in, in Odoo's own building blocks.

Every section here is one the Odoo website editor knows, so the whole page can
be changed by clicking on it. {{img:name}} is swapped for the picture's address
in Odoo's media library when a page is put up. Run: python3 site-blocks/build.py

On 29 Dec 2026 the owner took the prices off the three slides at the top of the
home page; they now carry Shop now and Send an enquiry. The live page is ahead
of home.html here, so read it back from Odoo before putting this one up.

On 30 Dec 2026 the home page was made shorter. home_sections.py builds the five
new sections (slide with printer and software, what do you need, what is your
business, printer and software set, enquiry form) into sections.json. The business
photos are txb-*.webp and the slide picture is tx-hero-set.webp. The look (site.css)
and the script (site.js: enquiry form, WhatsApp button, small button movement) sit in
Odoo under Website, Settings, Custom code, head, below the older lines. Enquiries go
to the TX360 worker and show in Admin, Demo leads. The page as it was before is kept
in Odoo as the view "Home backup 30 Dec 2026 (photo grid, long page)".

The same day business_pages.py added a page for each kind of business and /dealer.
Each business on the home page links to its own page. Cash on delivery is hidden at
checkout when the cart holds a software plan: Odoo view "Software: no cash on
delivery" (website_sale.tx_no_cod_software). Delivery is 3 to 7 working days on every page.
Those pages have their own look (pages.css) and a working scene each (pages.js).
site.css also holds the movement between pages, and prefetch.json tells the browser
to fetch a page when the pointer rests on its link. Both sit in the same custom head code.

Later on 30 Dec the top of the home page was made again: home_page.py builds it, with
home.css and home.js. The visitor types a shop name and a photo of the TX103 prints
the bill. The name goes along with the enquiry. home_sections.py is the version before;
that page is kept in Odoo as "Home backup 30 Dec 2026 (before print your own bill)".
The bill is drawn at 384 dots and laid on a curved sheet, row by row, in home.js. The
foot of every page is footer.xml (Odoo view 2106; the old one is "Footer backup 30 Dec 2026").
"""
import json, os, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__))
wa = lambda text: 'https://wa.me/917070372411?text=' + urllib.parse.quote(text)
DEMO = 'https://tx360.thermoxsolutions.in/demo/'
APP = 'https://tx360.thermoxsolutions.in/'
PLAN = {'m': '/shop/tx360-billing-software-1-month-80', 'y': '/shop/tx360-billing-software-1-year-81',
        '2y': '/shop/tx360-billing-software-2-years-82', 'life': '/shop/tx360-billing-software-lifetime-83'}

def section(snippet, name, cls, inner, extra=''):
    return f'<section class="{snippet} {cls} o_colored_level" data-snippet="{snippet}" data-name="{name}"{extra}>\n{inner}\n</section>\n'

def anchor(name):
    return f' id="{name}" data-anchor="true"'

def button(text, href, cls='btn-primary', new=False, gap=' mb-2'):
    # The margin keeps two buttons apart when a phone stacks them.
    return f'<a href="{href}" class="btn {cls}{gap}"' + (' target="_blank"' if new else '') + f'>{text}</a>'

# These gaps are the ones the owner set in the Odoo editor on 27 Dec. Keep them.
GAPS = {'hero': 'pt24 pb16', 'doors': 'pt16 pb24', 'printers': 'pt16 pb0', 'around': 'pt0 pb24', 'demo': 'pt16 pb24',
        'embed': 'pt0 pb24', 'jobs': 'pt0 pb32', 'does': 'pt16 pb8', 'tabs': 'pt0 pb24', 'plans': 'pt32 pb16',
        'spares': 'pt16 pb8', 'parts': 'pt0 pb32', 'latest': 'pt32 pb24', 'photos': 'pt32 pb32', 'why': 'pt40 pb40',
        'brands': 'pt16 pb16', 'faq': 'pt16 pb16', 'bye': 'pt24 pb16', 'map': 'pt56 pb24'}

RULE = '<div class="s_hr pt32 pb24" data-snippet="s_hr" data-name="Separator"><hr class="w-100 mx-auto"/></div>'
NAME = 'Thermo<font style="color: rgb(255, 0, 0);">X</font> Solutions'

hero = lambda title, lead, small, buttons: section('s_text_image', 'Text - Image', GAPS['hero'] + ' o_cc o_cc1', f'''  <div class="container">
    <div class="row align-items-center">
      <div class="col-lg-7 pt16 pb16 o_colored_level">
        <p class="h4-fs"><strong>{NAME}</strong></p>
        <h1><span class="display-4-fs"><strong>{title}</strong></span></h1>
        <p class="lead">{lead}</p>
        <p class="d-grid d-sm-block">{buttons}</p>
        <p>{small}</p>
      </div>
      <div class="col-lg-5 pt16 pb16 o_colored_level">
        <img src="{{{{img:hero.webp}}}}" class="img img-fluid mx-auto d-block" alt="3 inch thermal printer with a printed bill, beside TX360 on a phone" loading="eager"/>
      </div>
    </div>
  </div>''')

BOX = 'style="border-width: 1px !important; border-style: solid !important; border-color: rgb(226, 220, 210) !important; border-radius: 12px !important; overflow: hidden"'

def door(img, alt, name, text, label, href):
    return f'''      <div data-name="Card" class="col-lg-4">
        <div class="s_card card h-100 o_cc o_cc1 my-0" data-vxml="001" data-snippet="s_card" data-name="Card" {BOX}>
          <div class="row g-0 align-items-center">
            <div class="col-5 col-lg-12"><a href="{href}"><img src="{{{{img:{img}}}}}" class="img img-fluid d-block w-100" alt="{alt}" loading="lazy"/></a></div>
            <div class="col-7 col-lg-12">
              <div class="card-body p-3 p-lg-4">
                <h3 class="card-title h4-fs"><a href="{href}" class="text-reset text-decoration-none"><strong>{name}</strong></a></h3>
                <p class="card-text mb-0">{text}</p>
                <p class="mb-0 mt-3 d-none d-lg-block o_snippet_mobile_invisible">{button(label, href, gap='')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>'''

doors = section('s_three_columns', 'Columns', GAPS['doors'] + ' o_cc o_cc2', f'''  <div class="container">
    <h2 class="mb-3"><strong>Everything your billing counter needs</strong></h2>
    <div class="row g-2 g-lg-4 d-flex align-items-stretch">
{door('door-hardware.webp', 'Cash drawer, thermal printer and barcode scanner', 'Printers and machines', 'Thermal printers, scanners, cash drawers and paper rolls.', 'See the hardware', '#hardware')}
{door('door-software.webp', 'TX360 tables, billing and dashboard on three phones', 'Billing software', 'Bills on a phone or computer, for shops and restaurants.', 'Try the software', '#demo')}
{door('door-spares.webp', 'Keypads, print head, display, adaptor and battery', 'Spare parts', 'Keypads, displays, print heads and more for WeP machines.', 'Find a part', '#spares')}
    </div>
  </div>''', ' data-vxml="001" data-vcss="001"')

def demo():
    frame = f'<div class="d-none d-lg-block"><iframe src="{DEMO}?embed=1" title="TX360 demo shop" loading="lazy" style="display:block;width:100%;height:800px;border:0"></iframe></div>'
    head = section('s_title', 'Title', GAPS['demo'] + ' o_cc o_cc5', f'''  <div class="container s_allow_columns">
    <h2 style="text-align:center"><strong>Billing software you can try right here</strong></h2>
    <p class="lead" style="text-align:center">This is the real TX360 with a demo shop in it. Tap a few items, take payment, and watch the bill print.</p>
    <p style="text-align:center">{button('Open the demo full screen', DEMO, 'btn-primary', True)}</p>
    <p class="d-lg-none mb-0" style="text-align:center"><a href="{DEMO}" target="_blank"><img src="{{{{img:tab-shop.webp}}}}" class="img img-fluid mx-auto d-block" style="width:85%" alt="TX360 billing counter and payment on a phone" loading="lazy"/></a></p>
  </div>''', anchor('demo'))
    embed = section('s_embed_code', 'Embed Code', 'text-center d-none d-lg-block o_snippet_mobile_invisible ' + GAPS['embed'] + ' o_cc o_cc5', f'''  <template class="s_embed_code_saved">{frame}</template>
  <div class="s_embed_code_embedded container o_not_editable">{frame}</div>''')
    return head + embed

# The portable printer is one product in the shop with three choices. The
# ids after the # open its page with that choice already made.
PORTABLE = '/shop/portable-bluetooth-printer-2-inch-58mm-85'

def ways(page, alone, two, life):
    """Every printer is sold the same three ways: alone, or with TX360 at
    3,500 more for two years and 5,500 more for life."""
    return [('Printer only', 'Use it with the billing app you have', alone, page + '#attribute_values=1'),
            ('With TX360 for 2 years', 'Printer and billing software', two, page + '#attribute_values=2'),
            ('With TX360 for life', 'Pay once, no renewal', life, page + '#attribute_values=3')]

def prices(rows):
    """What it costs, one line for each way to buy it. The first is the printer."""
    return '\n'.join(f"""            <div class="row mx-0 align-items-center border-top">
              <div class="col-5 col-sm-6 px-0 pt8 pb8"><p class="mb-0"><strong>{n}</strong><small class="d-none d-sm-block">{t}</small></p></div>
              <div class="col-3 col-sm-3 px-0 pt8 pb8" style="text-align:right"><p class="h5-fs mb-0"><strong>{r}</strong></p></div>
              <div class="col-4 col-sm-3 px-0 pt8 pb8" style="text-align:right">{button('Buy now', href, 'btn-primary' if k == 0 else 'btn-outline-primary', gap='')}</div>
            </div>""" for k, (n, t, r, href) in enumerate(rows))

def slide(first, img, alt, title, lead, href, rows):
    h = 'h1' if first else 'h2'
    return f"""      <div class="carousel-item{' active' if first else ''} o_cc o_cc1 pt24 pb48" data-name="Slide">
        <div class="container oe_unremovable"><div class="row align-items-center">
          <div class="carousel-content col-lg-7 pt16 pb16 o_colored_level">
            <p class="h4-fs"><strong>{NAME}</strong></p>
            <{h}><span class="display-4-fs"><strong>{title}</strong></span></{h}>
            <p class="lead">{lead}</p>
{prices(rows)}
            <p class="border-top pt16 mb-0"><small>GST included. We send across India in 3 to 7 working days.</small></p>
          </div>
          <div class="col-lg-5 pt8 pb8 px-5 px-lg-3 order-first order-lg-0 o_colored_level">
            <a href="{href}"><img src="{{{{img:{img}}}}}" class="img img-fluid mx-auto d-block" style="width:100%;aspect-ratio:1.1/1;object-fit:contain" alt="{alt}" loading="eager"/></a>
          </div>
        </div></div>
      </div>"""

TWO, THREE = '/shop/thermal-printer-2-inch-58mm-84', '/shop/thermal-printer-2'
SLIDES = [slide(True, 'portable-hero.webp', 'ThermoX portable Bluetooth printer printing a bill with a UPI code',
                'Print bills from your phone, anywhere', 'Portable 2 inch printer TX103. Bluetooth and USB, 58 mm paper, no ink.', PORTABLE,
                ways(PORTABLE, '₹2,499', '₹5,999', '₹7,999')),
          slide(False, 'printer-2-inch.webp', '2 inch 58 mm counter printer', 'A small printer for a small counter',
                '2 inch counter printer TX102. 58 mm paper, no ink, sits beside the cash box.', TWO,
                ways(TWO, '₹2,999', '₹6,499', '₹8,499')),
          slide(False, 'printer-3-inch.webp', '3 inch 80 mm printer TX101', 'Fast bills for a busy counter',
                '3 inch printer TX101. 300 mm a second, cuts its own paper.', THREE,
                ways(THREE, '₹6,999', '₹10,499', '₹12,499'))]

# Odoo's own slideshow. The arrows stand in the margin, clear of the buttons,
# and leave a phone alone, where a finger does the same.
ARROW = lambda way, label: (f'    <button class="carousel-control-{way} o_not_editable d-none d-lg-flex" style="width:44px" contenteditable="false" data-bs-target="#txHero" data-bs-slide="{way}" aria-label="{label}" title="{label}">'
                            f'<span class="carousel-control-{way}-icon" aria-hidden="true"/><span class="visually-hidden">{label}</span></button>\n')
spotlight = ('<section class="s_carousel_wrapper p-0" data-snippet="s_carousel" data-name="Carousel" data-vxml="001" data-vcss="001">\n'
             '  <div id="txHero" class="s_carousel s_carousel_default carousel carousel-dark slide" data-bs-ride="carousel" data-bs-interval="5000">\n'
             '    <div class="carousel-inner">\n' + '\n'.join(SLIDES) + '\n    </div>\n'
             + ARROW('prev', 'Previous') + ARROW('next', 'Next')
             + '    <div class="carousel-indicators o_not_editable">'
             + ''.join(f'<button type="button" data-bs-target="#txHero" data-bs-slide-to="{i}"{" class=" + chr(34) + "active" + chr(34) if i == 0 else ""} aria-label="Printer {i + 1}"/>' for i in range(3))
             + '</div>\n  </div>\n</section>\n')

def printer(img, alt, name, price, who, facts, buy, ask, cols='col-lg-4'):
    rows = ''.join(f'<li>{f}</li>' for f in facts)
    return f'''      <div data-name="Card" class="{cols}">
        <div class="s_card card h-100 o_cc o_cc1 my-0" data-vxml="001" data-snippet="s_card" data-name="Card" {BOX}>
          <div class="card-body p-3 p-lg-4">
            <a href="{buy}"><img src="{{{{img:{img}}}}}" class="img img-fluid mx-auto d-block" style="width:100%;max-width:300px;aspect-ratio:1/.86;object-fit:contain" alt="{alt}" loading="lazy"/></a>
            <h3 class="mt-3"><strong>{name}</strong></h3>
            <p class="h4-fs mb-2 text-o-color-1"><strong>{price}</strong></p>
            <p class="mb-2">{who}</p>
            <ul>{rows}</ul>
            <p class="mb-0">{button('Buy now', buy, gap='')} {button('Ask on WhatsApp', ask, 'btn-outline-primary', True, gap='')}</p>
          </div>
        </div>
      </div>'''

printers = section('s_three_columns', 'Columns', GAPS['printers'] + ' o_cc o_cc1', f'''  <div class="container">
    <h2><strong>Printers and machines</strong></h2>
    <p class="lead">All of them print without ink. The only thing you buy again is the paper roll.</p>
    <div class="row g-2 g-lg-4 d-flex align-items-stretch">
{printer('portable-hero.webp', 'Portable 2 inch Bluetooth printer with a printed bill', 'Portable Bluetooth printer TX103', '₹2,499', 'For delivery, stalls, parking, field work and any counter.',
         ['Bluetooth and USB', '58 mm paper, 100 mm a second', 'Battery gauge on top, adapter in the box'],
         PORTABLE, wa('Hello ThermoX, I want the portable Bluetooth printer (₹2,499). Please tell me more.'))}
{printer('printer-2-inch.webp', '2 inch 58 mm thermal printer', '2 inch printer TX102', '₹2,999', 'For kirana shops, chai stalls, medical stores and any small counter.',
         ['Bluetooth, 58 mm paper', 'Small enough to sit beside the cash box', 'GST bills, kitchen slips and parking slips'],
         '/shop/thermal-printer-2-inch-58mm-84', wa('Hello ThermoX, I want the 2 inch printer (₹2,999). Please tell me more.'))}
{printer('printer-3-inch.webp', '3 inch 80 mm thermal printer TX101', '3 inch printer TX101', '₹6,999', 'For restaurants, supermarkets and counters with a queue.',
         ['80 mm paper, 300 mm a second', 'Cuts the paper by itself', 'Bluetooth, USB and LAN, and a port that opens the cash drawer'],
         '/shop/thermal-printer-2', wa('Hello ThermoX, I want the 3 inch printer (₹6,999). Please tell me more.'))}
    </div>
  </div>''', anchor('hardware'))

def goods(image, name, note, price, href, label='Buy now'):
    """One thing for sale, in its own box: photo, name, price, button."""
    return f'''      <div data-name="Card" class="col-6 col-md-4 col-lg-3">
        <div class="s_card card h-100 o_cc o_cc1 my-0" data-vxml="001" data-snippet="s_card" data-name="Card" {BOX}>
          <div class="card-body d-flex flex-column p-2 p-lg-3" style="text-align:center">
            <a href="{href}"><img src="/web/image/product.template/{image}/image_512" class="img img-fluid mx-auto d-block p-1 p-lg-2" style="width:100%;aspect-ratio:4/3;object-fit:contain" alt="{name}" loading="lazy"/></a>
            <p class="mb-1 mt-2 flex-grow-1"><a href="{href}" class="text-reset text-decoration-none"><strong>{name}</strong></a>{'<br/><small>' + note + '</small>' if note else ''}</p>
            <p class="h5-fs mb-2 text-o-color-1"><strong>{price}</strong></p>
            <p class="mb-0">{button(label, href, 'btn-outline-primary btn-sm py-2 w-100', gap='')}</p>
          </div>
        </div>
      </div>'''

around = section('s_three_columns', 'Columns', GAPS['around'] + ' o_cc o_cc1', f'''  <div class="container">
    <div class="row g-2 g-lg-4 mt-0 d-flex align-items-stretch">
{goods(3, 'Barcode scanners', 'Barcodes and QR codes', 'from ₹2,000', '/shop/category/scanner-3', 'See scanners')}
{goods(6, 'Cash drawers', 'Steel, with a lock and a coin tray', 'from ₹3,500', '/shop/category/cash-drawer-2', 'See drawers')}
{goods(4, 'Barcode label printer', '2 inch price stickers', '₹8,500', '/shop/barcode-label-printer-gs2208d-4')}
{goods(35, 'Paper rolls', '2 inch and 3 inch', 'from ₹599', '/shop?search=paper%20roll', 'See rolls')}
    </div>
    {RULE}
    <div class="row align-items-center">
      <div class="col-lg-8 o_colored_level"><p class="mb-0"><strong>Want a billing machine that works on its own?</strong><br/>We supply WeP billing machines too. They store your items, print GST bills and give a report at the end of the day.</p></div>
      <div class="col-lg-4 pt16 pb0 text-lg-end o_colored_level"><p class="mb-0">{button('Ask for today’s price', wa('Hello ThermoX, please send me the models and prices of WeP billing machines.'), 'btn-outline-primary', True)}</p></div>
    </div>
  </div>''', ' data-vxml="001" data-vcss="001"')

JOBS = [('fa-shopping-basket', 'Retail and kirana', 'Barcode billing, stock and GST bills'),
        ('fa-cutlery', 'Dine-in', 'Tables, KOT to the kitchen, split bills'),
        ('fa-shopping-bag', 'Takeaway', 'Token numbers for counter orders'),
        ('fa-motorcycle', 'Home delivery', 'Address, rider and delivery charge'),
        ('fa-pencil-square-o', 'Order taking', 'Waiters order on their own phones'),
        ('fa-bus', 'Bus ticketing', 'Seats, routes and printed tickets'),
        ('fa-car', 'Parking', 'Entry slip, hourly charge, exit gate'),
        ('fa-whatsapp', 'Bills on WhatsApp', 'Send the bill straight to the customer')]

# (a phone can show a hairline between two black blocks; one pixel of overlap hides it)
jobs = section('s_three_columns', 'Columns', GAPS['jobs'] + ' o_cc o_cc5', '''  <div class="container">
    <h3 style="text-align:center"><strong>One app runs your whole counter</strong></h3>
    <div class="row">
''' + '\n'.join(f'''      <div class="col-6 col-lg-3 pt24 pb0 o_colored_level" style="text-align:center">
        <p class="mb-2"><i class="fa {icon} fa-2x text-o-color-1" role="img"/></p>
        <p class="mb-0"><strong>{name}</strong><br/>{note}</p>
      </div>''' for icon, name, note in JOBS) + '''
    </div>
  </div>''', ' data-vxml="001" data-vcss="001" style="margin-top:-1px"')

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
        on = name == 'Restaurant'
        nav += f'''<li class="nav-item" role="presentation"><a class="nav-link{' active' if on else ''}" id="nav_tabs_link_36{i}" data-bs-toggle="tab" href="#nav_tabs_content_36{i}" role="tab" aria-controls="nav_tabs_content_36{i}" aria-selected="{'true' if on else 'false'}">{name}</a></li>'''
        panes += f'''<div class="tab-pane fade{' show active' if on else ''}" id="nav_tabs_content_36{i}" role="tabpanel" aria-labelledby="nav_tabs_link_36{i}"><div class="oe_structure oe_empty">
          <section class="s_text_image pt32 pb0 o_colored_level" data-snippet="s_image_text" data-name="Image - Text"><div class="container"><div class="row align-items-center">
            <div class="col-lg-7 o_colored_level"><img src="{{{{img:{img}}}}}" class="img img-fluid mx-auto d-block" style="width:75%" alt="{alt}" loading="lazy"/></div>
            <div class="col-lg-5 pt16 pb0 o_colored_level"><h3><strong>{head}</strong></h3><ul>{''.join(f'<li>{p}</li>' for p in points)}</ul></div>
          </div></div></section></div></div>'''
    return section('s_title', 'Title', GAPS['does'] + ' o_cc o_cc2', '''  <div class="container s_allow_columns">
    <h2><strong>What TX360 does in your shop</strong></h2>
    <p class="lead">One app. Switch on the parts your business uses.</p>
  </div>''', anchor('software')) + section('s_tabs', 'Tabs', GAPS['tabs'] + ' o_cc o_cc2', f'''  <div class="container">
    <div class="s_tabs_main">
      <div class="s_tabs_nav mb-3" data-name="Tab Header"><ul class="nav nav-underline flex-nowrap overflow-y-hidden overflow-x-auto" role="tablist">{nav}</ul></div>
      <div class="s_tabs_content tab-content">{panes}</div>
    </div>
  </div>''', ' data-vcss="002" data-vxml="002"')

def plan(name, note, price, href, ask, best=False):
    return f'''        <div class="row mx-0 align-items-center border-top">
          <div class="col-6 col-lg-5 pt16 pb16"><span class="h4-fs"><strong>{name}</strong></span><br/>{note}</div>
          <div class="col-6 col-lg-3 pt16 pb16" style="text-align:right"><span class="h3-fs"><strong>{price}</strong></span></div>
          <div class="col-12 col-lg-4 pb16 pt-lg-3 d-grid d-lg-block text-lg-end">{button('Buy now', href, 'btn-primary' if best else 'btn-outline-primary', gap='')}</div>
        </div>'''

plans = section('s_text_block', 'Text', GAPS['plans'] + ' o_cc o_cc4', f'''  <div class="container">
    <div class="row">
      <div class="col-lg-8 offset-lg-2 o_colored_level">
        <img src="{{{{img:edge-top.png}}}}" class="img w-100 d-block" alt="" loading="lazy"/>
        <div class="o_cc o_cc1 px-2 px-lg-5 pt32 pb32">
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

PARTS = [(8, 'Keyboard, BP 2100', '₹3,199', '/shop/keyboard-assy-bp2100-wep-solutions-ltd-8'),
         (14, 'Keyboard, BP 85T+', '₹1,349', '/shop/keyboard-assy-bp85t-14'),
         (11, 'White key panel, BP 20 and BP 50T', '₹2,900', '/shop/white-key-panel-of-bp-20-bp-50t-11'),
         (10, 'Display, BP 2000', '₹2,599', '/shop/lcd-assy-bp-2000-10'),
         (18, '2 line display, BP 85T+', '₹1,549', '/shop/2-line-lcd-display-assy-bp85t-18'),
         (12, '2 inch print head', '₹1,099', '/shop/thermal-mechanism-2-inches-12'),
         (9, '3 inch print head', '₹2,149', '/shop/thermal-mechanism-3-inches-9'),
         (17, 'Battery, 7.4 V 2200 mAh', '₹949', '/shop/rechargeable-li-ion-battery-7-4v-2200mah-17'),
         (13, 'Adaptor, BP series', '₹1,349', '/shop/new-thermal-adaptor-for-bp-series-13'),
         (15, 'Power supply, BP 2000', '₹1,449', '/shop/power-supply-bp-2000-15'),
         (16, 'Top case, BP 2100', '₹1,799', '/shop/bp-2100-top-case-plastic-part-assy-16'),
         (23, '3 inch paper cover', '₹229', '/shop/jh000050-paper-cover-assy-3-inch-thermal-23')]
MACHINES = [('BP 2100', 'BP%202100'), ('BP 85T+', 'BP%2085T'), ('BP 2000', 'BP%202000'), ('BP 20 and BP 50T', 'BP%2050T'), ('Emerge', 'Emerge')]
SPARES = '\n'.join(goods(i, n, '', p, u) for i, n, p, u in PARTS)

spares = section('s_text_block', 'Text', GAPS['spares'] + ' o_cc o_cc2', f'''  <div class="container">
    <div class="row align-items-end">
      <div class="col-lg-7 o_colored_level">
        <h2><strong>Spare parts for WeP billing machines</strong></h2>
        <p class="lead mb-0">Pick your machine to see only its parts.</p>
      </div>
      <div class="col-lg-5 pt16 pb0 text-lg-end o_colored_level d-none d-lg-block o_snippet_mobile_invisible"><p class="mb-0">{button('See all spare parts', '/shop/category/wep-spare-parts-6')}</p></div>
    </div>
    <p class="mb-0 pt16">{' '.join(button(n, '/shop?search=' + q, 'btn-outline-primary') for n, q in MACHINES)}</p>
  </div>''', anchor('spares')) + section('s_three_columns', 'Columns', GAPS['parts'] + ' o_cc o_cc2', f'''  <div class="container">
    <div class="row g-2 g-lg-4 d-flex align-items-stretch">
{SPARES}
    </div>
    <p class="d-grid d-lg-none mb-0 mt-3">{button('See all spare parts', '/shop/category/wep-spare-parts-6', gap='')}</p>
    {RULE}
    <div class="row align-items-center">
      <div class="col-lg-8 o_colored_level"><p class="mb-0"><strong>Not sure which part it is?</strong><br/>Send a photo of the machine and the broken piece. We will tell you the part and the price.</p></div>
      <div class="col-lg-4 pt16 pb0 text-lg-end o_colored_level"><p class="mb-0">{button('Send a photo on WhatsApp', wa('Hello ThermoX, I need a spare part. I am sending a photo.'), 'btn-outline-primary', True)}</p></div>
    </div>
  </div>''', ' data-vxml="001" data-vcss="001"')

# Odoo fills this one from the shop itself, so a new product shows up on its own.
latest = f'''<section data-snippet="s_dynamic_snippet_products" class="s_dynamic_snippet_products s_dynamic s_dynamic_empty o_colored_level {GAPS['latest']} o_cc o_cc1 s_product_product_borderless_1 o_dynamic_snippet_empty" data-custom-template-data="{{}}" data-name="Products" data-product-category-id="all" data-show-variants="true" data-number-of-records="8" data-filter-id="1" data-template-key="website_sale.dynamic_filter_template_product_product_borderless_1" data-carousel-interval="5000" data-number-of-elements="4" data-number-of-elements-small-devices="2">
  <div class="container"><div class="row s_nb_column_fixed">
    <section class="s_dynamic_snippet_title oe_unremovable oe_unmovable d-flex flex-column flex-md-row mb-lg-0 pb-3 pb-md-0 o_colored_level justify-content-between">
      <div><h2><strong>New in the shop</strong></h2></div>
      <div><a title="See All" class="s_dynamic_snippet_main_page_url" href="/shop">See the whole shop</a></div>
    </section>
    <section class="s_dynamic_snippet_content oe_unremovable oe_unmovable o_not_editable col o_colored_level pt16">
      <div class="css_non_editable_mode_hidden"><div class="missing_option_warning alert alert-info fade show d-none d-print-none rounded-0 o_default_snippet_text">Your Dynamic Snippet will be displayed here... This message is displayed because you did not provide both a filter and a template to use.<br/></div></div>
      <div class="dynamic_snippet_template"/>
    </section>
  </div></div>
</section>
'''

PHOTOS = [('/web/image/4606-19b65916/Built_For_Your_Growth_version_1.webp', 'A shop owner at her counter with a thermal printer. Built for your growth.'),
          ('/web/image/4613-8a6b10a4/The_Final_Mark_of_Quality_version_1.webp', 'A 3 inch thermal printer on a dark counter. The final mark of quality.'),
          ('/web/image/3599-fa4070ff/Reliability_You_Can_Count_On_version_1.webp', 'A billing machine on a desk. Reliability you can count on.')]
photos = section('s_three_columns', 'Columns', GAPS['photos'] + ' o_cc o_cc1', '''  <div class="container">
    <div class="row g-2 g-lg-4 flex-nowrap flex-lg-wrap overflow-auto">
''' + '\n'.join(f'''      <div class="col-10 col-lg-4 o_colored_level"><img src="{u}" class="img img-fluid rounded d-block w-100" alt="{a}" loading="lazy"/></div>''' for u, a in PHOTOS) + '''
    </div>
  </div>''', ' data-vxml="001" data-vcss="001"')

why = f'''<section class="s_color_blocks_2 o_colored_level" data-snippet="s_color_blocks_2" data-name="Big Boxes">
  <div class="container-fluid"><div class="row">
    <div class="col-lg-6 o_cc o_cc3 text-center o_colored_level {GAPS['why']} px-4 px-lg-5">
      <p><i class="fa fa-shield fa-4x" role="img"/></p>
      <h2><strong>Why ThermoX?</strong></h2>
      <p>The printer, the software and the spare parts come from one shop. When something stops working, you make one call.</p>
      <p>Orders are packed in 1 to 2 working days and sent anywhere in India. If it is not right, you can return it within 7 days.</p>
      <p class="mb-0">{button('What we help with', '/services')}</p>
    </div>
    <div class="col-lg-6 o_cc o_cc5 text-center o_colored_level {GAPS['why']} px-4 px-lg-5">
      <p><i class="fa fa-cube fa-4x" role="img"/></p>
      <h2><strong>{NAME}</strong></h2>
      <p>We are in Panki, Palamu, Jharkhand. We supply thermal printers, barcode scanners, cash drawers and WeP spare parts to shops, restaurants, warehouses and parking lots.</p>
      <p>Come and see the machines, or order from here and we will send them to you.</p>
      <p class="mb-0">{button('Visit the shop', '/shop')}</p>
    </div>
  </div></div>
</section>
'''

BRANDS = [('/web/image/1484-9c5d21da/wepsol-procure-to-pay-software.webp', 'WeP Solutions'), ('/web/image/1486-3dcec8a6/S2.webp', 'Shreyans'), ('/web/image/1485-a304a40e/S3.webp', 'Retsol')]
brands = section('s_references', 'References', GAPS['brands'] + ' o_cc o_cc1', '''  <div class="container">
    <div class="row align-items-center">
      <div class="col-12 col-lg-3 pt8 pb8 o_colored_level"><h2 class="h3-fs mb-0"><strong>Brands we sell</strong></h2></div>
''' + '\n'.join(f'''      <div class="col-4 col-lg-3 pt8 pb8 o_colored_level"><img src="{u}" class="img img-fluid mx-auto d-block" style="max-height:64px" alt="{n}" loading="lazy"/></div>''' for u, n in BRANDS) + '''
    </div>
  </div>''')

FAQ = [('Does it work without internet?', 'Yes. You can go on billing when the connection drops, and the bills go up by themselves when it comes back. You need internet the first time you open it.'),
       ('Which printer should I buy?', 'The 2 inch is enough for a small counter with short bills. Take the 3 inch if you print many bills an hour or need a printer in the kitchen. It cuts the paper by itself and can open a cash drawer.'),
       ('Can I use a printer I already have?', 'Most 2 inch and 3 inch thermal printers work, over Bluetooth with an Android phone or USB with a computer. Send us a photo of its label on WhatsApp and we will tell you.'),
       ('Do I need a computer?', 'No. TX360 runs on a phone, a tablet or a computer. Your staff can use their own phones, each with their own PIN.'),
       ('Will the bill have GST on it?', 'Yes. Enter your GSTIN and the bill shows CGST and SGST, or IGST, with HSN codes. There is a GST summary for your accountant. A shop without GST can use it too.'),
       ('When will my order reach me?', 'We pack an order in 1 to 2 working days. Standard delivery takes 3 to 7 working days anywhere in India. Within Panki, orders above ₹2,000 are delivered free.'),
       ('Can I return it?', 'Tell us within 7 days of delivery. The item should be unused and in its box. Software usually cannot be returned, so try the demo first.')]

def faq():
    items = ''
    for i, (q, a) in enumerate(FAQ, 1):
        on = i == 1
        items += f'''<div class="accordion-item position-relative z-1" data-name="Accordion Item"><button type="button" class="accordion-header accordion-button{'' if on else ' collapsed'} justify-content-between gap-2 bg-transparent h6-fs fw-bold text-decoration-none text-reset transition-none" data-bs-toggle="collapse" aria-expanded="{'true' if on else 'false'}" id="accordion-button360_{i}" data-bs-target="#myCollapseTab360_{i}" aria-controls="myCollapseTab360_{i}"><span class="flex-grow-1">{q}</span></button><div class="accordion-collapse collapse{' show' if on else ''}" data-bs-parent="#myCollapse360" role="region" id="myCollapseTab360_{i}" aria-labelledby="accordion-button360_{i}"><div class="accordion-body"><p>{a}</p></div></div></div>'''
    return section('s_faq_collapse', 'FAQ', GAPS['faq'] + ' o_cc o_cc2', f'''  <div class="container"><div class="row align-items-start s_nb_column_fixed">
    <div class="col-lg-4 pt16 o_colored_level"><h2><strong>Before you buy</strong></h2><p class="lead">Something else? Ask us on WhatsApp.</p><p>{button('WhatsApp 70703 72411', wa('Hello ThermoX, I have a question.'), 'btn-outline-primary', True)}</p></div>
    <div class="col-lg-7 offset-lg-1 s_col_no_bgcolor" data-name="Accordion Box"><div data-name="Accordion" class="s_accordion"><div id="myCollapse360" class="accordion-flush accordion">{items}</div></div></div>
  </div></div>''', ' data-vcss="001"')

bye = section('s_text_block', 'Text', GAPS['bye'] + ' o_cc o_cc5', f'''  <div class="container">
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

PLACE = 'Panki, Palamu, Jharkhand 822122'
place = f'''<section class="s_map {GAPS['map']}" data-map-type="m" data-map-zoom="13" data-snippet="s_map" data-name="Map" data-map-address="{PLACE}">
  <div class="map_container o_not_editable">
    <div class="css_non_editable_mode_hidden"><div class="missing_option_warning alert alert-info rounded-0 fade show d-none d-print-none o_default_snippet_text">An address must be specified for a map to be embedded</div></div>
    <iframe class="s_map_embedded o_not_editable" src="https://maps.google.com/maps?q={urllib.parse.quote(PLACE)}&amp;t=m&amp;z=13&amp;ie=UTF8&amp;iwloc=&amp;output=embed" width="100%" height="100%" frameborder="0" scrolling="no" marginheight="0" marginwidth="0" aria-label="Map" loading="lazy"/>
    <div class="s_map_color_filter"/>
  </div>
</section>
'''

home = (spotlight
        + doors + printers + around + demo() + jobs + tabs() + plans + spares + latest + photos + why + brands + faq() + bye + place)

software = (hero('TX360, billing software for shops and restaurants',
                 'It bills, prints, keeps stock and khata, runs restaurant tables and parking, and shows you the day on your phone. In Hindi and English.',
                 f'Already use it? <a href="{APP}">Open TX360</a> or <a href="{APP}app.html">get the phone app</a>.',
                 button('Try the demo', '#demo', 'btn-primary btn-lg') + ' ' + button('See the plans', '#plans', 'btn-outline-primary btn-lg'))
            + demo() + jobs + tabs() + plans + faq() + bye)

def service(head, body):
    return f'''      <div class="col-lg-6 pt16 pb16 o_colored_level"><h3><strong>{head}</strong></h3><p>{body}</p></div>'''

services = section('s_title', 'Title', 'pt32 pb8 o_cc o_cc1', '''  <div class="container s_allow_columns">
    <h1><span class="display-4-fs"><strong>Help with your billing counter</strong></span></h1>
    <p class="lead">We sell the printer, the software and the spare parts, so one call is enough when something stops working.</p>
  </div>''') + section('s_three_columns', 'Columns', 'pt0 pb32 o_cc o_cc1', '''  <div class="container">
    <div class="row">
''' + '\n'.join([service('Choosing the right machine', 'Tell us what you sell and how many bills you make in a day. We will say which printer, scanner and cash drawer you need, and which you do not.'),
                 service('Setting it up', 'We help you connect the printer to your phone or computer and put your items, prices and GST details into TX360.'),
                 service('Repair and spare parts', 'Genuine WeP spare parts: print heads, keypads, displays, batteries, adaptors and paper covers. Send a photo on WhatsApp if you do not know the part’s name.'),
                 service('Support after you buy', 'Call or WhatsApp us when the printer will not print or a bill looks wrong. For a fault in the machine itself, the maker’s warranty applies.'),
                 service('Delivery across India', 'Orders are packed in 1 to 2 working days and reach you in 3 to 7. You get a tracking number. Within Panki, orders above ₹2,000 are delivered free.'),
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
