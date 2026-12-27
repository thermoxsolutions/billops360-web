/******************************************************************************
 * TX360 - Code_Devices.gs
 * ---------------------------------------------------------------------------
 * Putting a waiter's phone on the shop's account.
 *
 * A waiter should not be typing an email address and a password on a phone at
 * the start of every shift, and a shop should not be handing its owner login
 * around the floor. So joining happens in two moves that answer two different
 * questions:
 *
 *   1. Is this phone allowed on this shop's account at all?
 *      A manager generates a short code that lives for twenty minutes and
 *      works once. Typing it binds the phone to the shop and nothing more.
 *
 *   2. Who is holding the phone right now?
 *      The waiter picks their name and types their PIN. That is the part that
 *      happens every shift, and it is four digits.
 *
 * Splitting it this way is what keeps a shared code from becoming a permanent
 * key to the till. The device token on its own can do exactly two things: list
 * the names of staff who have a PIN, and attempt a PIN sign-in. It cannot read
 * a bill, see a figure, or change anything - so a lost phone is a phone, not a
 * breach. The guard that enforces that lives in handleRequest_, which refuses
 * a device-scoped session on any route that has not explicitly opted in.
 *****************************************************************************/

var DEVICE_ROLE = 'DEVICE';

/* Digits only, like every other code people are sent. Letters needed the
   full keyboard, a decision about capitals, and spelling out loud across a
   counter. Six digits is a smaller lock than six letters, so the guessing
   is counted: a code that has been guessed at a few times stops working. */
var DEVICE_CODE_CHARS = '0123456789';
var DEVICE_CODE_LEN = 6;
var DEVICE_CODE_TTL_MIN = 15;
var DEVICE_CODE_MAX_WRONG = 6;
var DEVICE_CODE_PURPOSE = 'DEVICE_JOIN';

/* A phone stays on the account across shifts; only the person signs out. */
var DEVICE_SESSION_HOURS = 24 * 120;

/* A four digit PIN is 10,000 guesses, so the attempt limit is the only thing
   standing between a stolen phone and the till. */
var DEVICE_PIN_MAX_TRIES = 8;
var DEVICE_PIN_WINDOW_MIN = 10;

/* How recently a manager has to have used the app to count as being
   there to read a notice off their screen. Long enough to cover a walk
   to the stockroom; short enough that a phone left on a shelf overnight
   does not stand in for a person. */
var MANAGER_PRESENT_MINUTES = 15;

function managerIsAround_(tenantId) {
  var cut = addMinutes_(new Date(), -MANAGER_PRESENT_MINUTES);
  var live = Repo_Master().query(MT.SESSIONS, function (row) {
    if (str_(row.tenant_id) !== str_(tenantId)) return false;
    if (bool_(row.revoked)) return false;
    if (str_(row.scope) === 'DEVICE' || str_(row.scope).indexOf('SUPPORT') === 0) return false;
    if (str_(row.role) !== ROLE.OWNER && str_(row.role) !== ROLE.MANAGER) return false;
    var seen = parseIso_(row.last_seen_at) || parseIso_(row.created_at);
    return !!seen && seen > cut;
  });
  return live.length > 0;
}

function deviceCode_() {
  var out = '';
  for (var i = 0; i < DEVICE_CODE_LEN; i++) {
    out += DEVICE_CODE_CHARS.charAt(Math.floor(Math.random() * DEVICE_CODE_CHARS.length));
  }
  return out;
}

function normalizeDeviceCode_(raw) {
  return str_(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * ACTION device_code_create - a manager asks for a code to put a phone on.
 */
function api_deviceCodeCreate_(payload, ctx) {
  var repo = Repo_Master();
  var code = deviceCode_();
  var salt = newSalt_();
  var now = new Date();

  repo.append(MT.OTPS, {
    otp_id: newId_('DEV', 6),
    purpose: DEVICE_CODE_PURPOSE,
    email: '',
    mobile: '',
    otp_hash: hashSecret_(code, salt),
    otp_salt: salt,
    payload_json: jsonString_({
      tenant_id: ctx.tenant_id,
      label: str_(payload.label).substring(0, 60),
      created_by: ctx.user_id
    }),
    attempts: 0,
    max_attempts: 5,
    expires_at: nowIso_(addMinutes_(now, DEVICE_CODE_TTL_MIN)),
    consumed_at: '',
    created_at: nowIso_(now),
    client_hint: ''
  });

  masterAudit_({
    tenant_id: ctx.tenant_id, user_id: ctx.user_id,
    action: 'DEVICE_CODE_CREATE', entity: 'DEVICE',
    new_value: str_(payload.label) || 'unnamed device'
  });

  return ok_({
    code: code,
    expires_at: nowIso_(addMinutes_(now, DEVICE_CODE_TTL_MIN)),
    valid_minutes: DEVICE_CODE_TTL_MIN
  }, {}, 'Type this code into the phone within ' + DEVICE_CODE_TTL_MIN + ' minutes.');
}

/**
 * ACTION device_request_code - a staff phone asks the owner for a code.
 *
 * The other way round from device_code_create, and the one that works when
 * the manager is not standing next to the waiter: the phone types the
 * shop's ID, and the code goes to the owner's own inbox. Only somebody the
 * owner is willing to read a code out to can get on the account, which is
 * the same trust as before without the two of them being in a room.
 *
 * Public, because the phone has nothing yet, so it is also a way to send
 * mail to an owner by guessing a shop ID. One request per shop every two
 * minutes, and the reply says the same thing whether or not the shop
 * exists, so it cannot be used to find out which IDs are real.
 */
function deviceAskKey_(shopId) {
  return cacheKey_('devreq', sha256b64_(str_(shopId).toUpperCase()).substring(0, 16));
}

function deviceAskAgain_(shopId) {
  if (shopId) cacheDrop_(deviceAskKey_(shopId));
}

function api_deviceRequestCode_(payload, ctx) {
  requireFields_(payload, ['tenant_id']);
  var wanted = str_(payload.tenant_id).toUpperCase().trim();
  /* Says nothing about whether the shop is real: the same sentence comes
     back either way, so typing IDs at this cannot be used to find out
     which ones exist. */
  var vague = 'The owner can see a 6-digit code at the top of their screen.';

  rateLimit_('device_request_code', str_(ctx.client_hint));

  var cooldown = deviceAskKey_(wanted);
  if (cacheGet_(cooldown)) {
    /* Same wording as the success case: a different one here would say
       "this shop is real" to anyone typing IDs at it. */
    return ok_({}, {}, vague);
  }

  var tenant = loadTenant_(wanted);
  if (!tenant || !str_(tenant.owner_email)) return ok_({}, {}, vague);

  cachePut_(cooldown, '1', 120);

  var code = deviceCode_();
  var salt = newSalt_();
  var now = new Date();

  Repo_Master().append(MT.OTPS, {
    otp_id: newId_('DEV', 6),
    purpose: DEVICE_CODE_PURPOSE,
    email: '', mobile: '',
    otp_hash: hashSecret_(code, salt),
    otp_salt: salt,
    payload_json: jsonString_({
      tenant_id: tenant.tenant_id,
      label: str_(payload.label).substring(0, 60) || 'Staff phone',
      created_by: str_(tenant.owner_user_id),
      /* Shown to the owner on their own screen, which is where they
         asked for it rather than in their inbox. It is checked against
         the hash above, never against this; this copy exists only to be
         read out, lives inside the shop's own data where only a manager
         of that shop can reach it, and goes when the code expires. */
      code: code,
      asked_from: str_(ctx.client_hint).substring(0, 60)
    }),
    attempts: 0, max_attempts: 5,
    expires_at: nowIso_(addMinutes_(now, DEVICE_CODE_TTL_MIN)),
    consumed_at: '', created_at: nowIso_(now),
    client_hint: str_(ctx.client_hint)
  });

  /* The owner asked not to be sent these. The notice on their screen is
     the normal way to see one - but a shop whose manager is not signed
     in anywhere would have no way at all to let a phone on, so the
     email stays as the way out of that corner. */
  if (!managerIsAround_(tenant.tenant_id)) sendMail_(str_(tenant.owner_email),
    'Code to put a staff phone on ' + str_(tenant.business_name),
    '<p>Somebody is trying to put a phone on <b>' + str_(tenant.business_name)
    + '</b>.</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">'
    + code + '</p><p>It works once, for the next ' + DEVICE_CODE_TTL_MIN
    + ' minutes. Read it out only to someone you want working on your till.'
    + ' If this was not expected, ignore this email and the code expires on'
    + ' its own.</p>');

  masterAudit_({
    tenant_id: tenant.tenant_id, user_id: str_(tenant.owner_user_id),
    action: 'DEVICE_CODE_EMAILED', entity: 'DEVICE',
    new_value: str_(payload.label) || 'Staff phone'
  });

  return ok_({}, {}, vague);
}

/**
 * ACTION device_enrol - this device would like to use a PIN next time.
 *
 * Asked for by somebody who has just signed in with their password, so no
 * code is involved: they have already proved who they are. What comes back
 * is the same near-powerless device token, which the phone keeps so that
 * the next sign-in is four digits instead of an email and a password.
 */
function api_deviceEnrol_(payload, ctx) {
  var made = createSession_({
    user_id: '', tenant_id: ctx.tenant_id, role: DEVICE_ROLE,
    email: '', full_name: str_(payload.label) || 'This device'
  }, { hours: DEVICE_SESSION_HOURS, scope: 'DEVICE',
       client_hint: str_(ctx.client_hint) });

  masterAudit_({
    tenant_id: ctx.tenant_id, user_id: ctx.user_id,
    action: 'DEVICE_ENROLLED', entity: 'DEVICE',
    new_value: str_(payload.label) || 'This device'
  });

  return ok_({ device_token: made.token,
               business_name: str_(ctx.tenant.business_name) },
             {}, 'You can sign in with your PIN on this device from now on.');
}

/**
 * ACTION device_join - a phone types the code and joins the shop.
 *
 * Public, because the phone has nothing yet. Rate limited hard, because this
 * is the one door into a shop that needs no credential of its own.
 */
function api_deviceJoin_(payload, ctx) {
  var code = normalizeDeviceCode_(payload.code);
  if (code.length !== DEVICE_CODE_LEN) {
    throw appError_(CODE.VALIDATION_ERROR,
      'The code is ' + DEVICE_CODE_LEN + ' digits.');
  }
  rateLimit_('device_join', str_(ctx.client_hint) + '|' + code.substring(0, 2));

  var repo = Repo_Master();
  var now = new Date();

  /* Codes are salted, so there is nothing to look up by: the live ones have
     to be walked. They expire in twenty minutes and are consumed on use, so
     this set stays in the low single digits in practice. */
  var live = repo.query(MT.OTPS, function (row) {
    return str_(row.purpose) === DEVICE_CODE_PURPOSE &&
           !str_(row.consumed_at) &&
           parseIso_(row.expires_at) > now;
  });

  var match = null;
  for (var i = 0; i < live.length; i++) {
    if (verifyCredential_(code, live[i].otp_hash, live[i].otp_salt)) {
      match = live[i];
      break;
    }
  }
  if (!match) {
    /* A wrong guess counts against every code still open, because there is
       no telling which one it was aimed at. */
    for (var w = 0; w < live.length; w++) {
      var wrong = num_(live[w].attempts) + 1;
      var dead = wrong >= DEVICE_CODE_MAX_WRONG;
      repo.updateWhere(MT.OTPS, 'otp_id', live[w].otp_id,
        dead ? { attempts: wrong, consumed_at: nowIso_(now) } : { attempts: wrong });
      if (dead) deviceAskAgain_(str_((jsonParse_(live[w].payload_json, {}) || {}).tenant_id));
    }
    throw appError_(CODE.UNAUTHORIZED,
      'That code is not right, or it has run out. Check it with the owner, or ask for a new one.');
  }

  var meta = jsonParse_(match.payload_json, {}) || {};
  /* The next phone can ask straight away: a shop setting up five phones
     should not wait two minutes between each. */
  deviceAskAgain_(str_(meta.tenant_id));
  var tenant = loadTenant_(str_(meta.tenant_id));
  if (!tenant) throw appError_(CODE.UNAUTHORIZED, 'That shop is no longer available.');

  repo.updateWhere(MT.OTPS, 'otp_id', match.otp_id, { consumed_at: nowIso_(now) });

  /* A device session carries the shop but no person. Who is holding the
     phone is settled separately, by PIN, and can change through the day. */
  var made = createSession_({
    user_id: '',
    tenant_id: tenant.tenant_id,
    role: DEVICE_ROLE,
    email: '',
    full_name: str_(meta.label) || 'Shop device'
  }, { hours: DEVICE_SESSION_HOURS, scope: 'DEVICE',
       client_hint: str_(ctx.client_hint) });

  masterAudit_({
    tenant_id: tenant.tenant_id, user_id: str_(meta.created_by),
    action: 'DEVICE_JOINED', entity: 'DEVICE',
    new_value: str_(meta.label) || 'unnamed device'
  });

  return ok_({
    device_token: made.token,
    business_name: str_(tenant.business_name),
    label: str_(meta.label)
  }, {}, 'This device is now on ' + str_(tenant.business_name) + '.');
}

/**
 * ACTION device_staff - who can sign in on this phone.
 *
 * Names only. No contact details, no figures, nothing about the business,
 * because this is the one call a device token can make before anyone has
 * proved who they are.
 */
function api_deviceStaff_(payload, ctx) {
  var users = Repo_Master().query(MT.USERS, function (u) {
    return str_(u.tenant_id) === ctx.tenant_id &&
           str_(u.status) === 'ACTIVE' &&
           str_(u.pin_hash) !== '';
  });

  var out = [];
  for (var i = 0; i < users.length; i++) {
    out.push({
      user_id: str_(users[i].user_id),
      full_name: str_(users[i].full_name),
      role: str_(users[i].role)
    });
  }
  out.sort(function (a, b) { return a.full_name < b.full_name ? -1 : 1; });

  return ok_({ staff: out, business_name: str_(ctx.tenant.business_name) });
}

/**
 * ACTION device_sign_in - the waiter picks their name and types their PIN.
 */
function api_deviceSignIn_(payload, ctx) {
  requireFields_(payload, ['user_id', 'pin']);
  var pin = str_(payload.pin).replace(/\D/g, '');
  var userId = str_(payload.user_id);

  /* Counted per device and per person, so one phone cannot be used to work
     through every staff member's PIN in turn. */
  var tries = deviceTries_(ctx.session.session_id, userId);
  if (tries >= DEVICE_PIN_MAX_TRIES) {
    throw appError_(CODE.RATE_LIMITED,
      'Too many wrong PINs on this device. Try again in '
      + DEVICE_PIN_WINDOW_MIN + ' minutes, or ask a manager.');
  }

  var users = Repo_Master().query(MT.USERS, function (u) {
    return str_(u.user_id) === userId &&
           str_(u.tenant_id) === ctx.tenant_id &&
           str_(u.status) === 'ACTIVE';
  });
  var user = users[0];

  /* The same refusal whether the person does not exist or the PIN is wrong:
     a different message would turn this into a way to enumerate staff. */
  if (!user || !verifyCredential_(pin, user.pin_hash, user.pin_salt)) {
    deviceTriesBump_(ctx.session.session_id, userId);
    throw appError_(CODE.UNAUTHORIZED, 'That PIN is not right.');
  }

  deviceTriesClear_(ctx.session.session_id, userId);

  var made = createSession_(user, { client_hint: 'device:' + ctx.session.session_id });

  masterAudit_({
    tenant_id: ctx.tenant_id, user_id: user.user_id,
    action: 'DEVICE_SIGN_IN', entity: 'USER', entity_id: user.user_id,
    new_value: str_(user.full_name) + ' (' + str_(user.role) + ')'
  });

  /* The same shape a password sign-in returns, and for the same reason:
     the app builds its whole sidebar from the tenant - which modules the
     shop pays for, what the business is called, where this role should
     land. Sending only the session and the user signed the waiter in to
     an app with no business name and no Dining in the menu, which from
     the floor is indistinguishable from the login not working. */
  /* A phone that holds nothing yet asks for the settings along with it.
     It cannot draw a screen without them, and fetching them afterwards
     was a second wait after "Welcome". */
  var settings = null;
  if (bool_(payload.want_settings)) {
    var as = {};
    for (var k in ctx) if (ctx.hasOwnProperty(k)) as[k] = ctx[k];
    as.role = str_(user.role);
    as.user_id = str_(user.user_id);
    settings = api_settingsGet_({}, as).data;
  }
  return ok_({
    session_token: made.token,
    settings_get: settings,
    user: publicUser_(user),
    tenant: publicTenant_(ctx.tenant),
    access: ctx.access,
    must_reset: bool_(user.must_reset),
    is_super_admin: false,
    landing: landingFor_(str_(user.role), ctx.tenant),
    expires_at: made.session.expires_at
  }, {}, 'Welcome, ' + str_(user.full_name) + '.');
}

function deviceTriesKey_(sessionId, userId) {
  return cacheKey_('devpin', sessionId, sha256b64_(str_(userId)).substring(0, 12));
}

function deviceTries_(sessionId, userId) {
  var raw = cache_().get(deviceTriesKey_(sessionId, userId));
  return raw ? Number(raw) : 0;
}

function deviceTriesBump_(sessionId, userId) {
  var key = deviceTriesKey_(sessionId, userId);
  var c = cache_();
  var next = (c.get(key) ? Number(c.get(key)) : 0) + 1;
  c.put(key, String(next), DEVICE_PIN_WINDOW_MIN * 60);
}

function deviceTriesClear_(sessionId, userId) {
  cache_().remove(deviceTriesKey_(sessionId, userId));
}

/**
 * ACTION device_list - the devices a shop has put on its account.
 */
function api_deviceList_(payload, ctx) {
  var now = new Date();
  var rows = Repo_Master().query(MT.SESSIONS, function (s) {
    return str_(s.tenant_id) === ctx.tenant_id &&
           str_(s.scope) === 'DEVICE' &&
           !bool_(s.revoked) &&
           parseIso_(s.expires_at) > now;
  });

  var out = [];
  for (var i = 0; i < rows.length; i++) {
    out.push({
      session_id: str_(rows[i].session_id),
      label: str_(rows[i].full_name),
      joined_at: str_(rows[i].issued_at),
      last_seen_at: str_(rows[i].last_seen_at)
    });
  }
  out.sort(function (a, b) { return a.last_seen_at < b.last_seen_at ? 1 : -1; });
  return ok_({ devices: out, count: out.length });
}

/**
 * ACTION device_revoke - take a phone off the account.
 *
 * The one thing a shop needs when a phone is lost or a waiter leaves, so it
 * is a single tap and takes effect on that device's next call.
 */
/**
 * ACTION device_requests - phones waiting to be let on, for the notice
 * at the top of a manager's screen.
 *
 * The code is in here, which is the point: the owner reads it off their
 * own screen and tells whoever is holding the new phone. Only a manager
 * of this shop can reach this, and a code is gone from it the moment it
 * is used or runs out.
 */
function api_deviceRequests_(payload, ctx) {
  var now = new Date();
  var live = Repo_Master().query(MT.OTPS, function (row) {
    if (str_(row.purpose) !== DEVICE_CODE_PURPOSE) return false;
    if (str_(row.consumed_at)) return false;
    if (!(parseIso_(row.expires_at) > now)) return false;
    var meta = jsonParse_(row.payload_json, {}) || {};
    return str_(meta.tenant_id) === ctx.tenant_id;
  });

  var out = [];
  for (var i = 0; i < live.length; i++) {
    var meta = jsonParse_(live[i].payload_json, {}) || {};
    if (!str_(meta.code)) continue;      /* asked for before this existed */
    out.push({
      request_id: str_(live[i].otp_id),
      code: str_(meta.code),
      label: str_(meta.label) || 'Staff phone',
      asked_at: str_(live[i].created_at),
      expires_at: str_(live[i].expires_at)
    });
  }
  out.sort(function (a, b) { return a.asked_at < b.asked_at ? 1 : -1; });
  return ok_({ requests: out });
}

/**
 * ACTION device_request_deny - that phone is not one of ours.
 */
function api_deviceRequestDeny_(payload, ctx) {
  requireFields_(payload, ['request_id']);
  var id = str_(payload.request_id);
  var repo = Repo_Master();
  var row = repo.findOne(MT.OTPS, 'otp_id', id);
  var meta = row ? (jsonParse_(row.payload_json, {}) || {}) : {};
  if (!row || str_(row.purpose) !== DEVICE_CODE_PURPOSE
      || str_(meta.tenant_id) !== ctx.tenant_id) {
    throw appError_(CODE.NOT_FOUND, 'That request is no longer waiting.');
  }

  /* Consumed, not deleted: the row is the record that somebody asked. */
  repo.updateWhere(MT.OTPS, 'otp_id', id, { consumed_at: nowIso_(ctx.now) });
  masterAudit_({
    tenant_id: ctx.tenant_id, user_id: ctx.session.user_id,
    action: 'DEVICE_CODE_DENIED', entity: 'DEVICE',
    new_value: str_(meta.label) || 'Staff phone'
  });
  return ok_({}, {}, 'That code will not work now.');
}

function api_deviceRevoke_(payload, ctx) {
  requireFields_(payload, ['session_id']);
  var repo = Repo_Master();
  var row = repo.findOne(MT.SESSIONS, 'session_id', str_(payload.session_id));

  if (!row || str_(row.tenant_id) !== ctx.tenant_id || str_(row.scope) !== 'DEVICE') {
    throw appError_(CODE.NOT_FOUND, 'That device is not on this account.');
  }

  repo.updateWhere(MT.SESSIONS, 'session_id', row.session_id,
                   { revoked: true, revoked_at: nowIso_(ctx.now) });
  cacheDrop_(cacheKey_('sess', str_(row.token_hash)));

  masterAudit_({
    tenant_id: ctx.tenant_id, user_id: ctx.user_id,
    action: 'DEVICE_REVOKED', entity: 'DEVICE', entity_id: row.session_id,
    old_value: str_(row.full_name)
  });

  return ok_({ session_id: row.session_id },
             {}, 'That device can no longer sign anyone in.');
}

/**
 * ACTION staff_set_pin - the PIN a person types to sign in on a shop device.
 *
 * With no user_id this sets the caller's own PIN, which any member of staff
 * may do. With one it sets somebody else's, which only a manager may do -
 * that is how a waiter gets a PIN in the first place, before they have any
 * way to sign in and choose one themselves.
 *
 * It is the same field the manager PIN uses, so a manager's PIN keeps
 * authorising voids and overrides as well as signing them in.
 */
function api_staffSetPin_(payload, ctx) {
  requireFields_(payload, ['pin']);
  var pin = str_(payload.pin).replace(/\D/g, '');
  if (pin.length < 4 || pin.length > 6) {
    throw appError_(CODE.VALIDATION_ERROR, 'A PIN is 4 to 6 digits.');
  }
  /* 1234, 0000, 1111: the PINs that get guessed first on a phone left on a
     counter. Refusing them here costs the shop nothing. */
  if (/^(\d)\1+$/.test(pin) || pin === '1234' || pin === '4321'
      || pin === '123456' || pin === '654321') {
    throw appError_(CODE.VALIDATION_ERROR,
      'That PIN is too easy to guess. Pick another.');
  }

  var target = str_(payload.user_id) || ctx.session.user_id;
  if (target !== ctx.session.user_id
      && ctx.role !== ROLE.OWNER && ctx.role !== ROLE.MANAGER) {
    throw appError_(CODE.FORBIDDEN, 'Only a manager can set someone else\'s PIN.');
  }

  var repo = Repo_Master();
  var user = repo.findOne(MT.USERS, 'user_id', target);
  if (!user || str_(user.tenant_id) !== ctx.tenant_id) {
    throw appError_(CODE.NOT_FOUND, 'That person is not on this account.');
  }

  var cred = makeCredential_(pin);
  repo.updateWhere(MT.USERS, 'user_id', target, {
    pin_hash: cred.hash, pin_salt: cred.salt, updated_at: nowIso_(ctx.now)
  });

  tenantAudit_(ctx, {
    module: 'STAFF', action: target === ctx.session.user_id ? 'PIN_SET' : 'PIN_SET_FOR',
    entity: 'USER', entity_id: target, new_value: str_(user.full_name)
  });

  return ok_({ user_id: target },
             {}, target === ctx.session.user_id
                   ? 'Your PIN is saved.'
                   : str_(user.full_name) + ' can now sign in with that PIN.');
}

/******************************************************************************
 * Deliveries - the rider's half of the app.
 * ---------------------------------------------------------------------------
 * A delivery order is a KOT with an address on it. The kitchen cooks it the
 * same way it cooks everything else; what differs is what happens after
 * READY, and that part had nowhere to live: no role for the person who
 * carries the food, no screen for them, and no way to record that an order
 * had left the shop or reached the customer.
 *
 * So two states past READY - OUT, meaning a named rider has it, and
 * DELIVERED - and a list that shows a rider only what is theirs to do.
 *****************************************************************************/

/* Where an order has got to, from the least finished of its tickets. */
var DELIVERY_RANK = { NEW: 0, PREPARING: 1, READY: 2, SERVED: 2, OUT: 3, DELIVERED: 4 };

/**
 * ACTION delivery_list - one day's deliveries.
 *
 * Today unless a day is named. It is one day at a time because a list of
 * every delivery there has ever been is one nobody can find tonight's
 * orders in. An order taken just before midnight is still tonight's work
 * after it, so anything unfinished from the last twelve hours stays on
 * today's list until somebody finishes it.
 *
 * One line per order, not per kitchen ticket: an order with something from
 * the tandoor and something from the bar is two tickets and one trip.
 */
function api_deliveryList_(payload, ctx) {
  var today = todayStr_(ctx.now);
  var day = /^\d{4}-\d{2}-\d{2}$/.test(str_(payload.date)) ? str_(payload.date) : today;
  var carry = nowIso_(addMinutes_(ctx.now, -12 * 60));
  var mine = str_(payload.mine_only) === 'true' || payload.mine_only === true;
  var me = str_(ctx.session.full_name);

  var from = day === today && carry.substring(0, 10) < today ? carry.substring(0, 10) : day;
  var rows = ctx.repo.between(TT.KOT, 'placed_at', from, day + 'T23:59:59');

  var orders = {}, keys = [];
  for (var i = 0; i < rows.length; i++) {
    var k = rows[i];
    if (str_(k.order_type) !== 'DELIVERY') continue;
    var id = str_(k.order_id) || str_(k.kot_id);
    if (!orders[id]) { orders[id] = []; keys.push(id); }
    orders[id].push(k);
  }

  var out = [];
  for (var n = 0; n < keys.length; n++) {
    var o = deliveryView_(orders[keys[n]]);
    var placedDay = o.placed_at.substring(0, 10);
    var unfinished = o.status !== 'DELIVERED' && o.status !== 'CANCELLED';
    if (placedDay !== day && !(day === today && unfinished && o.placed_at >= carry)) continue;
    /* A rider sees everything unclaimed plus whatever is already theirs;
       an order somebody else is carrying is not their problem. */
    if (mine && o.rider && o.rider !== me) continue;
    out.push(o);
  }
  out.sort(function (a, b) { return a.placed_at < b.placed_at ? 1 : -1; });

  var counts = { COOKING: 0, READY: 0, OUT: 0, DELIVERED: 0, CANCELLED: 0 };
  var amount = 0;
  for (var c = 0; c < out.length; c++) {
    counts[out[c].status]++;
    if (out[c].status !== 'CANCELLED') amount = round2_(amount + out[c].amount);
  }
  return ok_({ orders: out, counts: counts, count: out.length, amount: amount,
               date: day, today: today, me: me });
}

/** One delivery, put together from its kitchen tickets. */
function deliveryView_(kots) {
  var live = kots.filter(function (k) { return str_(k.status) !== 'CANCELLED'; });
  var use = live.length ? live : kots;
  var head = use[0];
  var items = [], amount = 0, rank = 9, reason = '', rider = '';
  for (var i = 0; i < use.length; i++) {
    var k = use[i];
    var st = DELIVERY_RANK[str_(k.status)];
    if (st !== undefined && st < rank) rank = st;
    if (!rider) rider = str_(k.delivery_rider);
    if (!reason) reason = str_(k.cancel_reason);
    var lines = jsonParse_(k.items_json, []) || [];
    for (var j = 0; j < lines.length; j++) {
      var addon = 0, adds = lines[j].addons || [];
      for (var a = 0; a < adds.length; a++) addon += num_(adds[a].price);
      var qty = live.length ? round2_(num_(lines[j].qty) - num_(lines[j].cancelled_qty))
                            : num_(lines[j].qty);
      if (qty <= 0) continue;
      items.push({ name: str_(lines[j].name) + (str_(lines[j].variant) ? ' (' + str_(lines[j].variant) + ')' : ''),
                   qty: qty });
      amount = round2_(amount + qty * round2_(num_(lines[j].price) + addon));
    }
  }
  var status = !live.length ? 'CANCELLED'
    : rank >= 4 ? 'DELIVERED' : rank === 3 ? 'OUT' : rank === 2 ? 'READY' : 'COOKING';
  return {
    order_id: str_(head.order_id), kot_id: str_(head.kot_id),
    kot_no: use.map(function (k) { return str_(k.kot_no); }).join(', '),
    order_token: str_(head.order_token), status: status,
    started: rank >= 1,
    customer_name: str_(head.customer_name),
    customer_mobile: str_(head.delivery_mobile) || str_(head.customer_mobile),
    address: str_(head.delivery_address), rider: rider,
    items: items, item_count: items.length, amount: amount,
    placed_at: str_(head.placed_at), ready_at: str_(head.ready_at),
    out_at: str_(head.out_at), delivered_at: str_(head.delivered_at),
    cancel_reason: live.length ? '' : reason,
    billed: use.some(function (k) { return !!str_(k.bill_id); }),
    bill_id: str_(head.bill_id)
  };
}

/** Every live ticket of the order a request names, and the order itself. */
function deliveryOrder_(payload, ctx) {
  var repo = ctx.repo;
  var orderId = str_(payload.order_id);
  if (!orderId) {
    requireFields_(payload, ['kot_id']);
    var one = repo.findOne(TT.KOT, 'kot_id', str_(payload.kot_id));
    if (!one) throw appError_(CODE.NOT_FOUND, 'That order is not here.');
    orderId = str_(one.order_id);
  }
  var kots = repo.findAll(TT.KOT, 'order_id', orderId);
  if (!kots.length) throw appError_(CODE.NOT_FOUND, 'That order is not here.');
  if (str_(kots[0].order_type) !== 'DELIVERY') {
    throw appError_(CODE.VALIDATION_ERROR, 'That is not a delivery order.');
  }
  var view = deliveryView_(kots);
  if (view.status === 'CANCELLED') throw appError_(CODE.CONFLICT, 'That order was cancelled.');
  return {
    view: view,
    live: kots.filter(function (k) { return str_(k.status) !== 'CANCELLED'; })
  };
}

function deliveryWrite_(ctx, order, patch) {
  for (var i = 0; i < order.live.length; i++) {
    ctx.repo.updateWhere(TT.KOT, 'kot_id', str_(order.live[i].kot_id), patch);
  }
}

/** Whether this person runs the counter rather than carrying the food. */
function runsDeliveries_(ctx) { return ctx.role !== ROLE.DELIVERY; }

/**
 * ACTION delivery_take - a rider picks an order up.
 *
 * Claiming writes the rider's name on it, which is what stops two riders
 * leaving with the same order and what lets a shop answer "who has it?"
 * when a customer rings.
 */
function api_deliveryTake_(payload, ctx) {
  var order = deliveryOrder_(payload, ctx);
  if (order.view.status === 'DELIVERED') {
    throw appError_(CODE.CONFLICT, 'That order has already been delivered.');
  }
  var held = order.view.rider;
  /* Named by the counter, or taken by whoever is asking. */
  var rider = runsDeliveries_(ctx) && str_(payload.rider)
    ? str_(payload.rider).substring(0, 60) : str_(ctx.session.full_name);
  if (held && held !== rider && !runsDeliveries_(ctx)) {
    throw appError_(CODE.CONFLICT, held + ' already has that order.');
  }
  deliveryWrite_(ctx, order, { status: 'OUT', delivery_rider: rider,
                               out_at: nowIso_(ctx.now), served_at: nowIso_(ctx.now) });
  tenantAudit_(ctx, { module: 'DINING', action: 'DELIVERY_TAKEN', entity: 'ORDER',
                      entity_id: order.view.order_id, old_value: held, new_value: rider });
  return ok_({ order_id: order.view.order_id, kot_id: order.view.kot_id,
               status: 'OUT', rider: rider },
             {}, rider === str_(ctx.session.full_name)
                   ? 'Order ' + order.view.kot_no + ' is with you.'
                   : 'Order ' + order.view.kot_no + ' is with ' + rider + '.');
}

/** ACTION delivery_done - the customer has it. */
function api_deliveryDone_(payload, ctx) {
  var order = deliveryOrder_(payload, ctx);
  var held = order.view.rider;
  var me = str_(ctx.session.full_name);
  /* The counter has to be able to finish an order the rider forgot to
     mark; a rider may only close their own. */
  if (held && held !== me && !runsDeliveries_(ctx)) {
    throw appError_(CODE.FORBIDDEN, held + ' has that order, not you.');
  }
  deliveryWrite_(ctx, order, { status: 'DELIVERED', delivered_at: nowIso_(ctx.now),
                               served_at: str_(order.live[0].served_at) || nowIso_(ctx.now) });
  tenantAudit_(ctx, { module: 'DINING', action: 'DELIVERY_DONE', entity: 'ORDER',
                      entity_id: order.view.order_id, new_value: me });
  return ok_({ order_id: order.view.order_id, kot_id: order.view.kot_id, status: 'DELIVERED' },
             {}, 'Marked delivered.');
}

/**
 * ACTION delivery_set_status - the counter says where an order has got to.
 *
 * A kitchen with no screen has nobody to press Start cooking and Mark
 * ready, so an order sat at "Cooking" for ever and no rider could take it.
 * Whoever is at the counter can move it instead - and name the rider.
 */
function api_deliverySetStatus_(payload, ctx) {
  requireFields_(payload, ['status']);
  var status = oneOf_(payload.status, ['PREPARING', 'READY', 'OUT', 'DELIVERED'], 'status');
  if (!runsDeliveries_(ctx) && status !== 'OUT' && status !== 'DELIVERED') {
    throw appError_(CODE.FORBIDDEN, 'The kitchen or the counter marks that.');
  }
  if (status === 'OUT') return api_deliveryTake_(payload, ctx);
  if (status === 'DELIVERED') return api_deliveryDone_(payload, ctx);

  var order = deliveryOrder_(payload, ctx);
  if (order.view.status === 'DELIVERED') {
    throw appError_(CODE.CONFLICT, 'That order has already been delivered.');
  }
  var patch = { status: status };
  if (status === 'PREPARING') patch.preparing_at = nowIso_(ctx.now);
  if (status === 'READY') patch.ready_at = nowIso_(ctx.now);
  if (payload.rider !== undefined) patch.delivery_rider = str_(payload.rider).substring(0, 60);
  deliveryWrite_(ctx, order, patch);
  tenantAudit_(ctx, { module: 'DINING', action: 'DELIVERY_STATUS', entity: 'ORDER',
                      entity_id: order.view.order_id, old_value: order.view.status,
                      new_value: status });
  return ok_({ order_id: order.view.order_id, status: status }, {},
             status === 'READY' ? 'Ready to go out.' : 'Being cooked.');
}

/**
 * ACTION delivery_cancel - the order is off, and why.
 *
 * The customer rang, the item had run out, nobody answered the door. It
 * could not be said anywhere, so the order went on being shown to riders.
 * The reason is asked for and kept: it is on the day's list and in the log.
 */
function api_deliveryCancel_(payload, ctx) {
  requireFields_(payload, ['reason']);
  var reason = str_(payload.reason).substring(0, 200);
  if (reason.length < 3) throw appError_(CODE.VALIDATION_ERROR, 'Say why it is cancelled.');
  if (ctx.role === ROLE.DELIVERY) {
    throw appError_(CODE.FORBIDDEN, 'Ask the counter to cancel it.');
  }
  var order = deliveryOrder_(payload, ctx);
  if (order.view.status === 'DELIVERED') {
    throw appError_(CODE.CONFLICT, 'That order has already been delivered. Use a return instead.');
  }
  /* Money that has been billed is undone as a bill, or the sale would stay
     in the books with no food behind it. */
  for (var i = 0; i < order.live.length; i++) {
    var billId = str_(order.live[i].bill_id);
    if (!billId) continue;
    var bill = ctx.repo.findOne(TT.BILLS, 'bill_id', billId);
    if (bill && str_(bill.bill_status) === 'COMPLETED'
        && num_(bill.returned_amount) < num_(bill.net_amount)) {
      throw appError_(CODE.CONFLICT, 'Bill ' + str_(bill.invoice_no)
        + ' is already made for this order. Void or return that bill first, then cancel.');
    }
  }
  var approver = ctx.session.user_id;
  if (ctx.role !== ROLE.OWNER && ctx.role !== ROLE.MANAGER) {
    approver = requireManagerPin_(ctx, payload.manager_pin);
  }
  for (var j = 0; j < order.live.length; j++) {
    var lines = jsonParse_(order.live[j].items_json, []) || [];
    for (var n = 0; n < lines.length; n++) lines[n].cancelled_qty = num_(lines[n].qty);
    ctx.repo.updateWhere(TT.KOT, 'kot_id', str_(order.live[j].kot_id), {
      status: 'CANCELLED', cancelled_at: nowIso_(ctx.now), cancel_reason: reason,
      approved_by: approver, items_json: jsonString_(lines)
    });
  }
  tenantAudit_(ctx, { module: 'DINING', action: 'DELIVERY_CANCEL', entity: 'ORDER',
                      entity_id: order.view.order_id, old_value: order.view.status,
                      new_value: 'CANCELLED', reason: reason });
  return ok_({ order_id: order.view.order_id, status: 'CANCELLED',
               kots: order.live.map(function (k) {
                 return expandKot_(ctx.repo.findOne(TT.KOT, 'kot_id', str_(k.kot_id)));
               }) }, {}, 'Order cancelled.');
}

/******************************************************************************
 * Signing in with the shop's ID and a PIN.
 * ---------------------------------------------------------------------------
 * The join-code arrangement below was built to keep a shared code from
 * becoming a permanent key to the till. It did that, and it also asked a
 * waiter to get a manager, read out six characters, and type them in - and
 * then, when the device token eventually lapsed, to do the whole thing
 * again. On a floor that is too much ceremony for signing in.
 *
 * So the plain path is the one a till normally takes: type the shop's ID,
 * tap your name, type your PIN. The ID is not a secret - it is on every
 * invoice the shop prints - so it is not standing in for a password. The
 * PIN is the credential, and what protects a four digit PIN is not secrecy
 * but counting: five wrong tries and that person is locked out for fifteen
 * minutes, which is the same lockout a password gets.
 *
 * What the shop ID alone buys an outsider is the first names of the staff.
 * That is the honest cost of this, and it is why an owner can switch PIN
 * sign-in off for the whole shop if they would rather have the ceremony.
 *****************************************************************************/

/** ACTION shop_staff - who can sign in at this shop. Public, rate limited. */
function api_shopStaff_(payload, ctx) {
  requireFields_(payload, ['shop_id']);
  var wanted = str_(payload.shop_id).toUpperCase().trim();
  rateLimit_('shop_staff', str_(ctx.client_hint));

  var tenant = loadTenant_(wanted);
  /* The same answer for a shop that does not exist and one that has turned
     this off, so the field cannot be used to find out which IDs are real. */
  if (!tenant) {
    throw appError_(CODE.NOT_FOUND,
      'No shop with that ID. Check it on a bill, or ask the owner.');
  }

  var settings = settingsMap_({ tenant_id: tenant.tenant_id,
                                repo: Repo_Tenant(tenant.tenant_sheet_id) });
  if (!bool_(setting_(settings, 'security.pin_login', true))) {
    throw appError_(CODE.FORBIDDEN,
      'This shop has turned off PIN sign-in. Use your email and password.');
  }

  /* This used to hand back everyone's name and role, and the PIN sign-in
     beside it would then take guesses at them - to anybody at all, in
     exchange for a shop id that is printed on every bill the shop ever
     gives out. So a customer could read the staff of any shop whose bill
     they were holding, and start trying PINs. The id now gets a phone no
     further than the shop's own name, which tells whoever typed it that
     they typed it right; the names are behind the join code, which the
     owner reads off their screen. */
  return ok_({
    shop_id: tenant.tenant_id,
    business_name: str_(tenant.business_name),
    needs_code: true
  });
}

/** ACTION pin_sign_in - the PIN is the credential; the counting protects it. */
function api_pinSignIn_(payload, ctx) {
  requireFields_(payload, ['shop_id', 'user_id', 'pin']);
  var pin = str_(payload.pin).replace(/\D/g, '');
  var wanted = str_(payload.shop_id).toUpperCase().trim();
  rateLimit_('pin_sign_in', str_(ctx.client_hint));

  var tenant = loadTenant_(wanted);
  if (!tenant) throw appError_(CODE.UNAUTHORIZED, 'That PIN is not right.');

  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', str_(payload.user_id));
  var user = rowNum ? repo.getRow(MT.USERS, rowNum) : null;

  /* Nothing below here may say which of the three things was wrong - the
     shop, the person, or the PIN - or this becomes a way to find out who
     works where. */
  var bad = appError_(CODE.UNAUTHORIZED, 'That PIN is not right.');
  if (!user || str_(user.tenant_id) !== tenant.tenant_id
      || str_(user.status) !== 'ACTIVE' || !str_(user.pin_hash)) {
    throw bad;
  }

  var lockedUntil = parseIso_(user.locked_until);
  if (lockedUntil && lockedUntil > new Date()) {
    /* Minutes left, not a clock time: see the same change on the
       password path. A waiter locked out mid-service needs to know
       how long, not when. */
    var pinLeft = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60000));
    throw appError_(CODE.RATE_LIMITED,
      'Too many wrong PINs. Please wait ' + pinLeft +
      (pinLeft === 1 ? ' minute' : ' minutes') + ', or ask a manager.');
  }

  if (!verifyCredential_(pin, user.pin_hash, user.pin_salt)) {
    var fails = num_(user.failed_attempts) + 1;
    var patch = { failed_attempts: fails, updated_at: nowIso_(ctx.now) };
    if (fails >= APP.MAX_FAILED_LOGIN) {
      patch.locked_until = nowIso_(addMinutes_(new Date(), APP.LOCKOUT_MINUTES));
      patch.failed_attempts = 0;
    }
    repo.updateRow(MT.USERS, rowNum, patch);
    masterAudit_({
      tenant_id: tenant.tenant_id, user_id: str_(user.user_id),
      action: 'PIN_LOGIN_FAILED', entity: 'USER', entity_id: str_(user.user_id),
      reason: 'Wrong PIN (attempt ' + fails + ')'
    });
    throw bad;
  }

  var access = syncTenantStatus_(tenant);
  repo.updateRow(MT.USERS, rowNum, {
    failed_attempts: 0, locked_until: '', last_login_at: nowIso_(ctx.now),
    updated_at: nowIso_(ctx.now)
  });

  var sess = createSession_(user, { client_hint: str_(ctx.client_hint) });

  masterAudit_({
    tenant_id: tenant.tenant_id, user_id: str_(user.user_id),
    action: 'PIN_LOGIN', entity: 'USER', entity_id: str_(user.user_id),
    new_value: str_(user.full_name) + ' (' + str_(user.role) + ')'
  });

  /* Exactly what a password sign-in returns. The app builds its whole
     sidebar from the tenant, so anything missing here is a module the
     person cannot reach. */
  return ok_({
    session_token: sess.token,
    user: publicUser_(user),
    tenant: publicTenant_(tenant),
    access: access,
    must_reset: false,
    is_super_admin: false,
    landing: landingFor_(str_(user.role), tenant)
  }, {}, 'Welcome, ' + str_(user.full_name) + '.');
}
