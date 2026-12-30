"""Parking software alone and ticketing software alone: two products with three plans each. Writes ones.json."""
import json, os
from plans import sec, row, spec, NEXT
PLAN = [('1 year', 0), ('2 years', 800), ('Lifetime', 1500)]
def one(key, name, title, desc, lead, points, h, feats, qa, cat, page, video):
    short = f'<p>{lead}</p><ul>' + ''.join(f'<li>{x}</li>' for x in points) + '<li>We set it up with you. 24x7 support</li><li>Software only: nothing comes by courier</li></ul>' \
        + f'<p class="tx-cat"><a class="btn btn-outline-primary" href="{{{{cat:{cat}}}}}" target="_blank" rel="noopener">Download the catalogue (PDF)</a> <a class="btn btn-outline-primary" href="{page}">See it work</a></p>'
    long = sec('dk', f'<div class="pic up"><img src="{{{{one-{key}-wide}}}}" alt="{name}" loading="lazy" width="1400" height="900"/><h2>{h}</h2></div>' + row(feats)) \
        + sec('lt', '<h2>What happens after you order</h2>' + row(NEXT, 'three') + '<h2 class="mt">Works with what you have</h2>' + spec) \
        + sec('lt', '<h2>People ask us</h2>' + row(qa, 'two qa'))
    return dict(key=key, name=name, title=title, desc=desc, short=short, long=long, plans=PLAN, price=999)
SAME = [('Which plan should I take?', '₹999 for 1 year, ₹1,799 for 2 years, or ₹2,499 once for life. Every plan has all of the features on this page.'), ('Can I see it before I pay?', 'Yes. <a href="https://tx360.thermoxsolutions.in/demo/" target="_blank">Open the demo</a>, or ask us for a free account for 7 days.'),
        ('Can I add shop or restaurant billing later?', 'Yes. Message us, and we tell you what the full TX360 costs from there.')]
O = [one('parking', 'TX360 Parking Software', 'Parking Software from ₹999 a Year | ThermoX', 'Parking software for phone, computer and handheld POS. Entry slip, hourly charge, slots, monthly passes and collection. ₹999 for 1 year.',
  'Only for parking. A slip at the gate and the right charge at the exit.', ['Vehicle in, vehicle out, and the slip', 'Your own rates, by the hour or for the day', 'Slots, monthly passes and shift handover', 'For phone, computer and handheld POS'], 'Everything your gate needs',
  [('One box', 'Type the number. Not inside: it checks in. Inside: it checks out.'), ('The right charge', 'Worked out from the time and your own rates.'), ('Rates your way', 'First hours, then per hour, day limit, night charge and lost ticket.'), ('Slots', 'See which are free. Given by itself or by hand.'), ('Parked now', 'Every vehicle inside, since when, and the charge so far.'), ('Monthly passes', 'With a warning before they end.'),
   ('Slip', 'Number, slot, time and QR code. 2 inch or 3 inch paper.'), ('Shift handover', 'The cash of each guard, counted.'), ('Two gates', 'Each guard on his own phone. Both see the same vehicles.')],
  [('Do I need a barrier or a big machine?', 'No. One <a href="/shop/android-handheld-pos-tx501-with-printer-91">handheld POS</a>, or a phone with a small printer, is enough.')] + SAME, 'parking', '/parking-ticket-software', ''),
 one('ticket', 'TX360 Ticketing Software', 'Bus Ticketing Software from ₹999 a Year | ThermoX', 'Bus ticketing software for phone, computer and handheld POS. Routes, stops, fares, seats, trips and collection. ₹999 for 1 year.',
  'Only for bus tickets. Choose two stops, and the ticket prints.', ['Your own routes, stops and fares', 'Seats, passengers and counter booking', 'Collection by trip, route and conductor', 'For phone, computer and handheld POS'], 'Everything your bus needs',
  [('Ticket in the bus', 'Two stops and one tap. The fare comes by itself.'), ('Fares', 'Adult, child and luggage, for each pair of stops.'), ('Seats', 'A seat map with free and taken seats.'), ('Counter booking', 'Book seats before the bus leaves.'), ('Trips', 'Route, bus, driver and conductor. Start and close the trip.'), ('Passenger list', 'Who is on board, with seat and stop.'),
   ('Collection', 'By trip, by route, by conductor. Cash and UPI apart.'), ('Many buses', 'Each with its own seats, routes and timings.'), ('Staff', 'Each conductor has a PIN.')],
  [('Does it work where there is no network?', 'Tell us your route. We say what works without a network and what does not.')] + SAME, 'bus', '/bus-ticket-software', '')]
json.dump(O, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ones.json'), 'w'), ensure_ascii=False)
if __name__ == '__main__': print([(o['key'], len(o['long']), len(o['title']), len(o['desc'])) for o in O])
