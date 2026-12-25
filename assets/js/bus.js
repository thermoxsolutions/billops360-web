/*************************************************************************
 * BillOps360 - bus.js
 * -----------------------------------------------------------------------
 * Bus ticketing, on two very different screens.
 *
 * The conductor's screen is the one that matters most and the one that
 * gets the least attention from the person using it: they are standing
 * in a moving bus, holding a rail with one hand, and a passenger is
 * waiting. So it is three taps and a print, with targets big enough to
 * hit without looking, and the fare shown before the sale rather than
 * after it.
 *
 * The counter screen is calmer and asks more: which trip, which seats,
 * whose name, how they are paying. It can afford a seat map.
 *
 * Fares are never typed on either. They come from the stage table the
 * owner filed, so the same journey costs the same in the bus as at the
 * counter - which is the whole reason the table exists.
 *************************************************************************/

import { api, ApiError } from './api.js';
import { t as tr } from './i18n.js';
import { registerView, shortcut } from './app.js';
import { can, canWrite, whyNot } from './store.js';
import {
  appendAll, el, clear, input, select, field, table, money, badge, toastOk,
  toastErr, toastWarn, modal, emptyState, spinner,
  normalizeMobile, prettyMobile, todayStr
} from './core.js';
import { icon } from './icons.js';
import { printBusTicket, printNode } from './print.js';

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

/** A fresh key for every sale, so a retry cannot write a second ticket. */
function newKey() {
  return 'bus-' + Date.now().toString(36) + '-' +
         Math.random().toString(36).slice(2, 8);
}

/* ======================================================================
 * The screen
 * ==================================================================== */

async function renderBus(mount, params, ctx) {
  const role = String((ctx && ctx.role) || '').toUpperCase();
  /* A conductor opens this app for one reason. Anyone else is more
     likely to be selling at a counter or setting the thing up. */
  let tab = params.tab || (role === 'CONDUCTOR' ? 'conductor' : 'counter');

  const body = el('div', { class: 'mt-4' });
  const tabsRow = el('div', { class: 'tabs' });

  const TABS = [
    ['conductor', tr('In the bus')],
    ['counter', tr('Counter')],
    ['trips', tr('Trips')],
    ['routes', tr('Routes')],
    ['buses', tr('Buses')],
    ['money', tr('Collection')]
  ];

  function drawTabs() {
    clear(tabsRow);
    for (const [key, label] of TABS) {
      if ((key === 'routes' || key === 'buses') && !can('bus_route_save')) continue;
      if (key === 'money' && !can('bus_collection')) continue;
      tabsRow.appendChild(el('button', {
        class: `tab${tab === key ? ' is-on' : ''}`, text: label,
        onClick: () => { tab = key; drawTabs(); draw(); }
      }));
    }
  }

  async function draw() {
    clear(body).appendChild(spinner());
    try {
      if (tab === 'conductor') await drawConductor();
      else if (tab === 'counter') await drawCounter();
      else if (tab === 'trips') await drawTrips();
      else if (tab === 'routes') await drawRoutes();
      else if (tab === 'buses') await drawBuses();
      else await drawMoney();
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  /* ==================================================================
   * In the bus
   * ================================================================ */
  async function drawConductor() {
    const data = (await api.request('bus_conductor_board', {})) || {};
    const trips = list(data, 'trips');

    if (!trips.length) {
      clear(body).appendChild(emptyState(
        tr('No trip is running today.'),
        can('bus_trip_save')
          ? tr('Schedule one under Trips, then come back.')
          : tr('Ask the office to schedule today\u2019s trip.')));
      return;
    }

    let trip = data.current || trips[0];
    let stops = list(data, 'stops');
    let board = data;

    /* Where the passenger got on. Set once at a stop and left alone -
       a conductor sells a dozen tickets from the same boarding point,
       and re-picking it each time is the tap that wastes the most. */
    let from = stops.length ? stops[0].stop_name : '';
    let to = '';
    let counts = { adults: 1, children: 0, seniors: 0, students: 0, luggage_units: 0 };

    const fareLine = el('div', { class: 'fare-strip' });
    const stopsRow = el('div', { class: 'chips chips--pick chips--from mt-2' });
    const toRow = el('div', { class: 'chips chips--pick chips--to mt-2' });
    const countRow = el('div', { class: 'mt-3' });
    const tally = el('div', { class: 'grid grid--stats mb-3' });

    async function switchTrip(tripId) {
      clear(body).appendChild(spinner());
      board = (await api.request('bus_conductor_board', { trip_id: tripId })) || {};
      trip = board.current || board.trips[0];
      stops = list(board, 'stops');
      from = stops.length ? stops[0].stop_name : '';
      to = '';
      paint();
    }

    /* The fare is worked out here from the grid the board handed over,
       so a sale on one bar of signal still shows a price before the
       conductor commits to it. The server works it out again on the
       sale; this never becomes the number of record. */
    function localFare() {
      const f = stops.filter((s) => s.stop_name === from)[0];
      const t = stops.filter((s) => s.stop_name === to)[0];
      if (!f || !t) return null;
      const lo = Math.min(f.stage_no, t.stage_no);
      const hi = Math.max(f.stage_no, t.stage_no);
      if (lo === hi) return null;
      const byType = {};
      for (const row of list(board, 'fares')) {
        const a = Math.min(row.from_stage, row.to_stage);
        const b = Math.max(row.from_stage, row.to_stage);
        if (a === lo && b === hi) byType[row.fare_type || 'ADULT'] = Number(row.amount);
      }
      if (byType.ADULT === undefined) return null;
      const adult = byType.ADULT;
      const half = Math.round((adult / 2) * 100) / 100;
      const rate = (k, fb) => (byType[k] === undefined ? fb : byType[k]);
      return Math.round((
        counts.adults * adult +
        counts.children * rate('CHILD', half) +
        counts.seniors * rate('SENIOR', adult) +
        counts.students * rate('STUDENT', half) +
        counts.luggage_units * rate('LUGGAGE', 0)
      ) * 100) / 100;
    }

    function paintFare() {
      const amount = localFare();
      clear(fareLine);
      if (!to) {
        fareLine.appendChild(el('span', { class: 'faint', text: tr('Pick where they get off.') }));
        sell.disabled = true;
        return;
      }
      if (amount === null) {
        fareLine.appendChild(el('span', { class: 'fare-strip__warn',
          text: tr('No fare is filed for this journey.') }));
        sell.disabled = true;
        return;
      }
      fareLine.appendChild(el('span', { class: 'fare-strip__amount', text: money(amount) }));
      fareLine.appendChild(el('span', { class: 'faint', text: `${from} \u2192 ${to}` }));
      sell.disabled = !canWrite();
    }

    function paintStops() {
      clear(stopsRow);
      clear(toRow);
      for (const s of stops) {
        stopsRow.appendChild(el('button', {
          class: `chip chip--pick${from === s.stop_name ? ' is-on' : ''}`,
          type: 'button', text: s.stop_name,
          onClick: () => { from = s.stop_name; if (to === from) to = ''; paint(); }
        }));
      }
      /* Only what is still ahead of the bus: a conductor cannot sell a
         journey the bus has already made. */
      const at = stops.findIndex((s) => s.stop_name === from);
      for (const s of stops.slice(at + 1)) {
        toRow.appendChild(el('button', {
          class: `chip chip--pick${to === s.stop_name ? ' is-on' : ''}`,
          type: 'button', text: s.stop_name,
          onClick: () => { to = s.stop_name; paintFare(); paintStops(); }
        }));
      }
      if (!toRow.children.length) {
        toRow.appendChild(el('span', { class: 'faint', text: tr('This is the last stop.') }));
      }
    }

    function stepper(key, label) {
      const value = el('span', { class: 'stepper__n', text: String(counts[key]) });
      const bump = (by) => {
        counts[key] = Math.max(0, counts[key] + by);
        value.textContent = String(counts[key]);
        paintFare();
      };
      return el('div', { class: 'stepper' }, [
        el('span', { class: 'stepper__label', text: label }),
        el('button', { class: 'stepper__btn', type: 'button', text: '\u2212',
                       'aria-label': tr('One fewer'), onClick: () => bump(-1) }),
        value,
        el('button', { class: 'stepper__btn', type: 'button', text: '+',
                       'aria-label': tr('One more'), onClick: () => bump(1) })
      ]);
    }

    function paintCounts() {
      clear(countRow).appendChild(el('div', { class: 'stepper-row' }, [
        stepper('adults', tr('Adults')),
        stepper('children', tr('Children')),
        stepper('luggage_units', tr('Luggage'))
      ]));
    }

    function paintTally() {
      clear(tally);
      tally.appendChild(stat(tr('Trip'), board.current ? board.current.trip_no : '\u2014'));
      tally.appendChild(stat(tr('Tickets'), String(board.sold_count || 0)));
      tally.appendChild(stat(tr('Collected'), money(board.collected || 0)));
    }

    const sell = el('button', {
      class: 'btn btn--primary btn--xl', text: tr('Sell and print'),
      disabled: true,
      onClick: async () => {
        const key = newKey();
        sell.disabled = true;
        try {
          const res = await api.request('bus_ticket_issue', {
            trip_id: trip.trip_id, source: 'CONDUCTOR',
            from_stop: from, to_stop: to,
            adults: counts.adults, children: counts.children,
            seniors: counts.seniors, students: counts.students,
            luggage_units: counts.luggage_units,
            payment_mode: 'CASH', idempotency_key: key
          });
          const ticket = (res && res.ticket) || {};
          toastOk(tr('Ticket {no} \u00b7 {amount}',
                     { no: ticket.ticket_no || '', amount: money(ticket.total_fare || 0) }));
          printBusTicket(res.print || ticket);
          board.sold_count = (board.sold_count || 0) + 1;
          board.collected = (board.collected || 0) + Number(ticket.total_fare || 0);
          /* The boarding point stays; everything else resets, because the
             next passenger is usually getting on at the same stop. */
          to = '';
          counts = { adults: 1, children: 0, seniors: 0, students: 0, luggage_units: 0 };
          paint();
        } catch (err) {
          if (err instanceof ApiError && err.isQueued) {
            toastWarn(err.message);
            to = '';
            counts = { adults: 1, children: 0, seniors: 0, students: 0, luggage_units: 0 };
            paint();
          } else {
            toastErr(err.message);
            sell.disabled = false;
          }
        }
      }
    });

    function paint() {
      paintTally();
      paintStops();
      paintCounts();
      paintFare();
    }

    const tripPick = select(trips.map((t) => ({
      value: t.trip_id,
      label: `${t.trip_no} \u00b7 ${t.route_name} \u00b7 ${t.depart_at}`
    })), { value: trip.trip_id });
    tripPick.addEventListener('change', () => switchTrip(tripPick.value));

    appendAll(clear(body), [
      tally,
      el('div', { class: 'card' }, [
        trips.length > 1 ? field(tr('Which trip'), tripPick) : null,
        el('p', { class: 'field__label', text: tr('Getting on at') }), stopsRow,
        el('p', { class: 'field__label mt-3', text: tr('Getting off at') }), toRow,
        countRow,
        fareLine,
        el('div', { class: 'btn-row mt-3' }, [sell]),
        !canWrite() ? el('p', { class: 'faint mt-2', text: whyNot('bus_ticket_issue') }) : null
      ]),
      el('div', { class: 'btn-row mt-3' }, [
        el('button', { class: 'btn', onClick: () => manifestDialog(trip.trip_id) },
           [icon('list', 15), tr('Who is on board')]),
        can('bus_trip_close') ? el('button', {
          class: 'btn', onClick: () => closeTripDialog(trip, draw)
        }, [icon('check', 15), tr('Close the trip')]) : null
      ])
    ]);
    paint();
    shortcut('f3', () => { if (!sell.disabled) sell.click(); }, tr('Sell and print'));
  }

  function stat(label, value) {
    return el('div', { class: 'mini' }, [
      el('p', { class: 'mini__label', text: label }),
      el('p', { class: 'mini__value', text: String(value) })
    ]);
  }

  /* ==================================================================
   * Counter: a named seat on a chosen trip
   * ================================================================ */
  async function drawCounter() {
    const day = input({ type: 'date', value: params.date || todayStr() });
    const out = el('div', { class: 'mt-3' });

    async function load() {
      clear(out).appendChild(spinner());
      const data = await api.request('bus_trips_list', { from_date: day.value });
      const trips = list(data, 'trips').filter((t) => t.status !== 'CLOSED'
                                                   && t.status !== 'CANCELLED');
      clear(out);
      if (!trips.length) {
        out.appendChild(emptyState(tr('No trip to sell on that day.'),
          can('bus_trip_save') ? tr('Schedule one under Trips.') : ''));
        return;
      }
      out.appendChild(table([
        { label: tr('Trip'), get: (t) => t.trip_no, class: 'is-strong' },
        { label: tr('Route'), get: (t) => t.route_name },
        { label: tr('Leaves'), get: (t) => t.depart_at },
        { label: tr('Bus'), get: (t) => t.bus_reg_no },
        { label: tr('Seats left'), align: 'right',
          get: (t) => `${Math.max(0, t.seats_total - t.seats_sold)} / ${t.seats_total}` },
        { label: tr('Taken'), align: 'right', get: (t) => money(t.collection_total) }
      ], trips, {
        empty: tr('No trip to sell on that day.'),
        rowClick: (t) => seatDialog(t, load)
      }));
    }

    day.addEventListener('change', load);
    appendAll(clear(body), [
      el('div', { class: 'card' }, [field(tr('Day'), day)]),
      out
    ]);
    await load();
  }

  /* ==================================================================
   * Trips
   * ================================================================ */
  async function drawTrips() {
    const from = input({ type: 'date', value: todayStr() });
    const out = el('div', { class: 'mt-3' });

    async function load() {
      clear(out).appendChild(spinner());
      const data = await api.request('bus_trips_list', { from_date: from.value });
      const trips = list(data, 'trips');
      clear(out).appendChild(table([
        { label: tr('Trip'), get: (t) => t.trip_no, class: 'is-strong' },
        { label: tr('Route'), get: (t) => t.route_name },
        { label: tr('Bus'), get: (t) => t.bus_reg_no },
        { label: tr('Leaves'), get: (t) => t.depart_at },
        { label: tr('Conductor'), get: (t) => t.conductor_name || '\u2014' },
        { label: tr('Status'), get: (t) => tripBadge(t.status) },
        { label: tr('Seats'), align: 'right',
          get: (t) => `${t.seats_sold} / ${t.seats_total}` },
        { label: tr('Taken'), align: 'right', get: (t) => money(t.collection_total),
          class: 'is-strong' }
      ], trips, {
        empty: tr('Nothing scheduled for that day.'),
        rowClick: (t) => tripDialog(t, load)
      }));
    }

    from.addEventListener('change', load);
    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('div', { class: 'field-row' }, [
          field(tr('From'), from),
          el('div', { class: 'btn-row', style: 'align-self:flex-end' }, [
            can('bus_trip_save') ? el('button', {
              class: 'btn btn--primary', text: tr('Schedule a trip'),
              onClick: () => tripDialog(null, load)
            }) : null
          ])
        ])
      ]),
      out
    ]);
    await load();
  }

  function tripBadge(status) {
    const map = {
      SCHEDULED: ['warn', tr('Scheduled')],
      RUNNING: ['ok', tr('Running')],
      CLOSED: ['muted', tr('Closed')],
      CANCELLED: ['danger', tr('Cancelled')]
    };
    const [kind, label] = map[status] || ['muted', status];
    return badge(label, kind);
  }

  /* ==================================================================
   * Routes
   * ================================================================ */
  async function drawRoutes() {
    const data = await api.request('bus_routes_list', { include_inactive: true });
    const routes = list(data, 'routes');
    appendAll(clear(body), [
      el('div', { class: 'btn-row mb-3' }, [
        el('button', { class: 'btn btn--primary', text: tr('Add a route'),
                       onClick: () => routeDialog(null, draw) })
      ]),
      table([
        { label: tr('Route'), get: (r) => r.route_name, class: 'is-strong' },
        { label: tr('From'), get: (r) => r.from_stop },
        { label: tr('To'), get: (r) => r.to_stop },
        { label: tr('Stops'), align: 'right', get: (r) => String(r.stops.length) },
        { label: tr('Fares filed'), align: 'right', get: (r) => String(r.fares.length) },
        { label: tr('Distance'), align: 'right',
          get: (r) => r.distance_km ? `${r.distance_km} km` : '\u2014' }
      ], routes, {
        empty: tr('No route has been set up yet.'),
        rowClick: (r) => routeDialog(r, draw)
      })
    ]);
  }

  /* ==================================================================
   * Buses
   * ================================================================ */
  async function drawBuses() {
    const data = await api.request('bus_fleet_list', { include_inactive: true });
    const buses = list(data, 'buses');
    appendAll(clear(body), [
      el('div', { class: 'btn-row mb-3' }, [
        el('button', { class: 'btn btn--primary', text: tr('Add a bus'),
                       onClick: () => busDialog(null, draw) })
      ]),
      table([
        { label: tr('Number'), get: (b) => b.reg_no, class: 'is-strong' },
        { label: tr('Type'), get: (b) => busTypeLabel(b.bus_type) },
        { label: tr('Layout'), get: (b) => b.seat_layout },
        { label: tr('Seats'), align: 'right', get: (b) => String(b.seats) },
        { label: tr('Driver'), get: (b) => b.driver_name || '\u2014' },
        { label: tr('Conductor'), get: (b) => b.conductor_name || '\u2014' }
      ], buses, {
        empty: tr('No bus has been added yet.'),
        rowClick: (b) => busDialog(b, draw)
      })
    ]);
  }

  function busTypeLabel(code) {
    const map = {
      SEATER: tr('Seater'), SLEEPER: tr('Sleeper'),
      SEMI_SLEEPER: tr('Semi-sleeper'), AC_SEATER: tr('AC seater'),
      AC_SLEEPER: tr('AC sleeper')
    };
    return map[code] || code;
  }

  /* ==================================================================
   * Collection
   * ================================================================ */
  async function drawMoney() {
    const from = input({ type: 'date', value: todayStr() });
    const to = input({ type: 'date', value: todayStr() });
    const out = el('div', { class: 'mt-3' });

    async function load() {
      clear(out).appendChild(spinner());
      const data = await api.request('bus_collection',
                                     { from_date: from.value, to_date: to.value });
      const totals = (data && data.totals) || {};
      clear(out);
      out.appendChild(el('div', { class: 'grid grid--stats mb-3' }, [
        stat(tr('Trips'), String(totals.trips || 0)),
        stat(tr('Passengers'), String(totals.passengers || 0)),
        stat(tr('Collected'), money(totals.collection || 0))
      ]));
      out.appendChild(table([
        { label: tr('Day'), get: (t) => t.service_date },
        { label: tr('Trip'), get: (t) => t.trip_no, class: 'is-strong' },
        { label: tr('Route'), get: (t) => t.route_name },
        { label: tr('Conductor'), get: (t) => t.conductor_name || '\u2014' },
        { label: tr('Tickets'), align: 'right', get: (t) => String(t.tickets) },
        { label: tr('Passengers'), align: 'right', get: (t) => String(t.passengers) },
        { label: tr('How full'), align: 'right', get: (t) => `${t.occupancy}%` },
        { label: tr('Refunded'), align: 'right',
          get: (t) => t.refunds ? money(t.refunds) : '\u2014' },
        { label: tr('Collected'), align: 'right', get: (t) => money(t.collection),
          class: 'is-strong' }
      ], list(data, 'trips'), {
        empty: tr('No trip ran in that range.'),
        rowClick: (t) => manifestDialog(t.trip_id)
      }));

      const splits = [
        [tr('By route'), data.by_route],
        [tr('By conductor'), data.by_conductor],
        [tr('By payment'), data.by_payment_mode]
      ];
      for (const [label, map] of splits) {
        const keys = Object.keys(map || {});
        if (!keys.length) continue;
        out.appendChild(el('div', { class: 'card mt-3' }, [
          el('h3', { text: label }),
          el('div', { class: 'mt-2' }, keys.map((k) =>
            el('div', { class: 'row', style: 'justify-content:space-between' }, [
              el('span', { text: k }),
              el('strong', { text: money(map[k]) })
            ])))
        ]));
      }
    }

    from.addEventListener('change', load);
    to.addEventListener('change', load);
    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        el('div', { class: 'field-row' }, [field(tr('From'), from), field(tr('To'), to)])
      ]),
      out
    ]);
    await load();
  }

  drawTabs();
  appendAll(mount, [tabsRow, body]);
  await draw();
}

/* ======================================================================
 * The seat map, and selling on it
 * ==================================================================== */

async function seatDialog(trip, onDone) {
  let data;
  try {
    data = await api.request('bus_trip_seats', { trip_id: trip.trip_id });
  } catch (err) {
    toastErr(err.message);
    return;
  }

  const stops = list(data, 'stops');
  const seats = list(data, 'seats');
  const chosen = [];

  const from = select(stops.map((s) => ({ value: s.stop_name, label: s.stop_name })),
                      { value: stops.length ? stops[0].stop_name : '' });
  const to = select(stops.map((s) => ({ value: s.stop_name, label: s.stop_name })),
                    { value: stops.length ? stops[stops.length - 1].stop_name : '' });
  const name = input({ placeholder: tr('Passenger name') });
  const mobile = input({ type: 'tel', placeholder: tr('Mobile') });
  const pay = select([
    { value: 'CASH', label: tr('Cash') },
    { value: 'UPI', label: tr('UPI') },
    { value: 'CARD', label: tr('Card') }
  ], { value: 'CASH' });

  const grid = el('div', { class: 'seats' });
  const fareLine = el('div', { class: 'fare-strip mt-3' });

  function paintSeats() {
    clear(grid);
    let row = null;
    let lastRow = null;
    for (const s of seats) {
      if (s.row !== lastRow) {
        row = el('div', { class: 'seats__row' });
        grid.appendChild(row);
        lastRow = s.row;
      }
      const picked = chosen.indexOf(s.seat_no) > -1;
      const seat = el('button', {
        type: 'button',
        class: `seat${s.occupied ? ' is-taken' : ''}${picked ? ' is-picked' : ''}`,
        text: s.seat_no,
        title: s.occupied
          ? tr('{who} \u2192 {where}', { who: s.passenger_name || s.ticket_no,
                                         where: s.to_stop || '' })
          : tr('Free'),
        disabled: s.occupied,
        onClick: () => {
          const at = chosen.indexOf(s.seat_no);
          if (at > -1) chosen.splice(at, 1); else chosen.push(s.seat_no);
          paintSeats();
          refreshFare();
        }
      });
      row.appendChild(seat);
      if (s.aisle_after) row.appendChild(el('span', { class: 'seats__aisle' }));
    }
  }

  let quoted = 0;
  async function refreshFare() {
    const f = stops.filter((s) => s.stop_name === from.value)[0];
    const t = stops.filter((s) => s.stop_name === to.value)[0];
    clear(fareLine);
    if (!f || !t || f.stage_no === t.stage_no || !chosen.length) {
      fareLine.appendChild(el('span', { class: 'faint',
        text: tr('Pick the journey and the seats.') }));
      quoted = 0;
      return;
    }
    try {
      const q = await api.request('bus_fare_quote', {
        trip_id: trip.trip_id, from_stage: f.stage_no, to_stage: t.stage_no,
        adults: chosen.length
      });
      quoted = Number(q.total || 0);
      fareLine.appendChild(el('span', { class: 'fare-strip__amount', text: money(quoted) }));
      fareLine.appendChild(el('span', { class: 'faint',
        text: tr('{n} seat(s)', { n: chosen.length }) }));
    } catch (err) {
      quoted = 0;
      fareLine.appendChild(el('span', { class: 'fare-strip__warn', text: err.message }));
    }
  }

  from.addEventListener('change', refreshFare);
  to.addEventListener('change', refreshFare);

  const { close } = modal({
    title: tr('{trip} \u00b7 {route}', { trip: trip.trip_no, route: trip.route_name }),
    width: '620px',
    body: el('div', {}, [
      el('div', { class: 'field-row' }, [
        field(tr('Getting on at'), from), field(tr('Getting off at'), to)
      ]),
      el('p', { class: 'field__label mt-3', text: tr('Seats') }),
      grid,
      el('div', { class: 'seats__key mt-2' }, [
        el('span', {}, [el('i', { class: 'seat seat--key' }), tr('Free')]),
        el('span', {}, [el('i', { class: 'seat seat--key is-taken' }), tr('Taken')]),
        el('span', {}, [el('i', { class: 'seat seat--key is-picked' }), tr('Chosen')])
      ]),
      el('div', { class: 'field-row mt-3' }, [
        field(tr('Name'), name), field(tr('Mobile'), mobile), field(tr('Paying by'), pay)
      ]),
      fareLine
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      {
        label: tr('Book and print'), class: 'btn--primary',
        onClick: async (done) => {
          if (!chosen.length) { toastErr(tr('Pick at least one seat.')); return; }
          try {
            const res = await api.request('bus_ticket_issue', {
              trip_id: trip.trip_id, source: 'COUNTER',
              from_stop: from.value, to_stop: to.value,
              adults: chosen.length, seat_nos: chosen,
              passenger_name: name.value.trim(),
              mobile: normalizeMobile(mobile.value),
              payment_mode: pay.value, idempotency_key: newKey()
            });
            toastOk(tr('Seat {seats} booked.', { seats: chosen.join(', ') }));
            printBusTicket(res.print || res.ticket);
            done(true);
            if (onDone) onDone();
          } catch (err) {
            toastErr(err.message);
            if (err instanceof ApiError && err.code === 'CONFLICT') {
              /* Somebody else just took it. Show the truth rather than
                 letting them press the same seat again. */
              const fresh = await api.request('bus_trip_seats', { trip_id: trip.trip_id });
              seats.length = 0;
              for (const s of list(fresh, 'seats')) seats.push(s);
              chosen.length = 0;
              paintSeats();
              refreshFare();
            }
          }
        }
      }
    ]
  });

  paintSeats();
  refreshFare();
}

/* ======================================================================
 * Dialogs
 * ==================================================================== */

async function manifestDialog(tripId) {
  let data;
  try {
    data = await api.request('bus_manifest', { trip_id: tripId });
  } catch (err) {
    toastErr(err.message);
    return;
  }
  const rows = list(data, 'passengers');

  /* This is the sheet a conductor is asked for at a check post, so it
     has to be able to leave the screen. */
  const sheetBody = el('div', {}, [
      el('div', { class: 'grid grid--stats mb-3' }, [
        el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: tr('Passengers') }),
          el('p', { class: 'mini__value', text: String(data.head_count || 0) })
        ]),
        el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: tr('Collected') }),
          el('p', { class: 'mini__value', text: money(data.collection_total || 0) })
        ])
      ]),
      table([
        { label: tr('Ticket'), get: (r) => r.ticket_no, class: 'is-strong' },
        { label: tr('Seat'), get: (r) => r.seat_nos || '\u2014' },
        { label: tr('From'), get: (r) => r.from_stop },
        { label: tr('To'), get: (r) => r.to_stop },
        { label: tr('Who'), get: (r) => r.passenger_name
            || tr('{n} travelling', { n: r.adults + r.children + r.seniors + r.students }) },
        { label: tr('Mobile'), get: (r) => prettyMobile(r.mobile) },
        { label: tr('Fare'), align: 'right', get: (r) => money(r.total_fare) }
      ], rows, {
        empty: tr('Nobody has boarded yet.'),
        rowClick: can('bus_ticket_cancel')
          ? (r) => cancelTicketDialog(r, () => manifestDialog(tripId))
          : null
      })
  ]);

  modal({
    title: tr('Who is on board'),
    width: '680px',
    body: sheetBody,
    actions: [
      { label: tr('Close'), class: 'btn--ghost' },
      { label: tr('Print'), class: 'btn--primary',
        onClick: () => printNode(sheetBody, tr('Who is on board')) }
    ]
  });
}

async function cancelTicketDialog(ticket, onDone) {
  const reason = input({ placeholder: tr('Why is it being cancelled?') });
  const refund = input({ type: 'number', inputmode: 'decimal',
                         value: String(ticket.total_fare) });

  modal({
    title: tr('Cancel ticket {no}', { no: ticket.ticket_no }),
    body: el('div', {}, [
      el('p', { class: 'modal__text',
                text: tr('{from} to {to}, {amount}.', {
                  from: ticket.from_stop, to: ticket.to_stop,
                  amount: money(ticket.total_fare) }) }),
      field(tr('Reason'), reason),
      field(tr('Refund'), refund)
    ]),
    actions: [
      { label: tr('Keep it'), class: 'btn--ghost' },
      {
        label: tr('Cancel the ticket'), class: 'btn--danger',
        onClick: async (done) => {
          if (!reason.value.trim()) { toastErr(tr('Say why it is being cancelled.')); return; }
          try {
            const res = await api.request('bus_ticket_cancel', {
              ticket_id: ticket.ticket_id, reason: reason.value.trim(),
              refund_amount: Number(refund.value) || 0
            });
            toastOk(tr('Cancelled. {amount} refunded.',
                       { amount: money(res.refund_amount || 0) }));
            done(true);
            if (onDone) onDone();
          } catch (err) { toastErr(err.message); }
        }
      }
    ]
  });
}

async function closeTripDialog(trip, onDone) {
  const km = input({ type: 'number', inputmode: 'numeric', placeholder: tr('Closing km') });

  modal({
    title: tr('Close trip {no}', { no: trip.trip_no }),
    body: el('div', {}, [
      el('p', { class: 'modal__text',
                text: tr('Once it is closed no more tickets can be sold on it, and the takings are final.') }),
      field(tr('Closing km'), km)
    ]),
    actions: [
      { label: tr('Not yet'), class: 'btn--ghost' },
      {
        label: tr('Close it'), class: 'btn--primary',
        onClick: async (done) => {
          try {
            const res = await api.request('bus_trip_close', {
              trip_id: trip.trip_id, closing_km: Number(km.value) || 0
            });
            done(true);
            waybillDialog(res);
            if (onDone) onDone();
          } catch (err) { toastErr(err.message); }
        }
      }
    ]
  });
}

function waybillDialog(w) {
  const rows = Object.keys(w.by_payment_mode || {});
  const body = el('div', {}, [
      el('div', { class: 'grid grid--stats mb-3' }, [
        el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: tr('Tickets') }),
          el('p', { class: 'mini__value', text: String(w.tickets) })
        ]),
        el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: tr('Passengers') }),
          el('p', { class: 'mini__value', text: String(w.passengers) })
        ]),
        el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: tr('Collected') }),
          el('p', { class: 'mini__value', text: money(w.collection_total) })
        ]),
        el('div', { class: 'mini' }, [
          el('p', { class: 'mini__label', text: tr('Km run') }),
          el('p', { class: 'mini__value', text: String(w.km_run) })
        ])
      ]),
      rows.length ? el('div', { class: 'card' }, [
        el('h3', { text: tr('By payment') }),
        el('div', { class: 'mt-2' }, rows.map((k) =>
          el('div', { class: 'row', style: 'justify-content:space-between' }, [
            el('span', { text: k }), el('strong', { text: money(w.by_payment_mode[k]) })
          ])))
      ]) : null
  ]);

  modal({
    title: tr('Trip {no} closed', { no: w.trip_no }),
    body: body,
    actions: [
      { label: tr('Print the waybill'), class: 'btn--ghost',
        onClick: () => printNode(body, tr('Trip {no}', { no: w.trip_no })) },
      { label: tr('Done'), class: 'btn--primary' }
    ]
  });
}

async function tripDialog(existing, onDone) {
  let routes = [];
  let buses = [];
  try {
    const [r, b] = await Promise.all([
      api.request('bus_routes_list', {}),
      api.request('bus_fleet_list', {})
    ]);
    routes = list(r, 'routes');
    buses = list(b, 'buses');
  } catch (err) {
    toastErr(err.message);
    return;
  }
  if (!routes.length || !buses.length) {
    toastErr(!routes.length ? tr('Add a route first.') : tr('Add a bus first.'));
    return;
  }

  const route = select(routes.map((r) => ({ value: r.route_id, label: r.route_name })),
                       { value: existing ? existing.route_id : routes[0].route_id });
  const bus = select(buses.map((b) => ({
    value: b.bus_id, label: `${b.reg_no} \u00b7 ${b.seats} ${tr('seats')}` })),
    { value: existing ? existing.bus_id : buses[0].bus_id });
  const date = input({ type: 'date', value: existing ? existing.service_date : todayStr() });
  const depart = input({ type: 'time', value: existing ? existing.depart_at : '' });
  const conductor = input({ value: existing ? existing.conductor_name : '' });
  const driver = input({ value: existing ? existing.driver_name : '' });
  const km = input({ type: 'number', inputmode: 'numeric',
                     value: existing ? String(existing.opening_km || '') : '' });

  modal({
    title: existing ? tr('Trip {no}', { no: existing.trip_no }) : tr('Schedule a trip'),
    width: '560px',
    body: el('div', {}, [
      field(tr('Route'), route),
      field(tr('Bus'), bus),
      el('div', { class: 'field-row' }, [field(tr('Day'), date), field(tr('Leaves at'), depart)]),
      el('div', { class: 'field-row' }, [
        field(tr('Conductor'), conductor), field(tr('Driver'), driver)
      ]),
      field(tr('Opening km'), km)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      {
        label: tr('Save'), class: 'btn--primary',
        onClick: async (done) => {
          try {
            await api.request('bus_trip_save', {
              trip_id: existing ? existing.trip_id : '',
              route_id: route.value, bus_id: bus.value,
              service_date: date.value, depart_at: depart.value,
              conductor_name: conductor.value.trim(),
              driver_name: driver.value.trim(),
              opening_km: Number(km.value) || 0
            });
            toastOk(tr('Trip saved.'));
            done(true);
            if (onDone) onDone();
          } catch (err) { toastErr(err.message); }
        }
      }
    ]
  });
}

async function busDialog(existing, onDone) {
  const reg = input({ value: existing ? existing.reg_no : '',
                      placeholder: tr('HP01A1234'), maxlength: '13' });
  reg.addEventListener('input', () => {
    reg.value = reg.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });
  const type = select([
    { value: 'SEATER', label: tr('Seater') },
    { value: 'SEMI_SLEEPER', label: tr('Semi-sleeper') },
    { value: 'SLEEPER', label: tr('Sleeper') },
    { value: 'AC_SEATER', label: tr('AC seater') },
    { value: 'AC_SLEEPER', label: tr('AC sleeper') }
  ], { value: existing ? existing.bus_type : 'SEATER' });
  const layout = select([
    { value: '2+2', label: tr('2 + 2 (four across)') },
    { value: '2+1', label: tr('2 + 1 (three across)') },
    { value: '3+2', label: tr('3 + 2 (five across)') },
    { value: '1+1', label: tr('1 + 1 (two across)') }
  ], { value: existing ? existing.seat_layout : '2+2' });
  const rows = input({ type: 'number', inputmode: 'numeric',
                       value: existing ? String(existing.seat_rows || '') : '10' });
  const driver = input({ value: existing ? existing.driver_name : '' });
  const driverMobile = input({ type: 'tel', value: existing ? existing.driver_mobile : '' });
  const conductor = input({ value: existing ? existing.conductor_name : '' });
  const conductorMobile = input({ type: 'tel',
                                  value: existing ? existing.conductor_mobile : '' });
  const count = el('p', { class: 'faint' });

  function recount() {
    const parts = String(layout.value).split('+');
    const per = (Number(parts[0]) || 0) + (Number(parts[1]) || 0);
    const n = per * (Number(rows.value) || 0);
    count.textContent = tr('That makes {n} seats.', { n: n });
  }
  layout.addEventListener('change', recount);
  rows.addEventListener('input', recount);
  recount();

  modal({
    title: existing ? existing.reg_no : tr('Add a bus'),
    width: '560px',
    body: el('div', {}, [
      field(tr('Registration number'), reg),
      el('div', { class: 'field-row' }, [field(tr('Type'), type), field(tr('Layout'), layout)]),
      field(tr('Rows of seats'), rows),
      count,
      el('div', { class: 'field-row mt-3' }, [
        field(tr('Driver'), driver), field(tr('Driver\u2019s mobile'), driverMobile)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Conductor'), conductor),
        field(tr('Conductor\u2019s mobile'), conductorMobile)
      ])
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      {
        label: tr('Save'), class: 'btn--primary',
        onClick: async (done) => {
          try {
            await api.request('bus_save', {
              bus_id: existing ? existing.bus_id : '',
              reg_no: reg.value.trim(), bus_type: type.value,
              seat_layout: layout.value, seat_rows: Number(rows.value) || 0,
              driver_name: driver.value.trim(),
              driver_mobile: normalizeMobile(driverMobile.value),
              conductor_name: conductor.value.trim(),
              conductor_mobile: normalizeMobile(conductorMobile.value)
            });
            toastOk(tr('Bus saved.'));
            done(true);
            if (onDone) onDone();
          } catch (err) { toastErr(err.message); }
        }
      }
    ]
  });
}

/**
 * The route: its stops, and the fare between every pair of stages.
 *
 * The fare grid is drawn from the stages the stops actually use, so an
 * operator fills in the same grid the state publishes rather than
 * inventing pairs. A blank box is not a free journey - it is a journey
 * that cannot be sold, which is the safe way round.
 */
async function routeDialog(existing, onDone) {
  const name = input({ value: existing ? existing.route_name : '' });
  const code = input({ value: existing ? existing.route_code : '' });
  const stopsBox = el('div', { class: 'stops' });
  const fareBox = el('div', { class: 'mt-3' });

  let stops = existing && existing.stops.length
    ? existing.stops.map((s) => ({ stop_name: s.stop_name, stage_no: s.stage_no,
                                   km_from_start: s.km_from_start,
                                   minutes_from_start: s.minutes_from_start }))
    : [{ stop_name: '', stage_no: 1, km_from_start: 0, minutes_from_start: 0 },
       { stop_name: '', stage_no: 2, km_from_start: 0, minutes_from_start: 0 }];

  const fares = {};
  if (existing) {
    for (const f of existing.fares) {
      fares[`${Math.min(f.from_stage, f.to_stage)}-${Math.max(f.from_stage, f.to_stage)}-${f.fare_type}`]
        = f.amount;
    }
  }

  function paintStops() {
    clear(stopsBox);
    stops.forEach((s, i) => {
      const nm = input({ value: s.stop_name, placeholder: tr('Stop name') });
      const stage = input({ type: 'number', inputmode: 'numeric',
                            value: String(s.stage_no), style: 'max-width:5rem' });
      const km = input({ type: 'number', inputmode: 'decimal',
                         value: String(s.km_from_start || ''), style: 'max-width:6rem' });
      nm.addEventListener('input', () => { s.stop_name = nm.value; });
      stage.addEventListener('input', () => {
        s.stage_no = Number(stage.value) || 1;
        paintFares();
      });
      km.addEventListener('input', () => { s.km_from_start = Number(km.value) || 0; });
      stopsBox.appendChild(el('div', { class: 'stops__row' }, [
        el('span', { class: 'stops__n', text: String(i + 1) }),
        nm,
        el('span', { class: 'stops__cap', text: tr('Stage') }), stage,
        el('span', { class: 'stops__cap', text: tr('km') }), km,
        el('button', {
          class: 'icon-btn', type: 'button', html: '&times;',
          'aria-label': tr('Remove this stop'),
          onClick: () => {
            if (stops.length <= 2) { toastErr(tr('A route needs at least two stops.')); return; }
            stops.splice(i, 1);
            paintStops();
            paintFares();
          }
        })
      ]));
    });
    stopsBox.appendChild(el('button', {
      class: 'btn btn--sm mt-2', type: 'button', text: tr('Add a stop'),
      onClick: () => {
        const last = stops[stops.length - 1];
        stops.push({ stop_name: '', stage_no: (last ? last.stage_no : 0) + 1,
                     km_from_start: 0, minutes_from_start: 0 });
        paintStops();
        paintFares();
      }
    }));
  }

  function paintFares() {
    const stages = [];
    for (const s of stops) {
      const n = Number(s.stage_no) || 1;
      if (stages.indexOf(n) === -1) stages.push(n);
    }
    stages.sort((a, b) => a - b);

    clear(fareBox);
    if (stages.length < 2) {
      fareBox.appendChild(el('p', { class: 'faint',
        text: tr('Give the stops at least two different stages, and the fare grid appears here.') }));
      return;
    }
    fareBox.appendChild(el('p', { class: 'field__label',
      text: tr('Adult fare between stages') }));
    const rows = [];
    for (let i = 0; i < stages.length; i++) {
      for (let j = i + 1; j < stages.length; j++) {
        const key = `${stages[i]}-${stages[j]}-ADULT`;
        const box = input({ type: 'number', inputmode: 'decimal',
                            value: fares[key] === undefined ? '' : String(fares[key]),
                            placeholder: '0', style: 'max-width:6rem' });
        box.addEventListener('input', () => {
          if (box.value === '') delete fares[key];
          else fares[key] = Number(box.value) || 0;
        });
        rows.push(el('div', { class: 'stops__row' }, [
          el('span', { text: tr('Stage {a} \u2192 stage {b}', { a: stages[i], b: stages[j] }) }),
          box
        ]));
      }
    }
    fareBox.appendChild(el('div', { class: 'mt-2' }, rows));
    fareBox.appendChild(el('p', { class: 'faint mt-2',
      text: tr('A box left blank means that journey cannot be sold. Children travel at half unless a fare says otherwise.') }));
  }

  modal({
    title: existing ? existing.route_name : tr('Add a route'),
    width: '620px',
    body: el('div', {}, [
      el('div', { class: 'field-row' }, [
        el('div', { style: 'flex:2 1 220px' }, [field(tr('Route name'), name)]),
        field(tr('Code'), code)
      ]),
      el('p', { class: 'field__label mt-3', text: tr('Stops, in the order the bus passes them') }),
      stopsBox,
      fareBox
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      {
        label: tr('Save'), class: 'btn--primary',
        onClick: async (done) => {
          const clean = stops.filter((s) => String(s.stop_name).trim());
          if (clean.length < 2) { toastErr(tr('A route needs at least two stops.')); return; }
          const fareRows = Object.keys(fares).map((k) => {
            const [a, b, type] = k.split('-');
            return { from_stage: Number(a), to_stage: Number(b),
                     fare_type: type, amount: fares[k] };
          });
          try {
            await api.request('bus_route_save', {
              route_id: existing ? existing.route_id : '',
              route_name: name.value.trim(), route_code: code.value.trim(),
              stops: clean, fares: fareRows
            });
            toastOk(tr('Route saved.'));
            done(true);
            if (onDone) onDone();
          } catch (err) { toastErr(err.message); }
        }
      }
    ]
  });

  paintStops();
  paintFares();
}

export function install() {
  registerView('BUS', {
    title: () => tr('Buses'),
    render: renderBus
  });
}

export default { install };
