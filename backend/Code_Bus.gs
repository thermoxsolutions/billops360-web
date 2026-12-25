/*************************************************************************
 * BillOps360 - Code_Bus.gs
 * -----------------------------------------------------------------------
 * Bus ticketing, in the two shapes an Indian operator actually works in.
 *
 * A conductor standing in a moving bus wants three taps: where you got
 * on, where you are getting off, how many of you. The fare is not
 * negotiable and not typed - it comes from the stage table the operator
 * filed, so the same journey costs the same whoever is holding the
 * machine. The ticket prints and the bus moves on.
 *
 * A clerk at a counter is doing something else: selling a named seat on
 * a trip that leaves tomorrow, to a passenger with a phone number, which
 * may later be cancelled and refunded. Same fares, same routes, but a
 * seat can only be sold once and that has to hold even when two clerks
 * sell at the same moment.
 *
 * Both write one row to Bus_Tickets. The difference is only whether a
 * seat is named on it, which is why there is one issue path and not two.
 *
 * Fares are held between STAGES, not stops. Several stops commonly share
 * a stage, and the fare table the state publishes is a stage-to-stage
 * grid - so keeping stops and fares apart is what lets an operator add a
 * halt without re-filing every fare.
 *************************************************************************/

/* ======================================================================
 * Shared reads
 * ==================================================================== */

/** Routes, with their stops and fares attached. Cached per request. */
function busRoutesCached_(ctx) {
  if (ctx._busRoutes) return ctx._busRoutes;
  ctx._busRoutes = ctx.repo.readAll(TT.BUS_ROUTES);
  return ctx._busRoutes;
}

function busRouteById_(ctx, routeId) {
  var rows = busRoutesCached_(ctx);
  for (var i = 0; i < rows.length; i++) {
    if (str_(rows[i].route_id) === str_(routeId)) return rows[i];
  }
  return null;
}

/** The stops of one route, in the order the bus passes them. */
function busStopsOf_(ctx, routeId) {
  var all = ctx._busStops || (ctx._busStops = ctx.repo.readAll(TT.BUS_STOPS));
  var mine = [];
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].route_id) === str_(routeId) && all[i].is_active !== false) {
      mine.push(all[i]);
    }
  }
  mine.sort(function (a, b) { return num_(a.seq) - num_(b.seq); });
  return mine;
}

function busFaresOf_(ctx, routeId) {
  var all = ctx._busFares || (ctx._busFares = ctx.repo.readAll(TT.BUS_FARES));
  var mine = [];
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].route_id) === str_(routeId) && all[i].is_active !== false) {
      mine.push(all[i]);
    }
  }
  return mine;
}

function busById_(ctx, busId) {
  var all = ctx._buses || (ctx._buses = ctx.repo.readAll(TT.BUSES));
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].bus_id) === str_(busId)) return all[i];
  }
  return null;
}

function busTripById_(ctx, tripId) {
  var all = ctx.repo.readAll(TT.BUS_TRIPS);
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].trip_id) === str_(tripId)) return all[i];
  }
  return null;
}

/** Every ticket on a trip that still counts - cancelled ones do not. */
function busTicketsOfTrip_(ctx, tripId) {
  var all = ctx.repo.readAll(TT.BUS_TICKETS);
  var mine = [];
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].trip_id) === str_(tripId)
        && str_(all[i].status) !== 'CANCELLED') {
      mine.push(all[i]);
    }
  }
  return mine;
}

/* ======================================================================
 * The seat map
 * ==================================================================== */

/**
 * Seat numbers a bus has, from its layout.
 *
 * `seat_layout` is written the way an operator describes a bus out loud:
 * "2+2" or "2+1", with `seat_rows` rows of it. That is enough to name
 * every seat without asking anyone to draw a plan. A sleeper has the
 * same arrangement twice, once per deck, and the upper deck's seats are
 * suffixed so a passenger can be told which ladder to use.
 */
function busSeatNumbers_(bus) {
  var layout = str_(bus && bus.seat_layout) || '2+2';
  var parts = layout.split('+');
  var left = num_(parts[0]) || 2;
  var right = num_(parts[1]) || 2;
  var perRow = left + right;
  var rows = num_(bus && bus.seat_rows) || 0;
  if (!rows) {
    var total = num_(bus && bus.total_seats) || 0;
    rows = perRow ? Math.ceil(total / perRow) : 0;
  }

  var decks = bus && bus.has_upper_deck ? ['L', 'U'] : [''];
  var seats = [];
  var cap = num_(bus && bus.total_seats) || 0;

  for (var d = 0; d < decks.length; d++) {
    for (var r = 1; r <= rows; r++) {
      for (var c = 0; c < perRow; c++) {
        /* A, B then the aisle, then C, D - the way they are painted on
           the frame, so a passenger reading the ticket finds the seat. */
        var letter = String.fromCharCode(65 + c);
        var no = String(r) + letter + decks[d];
        seats.push({
          seat_no: no,
          row: r,
          col: c,
          deck: decks[d] || 'L',
          /* Which side of the aisle, so a screen can draw the gap. */
          aisle_after: (c === left - 1)
        });
      }
    }
  }
  if (cap && seats.length > cap) seats = seats.slice(0, cap);
  return seats;
}

/** Which seats on this trip are already sold, and to whom. */
function busSeatStateOf_(ctx, trip, bus) {
  var seats = busSeatNumbers_(bus);
  var taken = {};
  var tickets = busTicketsOfTrip_(ctx, trip.trip_id);

  for (var i = 0; i < tickets.length; i++) {
    var t = tickets[i];
    var nos = str_(t.seat_nos).split(',');
    for (var j = 0; j < nos.length; j++) {
      var no = str_(nos[j]).trim();
      if (!no) continue;
      taken[no] = {
        ticket_no: str_(t.ticket_no),
        passenger_name: str_(t.passenger_name),
        to_stop: str_(t.to_stop)
      };
    }
  }

  for (var k = 0; k < seats.length; k++) {
    var hit = taken[seats[k].seat_no];
    seats[k].occupied = !!hit;
    if (hit) {
      seats[k].ticket_no = hit.ticket_no;
      seats[k].passenger_name = hit.passenger_name;
      seats[k].to_stop = hit.to_stop;
    }
  }
  return seats;
}

/* ======================================================================
 * The fare
 * ==================================================================== */

/**
 * What one journey costs, broken down by who is travelling.
 *
 * The whole point of filing a stage table is that nobody at the sharp
 * end gets to decide a price, so this never guesses: a pair of stages
 * with no fare filed is an error the operator must fix, not a zero that
 * quietly lets a passenger ride free.
 *
 * Fares are symmetric by design - a stage table filed one way round is
 * read the other way too, because an operator should not have to enter
 * the return leg of every pair by hand.
 */
function busFareFor_(ctx, routeId, fromStage, toStage, counts) {
  var fares = busFaresOf_(ctx, routeId);
  var from = num_(fromStage);
  var to = num_(toStage);
  if (from === to) {
    throw appError_(CODE.VALIDATION_ERROR, 'Boarding and destination are the same stop.');
  }

  var lo = Math.min(from, to);
  var hi = Math.max(from, to);
  var byType = {};
  for (var i = 0; i < fares.length; i++) {
    var f = fares[i];
    var a = Math.min(num_(f.from_stage), num_(f.to_stage));
    var b = Math.max(num_(f.from_stage), num_(f.to_stage));
    if (a === lo && b === hi) byType[str_(f.fare_type) || 'ADULT'] = num_(f.amount);
  }

  if (byType.ADULT === undefined) {
    throw appError_(CODE.VALIDATION_ERROR,
      'No fare is filed between stage ' + lo + ' and stage ' + hi +
      '. Add it under Routes before selling this journey.');
  }

  /* Half fare for a child and for a student is the usual rule, and it is
     only a fallback: a fare filed for that type always wins. */
  var adult = num_(byType.ADULT);
  var rateOf = function (type, fallback) {
    return byType[type] !== undefined ? num_(byType[type]) : fallback;
  };

  var lines = [];
  var total = 0;
  var add = function (type, qty, rate) {
    if (qty <= 0) return;
    var amount = round2_(qty * rate);
    lines.push({ fare_type: type, qty: qty, rate: round2_(rate), amount: amount });
    total += amount;
  };

  add('ADULT', num_(counts.adults), adult);
  add('CHILD', num_(counts.children), rateOf('CHILD', round2_(adult / 2)));
  add('SENIOR', num_(counts.seniors), rateOf('SENIOR', adult));
  add('STUDENT', num_(counts.students), rateOf('STUDENT', round2_(adult / 2)));
  add('LUGGAGE', num_(counts.luggage_units), rateOf('LUGGAGE', 0));

  if (!lines.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'Nobody is travelling on this ticket.');
  }

  return { lines: lines, total: round2_(total) };
}

/* ======================================================================
 * Routes
 * ==================================================================== */

/** ACTION bus_routes_list */
function api_busRoutesList_(payload, ctx) {
  var routes = busRoutesCached_(ctx);
  var wantId = str_(payload && payload.route_id);
  var out = [];

  for (var i = 0; i < routes.length; i++) {
    var r = routes[i];
    if (wantId && str_(r.route_id) !== wantId) continue;
    if (!wantId && r.is_active === false && !(payload && payload.include_inactive)) continue;
    out.push({
      route_id: str_(r.route_id),
      route_code: str_(r.route_code),
      route_name: str_(r.route_name),
      from_stop: str_(r.from_stop),
      to_stop: str_(r.to_stop),
      distance_km: num_(r.distance_km),
      duration_minutes: num_(r.duration_minutes),
      is_active: r.is_active !== false,
      stops: busStopsOf_(ctx, r.route_id).map(function (s) {
        return {
          stop_id: str_(s.stop_id), seq: num_(s.seq), stop_name: str_(s.stop_name),
          stage_no: num_(s.stage_no), km_from_start: num_(s.km_from_start),
          minutes_from_start: num_(s.minutes_from_start)
        };
      }),
      fares: busFaresOf_(ctx, r.route_id).map(function (f) {
        return {
          fare_id: str_(f.fare_id), from_stage: num_(f.from_stage),
          to_stage: num_(f.to_stage), fare_type: str_(f.fare_type) || 'ADULT',
          amount: num_(f.amount)
        };
      })
    });
  }
  return ok_({ routes: out });
}

/**
 * ACTION bus_route_save - the route, its stops and its fares in one go.
 *
 * Stops and fares arrive whole and replace what was there. Editing them
 * one row at a time across three calls is how half a route ends up
 * saved, and a route with half its stops sells wrong tickets rather
 * than failing loudly.
 */
function api_busRouteSave_(payload, ctx) {
  var p = payload || {};
  var name = str_(p.route_name).trim();
  if (!name) throw appError_(CODE.VALIDATION_ERROR, 'The route needs a name.');

  var stops = Array.isArray(p.stops) ? p.stops : [];
  if (stops.length < 2) {
    throw appError_(CODE.VALIDATION_ERROR, 'A route needs at least two stops.');
  }

  var now = nowIso_(ctx.now);
  var routeId = str_(p.route_id);
  var existing = routeId ? busRouteById_(ctx, routeId) : null;
  if (routeId && !existing) throw appError_(CODE.NOT_FOUND, 'That route no longer exists.');

  var clean = [];
  var seenStage = {};
  for (var i = 0; i < stops.length; i++) {
    var st = stops[i] || {};
    var stopName = sanitizeCell_(str_(st.stop_name).trim());
    if (!stopName) throw appError_(CODE.VALIDATION_ERROR, 'Every stop needs a name.');
    /* A stage left blank means "same stage as the stop before", which is
       what an operator means when they list halts inside one stage. */
    var stage = st.stage_no === '' || st.stage_no === undefined || st.stage_no === null
      ? (clean.length ? clean[clean.length - 1].stage_no : 1)
      : num_(st.stage_no);
    if (stage < 1) throw appError_(CODE.VALIDATION_ERROR, 'A stage number starts at 1.');
    seenStage[stage] = true;
    clean.push({
      stop_name: stopName,
      stage_no: stage,
      km_from_start: num_(st.km_from_start),
      minutes_from_start: num_(st.minutes_from_start)
    });
  }

  if (Object.keys(seenStage).length < 2) {
    throw appError_(CODE.VALIDATION_ERROR,
      'All the stops are in one stage, so no fare could ever apply. Give the far end a higher stage.');
  }

  var route = {
    route_id: routeId || newId_('RT', 6),
    route_code: sanitizeCell_(str_(p.route_code).trim()),
    route_name: sanitizeCell_(name),
    from_stop: clean[0].stop_name,
    to_stop: clean[clean.length - 1].stop_name,
    distance_km: num_(clean[clean.length - 1].km_from_start) || num_(p.distance_km),
    duration_minutes: num_(clean[clean.length - 1].minutes_from_start)
                      || num_(p.duration_minutes),
    is_active: p.is_active !== false,
    created_at: existing ? str_(existing.created_at) : now,
    updated_at: now,
    notes: sanitizeCell_(str_(p.notes))
  };

  if (existing) ctx.repo.updateWhere(TT.BUS_ROUTES, 'route_id', route.route_id, route);
  else ctx.repo.append(TT.BUS_ROUTES, route);

  /* Replace the stops wholesale. */
  ctx.repo.deleteWhere(TT.BUS_STOPS, 'route_id', route.route_id);
  for (var j = 0; j < clean.length; j++) {
    ctx.repo.append(TT.BUS_STOPS, {
      stop_id: newId_('ST', 6),
      route_id: route.route_id,
      seq: j + 1,
      stop_name: clean[j].stop_name,
      stage_no: clean[j].stage_no,
      km_from_start: clean[j].km_from_start,
      minutes_from_start: clean[j].minutes_from_start,
      is_active: true
    });
  }

  /* And the fares, when they were sent. A save that carries no fares
     leaves the filed ones alone, so a halt can be added without
     re-entering the grid. */
  if (Array.isArray(p.fares)) {
    ctx.repo.deleteWhere(TT.BUS_FARES, 'route_id', route.route_id);
    for (var k = 0; k < p.fares.length; k++) {
      var f = p.fares[k] || {};
      var a = num_(f.from_stage);
      var b = num_(f.to_stage);
      if (!a || !b || a === b) continue;
      ctx.repo.append(TT.BUS_FARES, {
        fare_id: newId_('FR', 6),
        route_id: route.route_id,
        from_stage: Math.min(a, b),
        to_stage: Math.max(a, b),
        fare_type: BUS_FARE_TYPES.indexOf(str_(f.fare_type)) > -1
          ? str_(f.fare_type) : 'ADULT',
        amount: round2_(num_(f.amount)),
        is_active: true,
        updated_at: now
      });
    }
  }

  ctx._busRoutes = null;
  ctx._busStops = null;
  ctx._busFares = null;
  tenantAudit_(ctx, { module: 'BUS', action: 'BUS_ROUTE_SAVE', entity: 'BUS',
                      entity_id: route.route_id,
                      new_value: route.route_name });
  /* Answered by the list, so a save and a read can never disagree about
     what was just filed. That already comes back wrapped. */
  return api_busRoutesList_({ route_id: route.route_id }, ctx);
}

/* ======================================================================
 * The fleet
 * ==================================================================== */

/** ACTION bus_fleet_list */
function api_busFleetList_(payload, ctx) {
  var all = ctx.repo.readAll(TT.BUSES);
  var out = [];
  for (var i = 0; i < all.length; i++) {
    var b = all[i];
    if (b.is_active === false && !(payload && payload.include_inactive)) continue;
    out.push({
      bus_id: str_(b.bus_id),
      bus_code: str_(b.bus_code),
      reg_no: str_(b.reg_no),
      bus_type: str_(b.bus_type) || 'SEATER',
      seat_rows: num_(b.seat_rows),
      seat_layout: str_(b.seat_layout) || '2+2',
      total_seats: num_(b.total_seats),
      has_upper_deck: !!b.has_upper_deck,
      driver_name: str_(b.driver_name),
      driver_mobile: str_(b.driver_mobile),
      conductor_name: str_(b.conductor_name),
      conductor_mobile: str_(b.conductor_mobile),
      is_active: b.is_active !== false,
      seats: busSeatNumbers_(b).length
    });
  }
  return ok_({ buses: out });
}

/** ACTION bus_save */
function api_busSave_(payload, ctx) {
  var p = payload || {};
  var reg = sanitizeCell_(str_(p.reg_no).trim().toUpperCase().replace(/[^A-Z0-9]/g, ''));
  if (!reg) throw appError_(CODE.VALIDATION_ERROR, 'The bus needs its registration number.');

  var now = nowIso_(ctx.now);
  var busId = str_(p.bus_id);
  var existing = busId ? busById_(ctx, busId) : null;
  if (busId && !existing) throw appError_(CODE.NOT_FOUND, 'That bus no longer exists.');

  var all = ctx.repo.readAll(TT.BUSES);
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].reg_no) === reg && str_(all[i].bus_id) !== busId) {
      throw appError_(CODE.CONFLICT, 'A bus with that number is already on the list.');
    }
  }

  var row = {
    bus_id: busId || newId_('BUS', 6),
    bus_code: sanitizeCell_(str_(p.bus_code).trim()),
    reg_no: reg,
    bus_type: BUS_TYPES.indexOf(str_(p.bus_type)) > -1 ? str_(p.bus_type) : 'SEATER',
    seat_rows: num_(p.seat_rows),
    seat_layout: str_(p.seat_layout) || '2+2',
    total_seats: num_(p.total_seats),
    has_upper_deck: !!p.has_upper_deck,
    driver_name: sanitizeCell_(str_(p.driver_name).trim()),
    driver_mobile: str_(normalizeMobile_(p.driver_mobile)),
    conductor_name: sanitizeCell_(str_(p.conductor_name).trim()),
    conductor_mobile: str_(normalizeMobile_(p.conductor_mobile)),
    is_active: p.is_active !== false,
    created_at: existing ? str_(existing.created_at) : now,
    updated_at: now,
    notes: sanitizeCell_(str_(p.notes))
  };

  if (!row.total_seats) row.total_seats = busSeatNumbers_(row).length;

  if (existing) ctx.repo.updateWhere(TT.BUSES, 'bus_id', row.bus_id, row);
  else ctx.repo.append(TT.BUSES, row);

  ctx._buses = null;
  tenantAudit_(ctx, { module: 'BUS', action: 'BUS_SAVE', entity: 'BUS',
                      entity_id: row.bus_id,
                      new_value: row.reg_no });
  return ok_({ bus: row, seats: busSeatNumbers_(row) },
            {}, 'Bus ' + row.reg_no + ' saved.');
}

/* ======================================================================
 * Trips
 * ==================================================================== */

/** ACTION bus_trips_list */
function api_busTripsList_(payload, ctx) {
  var p = payload || {};
  var from = str_(p.from_date) || todayStr_(ctx.now);
  var to = str_(p.to_date) || from;
  var all = ctx.repo.readAll(TT.BUS_TRIPS);
  var out = [];

  for (var i = 0; i < all.length; i++) {
    var t = all[i];
    var d = str_(t.service_date);
    if (d < from || d > to) continue;
    if (p.trip_id && str_(t.trip_id) !== str_(p.trip_id)) continue;
    if (p.status && str_(t.status) !== str_(p.status)) continue;
    out.push(busTripOut_(t));
  }

  out.sort(function (a, b) {
    if (a.service_date !== b.service_date) return a.service_date < b.service_date ? -1 : 1;
    return str_(a.depart_at) < str_(b.depart_at) ? -1 : 1;
  });
  return ok_({ trips: out, from_date: from, to_date: to });
}

function busTripOut_(t) {
  return {
    trip_id: str_(t.trip_id),
    trip_no: str_(t.trip_no),
    route_id: str_(t.route_id),
    route_name: str_(t.route_name),
    bus_id: str_(t.bus_id),
    bus_reg_no: str_(t.bus_reg_no),
    service_date: str_(t.service_date),
    depart_at: str_(t.depart_at),
    arrive_at: str_(t.arrive_at),
    driver_name: str_(t.driver_name),
    conductor_name: str_(t.conductor_name),
    conductor_user_id: str_(t.conductor_user_id),
    status: str_(t.status) || 'SCHEDULED',
    opening_km: num_(t.opening_km),
    closing_km: num_(t.closing_km),
    seats_total: num_(t.seats_total),
    seats_sold: num_(t.seats_sold),
    passengers: num_(t.passengers),
    collection_total: num_(t.collection_total)
  };
}

/** ACTION bus_trip_save - schedule a run, or change one not yet closed. */
function api_busTripSave_(payload, ctx) {
  var p = payload || {};
  var route = busRouteById_(ctx, p.route_id);
  if (!route) throw appError_(CODE.VALIDATION_ERROR, 'Choose a route for this trip.');
  var bus = busById_(ctx, p.bus_id);
  if (!bus) throw appError_(CODE.VALIDATION_ERROR, 'Choose a bus for this trip.');

  var date = str_(p.service_date) || todayStr_(ctx.now);
  var depart = str_(p.depart_at).trim();
  if (!depart) throw appError_(CODE.VALIDATION_ERROR, 'When does it leave?');

  var now = nowIso_(ctx.now);
  var tripId = str_(p.trip_id);
  var existing = tripId ? busTripById_(ctx, tripId) : null;
  if (tripId && !existing) throw appError_(CODE.NOT_FOUND, 'That trip no longer exists.');
  if (existing && str_(existing.status) === 'CLOSED') {
    throw appError_(CODE.CONFLICT, 'That trip is closed. A closed trip cannot be changed.');
  }

  /* One bus cannot leave twice at the same minute, and a clerk who
     schedules it twice will sell the same seat on both. */
  var all = ctx.repo.readAll(TT.BUS_TRIPS);
  for (var i = 0; i < all.length; i++) {
    var o = all[i];
    if (str_(o.trip_id) === tripId) continue;
    if (str_(o.bus_id) === str_(bus.bus_id)
        && str_(o.service_date) === date
        && str_(o.depart_at) === depart
        && str_(o.status) !== 'CANCELLED') {
      throw appError_(CODE.CONFLICT,
        'That bus is already scheduled to leave at ' + depart + ' on this date.');
    }
  }

  var seats = busSeatNumbers_(bus).length;
  var row = {
    trip_id: tripId || newId_('TRP', 6),
    trip_no: existing ? str_(existing.trip_no) : busNextNo_(ctx, 'bus.trip_prefix', 'TR'),
    route_id: str_(route.route_id),
    route_name: str_(route.route_name),
    bus_id: str_(bus.bus_id),
    bus_reg_no: str_(bus.reg_no),
    service_date: date,
    depart_at: depart,
    arrive_at: str_(p.arrive_at).trim(),
    driver_user_id: str_(p.driver_user_id),
    driver_name: sanitizeCell_(str_(p.driver_name).trim() || str_(bus.driver_name)),
    conductor_user_id: str_(p.conductor_user_id),
    conductor_name: sanitizeCell_(str_(p.conductor_name).trim() || str_(bus.conductor_name)),
    status: existing ? str_(existing.status) : 'SCHEDULED',
    opening_km: existing ? num_(existing.opening_km) : num_(p.opening_km),
    closing_km: existing ? num_(existing.closing_km) : 0,
    seats_total: seats,
    seats_sold: existing ? num_(existing.seats_sold) : 0,
    passengers: existing ? num_(existing.passengers) : 0,
    collection_total: existing ? num_(existing.collection_total) : 0,
    started_at: existing ? str_(existing.started_at) : '',
    closed_at: existing ? str_(existing.closed_at) : '',
    created_at: existing ? str_(existing.created_at) : now,
    updated_at: now,
    notes: sanitizeCell_(str_(p.notes))
  };

  if (existing) ctx.repo.updateWhere(TT.BUS_TRIPS, 'trip_id', row.trip_id, row);
  else ctx.repo.append(TT.BUS_TRIPS, row);

  tenantAudit_(ctx, { module: 'BUS', action: 'BUS_TRIP_SAVE', entity: 'BUS',
                      entity_id: row.trip_id,
                      new_value: row.trip_no + ' ' + row.route_name });
  return ok_({ trip: busTripOut_(row) }, {}, 'Trip ' + row.trip_no + ' saved.');
}

/** ACTION bus_trip_seats - the seat map of one trip, with who is in it. */
function api_busTripSeats_(payload, ctx) {
  var trip = busTripById_(ctx, payload && payload.trip_id);
  if (!trip) throw appError_(CODE.NOT_FOUND, 'That trip no longer exists.');
  var bus = busById_(ctx, trip.bus_id);
  if (!bus) throw appError_(CODE.NOT_FOUND, 'The bus on this trip is no longer on the list.');

  var seats = busSeatStateOf_(ctx, trip, bus);
  var sold = 0;
  for (var i = 0; i < seats.length; i++) if (seats[i].occupied) sold++;

  return ok_({
    trip: busTripOut_(trip),
    bus: {
      bus_id: str_(bus.bus_id), reg_no: str_(bus.reg_no),
      bus_type: str_(bus.bus_type), seat_layout: str_(bus.seat_layout) || '2+2',
      has_upper_deck: !!bus.has_upper_deck
    },
    stops: busStopsOf_(ctx, trip.route_id).map(function (s) {
      return { seq: num_(s.seq), stop_name: str_(s.stop_name), stage_no: num_(s.stage_no) };
    }),
    seats: seats,
    seats_total: seats.length,
    seats_sold: sold,
    seats_free: seats.length - sold
  });
}

/**
 * ACTION bus_trip_close - the waybill at the end of a run.
 *
 * Closing is what makes a trip's money final, so it reads the tickets
 * back rather than trusting the running totals: a ticket written while
 * the machine was offline arrives late, and the count has to include it.
 */
function api_busTripClose_(payload, ctx) {
  var trip = busTripById_(ctx, payload && payload.trip_id);
  if (!trip) throw appError_(CODE.NOT_FOUND, 'That trip no longer exists.');
  if (str_(trip.status) === 'CLOSED') {
    throw appError_(CODE.CONFLICT, 'That trip is already closed.');
  }

  var tickets = busTicketsOfTrip_(ctx, trip.trip_id);
  var collection = 0;
  var passengers = 0;
  var seatsSold = 0;
  var byMode = {};

  for (var i = 0; i < tickets.length; i++) {
    var t = tickets[i];
    collection += num_(t.total_fare);
    passengers += num_(t.adults) + num_(t.children) + num_(t.seniors) + num_(t.students);
    var nos = str_(t.seat_nos) ? str_(t.seat_nos).split(',').length : 0;
    seatsSold += nos;
    var mode = str_(t.payment_mode) || 'CASH';
    byMode[mode] = round2_(num_(byMode[mode]) + num_(t.total_fare));
  }

  var closingKm = num_(payload.closing_km);
  var row = {
    status: 'CLOSED',
    closing_km: closingKm,
    seats_sold: seatsSold,
    passengers: passengers,
    collection_total: round2_(collection),
    closed_at: nowIso_(ctx.now),
    updated_at: nowIso_(ctx.now)
  };
  ctx.repo.updateWhere(TT.BUS_TRIPS, 'trip_id', trip.trip_id, row);

  tenantAudit_(ctx, { module: 'BUS', action: 'BUS_TRIP_CLOSE', entity: 'BUS',
                      entity_id: trip.trip_id,
                      new_value: trip.trip_no + ' ' + formatInr_(collection) });

  return ok_({
    trip_no: str_(trip.trip_no),
    route_name: str_(trip.route_name),
    bus_reg_no: str_(trip.bus_reg_no),
    service_date: str_(trip.service_date),
    conductor_name: str_(trip.conductor_name),
    tickets: tickets.length,
    passengers: passengers,
    seats_sold: seatsSold,
    collection_total: round2_(collection),
    by_payment_mode: byMode,
    opening_km: num_(trip.opening_km),
    closing_km: closingKm,
    km_run: closingKm > num_(trip.opening_km) ? closingKm - num_(trip.opening_km) : 0
  });
}

/* ======================================================================
 * Selling a ticket
 * ==================================================================== */

/** ACTION bus_fare_quote - what it costs, before anyone commits. */
function api_busFareQuote_(payload, ctx) {
  var p = payload || {};
  var trip = busTripById_(ctx, p.trip_id);
  var routeId = trip ? str_(trip.route_id) : str_(p.route_id);
  if (!routeId) throw appError_(CODE.VALIDATION_ERROR, 'Choose a trip or a route first.');

  var counts = busCountsFrom_(p);
  var fare = busFareFor_(ctx, routeId, p.from_stage, p.to_stage, counts);
  return ok_({
    lines: fare.lines,
    total: fare.total,
    seats_needed: busSeatsNeeded_(counts)
  });
}

function busCountsFrom_(p) {
  return {
    adults: Math.max(0, num_(p.adults)),
    children: Math.max(0, num_(p.children)),
    seniors: Math.max(0, num_(p.seniors)),
    students: Math.max(0, num_(p.students)),
    luggage_units: Math.max(0, num_(p.luggage_units))
  };
}

/* Luggage does not sit down, and in most states a small child does not
   take a seat of its own either - but it does take a fare. */
function busSeatsNeeded_(counts) {
  return num_(counts.adults) + num_(counts.seniors) + num_(counts.students);
}

/**
 * ACTION bus_ticket_issue - one path, both ways of selling.
 *
 * A conductor names no seat and a counter clerk does. Everything else -
 * the fare, the row written, the money counted - is the same, which is
 * why there is one function: two would drift, and the fare is the thing
 * that must never differ between the bus and the counter.
 */
function api_busTicketIssue_(payload, ctx) {
  var p = payload || {};

  var existing = findByIdempotency_(ctx, TT.BUS_TICKETS, p.idempotency_key);
  if (existing) {
    return ok_({ ticket: busTicketOut_(existing), repeated: true },
               {}, 'This ticket was already issued.');
  }

  var trip = busTripById_(ctx, p.trip_id);
  if (!trip) throw appError_(CODE.VALIDATION_ERROR, 'Choose a trip first.');
  if (str_(trip.status) === 'CLOSED') {
    throw appError_(CODE.CONFLICT, 'That trip is closed. No more tickets can be sold on it.');
  }
  if (str_(trip.status) === 'CANCELLED') {
    throw appError_(CODE.CONFLICT, 'That trip was cancelled.');
  }

  var bus = busById_(ctx, trip.bus_id);
  if (!bus) throw appError_(CODE.NOT_FOUND, 'The bus on this trip is no longer on the list.');

  var stops = busStopsOf_(ctx, trip.route_id);
  var fromStop = busStopByName_(stops, p.from_stop);
  var toStop = busStopByName_(stops, p.to_stop);
  if (!fromStop) throw appError_(CODE.VALIDATION_ERROR, 'Where does the passenger get on?');
  if (!toStop) throw appError_(CODE.VALIDATION_ERROR, 'Where does the passenger get off?');
  if (num_(fromStop.seq) >= num_(toStop.seq)) {
    throw appError_(CODE.VALIDATION_ERROR, 'The bus does not travel in that direction on this trip.');
  }

  var counts = busCountsFrom_(p);
  var fare = busFareFor_(ctx, trip.route_id, fromStop.stage_no, toStop.stage_no, counts);

  /* Seats, where the sale names them. The check and the write happen
     together so that two clerks cannot both be told a seat is free. */
  var wanted = [];
  if (Array.isArray(p.seat_nos)) wanted = p.seat_nos;
  else if (str_(p.seat_nos)) wanted = str_(p.seat_nos).split(',');
  wanted = wanted.map(function (x) { return str_(x).trim().toUpperCase(); })
                 .filter(function (x) { return !!x; });

  if (wanted.length) {
    var state = busSeatStateOf_(ctx, trip, bus);
    var known = {};
    for (var i = 0; i < state.length; i++) known[state[i].seat_no] = state[i];
    var clash = [];
    for (var j = 0; j < wanted.length; j++) {
      var seat = known[wanted[j]];
      if (!seat) throw appError_(CODE.VALIDATION_ERROR, 'This bus has no seat ' + wanted[j] + '.');
      if (seat.occupied) clash.push(wanted[j]);
    }
    if (clash.length) {
      throw appError_(CODE.CONFLICT,
        'Seat ' + clash.join(', ') + ' has just been sold. Pick another.');
    }
    var needed = busSeatsNeeded_(counts);
    if (needed && wanted.length !== needed) {
      throw appError_(CODE.VALIDATION_ERROR,
        'That journey needs ' + needed + ' seat(s), and ' + wanted.length + ' were chosen.');
    }
  }

  var now = nowIso_(ctx.now);
  var luggage = 0;
  for (var k = 0; k < fare.lines.length; k++) {
    if (fare.lines[k].fare_type === 'LUGGAGE') luggage = fare.lines[k].amount;
  }
  var discount = Math.max(0, round2_(num_(p.discount)));
  if (discount > fare.total) discount = fare.total;

  var ticket = {
    ticket_id: newId_('BT', 6),
    ticket_no: busNextNo_(ctx, 'bus.ticket_prefix', 'BT'),
    trip_id: str_(trip.trip_id),
    route_id: str_(trip.route_id),
    bus_id: str_(trip.bus_id),
    service_date: str_(trip.service_date),
    source: str_(p.source) === 'COUNTER' ? 'COUNTER' : 'CONDUCTOR',
    from_stop: str_(fromStop.stop_name),
    from_stage: num_(fromStop.stage_no),
    to_stop: str_(toStop.stop_name),
    to_stage: num_(toStop.stage_no),
    passenger_name: sanitizeCell_(str_(p.passenger_name).trim()),
    mobile: str_(normalizeMobile_(p.mobile)),
    adults: counts.adults,
    children: counts.children,
    seniors: counts.seniors,
    students: counts.students,
    luggage_units: counts.luggage_units,
    seat_nos: wanted.join(','),
    fare_breakup_json: JSON.stringify(fare.lines),
    fare_total: fare.total,
    luggage_fare: luggage,
    discount: discount,
    total_fare: round2_(fare.total - discount),
    payment_mode: str_(p.payment_mode) || 'CASH',
    status: 'BOOKED',
    issued_by: str_(ctx.session.user_id),
    issued_by_name: sanitizeCell_(str_(ctx.session.full_name)),
    issued_at: now,
    cancelled_at: '',
    cancelled_by: '',
    refund_amount: 0,
    shift_id: str_(p.shift_id),
    bill_id: '',
    idempotency_key: str_(p.idempotency_key),
    notes: sanitizeCell_(str_(p.notes))
  };

  ctx.repo.append(TT.BUS_TICKETS, ticket);

  /* A trip that was only scheduled is running the moment it sells. */
  var tripPatch = {
    seats_sold: num_(trip.seats_sold) + (wanted.length || 0),
    passengers: num_(trip.passengers) + busSeatsNeeded_(counts) + counts.children,
    collection_total: round2_(num_(trip.collection_total) + ticket.total_fare),
    updated_at: now
  };
  if (str_(trip.status) === 'SCHEDULED') {
    tripPatch.status = 'RUNNING';
    tripPatch.started_at = now;
  }
  ctx.repo.updateWhere(TT.BUS_TRIPS, 'trip_id', trip.trip_id, tripPatch);

  return ok_({ ticket: busTicketOut_(ticket), trip: busTripOut_(trip),
               print: busPrintBlock_(ctx, trip, ticket) },
            {}, 'Ticket ' + ticket.ticket_no + ' issued.');
}

function busStopByName_(stops, name) {
  var want = str_(name).trim().toLowerCase();
  if (!want) return null;
  for (var i = 0; i < stops.length; i++) {
    if (str_(stops[i].stop_name).trim().toLowerCase() === want) return stops[i];
  }
  return null;
}

function busTicketOut_(t) {
  var lines = [];
  try { lines = JSON.parse(str_(t.fare_breakup_json) || '[]'); } catch (err) { lines = []; }
  return {
    ticket_id: str_(t.ticket_id),
    ticket_no: str_(t.ticket_no),
    trip_id: str_(t.trip_id),
    service_date: str_(t.service_date),
    source: str_(t.source),
    from_stop: str_(t.from_stop),
    to_stop: str_(t.to_stop),
    passenger_name: str_(t.passenger_name),
    mobile: str_(t.mobile),
    adults: num_(t.adults),
    children: num_(t.children),
    seniors: num_(t.seniors),
    students: num_(t.students),
    luggage_units: num_(t.luggage_units),
    seat_nos: str_(t.seat_nos),
    lines: lines,
    fare_total: num_(t.fare_total),
    discount: num_(t.discount),
    total_fare: num_(t.total_fare),
    payment_mode: str_(t.payment_mode),
    status: str_(t.status),
    issued_by_name: str_(t.issued_by_name),
    issued_at: str_(t.issued_at),
    refund_amount: num_(t.refund_amount)
  };
}

/** ACTION bus_ticket_cancel */
function api_busTicketCancel_(payload, ctx) {
  var p = payload || {};
  var all = ctx.repo.readAll(TT.BUS_TICKETS);
  var ticket = null;
  for (var i = 0; i < all.length; i++) {
    if (str_(all[i].ticket_id) === str_(p.ticket_id)
        || (str_(p.ticket_no) && str_(all[i].ticket_no) === str_(p.ticket_no))) {
      ticket = all[i];
      break;
    }
  }
  if (!ticket) throw appError_(CODE.NOT_FOUND, 'No such ticket.');
  if (str_(ticket.status) === 'CANCELLED') {
    throw appError_(CODE.CONFLICT, 'That ticket is already cancelled.');
  }

  var reason = str_(p.reason).trim();
  if (!reason) throw appError_(CODE.VALIDATION_ERROR, 'Say why it is being cancelled.');

  var trip = busTripById_(ctx, ticket.trip_id);
  if (trip && str_(trip.status) === 'CLOSED') {
    throw appError_(CODE.CONFLICT,
      'That trip is closed and its takings are final. Cancel it before the trip is closed.');
  }

  var refund = p.refund_amount === undefined || p.refund_amount === null
    ? num_(ticket.total_fare)
    : Math.max(0, Math.min(round2_(num_(p.refund_amount)), num_(ticket.total_fare)));

  var now = nowIso_(ctx.now);
  ctx.repo.updateWhere(TT.BUS_TICKETS, 'ticket_id', ticket.ticket_id, {
    status: 'CANCELLED',
    cancelled_at: now,
    cancelled_by: str_(ctx.session.user_id),
    refund_amount: refund,
    notes: sanitizeCell_(str_(ticket.notes) + (str_(ticket.notes) ? ' | ' : '') + reason)
  });

  if (trip) {
    var seats = str_(ticket.seat_nos) ? str_(ticket.seat_nos).split(',').length : 0;
    var heads = num_(ticket.adults) + num_(ticket.children)
              + num_(ticket.seniors) + num_(ticket.students);
    ctx.repo.updateWhere(TT.BUS_TRIPS, 'trip_id', trip.trip_id, {
      seats_sold: Math.max(0, num_(trip.seats_sold) - seats),
      passengers: Math.max(0, num_(trip.passengers) - heads),
      collection_total: round2_(Math.max(0, num_(trip.collection_total) - refund)),
      updated_at: now
    });
  }

  tenantAudit_(ctx, { module: 'BUS', action: 'BUS_TICKET_CANCEL', entity: 'BUS',
                      entity_id: ticket.ticket_id,
                      new_value: str_(ticket.ticket_no) + ' - ' + reason });
  return ok_({ ticket_no: str_(ticket.ticket_no), refund_amount: refund },
            {}, 'Ticket ' + str_(ticket.ticket_no) + ' cancelled.');
}

/** ACTION bus_tickets_list - what has been sold, for a trip or a day. */
function api_busTicketsList_(payload, ctx) {
  var p = payload || {};
  var all = ctx.repo.readAll(TT.BUS_TICKETS);
  var date = str_(p.service_date);
  var out = [];

  for (var i = 0; i < all.length; i++) {
    var t = all[i];
    if (p.trip_id && str_(t.trip_id) !== str_(p.trip_id)) continue;
    if (date && str_(t.service_date) !== date) continue;
    if (p.search) {
      var hay = (str_(t.ticket_no) + ' ' + str_(t.passenger_name) + ' ' +
                 str_(t.mobile) + ' ' + str_(t.seat_nos)).toLowerCase();
      if (hay.indexOf(str_(p.search).toLowerCase()) === -1) continue;
    }
    out.push(busTicketOut_(t));
  }

  out.sort(function (a, b) { return str_(a.issued_at) < str_(b.issued_at) ? 1 : -1; });
  var limit = num_(p.limit) || 200;
  return ok_({ tickets: out.slice(0, limit), total: out.length });
}

/**
 * ACTION bus_manifest - who is on the bus, in boarding order.
 *
 * This is the sheet the conductor is asked for at a check post, so it is
 * ordered the way the bus fills rather than the way tickets were sold.
 */
function api_busManifest_(payload, ctx) {
  var trip = busTripById_(ctx, payload && payload.trip_id);
  if (!trip) throw appError_(CODE.NOT_FOUND, 'That trip no longer exists.');

  var stops = busStopsOf_(ctx, trip.route_id);
  var order = {};
  for (var i = 0; i < stops.length; i++) order[str_(stops[i].stop_name)] = num_(stops[i].seq);

  var tickets = busTicketsOfTrip_(ctx, trip.trip_id);
  var rows = tickets.map(busTicketOut_);
  rows.sort(function (a, b) {
    var sa = num_(order[a.from_stop]);
    var sb = num_(order[b.from_stop]);
    if (sa !== sb) return sa - sb;
    return str_(a.seat_nos) < str_(b.seat_nos) ? -1 : 1;
  });

  var heads = 0;
  var collection = 0;
  var byStop = {};
  for (var j = 0; j < rows.length; j++) {
    var r = rows[j];
    heads += r.adults + r.children + r.seniors + r.students;
    collection += r.total_fare;
    byStop[r.from_stop] = num_(byStop[r.from_stop])
      + r.adults + r.children + r.seniors + r.students;
  }

  return ok_({
    trip: busTripOut_(trip),
    stops: stops.map(function (s) {
      return { seq: num_(s.seq), stop_name: str_(s.stop_name), stage_no: num_(s.stage_no),
               boarding: num_(byStop[str_(s.stop_name)]) };
    }),
    passengers: rows,
    head_count: heads,
    collection_total: round2_(collection)
  });
}

/**
 * ACTION bus_collection - the day's takings, by trip and by conductor.
 *
 * An operator with a dozen buses is not reading tickets; they are asking
 * two questions at the end of the day: did every trip hand in its money,
 * and which route is worth running tomorrow.
 */
function api_busCollection_(payload, ctx) {
  var p = payload || {};
  var from = str_(p.from_date) || todayStr_(ctx.now);
  var to = str_(p.to_date) || from;

  var trips = ctx.repo.readAll(TT.BUS_TRIPS);
  var tickets = ctx.repo.readAll(TT.BUS_TICKETS);

  var inRange = {};
  var byTrip = [];
  for (var i = 0; i < trips.length; i++) {
    var t = trips[i];
    var d = str_(t.service_date);
    if (d < from || d > to) continue;
    if (str_(t.status) === 'CANCELLED') continue;
    inRange[str_(t.trip_id)] = {
      trip_no: str_(t.trip_no), route_name: str_(t.route_name),
      bus_reg_no: str_(t.bus_reg_no), service_date: d,
      depart_at: str_(t.depart_at), conductor_name: str_(t.conductor_name),
      status: str_(t.status), seats_total: num_(t.seats_total),
      tickets: 0, passengers: 0, collection: 0, cancelled: 0, refunds: 0
    };
  }

  var byRoute = {};
  var byConductor = {};
  var byMode = {};
  var grand = 0;
  var heads = 0;

  for (var j = 0; j < tickets.length; j++) {
    var k = tickets[j];
    var hit = inRange[str_(k.trip_id)];
    if (!hit) continue;

    if (str_(k.status) === 'CANCELLED') {
      hit.cancelled += 1;
      hit.refunds = round2_(hit.refunds + num_(k.refund_amount));
      continue;
    }

    var amount = num_(k.total_fare);
    var people = num_(k.adults) + num_(k.children) + num_(k.seniors) + num_(k.students);
    hit.tickets += 1;
    hit.passengers += people;
    hit.collection = round2_(hit.collection + amount);

    grand += amount;
    heads += people;
    byRoute[hit.route_name] = round2_(num_(byRoute[hit.route_name]) + amount);
    var who = hit.conductor_name || str_(k.issued_by_name) || '\u2014';
    byConductor[who] = round2_(num_(byConductor[who]) + amount);
    var mode = str_(k.payment_mode) || 'CASH';
    byMode[mode] = round2_(num_(byMode[mode]) + amount);
  }

  for (var id in inRange) {
    if (Object.prototype.hasOwnProperty.call(inRange, id)) {
      var row = inRange[id];
      row.trip_id = id;
      row.occupancy = row.seats_total
        ? Math.round((row.passengers / row.seats_total) * 100) : 0;
      byTrip.push(row);
    }
  }
  byTrip.sort(function (a, b) {
    if (a.service_date !== b.service_date) return a.service_date < b.service_date ? 1 : -1;
    return str_(a.depart_at) < str_(b.depart_at) ? -1 : 1;
  });

  return ok_({
    from_date: from,
    to_date: to,
    trips: byTrip,
    totals: {
      trips: byTrip.length,
      passengers: heads,
      collection: round2_(grand)
    },
    by_route: byRoute,
    by_conductor: byConductor,
    by_payment_mode: byMode
  });
}

/**
 * ACTION bus_conductor_board - everything the machine in the bus needs.
 *
 * A conductor opens the app once, on a moving bus, often on one bar of
 * signal. One call gives the trip they are on, the stops in order and
 * the whole fare grid for the route - after which selling a ticket
 * needs nothing from the network but the sale itself.
 */
function api_busConductorBoard_(payload, ctx) {
  var p = payload || {};
  var today = str_(p.service_date) || todayStr_(ctx.now);
  var me = str_(ctx.session.user_id);
  var trips = ctx.repo.readAll(TT.BUS_TRIPS);

  var mine = [];
  for (var i = 0; i < trips.length; i++) {
    var t = trips[i];
    if (str_(t.service_date) !== today) continue;
    if (str_(t.status) === 'CLOSED' || str_(t.status) === 'CANCELLED') continue;
    /* A conductor sees their own trips first, but not only their own:
       crews swap at short notice and a bus cannot wait for a rota. */
    mine.push({ trip: busTripOut_(t), is_mine: str_(t.conductor_user_id) === me });
  }
  mine.sort(function (a, b) {
    if (a.is_mine !== b.is_mine) return a.is_mine ? -1 : 1;
    return str_(a.trip.depart_at) < str_(b.trip.depart_at) ? -1 : 1;
  });

  var out = { service_date: today, trips: mine.map(function (x) { return x.trip; }) };

  var want = str_(p.trip_id) || (mine.length ? mine[0].trip.trip_id : '');
  if (want) {
    var trip = busTripById_(ctx, want);
    if (trip) {
      out.current = busTripOut_(trip);
      out.stops = busStopsOf_(ctx, trip.route_id).map(function (s) {
        return { seq: num_(s.seq), stop_name: str_(s.stop_name), stage_no: num_(s.stage_no) };
      });
      out.fares = busFaresOf_(ctx, trip.route_id).map(function (f) {
        return { from_stage: num_(f.from_stage), to_stage: num_(f.to_stage),
                 fare_type: str_(f.fare_type) || 'ADULT', amount: num_(f.amount) };
      });
      var sold = busTicketsOfTrip_(ctx, trip.trip_id);
      var cash = 0;
      for (var j = 0; j < sold.length; j++) cash += num_(sold[j].total_fare);
      out.sold_count = sold.length;
      out.collected = round2_(cash);
    }
  }
  return ok_(out);
}

/* ======================================================================
 * Two small things the handlers above lean on
 * ==================================================================== */

/**
 * The next ticket or trip number.
 *
 * Same shape as every other number in the system: a prefix the operator
 * chooses, the date, and a counter that resets with it. Taken under the
 * lock, because two conductors selling at the same second on the same
 * tenant would otherwise be handed the same number - and a duplicate
 * ticket number is the one thing a check post will not accept.
 */
function busNextNo_(ctx, settingKey, fallbackPrefix) {
  var settings = settingsMap_(ctx);
  var prefix = str_(setting_(settings, settingKey, fallbackPrefix));
  return withLock_(function () {
    var stamp = compactStamp_(ctx.now);
    var seq = nextCounter_(ctx.repo, 'counter.' + settingKey + '.' + stamp);
    return prefix + '-' + stamp + '-' + pad_(seq, 4);
  });
}

/**
 * What the printer needs, worked out here rather than on the machine.
 *
 * A conductor's handheld is the slowest device in the fleet and often
 * the one with no signal, so it is handed a finished slip: the operator's
 * name as filed, the fare already broken down, the stops spelled out.
 * Nothing on the ticket is recomputed in the bus.
 */
function busPrintBlock_(ctx, trip, ticket) {
  var settings = settingsMap_(ctx);
  var lines = [];
  try { lines = JSON.parse(str_(ticket.fare_breakup_json) || '[]'); } catch (err) { lines = []; }

  return {
    business_name: str_(setting_(settings, 'biz.name', ctx.tenant.business_name)),
    address: str_(setting_(settings, 'biz.address', '')),
    mobile: str_(setting_(settings, 'biz.mobile', '')),
    gstin: str_(setting_(settings, 'biz.gstin', '')),
    ticket_no: str_(ticket.ticket_no),
    issued_display: Utilities.formatDate(ctx.now, APP.TZ, 'dd-MM-yyyy hh:mm a'),
    route_name: str_(trip.route_name),
    trip_no: str_(trip.trip_no),
    bus_reg_no: str_(trip.bus_reg_no),
    depart_at: str_(trip.depart_at),
    from_stop: str_(ticket.from_stop),
    to_stop: str_(ticket.to_stop),
    seat_nos: str_(ticket.seat_nos),
    passenger_name: str_(ticket.passenger_name),
    conductor_name: str_(trip.conductor_name),
    lines: lines,
    fare_total: num_(ticket.fare_total),
    discount: num_(ticket.discount),
    total_fare: num_(ticket.total_fare),
    payment_mode: str_(ticket.payment_mode),
    default_size: str_(setting_(settings, 'pos.print_size', '58MM'))
  };
}
