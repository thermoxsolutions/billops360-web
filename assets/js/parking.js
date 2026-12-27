/*************************************************************************
 * TX360 - parking.js
 * -----------------------------------------------------------------------
 * Smart parking: gaadi andar, slot allot, fare quote, exit, monthly pass
 * aur shift handover.
 *
 * Fare ka poora hisaab server karta hai (slab, daily cap, grace, overnight
 * penalty, pass). Yahan sirf wahi dikhaya jaata hai jo server bhejta hai -
 * taaki gate par kabhi do alag rate na dikhein.
 *************************************************************************/

import { api, ApiError } from './api.js';
import { t as tr } from './i18n.js';
import * as localdb from './localdb.js';
import { registerView, shortcut } from './app.js';
import { can, canWrite, settingBool, whyNot } from './store.js';
import {
  appendAll, el, clear, input, select, field, table, money, badge, toastOk, toastErr,
  toastWarn, modal, emptyState, spinner, debounce, humanDuration,
  fmtDate, fmtDateTime, fmtTime, prettyVehicle, isVehicleNo, normalizeMobile,
  prettyMobile, todayStr, takeFocus, asDate
} from './core.js';
import { icon } from './icons.js';
import { printParkingTicket, openPrint } from './print.js';
import { outputButtons } from './outputs.js';
import { PARKING_CATEGORY_OPTIONS } from './consts.js';
import { scanOnce, scanSupported, onGun } from './scan.js';

function list(data, key) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data[key])) return data[key];
  return [];
}

/* ======================================================================
 * Main parking screen
 * ==================================================================== */

async function renderParking(mount, params, ctx) {
  let tab = params.tab || 'gate';
  let timer = null;

  const body = el('div', { class: 'mt-4' });
  const tabsRow = el('div', { class: 'tabs' });

  const TABS = [
    ['gate', tr('Gate')],
    ['live', tr('Parked now')],
    ['slots', tr('Slot map')],
    ['passes', tr('Monthly pass')],
    ['rates', tr('Rates')]
  ];

  function drawTabs() {
    clear(tabsRow);
    for (const [key, label] of TABS) {
      tabsRow.appendChild(el('button', {
        class: `tab${tab === key ? ' is-on' : ''}`, text: label,
        onClick: () => { tab = key; drawTabs(); draw(); }
      }));
    }
  }

  async function draw() {
    if (timer) { clearInterval(timer); timer = null; }
    clear(body).appendChild(spinner());
    try {
      if (tab === 'gate') await drawGate();
      else if (tab === 'live') { await drawLive(); timer = setInterval(() => drawLive().catch(() => {}), 30000); }
      else if (tab === 'slots') { await drawSlots(); timer = setInterval(() => drawSlots().catch(() => {}), 30000); }
      else if (tab === 'passes') await drawPasses();
      else await drawRates();
    } catch (err) {
      clear(body).appendChild(emptyState(tr('Could not load.'), err.message));
    }
  }

  /* ---------------- Gate ---------------- */
  /*
   * One number, one button.
   *
   * This used to ask the operator to decide: Check in, or Check out? At a
   * gate that is the wrong question to put to a person. They are holding
   * a ticket or looking at a plate, and the system already knows whether
   * that vehicle is inside - so it decides, and the operator presses the
   * one button either way. Getting it wrong used to mean a duplicate
   * ticket or a failed search; now there is nothing to get wrong.
   */
  async function drawGate() {
    const vehicle = input({ class: 'input input--big vehicle-input',
                            placeholder: tr('RJ14AB1234'), maxlength: '13',
                            autocomplete: 'off', spellcheck: 'false' });
    const mobile = input({ type: 'tel', placeholder: tr('Mobile (optional)') });
    const notes = input({ placeholder: tr('Note (optional)') });
    const result = el('div', { class: 'mt-4' });
    const recent = el('div', { class: 'mt-3' });

    /* A dropdown costs a tap, a scroll and a tap. At a gate in the rain,
       on a handheld, the type of vehicle is better as one tap. */
    let rates = [];
    let chosen = '';
    const typeRow = el('div', { class: 'chips chips--pick' });
    const ratesData = await api.tryRequest('parking_rates_list', {});
    rates = list(ratesData, 'rates');
    const types = rates.length
      ? rates.map((r) => ({ code: r.category_code,
                            name: r.category_name || r.category_code }))
      : PARKING_CATEGORY_OPTIONS.map((o) => ({ code: o.value, name: o.label }));
    chosen = types.length ? types[0].code : '';

    function drawTypes() {
      clear(typeRow);
      for (const t of types) {
        typeRow.appendChild(el('button', {
          class: `chip chip--pick${chosen === t.code ? ' is-on' : ''}`,
          type: 'button', text: t.name,
          onClick: () => { chosen = t.code; drawTypes(); takeFocus(vehicle); }
        }));
      }
    }
    drawTypes();

    vehicle.addEventListener('input', () => {
      vehicle.value = vehicle.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      action.textContent = tr('Check in or out');
    });

    /*
     * Ask the server what it knows, then do the only thing that makes
     * sense. A vehicle that is inside leaves; one that is not, enters.
     */
    async function doGate(query) {
      const v = (query || vehicle.value).trim();
      if (!v) { toastErr(tr('Enter or scan a vehicle number.')); vehicle.focus(); return; }

      clear(result).appendChild(spinner(tr('Checking\u2026')));
      let inside = [];
      try {
        const data = await api.request('parking_lookup', { query: v });
        inside = (data && data.tickets) || [];
      } catch (err) {
        /* Offline, the queue will carry an entry but cannot answer a
           lookup. Letting the vehicle in is the safe half: a ticket can
           be settled later, a barrier that will not open cannot. */
        if (!(err instanceof ApiError && err.isQueued)) {
          clear(result).appendChild(emptyState(tr('The search failed.'), err.message));
          return;
        }
      }

      if (inside.length) {
        clear(result);
        for (const hit of inside) result.appendChild(exitCard(hit, draw));
        return;
      }
      await doEntry(v);
    }

    async function doEntry(v) {
      if (!isVehicleNo(v)) {
        clear(result).appendChild(emptyState(
          tr('This vehicle is not inside, and that number does not look right.'),
          tr('Check the number. A ticket number or the last four digits also work.')));
        return;
      }
      if (!can('parking_entry') || !canWrite()) {
        clear(result).appendChild(emptyState(tr('This vehicle is not inside.'),
                                             whyNot('parking_entry')));
        return;
      }
      try {
        const data = await api.request('parking_entry', {
          vehicle_no: v, category_code: chosen,
          mobile: normalizeMobile(mobile.value), notes: notes.value.trim()
        });
        const ticket = data.ticket || data;
        toastOk(tr('Ticket {no} created.', { no: ticket.ticket_no || '' }));
        showTicket(ticket);
        if (settingBool('parking.print_ticket', true)) printParkingTicket(ticket, { auto: true });
        noteRecent(ticket);
        vehicle.value = ''; mobile.value = ''; notes.value = '';
        takeFocus(vehicle);
      } catch (err) {
        if (err instanceof ApiError && err.isQueued) {
          toastWarn(err.message);
          vehicle.value = ''; takeFocus(vehicle);
        } else toastErr(err.message);
      }
    }

    /* What just went in, so a wrong plate can be caught in the next
       few seconds rather than argued about at the exit. */
    const recentList = [];
    function noteRecent(ticket) {
      recentList.unshift(ticket);
      recentList.splice(4);
      drawRecent();
    }
    function drawRecent() {
      clear(recent);
      if (!recentList.length) return;
      recent.appendChild(el('p', { class: 'faint', text: tr('Just now') }));
      recent.appendChild(el('div', { class: 'chips mt-2' }, recentList.map((t) =>
        el('button', {
          class: 'chip', type: 'button',
          text: `${prettyVehicle(t.vehicle_no)} \u00b7 ${t.ticket_no || ''}`,
          onClick: () => { vehicle.value = t.vehicle_no || ''; doGate(); }
        }))));
    }

    function showTicket(ticket) {
      clear(result).appendChild(el('div', { class: 'card' }, [
        el('div', { class: 'row', style: 'justify-content:space-between' }, [
          el('h3', { text: prettyVehicle(ticket.vehicle_no) }),
          badge(tr('Inside'), 'ok')
        ]),
        el('div', { class: 'grid grid--stats mt-3' }, [
          tile(tr('Ticket'), ticket.ticket_no || '\u2014'),
          tile(tr('Slot'), ticket.slot_no || tr('Auto')),
          tile(tr('Type'), ticket.category_code || '\u2014'),
          tile(tr('Entry'), fmtTime(ticket.entry_at))
        ]),
        el('div', { class: 'btn-row mt-3' }, [
          el('button', { class: 'btn btn--sm', onClick: () => printParkingTicket(ticket) },
             [icon('print', 15), tr('Print the ticket')])
        ])
      ]));
    }

    async function doScan() {
      const code = await scanOnce({ title: tr('Scan the ticket') });
      if (code) { vehicle.value = ''; await doGate(code); }
    }

    vehicle.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); doGate(); }
    });

    const action = el('button', {
      class: 'btn btn--primary btn--lg', text: tr('Check in or out'),
      onClick: () => doGate()
    });

    shortcut('f2', () => vehicle.focus(), tr('Vehicle number'));
    shortcut('f3', () => doGate(), tr('Check in or out'));

    appendAll(clear(body), [
      el('div', { class: 'card' }, [
        field(tr('Vehicle or ticket number'), vehicle),
        el('p', { class: 'faint',
                  text: tr('Inside already? It checks out. Not inside? It checks in.') }),
        el('div', { class: 'mt-3' }, [
          el('p', { class: 'field__label', text: tr('Type') }), typeRow
        ]),
        el('div', { class: 'field-row mt-3' }, [
          field(tr('Mobile'), mobile), field(tr('Note'), notes)
        ]),
        el('div', { class: 'btn-row mt-3' }, [
          action,
          scanSupported() ? el('button', {
            class: 'btn btn--lg', onClick: doScan
          }, [icon('camera', 16), tr('Scan')]) : null
        ])
      ]),
      recent,
      result
    ]);
    onGun(vehicle, (code) => { vehicle.value = ''; doGate(code); });
    takeFocus(vehicle);
  }

  function tile(label, value) {
    return el('div', { class: 'stat' }, [
      el('p', { class: 'stat__label', text: label }),
      el('p', { class: 'stat__value', style: 'font-size:1.15rem', text: String(value) })
    ]);
  }

  function exitCard(hit, onDone) {
    const t = hit.ticket || hit;
    const quote = hit.quote || {};
    const mins = minutesIn(quote, t);

    return el('div', { class: 'card' }, [
      el('div', { class: 'row', style: 'justify-content:space-between' }, [
        el('h3', { text: hit.vehicle_display || prettyVehicle(t.vehicle_no) }),
        badge(t.status === 'PARKED' || !t.status ? tr('Inside') : t.status,
              t.status === 'PARKED' || !t.status ? 'warn' : 'ok')
      ]),
      el('div', { class: 'grid grid--stats mt-3' }, [
        tile(tr('Ticket'), t.ticket_no || '\u2014'),
        tile(tr('Slot'), t.slot_no || '\u2014'),
        tile(tr('Parked for'), humanDuration(mins)),
        tile(tr('Fare'), money(quote.total_fare || 0))
      ]),
      quote.free_reason ? el('p', { class: 'banner banner--ok mt-3',
                                    text: tr('Free: {why}', { why: quote.free_reason }) }) : null,
      hit.rate_note ? el('p', { class: 'faint mt-3', text: hit.rate_note }) : null,
      el('div', { class: 'btn-row mt-3' }, [
        can('parking_exit') ? el('button', {
          class: 'btn btn--primary', text: tr('Check out'),
          onClick: () => exitDialog(t, quote, onDone)
        }) : null,
        el('button', { class: 'btn btn--sm', onClick: () => printParkingTicket(t) },
           [icon('print', 15), tr('Ticket')]),
      ])
    ]);
  }

  /* ---------------- Live list ---------------- */
  async function drawLive() {
    /* The server calls them `parked`. This looked for `tickets`, found
       nothing, and said the yard was empty however many were in it. */
    const data = await api.request('parking_live_list', {}, { quiet: true });
    const rows = list(data, 'parked');
    appendAll(clear(body), [
      el('div', { class: 'grid grid--stats grid--three mb-3' }, [
        tile(tr('Inside now'), rows.length),
        tile(tr('Today\'s check-ins'), Number(data && data.today_entries) || 0),
        tile(tr('Overstayed'), Number(data && data.overstay_count) || 0)
      ]),
      rows.length ? el('div', { class: 'parked' }, rows.map(parkedCard))
                  : emptyState(tr('No vehicles inside right now.'))
    ]);
  }

  /** One vehicle in the yard: what it is, how long, what it owes, and the
      two things anybody wants to do about it. */
  function parkedCard(r) {
    const quote = { total_fare: r.running_fare, duration_minutes: r.minutes_parked };
    return el('article', { class: `parkedone${r.is_overstay ? ' is-late' : ''}` }, [
      el('div', { class: 'parkedone__top' }, [
        el('strong', { class: 'parkedone__no', text: r.vehicle_display || prettyVehicle(r.vehicle_no) }),
        el('strong', { class: 'parkedone__fare', text: r.has_pass ? tr('Pass') : money(r.running_fare) })
      ]),
      el('p', { class: 'parkedone__more', text: [r.category_name || r.category_code, r.slot_no,
        `${fmtTime(r.entry_at)} (${humanDuration(r.minutes_parked)})`].filter(Boolean).join(' \u00B7 ') }),
      el('div', { class: 'parkedone__act' }, [
        can('parking_exit') ? el('button', { class: 'btn btn--primary', type: 'button', text: tr('Check out'),
                                             onClick: () => exitDialog(r, quote, draw) }) : null,
        el('button', { class: 'btn', type: 'button', onClick: () => printParkingTicket(r) },
           [icon('print', 15), tr('Ticket')])
      ])
    ]);
  }

  /* ---------------- Slot map ---------------- */
  async function drawSlots() {
    const data = await api.request('parking_slot_grid', {}, { quiet: true });
    const grid = (data && data.grid) || [];
    clear(body);
    if (!grid.length) {
      body.appendChild(emptyState(tr('No slot map has been set up.'),
        tr('Set total slots for each category in the Rates tab.')));
      return;
    }
    for (const cat of grid) {
      const slots = cat.slots || [];
      const busy = slots.filter((s) => s.occupied || s.is_occupied).length;
      body.appendChild(el('div', { class: 'card mb-3' }, [
        el('div', { class: 'row', style: 'justify-content:space-between' }, [
          el('h3', { text: cat.category_name || cat.category_code }),
          el('span', { class: 'muted',
                       text: tr('{busy} of {total} occupied', { busy: busy, total: slots.length }) })
        ]),
        el('div', { class: 'slot-grid mt-3' }, slots.map((s) =>
          el('div', {
            class: `slot ${s.occupied || s.is_occupied ? 'is-busy' : 'is-free'}`,
            title: s.vehicle_display || tr('Free'),
            text: s.slot_no || s.slot || ''
          })))
      ]));
    }
  }

  /* ---------------- Passes ---------------- */
  async function drawPasses() {
    const search = input({ placeholder: tr('Vehicle number or name') });
    const out = el('div', { class: 'mt-3' });

    async function run() {
      clear(out).appendChild(spinner());
      const data = await api.request('parking_passes_list', { search: search.value.trim() });
      clear(out).appendChild(table([
        { label: tr('Vehicle'), get: (p) => prettyVehicle(p.vehicle_no), class: 'is-strong' },
        { label: tr('Name'), get: (p) => p.holder_name || '\u2014' },
        { label: tr('Mobile'), get: (p) => prettyMobile(p.mobile) },
        { label: tr('Type'), get: (p) => p.pass_type || '\u2014' },
        { label: tr('Valid'), get: (p) => `${fmtDateTime(p.start_date).split(',')[0]} \u2192 ${
            fmtDateTime(p.end_date).split(',')[0]}` },
        { label: tr('Status'), get: (p) => badge(p.status || '',
            String(p.status) === 'ACTIVE' ? 'ok' : 'err') },
        { label: tr('Amount'), get: (p) => money(p.amount), align: 'right' }
      ], list(data, 'passes'), {
        empty: tr('No passes.'),
        rowClick: (p) => passDialog(p, run)
      }));
    }

    search.addEventListener('input', debounce(run, 280));
    appendAll(clear(body), [
      el('div', { class: 'row' }, [
        el('div', { style: 'flex:1 1 280px' }, [field(tr('Search'), search)]),
        can('parking_pass_save') ? el('button', {
          class: 'btn btn--primary', onClick: () => passDialog(null, run)
        }, [icon('plus', 15), tr('New pass')]) : null
      ]), out]);
    await run();
  }

  /* ---------------- Rates ---------------- */
  async function drawRates() {
    const held = localdb.rows('parking_rates');
    const data = held.length ? { rates: held } : await api.request('parking_rates_list', {});
    clear(body).appendChild(table([
      { label: tr('Category'), get: (r) => r.category_name || r.category_code, class: 'is-strong' },
      { label: tr('Type'), get: (r) => r.rate_type || 'SLAB' },
      { label: tr('Base'), get: (r) => `${money(r.base_rate)} / ${r.base_hours || 0}h`,
        align: 'right' },
      { label: tr('Extra'), get: (r) => `${money(r.extra_per_hour)} /h`, align: 'right' },
      { label: tr('Daily cap'), get: (r) => Number(r.daily_max_cap) ? money(r.daily_max_cap) : '\u2014',
        align: 'right' },
      { label: tr('Grace'), get: (r) => `${Number(r.grace_minutes) || 0} min`, align: 'right' },
      { label: tr('Slots'), get: (r) => r.total_slots || '\u2014', align: 'right' },
      { label: tr('Pass /month'), get: (r) => Number(r.monthly_pass_rate)
          ? money(r.monthly_pass_rate) : '\u2014', align: 'right' }
    ], list(data, 'rates'), {
      empty: tr('No rates have been set.'),
      rowClick: (r) => rateDialog(r, draw)
    }));
  }

  ctx.setActions([
    el('button', { class: 'btn btn--sm', onClick: draw }, [icon('refresh', 15)]),
    can('parking_handover') ? el('button', {
      class: 'btn btn--sm', text: tr('Handover'), onClick: () => handoverDialog()
    }) : null,
    can('parking_rate_save') ? el('button', {
      class: 'btn btn--sm btn--primary', onClick: () => rateDialog(null, draw)
    }, [icon('plus', 15), tr('Rate')]) : null
  ]);

  drawTabs();
  appendAll(clear(mount), [tabsRow, body]);
  await draw();

  return () => { if (timer) clearInterval(timer); };
}

/* ======================================================================
 * Exit
 * ==================================================================== */

/** How long it has been in, as the server counted it or by the clock here. */
function minutesIn(quote, ticket) {
  if (quote && quote.duration_minutes !== undefined) return Number(quote.duration_minutes) || 0;
  return Math.max(0, (Date.now() - asDate(ticket.entry_at)) / 60000);
}

async function exitDialog(ticket, initialQuote, onDone) {
  const lostTicket = el('input', { type: 'checkbox' });
  const discount = input({ type: 'number', step: '0.01', class: 'input input--num', value: '' });
  const mode = select([
    { value: 'CASH', label: tr('Cash') },
    { value: 'UPI', label: tr('UPI') },
    { value: 'CARD', label: tr('Card') },
    { value: 'PASS', label: tr('Pass (free)') }
  ]);
  const notes = input({ placeholder: tr('Note (optional)') });
  const quoteBox = el('div', { class: 'ticket-box' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  function paint(quote) {
    const mins = minutesIn(quote, ticket);
    appendAll(clear(quoteBox), [
      row(tr('Vehicle'), prettyVehicle(ticket.vehicle_no)),
      row(tr('Parked for'), humanDuration(mins)),
      row('Base fare', money(quote.base_fare || 0)),
      Number(quote.extra_fare) ? row('Extra hours', money(quote.extra_fare)) : el('span'),
      Number(quote.overnight_penalty) ? row('Overnight', money(quote.overnight_penalty)) : el('span'),
      Number(quote.lost_ticket_fine) ? row('Lost ticket fine', money(quote.lost_ticket_fine)) : el('span'),
      Number(quote.discount) ? row(tr('Discount'), `- ${money(quote.discount)}`) : el('span'),
      el('div', { class: 'total-row total-row--grand' }, [
        el('span', { text: tr('To collect') }),
        el('span', { text: money(quote.total_fare || 0) })
      ]),
      quote.free_reason ? el('p', { class: 'faint mt-3', text: tr('Free: {why}', { why: quote.free_reason }) }) : null
    ]);
  }

  function row(label, value) {
    return el('div', { class: 'total-row' }, [
      el('span', { text: label }), el('span', { text: value })
    ]);
  }

  async function refreshQuote() {
    try {
      const data = await api.request('parking_quote', {
        ticket_id: ticket.ticket_id,
        lost_ticket: lostTicket.checked,
        discount: Number(discount.value) || 0
      }, { quiet: true });
      paint((data && data.quote) || {});
    } catch (err) { /* purana quote dikhta rahega */ }
  }

  lostTicket.addEventListener('change', refreshQuote);
  discount.addEventListener('input', debounce(refreshQuote, 320));

  paint(initialQuote || {});
  refreshQuote();

  modal({
    title: `Exit \u00B7 ${ticket.ticket_no || prettyVehicle(ticket.vehicle_no)}`,
    width: '520px',
    body: el('div', {}, [
      error, quoteBox,
      el('label', { class: 'check mt-3' }, [
        lostTicket, el('span', { text: tr('Ticket lost (a fine applies)') })
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Discount'), discount), field(tr('Payment'), mode)
      ]),
      field(tr('Note'), notes)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Confirm exit'), class: 'btn--primary', onClick: async (close) => {
          try {
            const data = await api.request('parking_exit', {
              ticket_id: ticket.ticket_id,
              lost_ticket: lostTicket.checked,
              discount: Number(discount.value) || 0,
              payment_mode: mode.value,
              notes: notes.value.trim()
            });
            close(true);
            toastOk(data.fare_display
              ? tr('Checked out \u00B7 {amount}', { amount: data.fare_display })
              : tr('Checked out.'));
            if (data.bill) openPrint(data, { auto: true });
            else printParkingTicket(Object.assign({}, ticket, {
              exit_at: new Date().toISOString(),
              net_amount: (data.fare && data.fare.total_fare) || 0,
              print: data.print
            }), { auto: true });
            if (onDone) onDone();
          } catch (err) {
            if (err instanceof ApiError && err.isQueued) {
              close(true); toastWarn(err.message); if (onDone) onDone(); return;
            }
            error.textContent = err.message;
            error.style.display = 'block';
          }
        } }
    ]
  });
}

/* ======================================================================
 * Pass / rate / handover dialogs
 * ==================================================================== */

function passDialog(existing, onSave) {
  const p = existing || {};
  const vehicle = input({ class: 'input vehicle-input', value: p.vehicle_no || '' });
  const holder = input({ value: p.holder_name || '' });
  const mobile = input({ type: 'tel', value: p.mobile || '' });
  const category = select(PARKING_CATEGORY_OPTIONS, { value: p.category_code || '' });
  const passType = select([
    { value: 'MONTHLY', label: tr('Monthly') },
    { value: 'WEEKLY', label: tr('Weekly') }
  ], { value: p.pass_type || 'MONTHLY' });
  const startDate = input({ type: 'date', value: p.start_date || todayStr() });
  const amount = input({ type: 'number', step: '0.01', class: 'input input--num',
                         value: p.amount || '' });
  const mode = select([
    { value: 'CASH', label: tr('Cash') }, { value: 'UPI', label: tr('UPI') },
    { value: 'CARD', label: tr('Card') }
  ]);
  const notes = input({ value: p.notes || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  vehicle.addEventListener('input', () => {
    vehicle.value = vehicle.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });

  modal({
    title: existing ? 'Pass edit' : tr('New monthly pass'), width: '560px',
    body: el('div', {}, [
      error,
      field(tr('Vehicle number'), vehicle),
      el('div', { class: 'field-row' }, [field(tr('Name'), holder), field(tr('Mobile'), mobile)]),
      el('div', { class: 'field-row' }, [field(tr('Type'), category), field(tr('Pass'), passType)]),
      el('div', { class: 'field-row' }, [
        field(tr('Start date'), startDate), field(tr('Amount'), amount), field(tr('Payment'), mode)
      ]),
      field(tr('Note'), notes)
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!isVehicleNo(vehicle.value)) {
            error.textContent = tr('That vehicle number does not look right.');
            error.style.display = 'block'; return;
          }
          try {
            await api.request('parking_pass_save', {
              pass_id: p.pass_id || '',
              vehicle_no: vehicle.value.trim(),
              holder_name: holder.value.trim(),
              mobile: normalizeMobile(mobile.value),
              category_code: category.value,
              pass_type: passType.value,
              start_date: startDate.value,
              amount: Number(amount.value) || 0,
              payment_mode: mode.value,
              notes: notes.value.trim()
            });
            toastOk(tr('Pass saved.'));
            close(true); onSave();
          } catch (err) {
            error.textContent = err.message; error.style.display = 'block';
          }
        } }
    ]
  });
}

function rateDialog(existing, onSave) {
  const r = existing || {};
  const code = input({ value: r.category_code || '', maxlength: '8',
                       style: 'text-transform:uppercase' });
  const name = input({ value: r.category_name || '' });
  const rateType = select([
    { value: 'SLAB', label: tr('Slab (base + per hour)') },
    { value: 'FLAT', label: tr('Flat (one rate)') }
  ], { value: r.rate_type || 'SLAB' });
  const num = (v) => input({ type: 'number', step: '0.01', class: 'input input--num',
                             value: v === undefined || v === null ? '' : String(v) });
  const baseRate = num(r.base_rate);
  const baseHours = num(r.base_hours);
  const extra = num(r.extra_per_hour);
  const flat = num(r.flat_rate);
  const cap = num(r.daily_max_cap);
  const grace = num(r.grace_minutes);
  const overnight = num(r.overnight_penalty);
  const lostFine = num(r.lost_ticket_fine);
  const slots = num(r.total_slots);
  const prefix = input({ value: r.slot_prefix || '', maxlength: '4',
                         style: 'text-transform:uppercase' });
  const monthly = num(r.monthly_pass_rate);
  const weekly = num(r.weekly_pass_rate);
  const nightFrom = input({ type: 'time', value: r.night_from || '' });
  const nightTo = input({ type: 'time', value: r.night_to || '' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });

  modal({
    title: existing ? 'Rate edit' : tr('New parking category'), width: '680px',
    body: el('div', {}, [
      error,
      el('div', { class: 'field-row' }, [
        field(tr('Code'), code, { hint: tr('For example 2W, 4W, SUV') }), field(tr('Name'), name),
        field(tr('Rate type'), rateType)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Base rate'), baseRate), field(tr('Base hours'), baseHours),
        field(tr('Extra / hour'), extra)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Flat rate'), flat, { hint: tr('Only for the FLAT type') }),
        field(tr('Daily cap'), cap, { hint: tr('Maximum in a day') }),
        field(tr('Grace minutes'), grace)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Overnight penalty'), overnight),
        field(tr('Lost ticket fine'), lostFine)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Night from'), nightFrom), field(tr('Night to'), nightTo)
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Total slots'), slots), field(tr('Slot prefix'), prefix, { hint: tr('For example A, B2') })
      ]),
      el('div', { class: 'field-row' }, [
        field(tr('Monthly pass'), monthly), field(tr('Weekly pass'), weekly)
      ])
    ]),
    actions: [
      { label: tr('Cancel'), class: 'btn--ghost' },
      { label: tr('Save'), class: 'btn--primary', onClick: async (close) => {
          if (!code.value.trim()) {
            error.textContent = tr('Enter a category code.');
            error.style.display = 'block'; return;
          }
          const n = (node) => Number(node.value) || 0;
          try {
            await api.request('parking_rate_save', {
              category_code: code.value.trim().toUpperCase(),
              category_name: name.value.trim() || code.value.trim().toUpperCase(),
              rate_type: rateType.value,
              base_rate: n(baseRate), base_hours: n(baseHours),
              extra_per_hour: n(extra), flat_rate: n(flat),
              daily_max_cap: n(cap), grace_minutes: n(grace),
              overnight_penalty: n(overnight), lost_ticket_fine: n(lostFine),
              total_slots: n(slots), slot_prefix: prefix.value.trim().toUpperCase(),
              monthly_pass_rate: n(monthly), weekly_pass_rate: n(weekly),
              night_from: nightFrom.value, night_to: nightTo.value,
              is_active: true
            });
            toastOk(tr('Rate saved.'));
            close(true); onSave();
          } catch (err) {
            error.textContent = err.message; error.style.display = 'block';
          }
        } }
    ]
  });
}

function handoverDialog() {
  const from = input({ type: 'date', value: todayStr() });
  const to = input({ type: 'date', value: todayStr() });
  const allOps = el('input', { type: 'checkbox' });
  allOps.checked = true;
  const out = el('div', { class: 'mt-3' });
  let sheet = null;

  async function run() {
    sheet = null;
    clear(out).appendChild(spinner());
    try {
      const data = await api.request('parking_handover', {
        from: from.value, to: to.value, all_operators: allOps.checked
      });
      const s = (data && data.summary) || {};
      const people = list(data, 'operators');
      const left = list(data, 'tickets');

      /* What is on the screen and what goes on paper, from one place, so
         the slip that is signed says what the dialog said. */
      sheet = {
        title: tr('Shift handover'),
        sub: [from.value === to.value ? fmtDate(from.value)
                : `${fmtDate(from.value)} - ${fmtDate(to.value)}`,
              allOps.checked ? tr('All operators') : (people[0] && people[0].full_name) || ''].filter(Boolean),
        pairs: [
          { label: tr('Entries'), value: Number(s.entries) || 0, type: 'int' },
          { label: tr('Exits'), value: Number(s.exits) || 0, type: 'int' },
          { label: tr('Still inside'), value: Number(s.still_parked) || 0, type: 'int' },
          { label: tr('Cash'), value: Number(s.cash) || 0, type: 'money' },
          { label: tr('UPI'), value: Number(s.upi) || 0, type: 'money' },
          { label: tr('Card'), value: Number(s.card) || 0, type: 'money' },
          { label: tr('Collection'), value: Number(s.collected) || 0, type: 'money', strong: true }
        ],
        tables: [{
          title: tr('By operator'),
          cols: [{ label: tr('Operator'), type: 'text' }, { label: tr('In'), type: 'int' },
                 { label: tr('Out'), type: 'int' }, { label: tr('Cash'), type: 'money' },
                 { label: tr('UPI'), type: 'money' }, { label: tr('Total'), type: 'money', key: 'total' }],
          rows: people.map((o) => [o.full_name, o.entries, o.exits, o.cash, o.upi, o.total])
        }, {
          title: tr('Vehicles that left'),
          cols: [{ label: tr('Vehicle'), type: 'text' }, { label: tr('Out at'), type: 'text' },
                 { label: tr('Paid by'), type: 'text' }, { label: tr('Fare'), type: 'money', key: 'amount' }],
          rows: left.map((t) => [t.vehicle, fmtTime(t.exit_at), t.payment_mode || '', t.total_fare])
        }].filter((t) => t.rows.length),
        notes: [`${tr('Handed over by')} ____________________`, `${tr('Received by')} ____________________`]
      };

      appendAll(clear(out), [
        outputButtons(() => sheet),
        el('div', { class: 'grid grid--stats grid--three mb-3 mt-3' }, sheet.pairs.map((p) =>
          el('div', { class: 'stat' }, [
            el('p', { class: 'stat__label', text: p.label }),
            el('p', { class: 'stat__value', style: 'font-size:1.15rem',
                      text: p.type === 'money' ? money(p.value) : String(p.value) })
          ]))),
        table([
          { label: tr('Operator'), get: (o) => o.full_name, class: 'is-strong' },
          { label: tr('Entries'), get: (o) => o.entries, align: 'right' },
          { label: tr('Exits'), get: (o) => o.exits, align: 'right' },
          { label: tr('Cash'), get: (o) => money(o.cash), align: 'right' },
          { label: tr('UPI'), get: (o) => money(o.upi), align: 'right' },
          { label: tr('Total'), get: (o) => money(o.total), align: 'right', class: 'is-strong' }
        ], people, { empty: tr('No activity in this range.') })
      ]);
    } catch (err) {
      clear(out).appendChild(emptyState(tr('Could not load the handover.'), err.message));
    }
  }

  [from, to, allOps].forEach((n) => n.addEventListener('change', run));

  modal({
    title: tr('Shift handover'), width: '720px',
    body: el('div', {}, [
      el('div', { class: 'field-row field-row--2' }, [field(tr('From'), from), field(tr('To'), to)]),
      el('label', { class: 'check' }, [allOps, el('span', { text: tr('All operators') })]),
      out
    ]),
    actions: [{ label: tr('Close'), class: 'btn--ghost' }]
  });
  run();
}

/* ======================================================================
 * Register
 * ==================================================================== */

export function install() {
  registerView('PARKING', {
    title: 'Parking', subtitle: 'F3 = check in, F4 = check out',
    guard: 'parking_live_list', render: renderParking
  });
}

export default { install };
