"""The four TX360 plans in the shop, and the software part of the three printer pages. Writes plans.json:
{plans:{id:{short,long}}, set: the section for the printers}. {{soft-bill}} and the like stand for pictures of catalogue/sets.cjs."""
import json, os
sec = lambda c, x, i='': f'<section class="s_text_block tx-b {c}" data-snippet="s_text_block" data-name="Text"' + (f' id="{i}"' if i else '') + f'><div class="container-fluid p-0">{x}</div></section>'
row = lambda l, c='six': f'<div class="{c}">' + ''.join(f'<div><h3>{a}</h3><p>{b}</p></div>' for a, b in l) + '</div>'
WHAT = [('Billing', 'Scan or tap the item. Cash, UPI, card or khata.'), ('Stock', 'Goes down with every bill. Batch, expiry and low stock warnings.'), ('Khata', 'Who owes you, how much and since when.'),
        ('GST', 'GST bills, HSN summary and reports for your return.'), ('Tables and KOT', 'Orders at the table, KOT in the kitchen, split bills.'), ('Takeaway and delivery', 'Token numbers, riders and delivery charge.'),
        ('Parking', 'Entry slip, hourly charge, passes and slots.'), ('Bus tickets', 'Routes, stops, fares, seats and collection.'), ('Bills on WhatsApp', 'Send the bill to the customer, without paper.'),
        ('Staff', 'Each person has a PIN. You choose what they can open.'), ('Reports', 'Sales by day, hour and item, profit, dues. Excel and PDF.'), ('Without internet', 'Billing goes on when the internet drops.')]
NEXT = [('1. You pay', 'You get the confirmation by email.'), ('2. We message you', 'We ask for your shop’s name, address and GST number.'), ('3. We set it up', 'We make the account, send you the login and show you how it works.')]
RUN = [('Works on', [('Phone and tablet', 'Android app'), ('iPhone and iPad', 'In the browser'), ('Computer', 'Chrome or Edge browser'), ('Handheld POS', 'Android POS with a printer')]), ('Printers', [('Paper', '2 inch, 3 inch and A4'), ('Connection', 'Bluetooth, USB, LAN and Wi-Fi'), ('Languages', 'English and Hindi')])]
spec = '<div class="two">' + ''.join('<div><table class="table tx-spec"><tbody><tr><th colspan="2">' + h + '</th></tr>' + ''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a, b in r) + '</tbody></table></div>' for h, r in RUN) + '</div>'
PLAN = {80: ('1 month', 'Good for a try in your own shop, or for a short season.', 'After 1 month, renew it or choose a longer plan. Your data stays.'),
        81: ('1 year', 'The usual choice for a running shop.', 'We remind you before it ends. Renew it and go on. Your data stays.'),
        82: ('2 years', 'About ₹146 a month. You save ₹499 against two single years.', 'We remind you before it ends. Renew it and go on. Your data stays.'),
        83: ('Lifetime', 'Pay once, and there is no renewal.', 'It does not end. You pay once.')}
QA = lambda n, end: [('Is a printer in the price?', 'No, this is the software only. To get both together, choose “With TX360” on a <a href="/shop/category/thermal-printers-1">printer page</a>.'), ('When does the time start?' if n != 'Lifetime' else 'What does lifetime mean?', 'On the day we start your account, not on the day you pay.' if n != 'Lifetime' else 'You use TX360 without paying a renewal again.'),
      ('What happens at the end?', end), ('Can I see it before I pay?', 'Yes. <a href="https://tx360.thermoxsolutions.in/demo/" target="_blank">Open the demo</a>, or ask us for a free account for 7 days.')]
O = {}
for i, (n, why, end) in PLAN.items():
    term = 'No renewal, ever' if i == 83 else f'Works for {n}, with every feature'
    short = f'<p>{why}</p><ul><li>{term}</li><li>Your own account, with your shop’s name on the bill</li><li>For phone, tablet and computer</li><li>We set it up with you and send you the login</li><li>24x7 support on WhatsApp and phone</li><li>Software only: nothing comes by courier</li></ul><p class="tx-cat"><a class="btn btn-outline-primary" href="/catalogue#software">See the software catalogues</a> <a class="btn btn-outline-primary" href="https://tx360.thermoxsolutions.in/demo/" target="_blank">Try the demo</a></p>'
    qa = [q for q in QA(n, end) if not (i == 83 and q[0].startswith('What happens'))]
    long = sec('dk', '<div class="pic up"><img src="{{soft-wide}}" alt="TX360 billing screen on a laptop and a phone" loading="lazy" width="1400" height="860"/><h2>Everything is open in this plan</h2></div>' + row(WHAT)) \
        + sec('lt', '<h2>What happens after you order</h2>' + row(NEXT, 'three') + '<h2 class="mt">Works with what you have</h2>' + spec) \
        + sec('lt', '<h2>People ask us</h2>' + row(qa, 'two qa'))
    O[i] = dict(short=short, long=long)
SET = sec('dk', '<div class="pic up"><img src="{{soft-wide}}" alt="TX360 billing screen on a laptop and a phone" loading="lazy" width="1400" height="860"/><h2>With TX360, it is a full billing counter</h2></div>' + row(WHAT) + '<p class="note">These come with the choices “With TX360 for 2 years” and “With TX360 for life”. The printer comes by courier. For the software we send you the login and set it up with you.</p>', 'tx-soft')
json.dump(dict(plans=O, set=SET), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plans.json'), 'w'), ensure_ascii=False); print({k: len(v['long']) for k, v in O.items()}, len(SET))
