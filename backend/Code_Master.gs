/*******************************************************************************
 * TX360 — Code_Master.gs
 * -----------------------------------------------------------------------------
 * Platform layer. Everything that lives in MASTER_REGISTRY_SHEET.
 *
 *   1. Bootstrap helpers you run ONCE from the Apps Script editor
 *   2. Session engine (issue / verify / revoke)
 *   3. Tenant resolution, trial evaluation, soft-lock, module gating
 *   4. Audit logging (master + tenant)
 *   5. Email OTP engine
 *   6. Self-signup, login, forgot password, change password
 *   7. Database-per-tenant provisioning + seeding
 *   8. Tenant staff management
 *   9. Trial / dummy token / credit engine + payment adapter
 *  10. Support tickets
 *  11. Single Super Admin console
 *  12. Scheduled maintenance (backups, expiry sweep, reminders)
 ******************************************************************************/

/* =============================================================================
 * 1. BOOTSTRAP — run these three from the editor, in this order
 * ========================================================================== */

/**
 * STEP 1. Creates the master registry spreadsheet, the private Drive folder
 * that will hold every tenant database, the backup folder, seeds the default
 * plans, and stores all IDs in Script Properties.
 * Safe to re-run: it reuses whatever already exists.
 */
function setupMasterPlatform() {
  return withLock_(function () {
    var report = { created: [], reused: [] };

    var masterId = prop_('MASTER_SHEET_ID');
    if (masterId) {
      try {
        SpreadsheetApp.openById(masterId);
        report.reused.push('MASTER_SHEET_ID=' + masterId);
      } catch (e) {
        masterId = '';
      }
    }
    if (!masterId) {
      var ss = SpreadsheetApp.create(APP.NAME + ' — MASTER REGISTRY');
      masterId = ss.getId();
      setProp_('MASTER_SHEET_ID', masterId);
      report.created.push('MASTER_SHEET_ID=' + masterId);
    }

    var folderId = prop_('SAAS_DB_FOLDER_ID');
    var folder = null;
    if (folderId) {
      try { folder = DriveApp.getFolderById(folderId); report.reused.push('SAAS_DB_FOLDER_ID=' + folderId); }
      catch (e) { folder = null; }
    }
    if (!folder) {
      folder = DriveApp.createFolder('SaaS_Tenant_DBs');
      setProp_('SAAS_DB_FOLDER_ID', folder.getId());
      report.created.push('SAAS_DB_FOLDER_ID=' + folder.getId());
    }

    var backupId = prop_('SAAS_BACKUP_FOLDER_ID');
    var backup = null;
    if (backupId) {
      try { backup = DriveApp.getFolderById(backupId); report.reused.push('SAAS_BACKUP_FOLDER_ID=' + backupId); }
      catch (e) { backup = null; }
    }
    if (!backup) {
      backup = folder.createFolder('SaaS_Backups');
      setProp_('SAAS_BACKUP_FOLDER_ID', backup.getId());
      report.created.push('SAAS_BACKUP_FOLDER_ID=' + backup.getId());
    }

    /* Move the master sheet into the private folder, out of Drive root. */
    try { DriveApp.getFileById(masterId).moveTo(folder); } catch (e) { /* already there */ }

    var repo = Repo_Master();
    repo.ensureAllTabs();
    seedPlans_(repo);
  seedModules_(repo);

    if (!prop_('TENANT_SEQ')) setProp_('TENANT_SEQ', '10000');
    if (!prop_('REPORT_FEED_KEY')) setProp_('REPORT_FEED_KEY', randomToken_().substring(0, 40));

    installDailyTriggers_();

    var out = {
      master_sheet_id: masterId,
      master_sheet_url: 'https://docs.google.com/spreadsheets/d/' + masterId + '/edit',
      tenant_folder_id: folder.getId(),
      backup_folder_id: backup.getId(),
      report_feed_key: prop_('REPORT_FEED_KEY'),
      created: report.created,
      reused: report.reused,
      next_step: 'Run initSuperAdmin("you@example.com", "YourStrongPassword#1")'
    };
    console.log(JSON.stringify(out, null, 2));
    return out;
  });
}

/**
 * STEP 2. Creates the single platform Super Admin. Credentials live in Script
 * Properties only — never in the Master Sheet, never in the repository.
 */
function initSuperAdmin(email, password) {
  var mail = normalizeEmail_(email);
  if (!isEmail_(mail)) throw new Error('initSuperAdmin: a valid email is required.');
  if (str_(password).length < APP.PASSWORD_MIN_LENGTH) {
    throw new Error('initSuperAdmin: password must be at least ' +
                    APP.PASSWORD_MIN_LENGTH + ' characters.');
  }
  var cred = makeCredential_(String(password));
  setProp_('SUPER_ADMIN_EMAIL', mail);
  setProp_('SUPER_ADMIN_PASS_HASH', cred.hash);
  setProp_('SUPER_ADMIN_SALT', cred.salt);

  masterAudit_({
    actor_user_id: 'SYSTEM', actor_email: mail, actor_role: ROLE.SUPER_ADMIN,
    action: 'SUPER_ADMIN_INIT', entity: 'PLATFORM', entity_id: 'SUPER_ADMIN',
    new_value: mail, reason: 'Bootstrap from Apps Script editor'
  });

  var out = { ok: true, super_admin_email: mail,
              next_step: 'Deploy the web app, then log in from the frontend.' };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

/**
 * STEP 3 (optional). Creates a fully seeded demo business so the UI can be
 * tested instantly. Login: demo@billops360.test / Demo@12345
 */
function createDemoTenant() {
  var email = 'demo@billops360.test';
  var repo = Repo_Master();
  var existing = repo.findOne(MT.USERS, 'email', email);
  if (existing) {
    var t = repo.findOne(MT.TENANTS, 'tenant_id', existing.tenant_id);
    var already = {
      ok: true, already_exists: true, tenant_id: existing.tenant_id,
      login_email: email, login_password: 'Demo@12345',
      sheet_url: t ? tenantSheetUrl_(t.tenant_sheet_id) : ''
    };
    console.log(JSON.stringify(already, null, 2));
    return already;
  }

  var result = provisionTenant_({
    business_name: 'Demo Mart, Dhaba & Parking',
    business_type: 'ALL_IN_ONE',
    owner_name: 'Demo Owner',
    email: email,
    mobile: '+919000000001',
    password: 'Demo@12345',
    state_code: '02',
    gstin: '',
    address: 'Mall Road',
    city: 'Shimla',
    pincode: '171001',
    terms_accepted_at: nowIso_(),
    signup_source: 'DEMO'
  });

  seedDemoData_(result.tenant);

  var out = {
    ok: true, tenant_id: result.tenant.tenant_id,
    login_email: email, login_password: 'Demo@12345',
    sheet_url: tenantSheetUrl_(result.tenant.tenant_sheet_id)
  };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

/** Idempotently installs the nightly maintenance trigger. */
function installDailyTriggers_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'dailyMaintenance') return false;
  }
  ScriptApp.newTrigger('dailyMaintenance')
    .timeBased().atHour(1).nearMinute(15).everyDays(1)
    .inTimezone(APP.TZ).create();
  return true;
}

function seedPlans_(repo) {
  var defaults = [
    { plan_code: 'FREE_TRIAL', plan_name: APP.TRIAL_DAYS + '-Day Free Trial', price_inr: 0,
      duration_days: APP.TRIAL_DAYS, bill_credits: -1, wa_credits: 50,
      modules: { retail: true, dining: true, parking: true, bus: true, whatsapp_api: false, claude_reports: true },
      features: ['Every module', 'Unlimited bills for ' + APP.TRIAL_DAYS + ' days', 'GST reports', 'Free WhatsApp links'] },
    { plan_code: 'STARTER_M', plan_name: 'Starter — Monthly', price_inr: 499,
      duration_days: 30, bill_credits: -1, wa_credits: 250,
      modules: { retail: true, dining: true, parking: true, bus: true, whatsapp_api: true, claude_reports: true },
      features: ['Every module', 'Unlimited bills', '250 WhatsApp messages', 'Daily Drive backup'] },
    { plan_code: 'PRO_Q', plan_name: 'Pro — 90 Days', price_inr: 1299,
      duration_days: 90, bill_credits: -1, wa_credits: 1000,
      modules: { retail: true, dining: true, parking: true, bus: true, whatsapp_api: true, claude_reports: true },
      features: ['Everything in Starter', '1000 WhatsApp messages', 'Priority support'] },
    { plan_code: 'PRO_Y', plan_name: 'Pro — Yearly', price_inr: 4499,
      duration_days: 365, bill_credits: -1, wa_credits: 5000,
      modules: { retail: true, dining: true, parking: true, bus: true, whatsapp_api: true, claude_reports: true },
      features: ['Everything in Pro', '5000 WhatsApp messages', '2 months free'] }
  ];
  for (var i = 0; i < defaults.length; i++) {
    var p = defaults[i];
    var at = repo.findRow(MT.PLANS, 'plan_code', p.plan_code);
    if (at) {
      /* The trial is not a price anybody edits. Its row says what the
         software really gives, also in a shop opened before that changed. */
      if (p.plan_code === 'FREE_TRIAL' && num_(repo.getRow(MT.PLANS, at).duration_days) !== p.duration_days) {
        repo.updateRow(MT.PLANS, at, { plan_name: p.plan_name, duration_days: p.duration_days,
                                       features_json: jsonString_(p.features), updated_at: nowIso_() });
      }
      continue;
    }
    repo.append(MT.PLANS, {
      plan_code: p.plan_code, plan_name: p.plan_name, price_inr: p.price_inr,
      duration_days: p.duration_days, bill_credits: p.bill_credits,
      wa_credits: p.wa_credits, modules_json: jsonString_(p.modules),
      features_json: jsonString_(p.features), is_active: true,
      sort_order: i + 1, updated_at: nowIso_()
    });
  }
}

/* =============================================================================
 * 2. SESSION ENGINE
 * ========================================================================== */

/**
 * The tenant's own sign-in length, read straight from its settings sheet.
 * Falls back to the platform default for a super admin, who has no tenant,
 * and for anything that cannot be read.
 */
/* How long a session of this kind lasts for this shop. A support view is
   deliberately short and must never be extended into a working day. */
function sessionHoursFor_(tenantId, scope) {
  /* The scope is SUPPORT_READONLY; matching only the first word of it
     here meant a half-hour support view was stretched to a fortnight
     the moment it was used. */
  if (str_(scope).indexOf('SUPPORT') === 0) return 0;
  if (str_(scope) === 'DEVICE') return DEVICE_SESSION_HOURS;
  return tenantSessionHours_(tenantId) || APP.SESSION_HOURS;
}

function tenantSessionHours_(tenantId) {
  if (!tenantId) return 0;
  try {
    var tenant = loadTenant_(tenantId);
    if (!tenant || !str_(tenant.tenant_sheet_id)) return 0;
    var repo = Repo_Tenant(str_(tenant.tenant_sheet_id));
    var row = repo.findOne(TT.SETTINGS, 'setting_key', 'security.session_hours');
    var hours = row ? num_(unsanitizeCell_(row.setting_value)) : 0;
    if (!hours || hours < 1 || hours > 720) return 0;
    return hours;
  } catch (err) {
    return 0;
  }
}

function createSession_(user, opts) {
  var o = opts || {};
  var raw = randomToken_();
  /* How long a sign-in lasts is the tenant's call: a shared counter machine
     wants a short one, an office laptop a long one. */
  var hours = o.hours || tenantSessionHours_(str_(user.tenant_id)) || APP.SESSION_HOURS;
  var now = new Date();
  var session = {
    session_id: newId_('SES', 6),
    token_hash: sha256b64_(raw),
    user_id: user.user_id,
    tenant_id: str_(user.tenant_id),
    role: user.role,
    email: user.email,
    full_name: user.full_name,
    issued_at: nowIso_(now),
    expires_at: nowIso_(addMinutes_(now, hours * 60)),
    last_seen_at: nowIso_(now),
    revoked: false,
    revoked_at: '',
    client_hint: str_(o.client_hint).substring(0, 120),
    scope: o.scope || 'FULL'
  };
  Repo_Master().append(MT.SESSIONS, session);
  cachePut_(cacheKey_('sess', session.token_hash), {
    user_id: session.user_id, tenant_id: session.tenant_id, role: session.role,
    email: session.email, full_name: session.full_name,
    expires_at: session.expires_at, scope: session.scope,
    session_id: session.session_id,
    /* Carried on the session so the per-person screen rules cost nothing
       to enforce: without this every single request would read a row
       from the master sheet before it could do anything. */
    denied_screens: jsonParse_(user.denied_screens, []) || [],
    granted_screens: jsonParse_(user.granted_screens, []) || []
  }, APP.CACHE_TTL.SESSION);

  return { token: raw, session: session };
}

function verifySession_(rawToken) {
  var token = str_(rawToken);
  if (!token) throw appError_(CODE.UNAUTHORIZED, 'Please sign in to continue.');

  var hash = sha256b64_(token);
  var key = cacheKey_('sess', hash);
  var cached = cacheGet_(key);

  if (cached) {
    if (parseIso_(cached.expires_at) && parseIso_(cached.expires_at) < new Date()) {
      cacheDrop_(key);
      throw appError_(CODE.UNAUTHORIZED, 'Your session has expired. Please sign in again.');
    }
    return cached;
  }

  var repo = Repo_Master();
  var row = repo.findOne(MT.SESSIONS, 'token_hash', hash);
  if (!row) throw appError_(CODE.UNAUTHORIZED, 'Invalid session. Please sign in again.');
  if (bool_(row.revoked)) {
    throw appError_(CODE.UNAUTHORIZED, 'This session was signed out. Please sign in again.');
  }
  var exp = parseIso_(row.expires_at);
  if (!exp || exp < new Date()) {
    throw appError_(CODE.UNAUTHORIZED, 'Your session has expired. Please sign in again.');
  }

  /* Role/status may have changed since issue — re-check the user every time
     the cache misses, so a disabled staff member is locked out promptly. */
  if (str_(row.scope) === 'DEVICE') {
    /* A phone on the counter is nobody in particular - that is the whole
       idea of it - so there is no person to look up. Looking anyway found
       no such user and revoked the phone, so every shop phone fell off
       the account the first time its session was read back from disk,
       which is to say within the half hour. */
  } else if (row.role !== ROLE.SUPER_ADMIN) {
    var user = repo.findOne(MT.USERS, 'user_id', row.user_id);
    if (!user || str_(user.status) !== 'ACTIVE') {
      repo.updateRow(MT.SESSIONS, row._row, { revoked: true, revoked_at: nowIso_() });
      throw appError_(CODE.UNAUTHORIZED, 'This account is no longer active.');
    }
    row.role = user.role;
    row.tenant_id = user.tenant_id;
    row.full_name = user.full_name;
  }

  /* A till in use should not be thrown out in the middle of a shift.
     The expiry was fixed from the moment of signing in, so a counter
     opened at nine was asked for a password again at nine that night,
     mid-rush, with a queue waiting. It now moves forward while the
     session is being used; a session genuinely left alone still runs
     out on its own. Written only once the session is past a third of
     its life, so this is not a write on every request. */
  var exp2 = parseIso_(row.expires_at);
  var hours = sessionHoursFor_(str_(row.tenant_id), str_(row.scope));
  var patch = { last_seen_at: nowIso_() };
  if (exp2 && hours) {
    var lifeMs = hours * 3600000;
    var leftMs = exp2.getTime() - Date.now();
    if (leftMs < lifeMs * 0.67) {
      row.expires_at = nowIso_(addMinutes_(new Date(), hours * 60));
      patch.expires_at = row.expires_at;
    }
  }

  var session = {
    session_id: row.session_id, user_id: row.user_id,
    tenant_id: str_(row.tenant_id), role: row.role, email: row.email,
    full_name: row.full_name, expires_at: row.expires_at,
    scope: str_(row.scope) || 'FULL'
  };
  cachePut_(key, session, APP.CACHE_TTL.SESSION);
  repo.updateRow(MT.SESSIONS, row._row, patch);
  return session;
}

function revokeSessionByToken_(rawToken) {
  var hash = sha256b64_(rawToken);
  cacheDrop_(cacheKey_('sess', hash));
  var repo = Repo_Master();
  var row = repo.findOne(MT.SESSIONS, 'token_hash', hash);
  if (row) repo.updateRow(MT.SESSIONS, row._row, { revoked: true, revoked_at: nowIso_() });
  return !!row;
}

/** Invalidates every live session of a user (password reset, disable, role change). */
function revokeUserSessions_(userId) {
  var repo = Repo_Master();
  var rows = repo.findAll(MT.SESSIONS, 'user_id', userId);
  var n = 0;
  for (var i = 0; i < rows.length; i++) {
    if (bool_(rows[i].revoked)) continue;
    repo.updateRow(MT.SESSIONS, rows[i]._row, { revoked: true, revoked_at: nowIso_() });
    cacheDrop_(cacheKey_('sess', rows[i].token_hash));
    n++;
  }
  return n;
}

/* =============================================================================
 * 3. TENANT RESOLUTION, TRIAL EVALUATION, SOFT-LOCK
 * ========================================================================== */

function loadTenant_(tenantId) {
  var id = str_(tenantId);
  if (!id) return null;
  var key = cacheKey_('t', id, 'tenant');
  var cached = cacheGet_(key);
  if (cached) return cached;
  var t = Repo_Master().findOne(MT.TENANTS, 'tenant_id', id);
  if (!t) return null;
  cachePut_(key, t, APP.CACHE_TTL.TENANT);
  return t;
}

function moduleEnabled_(tenant, moduleKey) {
  var mods = jsonParse_(tenant.modules_json, {}) || {};
  return mods[moduleKey] !== false && mods[moduleKey] !== 'false';
}

/**
 * Server-clock access evaluation. The browser clock is never consulted, so
 * changing the system date cannot extend a trial.
 *
 * Soft-lock contract: can_read stays TRUE even when expired/suspended so old
 * bills, GST reports and exports keep working. Only can_write flips to FALSE.
 */
function evaluateTenantAccess_(tenant) {
  var now = new Date();
  var status = str_(tenant.status).toUpperCase() || TENANT_STATUS.TRIAL;
  var trialEnd = parseIso_(tenant.trial_end_at);
  var paidUntil = parseIso_(tenant.paid_until_at);
  var billCredits = num_(tenant.bill_credits, -1);

  var validUntil = null;
  if (paidUntil && (!trialEnd || paidUntil > trialEnd)) validUntil = paidUntil;
  else validUntil = trialEnd;

  var daysLeft = validUntil ? daysBetween_(now, validUntil) : 0;

  var access = {
    status: status,
    can_read: true,
    can_write: true,
    code: CODE.OK,
    message: '',
    reason: '',
    days_left: daysLeft,
    valid_until: validUntil ? nowIso_(validUntil) : '',
    is_trial: status === TENANT_STATUS.TRIAL,
    bill_credits: billCredits,
    wa_credits: num_(tenant.wa_credits),
    server_time: nowIso_(now),
    renewal_banner: ''
  };

  if (status === TENANT_STATUS.SUSPENDED) {
    access.can_write = false;
    access.code = CODE.SUSPENDED;
    access.reason = 'SUSPENDED';
    access.message = 'This account is suspended. ' +
      (str_(tenant.suspend_reason) || 'Contact support to reactivate.') +
      ' Existing records stay available in read-only mode.';
    access.renewal_banner = 'Account suspended — billing is paused. Raise a support ticket to reactivate.';
    return access;
  }

  var expired = !validUntil || validUntil < now;
  if (expired || status === TENANT_STATUS.EXPIRED) {
    access.can_write = false;
    access.code = CODE.TRIAL_EXPIRED;
    access.reason = (status === TENANT_STATUS.TRIAL || !paidUntil) ? 'TRIAL_EXPIRED' : 'SUBSCRIPTION_EXPIRED';
    access.days_left = 0;
    access.message = (access.reason === 'TRIAL_EXPIRED')
      ? 'Your free trial has ended. New bills, KOTs and parking tickets are paused until you choose a plan. ' +
        'All your data is safe.'
      : 'Your plan has ended. New bills are paused until you renew. All your data is safe.';
    access.renewal_banner = access.message;
    return access;
  }

  if (billCredits === 0) {
    access.can_write = false;
    access.code = CODE.TRIAL_EXPIRED;
    access.reason = 'CREDITS_EXHAUSTED';
    access.message = 'Your bill credits are exhausted. Redeem a credit token to resume billing. ' +
                     'Reports and exports remain available.';
    access.renewal_banner = access.message;
    return access;
  }

  if (daysLeft <= 7) {
    access.renewal_banner = access.is_trial
      ? ('Free trial ends in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + '. Upgrade to keep billing without interruption.')
      : ('Subscription ends in ' + daysLeft + ' day' + (daysLeft === 1 ? '' : 's') + '. Renew now to avoid a pause.');
  }
  return access;
}

/** Persists an expiry that the server clock has just crossed. */
function syncTenantStatus_(tenant) {
  var access = evaluateTenantAccess_(tenant);
  var should = tenant.status;
  if (access.reason === 'TRIAL_EXPIRED' || access.reason === 'SUBSCRIPTION_EXPIRED') {
    should = TENANT_STATUS.EXPIRED;
  }
  if (should !== tenant.status) {
    Repo_Master().updateWhere(MT.TENANTS, 'tenant_id', tenant.tenant_id,
      { status: should, updated_at: nowIso_() });
    invalidateTenantCache_(tenant.tenant_id, 'tenant');
    tenant.status = should;
  }
  return access;
}

/** Throttled "last seen" write — at most one Sheet write per tenant per 5 min. */
function touchTenantActivity_(tenant) {
  var key = cacheKey_('touch', tenant.tenant_id);
  if (cacheGet_(key)) return;
  cachePut_(key, 1, 300);
  try {
    Repo_Master().updateWhere(MT.TENANTS, 'tenant_id', tenant.tenant_id,
      { last_activity_at: nowIso_() });
  } catch (e) { /* activity stamps must never break a request */ }
}

/* =============================================================================
 * 4. AUDIT LOGGING
 * ========================================================================== */

function masterAudit_(entry) {
  try {
    Repo_Master().append(MT.AUDIT, {
      log_id: newId_('MLG', 6),
      at: nowIso_(),
      actor_user_id: str_(entry.actor_user_id),
      actor_email: str_(entry.actor_email),
      actor_role: str_(entry.actor_role),
      tenant_id: str_(entry.tenant_id),
      action: str_(entry.action),
      entity: str_(entry.entity),
      entity_id: str_(entry.entity_id),
      old_value: truncate_(entry.old_value),
      new_value: truncate_(entry.new_value),
      reason: str_(entry.reason),
      client_hint: str_(entry.client_hint)
    });
  } catch (e) {
    console.error('masterAudit_ failed: ' + e.message);
  }
}

function tenantAudit_(ctx, entry) {
  try {
    var repo = entry.repo || ctx.repo;
    if (!repo) return;
    repo.append(TT.AUDIT, {
      log_id: newId_('LOG', 6),
      at: nowIso_(),
      user_id: str_(ctx.session ? ctx.session.user_id : entry.user_id),
      user_name: str_(ctx.session ? ctx.session.full_name : entry.user_name),
      role: str_(ctx.session ? ctx.session.role : entry.role),
      module: str_(entry.module),
      action: str_(entry.action),
      entity: str_(entry.entity),
      entity_id: str_(entry.entity_id),
      old_value: truncate_(entry.old_value),
      new_value: truncate_(entry.new_value),
      reason: str_(entry.reason),
      client_hint: str_(ctx.hint)
    });
  } catch (e) {
    console.error('tenantAudit_ failed: ' + e.message);
  }
}

/* =============================================================================
 * 5. EMAIL + OTP ENGINE
 * ========================================================================== */

function mailQuotaKey_() {
  return 'MAIL_COUNT_' + compactStamp_();
}

function canSendMail_() {
  var used = num_(prop_(mailQuotaKey_(), '0'));
  if (used >= APP.DAILY_MAIL_CAP) return false;
  try {
    if (MailApp.getRemainingDailyQuota() <= 2) return false;
  } catch (e) { /* quota API unavailable — fall back to our own counter */ }
  return true;
}

function bumpMailCount_() {
  var key = mailQuotaKey_();
  setProp_(key, String(num_(prop_(key, '0')) + 1));
}

function sendMail_(to, subject, htmlBody) {
  if (!canSendMail_()) {
    throw appError_(CODE.RATE_LIMITED,
      'Daily email limit reached. Please try again after midnight IST, or contact support.');
  }
  MailApp.sendEmail({
    to: to,
    subject: subject,
    htmlBody: htmlBody,
    body: htmlBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    name: APP.NAME
  });
  bumpMailCount_();
  return true;
}

function otpEmailHtml_(otp, purpose, name) {
  var title = (purpose === 'SIGNUP')
    ? 'Verify your email to activate your free trial'
    : 'Reset your ' + APP.NAME + ' password';
  return '' +
    '<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;' +
    'border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">' +
    '<div style="background:#111827;color:#fff;padding:18px 24px">' +
    '<div style="font-size:18px;font-weight:700">' + APP.NAME + '</div>' +
    '<div style="font-size:12px;opacity:.8">Billing &amp; Operations Software</div></div>' +
    '<div style="padding:24px">' +
    '<p style="margin:0 0 8px;font-size:15px">Hello ' + (str_(name) || 'there') + ',</p>' +
    '<p style="margin:0 0 18px;font-size:14px;color:#374151">' + title + '. ' +
    'Use the one-time code below.</p>' +
    '<div style="font-size:34px;letter-spacing:10px;font-weight:700;text-align:center;' +
    'background:#f3f4f6;border-radius:10px;padding:16px 0;color:#111827">' + otp + '</div>' +
    '<p style="margin:18px 0 0;font-size:13px;color:#6b7280">This code expires in ' +
    APP.OTP_TTL_MINUTES + ' minutes and can be entered ' + APP.OTP_MAX_ATTEMPTS + ' times. ' +
    'If you did not request it, you can safely ignore this email.</p>' +
    '</div>' +
    '<div style="background:#f9fafb;padding:12px 24px;font-size:11px;color:#9ca3af">' +
    'Sent ' + nowIso_() + ' IST · Please do not reply to this message.</div></div>';
}

/** Creates, stores and emails a one-time code. The plain OTP is never stored. */
function issueOtp_(opts) {
  var repo = Repo_Master();
  var purpose = oneOf_(opts.purpose, ['SIGNUP', 'RESET'], 'purpose');
  var email = normalizeEmail_(opts.email);

  var cooldownKey = cacheKey_('otpcd', purpose, sha256b64_(email).substring(0, 16));
  if (cacheGet_(cooldownKey)) {
    throw appError_(CODE.RATE_LIMITED,
      'An OTP was just sent. Please wait a minute before requesting another.');
  }

  var otp = '';
  for (var i = 0; i < APP.OTP_LENGTH; i++) otp += String(Math.floor(Math.random() * 10));
  var salt = newSalt_();
  var now = new Date();

  var row = {
    otp_id: newId_('OTP', 6),
    purpose: purpose,
    email: email,
    mobile: str_(opts.mobile),
    otp_hash: hashSecret_(otp, salt, 120),
    otp_salt: salt,
    payload_json: jsonString_(opts.payload || {}),
    attempts: 0,
    max_attempts: APP.OTP_MAX_ATTEMPTS,
    expires_at: nowIso_(addMinutes_(now, APP.OTP_TTL_MINUTES)),
    consumed_at: '',
    created_at: nowIso_(now),
    client_hint: str_(opts.client_hint)
  };

  sendMail_(email,
    (purpose === 'SIGNUP' ? 'Your ' + APP.NAME + ' verification code: ' + otp
                          : 'Your ' + APP.NAME + ' password reset code: ' + otp),
    otpEmailHtml_(otp, purpose, opts.name));

  repo.append(MT.OTPS, row);
  cachePut_(cooldownKey, 1, APP.OTP_RESEND_COOLDOWN_SEC);

  return {
    otp_id: row.otp_id,
    expires_at: row.expires_at,
    masked_email: maskEmail_(email)
  };
}

/** Verifies a code, burns it on success, counts the attempt on failure. */
function consumeOtp_(otpId, code, purpose) {
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.OTPS, 'otp_id', str_(otpId));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'This verification request was not found. Please start again.');
  var row = repo.getRow(MT.OTPS, rowNum);

  if (str_(row.purpose) !== purpose) {
    throw appError_(CODE.VALIDATION_ERROR, 'This code belongs to a different request.');
  }
  if (str_(row.consumed_at)) {
    throw appError_(CODE.VALIDATION_ERROR, 'This code has already been used. Please request a new one.');
  }
  var exp = parseIso_(row.expires_at);
  if (!exp || exp < new Date()) {
    throw appError_(CODE.VALIDATION_ERROR, 'This code has expired. Please request a new one.');
  }
  var attempts = num_(row.attempts);
  var max = num_(row.max_attempts, APP.OTP_MAX_ATTEMPTS);
  if (attempts >= max) {
    throw appError_(CODE.VALIDATION_ERROR, 'Too many wrong attempts. Please request a new code.');
  }

  var given = str_(code).replace(/\D/g, '');
  if (!safeEquals_(hashSecret_(given, row.otp_salt, 120), row.otp_hash)) {
    repo.updateRow(MT.OTPS, rowNum, { attempts: attempts + 1 });
    var left = max - (attempts + 1);
    throw appError_(CODE.VALIDATION_ERROR,
      'Incorrect code. ' + (left > 0 ? left + ' attempt' + (left === 1 ? '' : 's') + ' left.'
                                     : 'Please request a new code.'));
  }

  repo.updateRow(MT.OTPS, rowNum, { consumed_at: nowIso_(), attempts: attempts + 1 });
  return jsonParse_(row.payload_json, {}) || {};
}

function maskEmail_(email) {
  var parts = str_(email).split('@');
  if (parts.length !== 2) return email;
  var u = parts[0];
  var shown = u.length <= 2 ? u.charAt(0) : u.substring(0, 2);
  return shown + '•••@' + parts[1];
}

/* =============================================================================
 * 6. SELF-SIGNUP, LOGIN, PASSWORD FLOWS
 * ========================================================================== */

function signupCapKey_() {
  return 'SIGNUP_COUNT_' + compactStamp_();
}

function assertSignupCapacity_() {
  var used = num_(prop_(signupCapKey_(), '0'));
  if (used >= APP.DAILY_SIGNUP_CAP) {
    throw appError_(CODE.RATE_LIMITED,
      'We have reached today\'s new-signup limit. Please try again tomorrow or contact support.');
  }
}

function bumpSignupCount_() {
  var key = signupCapKey_();
  setProp_(key, String(num_(prop_(key, '0')) + 1));
}

function validatePassword_(pw) {
  var s = String(pw || '');
  if (s.length < APP.PASSWORD_MIN_LENGTH) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Password must be at least ' + APP.PASSWORD_MIN_LENGTH + ' characters.');
  }
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Password must contain at least one letter and one number.');
  }
  return s;
}

/**
 * ACTION signup_start
 * Validates the business, blocks duplicates, emails a 6-digit OTP and parks the
 * whole pending record (with the password ALREADY hashed) inside the OTP row.
 * Nothing is provisioned until the code is verified.
 */
function api_signupStart_(payload, ctx) {
  requireFields_(payload, ['business_name', 'owner_name', 'email', 'mobile',
                           'password', 'state_code', 'business_type']);
  if (!bool_(payload.terms_accepted)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Please accept the Terms of Service and Privacy Policy to continue.');
  }
  assertSignupCapacity_();

  var email = normalizeEmail_(payload.email);
  if (!isEmail_(email)) throw appError_(CODE.VALIDATION_ERROR, 'Please enter a valid email address.');

  var mobile = normalizeMobile_(payload.mobile);
  if (!mobile) {
    throw appError_(CODE.VALIDATION_ERROR,
      'Please enter a valid 10-digit Indian mobile number.');
  }

  var stateCode = pad_(str_(payload.state_code), 2);
  if (!GST_STATES[stateCode]) {
    throw appError_(CODE.VALIDATION_ERROR, 'Please select a valid state.');
  }
  if (!isGstin_(payload.gstin)) {
    throw appError_(CODE.VALIDATION_ERROR, 'The GSTIN format looks incorrect.');
  }

  var businessType = oneOf_(payload.business_type, BUSINESS_TYPES, 'business_type');
  var password = validatePassword_(payload.password);

  var repo = Repo_Master();
  if (repo.exists(MT.USERS, 'email', email)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'An account already exists with this email. Try signing in or use "Forgot password".');
  }
  if (repo.exists(MT.USERS, 'mobile', mobile)) {
    throw appError_(CODE.VALIDATION_ERROR,
      'An account already exists with this mobile number.');
  }

  var cred = makeCredential_(password);
  /* Whatever modules the customer picked are the ones enabled for the trial.
     If they picked none, fall back to the business type so older clients
     and a simpler signup both keep working. */
  var chosenModules = [];
  var picked = payload.modules || [];
  for (var mi = 0; mi < picked.length; mi++) {
    var key = str_(picked[mi]);
    if (key && chosenModules.indexOf(key) === -1) chosenModules.push(key);
  }
  if (chosenModules.length) {
    quoteModules_(chosenModules, payload.billing_cycle);   /* an unknown key is caught right here */
  }

  var pending = {
    business_name: str_(payload.business_name),
    business_type: businessType,
    owner_name: str_(payload.owner_name),
    email: email,
    mobile: mobile,
    pass_hash: cred.hash,
    pass_salt: cred.salt,
    gstin: str_(payload.gstin).toUpperCase(),
    state_code: stateCode,
    address: str_(payload.address),
    city: str_(payload.city),
    pincode: str_(payload.pincode),
    terms_accepted_at: nowIso_(ctx.now),
    signup_source: 'SELF_SIGNUP',
    modules: chosenModules,
    billing_cycle: str_(payload.billing_cycle).toLowerCase() === 'yearly'
      ? 'yearly' : 'monthly'
  };

  var issued = issueOtp_({
    purpose: 'SIGNUP', email: email, mobile: mobile, name: pending.owner_name,
    payload: pending, client_hint: clientHint_(payload, ctx)
  });

  return ok_({
    otp_id: issued.otp_id,
    masked_email: issued.masked_email,
    expires_at: issued.expires_at,
    resend_after_seconds: APP.OTP_RESEND_COOLDOWN_SEC
  }, {}, 'We have emailed a 6-digit verification code to ' + issued.masked_email + '.');
}

/** ACTION signup_resend_otp */
function api_signupResendOtp_(payload, ctx) {
  requireFields_(payload, ['otp_id']);
  var repo = Repo_Master();
  var row = repo.findOne(MT.OTPS, 'otp_id', str_(payload.otp_id));
  if (!row || str_(row.purpose) !== 'SIGNUP') {
    throw appError_(CODE.VALIDATION_ERROR, 'Signup request not found. Please start again.');
  }
  if (str_(row.consumed_at)) {
    throw appError_(CODE.VALIDATION_ERROR, 'This signup has already been verified.');
  }
  var pending = jsonParse_(row.payload_json, {}) || {};
  var issued = issueOtp_({
    purpose: 'SIGNUP', email: row.email, mobile: row.mobile,
    name: pending.owner_name, payload: pending, client_hint: clientHint_(payload, ctx)
  });
  repo.updateRow(MT.OTPS, row._row, { consumed_at: nowIso_(), attempts: num_(row.max_attempts) });
  return ok_({ otp_id: issued.otp_id, masked_email: issued.masked_email,
               expires_at: issued.expires_at }, {}, 'A new code is on its way.');
}

/**
 * ACTION signup_verify_otp
 * Verifies the code and, inside a script lock, provisions the whole tenant:
 * a brand-new private Google Sheet, 17 seeded tabs, the owner account and a
 * Free trial (APP.TRIAL_DAYS) measured from the server clock.
 */
function api_signupVerifyOtp_(payload, ctx) {
  requireFields_(payload, ['otp_id', 'otp']);
  var pending = consumeOtp_(payload.otp_id, payload.otp, 'SIGNUP');
  if (!pending || !pending.email) {
    throw appError_(CODE.VALIDATION_ERROR, 'Signup data was lost. Please start again.');
  }

  var result = withLock_(function () {
    var repo = Repo_Master();
    if (repo.exists(MT.USERS, 'email', pending.email)) {
      throw appError_(CODE.VALIDATION_ERROR, 'This email was registered a moment ago. Please sign in.');
    }
    return provisionTenant_(pending);
  });

  bumpSignupCount_();

  var issued = createSession_(result.owner, { client_hint: clientHint_(payload, ctx) });
  masterAudit_({
    actor_user_id: result.owner.user_id, actor_email: result.owner.email,
    actor_role: ROLE.OWNER, tenant_id: result.tenant.tenant_id,
    action: 'TENANT_SIGNUP', entity: 'TENANT', entity_id: result.tenant.tenant_id,
    new_value: result.tenant.business_name, reason: 'Self-signup verified by email OTP',
    client_hint: clientHint_(payload, ctx)
  });

  try {
    sendMail_(result.owner.email, 'Your ' + APP.NAME + ' trial is live',
      welcomeEmailHtml_(result.tenant, result.owner));
  } catch (e) { /* welcome mail is best-effort, never blocks signup */ }

  return ok_({
    session_token: issued.token,
    user: publicUser_(result.owner),
    tenant: publicTenant_(result.tenant),
    access: evaluateTenantAccess_(result.tenant)
  }, {}, 'Welcome aboard! Your ' + APP.TRIAL_DAYS + '-day free trial has started.');
}

function welcomeEmailHtml_(tenant, owner) {
  return '<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:560px;margin:0 auto">' +
    '<h2 style="color:#111827">Welcome to ' + APP.NAME + ', ' + str_(owner.full_name) + '</h2>' +
    '<p style="color:#374151;font-size:14px">Your business <b>' + str_(tenant.business_name) +
    '</b> is set up with a private database and a ' + APP.TRIAL_DAYS + '-day free trial.</p>' +
    '<ul style="color:#374151;font-size:14px;line-height:1.7">' +
    '<li>Business ID: <b>' + tenant.tenant_id + '</b></li>' +
    '<li>Trial valid until: <b>' + tenant.trial_end_at + ' IST</b></li>' +
    '<li>Modules enabled: Retail billing, Dining &amp; KOT, Smart Parking</li></ul>' +
    '<p style="color:#6b7280;font-size:13px">Add your staff, set your GST details and print your ' +
    'first bill today. When the trial ends, your data stays safe and readable — only new ' +
    'billing pauses until you renew.</p></div>';
}

/** ACTION login — the one and only Super Admin is matched first. */
function api_login_(payload, ctx) {
  requireFields_(payload, ['email', 'password']);
  var email = normalizeEmail_(payload.email);
  var password = String(payload.password);
  var hint = clientHint_(payload, ctx);

  /* ---- Super Admin (credentials live in Script Properties only) ---- */
  var superEmail = normalizeEmail_(prop_('SUPER_ADMIN_EMAIL'));
  if (superEmail && email === superEmail) {
    var okPw = verifyCredential_(password, prop_('SUPER_ADMIN_PASS_HASH'),
                                 prop_('SUPER_ADMIN_SALT'));
    if (!okPw) {
      masterAudit_({ actor_email: email, actor_role: ROLE.SUPER_ADMIN,
                     action: 'LOGIN_FAILED', entity: 'SUPER_ADMIN', entity_id: email,
                     reason: 'Bad password', client_hint: hint });
      throw appError_(CODE.UNAUTHORIZED, 'Incorrect email or password.');
    }
    var sa = {
      user_id: 'SUPER_ADMIN', tenant_id: '', role: ROLE.SUPER_ADMIN,
      email: superEmail, full_name: 'Platform Administrator'
    };
    var saSession = createSession_(sa, { client_hint: hint });
    masterAudit_({ actor_user_id: 'SUPER_ADMIN', actor_email: superEmail,
                   actor_role: ROLE.SUPER_ADMIN, action: 'LOGIN_SUCCESS',
                   entity: 'SUPER_ADMIN', entity_id: superEmail, client_hint: hint });
    return ok_({
      session_token: saSession.token,
      user: sa,
      is_super_admin: true,
      landing: 'SUPER_ADMIN_CONSOLE'
    }, {}, 'Signed in as Platform Administrator.');
  }

  /* ---- Tenant users ---- */
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'email', email);
  if (!rowNum) throw appError_(CODE.UNAUTHORIZED, 'Incorrect email or password.');
  var user = repo.getRow(MT.USERS, rowNum);

  if (str_(user.status) !== 'ACTIVE') {
    throw appError_(CODE.FORBIDDEN,
      'This account has been disabled. Please contact your business owner.');
  }

  var lockedUntil = parseIso_(user.locked_until);
  if (lockedUntil && lockedUntil > new Date()) {
    /* A clock time reads like a punishment and takes working out -
       "after 23:33" when the till clock says 23:18 is a sum nobody
       wants to do with a queue waiting. How long is left says the
       same thing and sounds like a wait rather than a wall. */
    var leftMin = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60000));
    throw appError_(CODE.FORBIDDEN,
      'Too many wrong tries. Please wait ' + leftMin +
      (leftMin === 1 ? ' minute' : ' minutes') + ' and try again.');
  }

  if (bool_(user.pin_only)) {
    /* Worded like every other failure here so the placeholder address
       cannot be used to find out who works where. */
    throw appError_(CODE.UNAUTHORIZED, 'Incorrect email or password.');
  }

  if (!verifyCredential_(password, user.pass_hash, user.pass_salt)) {
    var fails = num_(user.failed_attempts) + 1;
    var patch = { failed_attempts: fails, updated_at: nowIso_() };
    if (fails >= APP.MAX_FAILED_LOGIN) {
      patch.locked_until = nowIso_(addMinutes_(new Date(), APP.LOCKOUT_MINUTES));
      patch.failed_attempts = 0;
    }
    repo.updateRow(MT.USERS, rowNum, patch);
    masterAudit_({ actor_user_id: user.user_id, actor_email: email, actor_role: user.role,
                   tenant_id: user.tenant_id, action: 'LOGIN_FAILED', entity: 'USER',
                   entity_id: user.user_id, reason: 'Bad password (attempt ' + fails + ')',
                   client_hint: hint });
    throw appError_(CODE.UNAUTHORIZED, 'Incorrect email or password.');
  }

  var tenant = loadTenant_(user.tenant_id);
  if (!tenant) throw appError_(CODE.FORBIDDEN, 'Your business account could not be found.');
  var access = syncTenantStatus_(tenant);

  repo.updateRow(MT.USERS, rowNum, {
    failed_attempts: 0, locked_until: '', last_login_at: nowIso_(ctx.now),
    updated_at: nowIso_(ctx.now)
  });

  var sess = createSession_(user, { client_hint: hint });
  tenantAudit_({ session: { user_id: user.user_id, full_name: user.full_name, role: user.role },
                 hint: hint, repo: Repo_Tenant(tenant.tenant_sheet_id) },
               { repo: Repo_Tenant(tenant.tenant_sheet_id), module: 'AUTH',
                 action: 'LOGIN_SUCCESS', entity: 'USER', entity_id: user.user_id });

  return ok_({
    session_token: sess.token,
    user: publicUser_(user),
    tenant: publicTenant_(tenant),
    access: access,
    must_reset: bool_(user.must_reset),
    is_super_admin: false,
    landing: landingFor_(user.role, tenant)
  }, {}, 'Signed in.');
}

function landingFor_(role, tenant) {
  if (role === ROLE.KITCHEN) return 'KDS';
  if (role === ROLE.WAITER) return 'DINING';
  if (role === ROLE.DELIVERY) return 'DELIVERIES';
  if (role === ROLE.PARKING_OP) return 'PARKING';
  if (role === ROLE.CONDUCTOR) return 'BUS';
  if (role === ROLE.ACCOUNTANT) return 'REPORTS';
  var type = str_(tenant.business_type);
  if (type === 'RESTAURANT') return 'DINING';
  if (type === 'PARKING') return 'PARKING';
  if (type === 'BUS') return 'BUS';
  if (type === 'RETAIL') return 'RETAIL';
  return 'DASHBOARD';
}

function publicUser_(user) {
  return {
    user_id: user.user_id, tenant_id: str_(user.tenant_id), full_name: user.full_name,
    email: bool_(user.pin_only) ? '' : user.email,
    mobile: user.mobile, role: user.role,
    status: user.status, has_pin: !!str_(user.pin_hash),
    pin_only: bool_(user.pin_only),
    last_login_at: str_(user.last_login_at),
    denied_screens: jsonParse_(user.denied_screens, []) || [],
    granted_screens: jsonParse_(user.granted_screens, []) || []
  };
}

function publicTenant_(t) {
  return {
    tenant_id: t.tenant_id, business_name: t.business_name,
    business_type: t.business_type, gstin: str_(t.gstin),
    state_code: str_(t.state_code), state_name: str_(t.state_name),
    address: str_(t.address), city: str_(t.city), pincode: str_(t.pincode),
    status: t.status, plan_code: t.plan_code,
    modules: jsonParse_(t.modules_json, {}) || {},
    trial_end_at: str_(t.trial_end_at), paid_until_at: str_(t.paid_until_at),
    bill_credits: num_(t.bill_credits, -1), wa_credits: num_(t.wa_credits),
    wa_mode: str_(t.wa_mode) || 'LINK', owner_email: str_(t.owner_email),
    owner_mobile: str_(t.owner_mobile)
  };
}

/** ACTION session_me — the frontend's boot call after a page refresh. */
function api_sessionMe_(payload, ctx) {
  var s = ctx.session;
  if (s.role === ROLE.SUPER_ADMIN && !str_(s.tenant_id)) {
    return ok_({
      user: { user_id: s.user_id, email: s.email, full_name: s.full_name, role: s.role },
      is_super_admin: true, landing: 'SUPER_ADMIN_CONSOLE', server_time: nowIso_(ctx.now)
    });
  }
  var tenant = loadTenant_(s.tenant_id);
  if (!tenant) throw appError_(CODE.FORBIDDEN, 'Business account not found.');
  var user = Repo_Master().findOne(MT.USERS, 'user_id', s.user_id);
  var access = syncTenantStatus_(tenant);
  return ok_({
    user: user ? publicUser_(user) : { user_id: s.user_id, email: s.email,
                                       full_name: s.full_name, role: s.role },
    tenant: publicTenant_(tenant),
    access: access,
    scope: s.scope,
    server_time: nowIso_(ctx.now),
    fy: fyCode_(ctx.now),
    landing: landingFor_(s.role, tenant)
  });
}

/** ACTION logout */
function api_logout_(payload, ctx) {
  revokeSessionByToken_(ctx.token);
  return ok_({}, {}, 'Signed out.');
}

/** ACTION change_password */
function api_changePassword_(payload, ctx) {
  requireFields_(payload, ['current_password', 'new_password']);
  if (ctx.session.role === ROLE.SUPER_ADMIN) {
    throw appError_(CODE.FORBIDDEN,
      'The Super Admin password is changed with initSuperAdmin() from the Apps Script editor.');
  }
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', ctx.session.user_id);
  var user = repo.getRow(MT.USERS, rowNum);
  if (!verifyCredential_(String(payload.current_password), user.pass_hash, user.pass_salt)) {
    /* Not UNAUTHORIZED: that means "sign in again", and the app does as it
       is told - so a slip on this form signed the person out. */
    throw appError_(CODE.VALIDATION_ERROR, 'Your current password is incorrect.');
  }
  var pw = validatePassword_(payload.new_password);
  var cred = makeCredential_(pw);
  repo.updateRow(MT.USERS, rowNum, {
    pass_hash: cred.hash, pass_salt: cred.salt, must_reset: false,
    updated_at: nowIso_(ctx.now)
  });
  revokeUserSessions_(user.user_id);
  var fresh = createSession_(repo.getRow(MT.USERS, rowNum), { client_hint: ctx.hint });
  return ok_({ session_token: fresh.token }, {}, 'Password updated. Other devices were signed out.');
}

/** ACTION set_manager_pin — PIN that authorises voids, cancels and overrides. */
function api_setManagerPin_(payload, ctx) {
  requireFields_(payload, ['pin']);
  var pin = str_(payload.pin).replace(/\D/g, '');
  if (pin.length < 4 || pin.length > 6) {
    throw appError_(CODE.VALIDATION_ERROR, 'PIN must be 4 to 6 digits.');
  }
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', ctx.session.user_id);
  var cred = makeCredential_(pin);
  repo.updateRow(MT.USERS, rowNum, {
    pin_hash: cred.hash, pin_salt: cred.salt, updated_at: nowIso_(ctx.now)
  });
  tenantAudit_(ctx, { module: 'STAFF', action: 'PIN_SET', entity: 'USER',
                      entity_id: ctx.session.user_id });
  return ok_({}, {}, 'Manager PIN saved.');
}

/**
 * Verifies a manager PIN for a privileged action. Any OWNER or MANAGER of the
 * same tenant may authorise. Throws FORBIDDEN when no PIN matches.
 */
function requireManagerPin_(ctx, pin) {
  var given = str_(pin).replace(/\D/g, '');
  if (!given) throw appError_(CODE.FORBIDDEN, 'Manager PIN is required for this action.');
  var repo = Repo_Master();
  var users = repo.query(MT.USERS, function (u) {
    return str_(u.tenant_id) === ctx.tenant_id &&
           (u.role === ROLE.OWNER || u.role === ROLE.MANAGER) &&
           str_(u.status) === 'ACTIVE' && str_(u.pin_hash) !== '';
  });
  for (var i = 0; i < users.length; i++) {
    if (verifyCredential_(given, users[i].pin_hash, users[i].pin_salt)) {
      return users[i].user_id;
    }
  }
  throw appError_(CODE.FORBIDDEN, 'Incorrect manager PIN.');
}

/** ACTION forgot_password_start */
function api_forgotPasswordStart_(payload, ctx) {
  requireFields_(payload, ['email']);
  var email = normalizeEmail_(payload.email);
  var repo = Repo_Master();
  var user = repo.findOne(MT.USERS, 'email', email);

  /* Always answer the same way so the endpoint cannot enumerate accounts. */
  var generic = ok_({ masked_email: maskEmail_(email), otp_id: '' }, {},
    'If an account exists for that email, a reset code is on its way.');

  if (!user || str_(user.status) !== 'ACTIVE' || bool_(user.pin_only)) return generic;

  var issued = issueOtp_({
    purpose: 'RESET', email: email, mobile: user.mobile, name: user.full_name,
    payload: { user_id: user.user_id }, client_hint: clientHint_(payload, ctx)
  });
  return ok_({ otp_id: issued.otp_id, masked_email: issued.masked_email,
               expires_at: issued.expires_at }, {},
             'If an account exists for that email, a reset code is on its way.');
}

/** ACTION forgot_password_verify — also kills every old session. */
function api_forgotPasswordVerify_(payload, ctx) {
  requireFields_(payload, ['otp_id', 'otp', 'new_password']);
  var data = consumeOtp_(payload.otp_id, payload.otp, 'RESET');
  if (!data || !data.user_id) {
    throw appError_(CODE.VALIDATION_ERROR, 'Reset request not found. Please start again.');
  }
  var pw = validatePassword_(payload.new_password);
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', data.user_id);
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Account not found.');
  var cred = makeCredential_(pw);
  repo.updateRow(MT.USERS, rowNum, {
    pass_hash: cred.hash, pass_salt: cred.salt, must_reset: false,
    failed_attempts: 0, locked_until: '', updated_at: nowIso_(ctx.now)
  });
  var killed = revokeUserSessions_(data.user_id);
  var user = repo.getRow(MT.USERS, rowNum);
  masterAudit_({ actor_user_id: user.user_id, actor_email: user.email, actor_role: user.role,
                 tenant_id: user.tenant_id, action: 'PASSWORD_RESET', entity: 'USER',
                 entity_id: user.user_id, reason: 'Email OTP reset',
                 new_value: killed + ' sessions revoked', client_hint: clientHint_(payload, ctx) });
  return ok_({ sessions_revoked: killed }, {},
             'Password reset. Please sign in with your new password.');
}

/* =============================================================================
 * 7. DATABASE-PER-TENANT PROVISIONING
 * ========================================================================== */

function nextTenantId_() {
  /* On the Worker each shop is its own database and cannot see the
     others, so counting here gave every shop the same first number. The
     directory counts instead and says which id this one is to have. */
  var issued = str_(prop_('SHOP_ID', ''));
  if (issued) return issued;
  var seq = num_(prop_('TENANT_SEQ', '10000')) + 1;
  setProp_('TENANT_SEQ', String(seq));
  return 'TNT-' + seq;
}

/**
 * Creates one brand-new private spreadsheet for a business, moves it into the
 * private SaaS folder, seeds all 17 tabs and defaults, registers the tenant and
 * the owner account. MUST be called inside withLock_().
 */
function provisionTenant_(data) {
  var now = new Date();
  var tenantId = nextTenantId_();
  var repoM = Repo_Master();

  /* ---- 1. private database ------------------------------------------- */
  var made = newTenantDb_(tenantId, data.business_name);
  var sheetId = made.sheet_id;
  var repoT = made.repo;

  /* ---- 2. tenant record ------------------------------------------------ */
  var stateCode = pad_(str_(data.state_code) || '02', 2);
  var modules = (data.modules && data.modules.length)
    ? modulesMapFrom_(data.modules)
    : defaultModulesFor_(data.business_type);
  var ownerId = newId_('USR', 6);

  var tenant = {
    tenant_id: tenantId,
    business_name: str_(data.business_name),
    business_type: str_(data.business_type) || 'ALL_IN_ONE',
    owner_user_id: ownerId,
    owner_name: str_(data.owner_name),
    owner_email: normalizeEmail_(data.email),
    owner_mobile: normalizeMobile_(data.mobile) || str_(data.mobile),
    gstin: str_(data.gstin).toUpperCase(),
    state_code: stateCode,
    state_name: stateNameOf_(stateCode),
    address: str_(data.address),
    city: str_(data.city),
    pincode: str_(data.pincode),
    tenant_sheet_id: sheetId,
    status: TENANT_STATUS.TRIAL,
    plan_code: 'FREE_TRIAL',
    modules_json: jsonString_(modules),
    trial_start_at: nowIso_(now),
    trial_end_at: nowIso_(addDays_(now, APP.TRIAL_DAYS)),
    paid_until_at: '',
    bill_credits: -1,
    wa_credits: 50,
    wa_mode: 'LINK',
    created_at: nowIso_(now),
    updated_at: nowIso_(now),
    last_activity_at: nowIso_(now),
    suspended_at: '',
    suspend_reason: '',
    terms_accepted_at: str_(data.terms_accepted_at) || nowIso_(now),
    signup_source: str_(data.signup_source) || 'SELF_SIGNUP',
    notes: ''
  };
  repoM.append(MT.TENANTS, tenant);

  /* ---- 3. owner account ------------------------------------------------ */
  var hash = str_(data.pass_hash);
  var salt = str_(data.pass_salt);
  if (!hash || !salt) {
    var cred = makeCredential_(validatePassword_(data.password));
    hash = cred.hash; salt = cred.salt;
  }
  var owner = {
    user_id: ownerId,
    tenant_id: tenantId,
    full_name: str_(data.owner_name),
    email: normalizeEmail_(data.email),
    mobile: normalizeMobile_(data.mobile) || str_(data.mobile),
    role: ROLE.OWNER,
    pass_hash: hash,
    pass_salt: salt,
    pin_hash: '',
    pin_salt: '',
    status: 'ACTIVE',
    /* An owner signs up with their own address and a password of their
       own, so they are never the PIN-only kind. This read an undefined
       name and threw on every single sign-up. */
    pin_only: false,
    email_verified: true,
    must_reset: false,
    failed_attempts: 0,
    locked_until: '',
    last_login_at: '',
    created_at: nowIso_(now),
    updated_at: nowIso_(now),
    created_by: str_(data.signup_source) || 'SELF_SIGNUP',
    notes: ''
  };
  repoM.append(MT.USERS, owner);

  /* ---- 4. seed tenant defaults ----------------------------------------- */
  seedTenantDefaults_(repoT, tenant);

  invalidateTenantCache_(tenantId);
  return { tenant: tenant, owner: owner, repo: repoT };
}

function defaultModulesFor_(businessType) {
  var t = str_(businessType).toUpperCase();
  return {
    retail: (t === 'RETAIL' || t === 'ALL_IN_ONE' || t === 'RESTAURANT'),
    dining: (t === 'RESTAURANT' || t === 'ALL_IN_ONE'),
    parking: (t === 'PARKING' || t === 'ALL_IN_ONE'),
    bus: (t === 'BUS' || t === 'ALL_IN_ONE'),
    whatsapp_api: false,
    claude_reports: true
  };
}

function seedTenantDefaults_(repoT, tenant) {
  var now = nowIso_();
  var settings = [
    ['biz.name', tenant.business_name, 'TEXT'],
    ['biz.legal_name', tenant.business_name, 'TEXT'],
    ['biz.gstin', str_(tenant.gstin), 'TEXT'],
    ['biz.state_code', tenant.state_code, 'TEXT'],
    ['biz.state_name', tenant.state_name, 'TEXT'],
    ['biz.address', str_(tenant.address), 'TEXT'],
    ['biz.city', str_(tenant.city), 'TEXT'],
    ['biz.pincode', str_(tenant.pincode), 'TEXT'],
    ['biz.mobile', str_(tenant.owner_mobile), 'TEXT'],
    ['biz.email', str_(tenant.owner_email), 'TEXT'],
    ['biz.logo_url', '', 'TEXT'],
    ['biz.fssai_no', '', 'TEXT'],
    ['invoice.prefix', 'INV', 'TEXT'],
    ['invoice.fy_reset', true, 'BOOL'],
    ['invoice.terms', 'Goods once sold will not be taken back or exchanged without the original invoice.', 'TEXT'],
    ['tax.inclusive_default', false, 'BOOL'],
    ['tax.default_gst_rate', 5, 'NUMBER'],
    ['tax.round_off', true, 'BOOL'],
    ['tax.cess_enabled', false, 'BOOL'],
    ['pos.counter_id', 'C1', 'TEXT'],
    ['pos.allow_negative_stock', false, 'BOOL'],
    ['pos.max_discount_pct', 10, 'NUMBER'],
    ['pos.discount_needs_pin_above', 10, 'NUMBER'],
    ['pos.print_size', '80MM', 'TEXT'],
    ['dining.service_charge_enabled', false, 'BOOL'],
    ['dining.service_charge_pct', 0, 'NUMBER'],
    ['dining.packaging_charge', 0, 'NUMBER'],
    ['dining.kot_prefix', 'KOT', 'TEXT'],
    ['dining.stations', jsonString_(KOT_STATIONS), 'JSON'],
    ['parking.gst_rate', 18, 'NUMBER'],
    ['parking.ticket_prefix', 'PK', 'TEXT'],
    ['parking.overstay_hours', 12, 'NUMBER'],
    ['wa.mode', 'LINK', 'TEXT'],
    ['wa.owner_mobile', str_(tenant.owner_mobile), 'TEXT'],
    ['wa.daily_limit', 200, 'NUMBER']
  ];
  var rows = settings.map(function (s) {
    return { setting_key: s[0], setting_value: s[1], value_type: s[2],
             updated_at: now, updated_by: 'system' };
  });
  repoT.appendMany(TT.SETTINGS, rows);

  var mods = jsonParse_(tenant.modules_json, {}) || {};

  if (mods.parking) {
    var rateDefaults = [
      ['2W', '2-Wheeler', 'HOURLY_SLAB', 0, 2, 20, 10, 100, 10, 50, 2, 40],
      ['3W', '3-Wheeler / Auto', 'HOURLY_SLAB', 0, 2, 30, 15, 150, 10, 50, 2, 20],
      ['4W', '4-Wheeler / Car', 'HOURLY_SLAB', 0, 2, 40, 20, 200, 10, 100, 3, 60],
      ['SUV', 'SUV / Van', 'HOURLY_SLAB', 0, 2, 50, 25, 250, 10, 100, 3, 20],
      ['HEAVY', 'Commercial / Heavy', 'HOURLY_SLAB', 0, 2, 80, 40, 400, 10, 150, 5, 10],
      ['EV', 'EV Slot', 'HOURLY_SLAB', 0, 2, 30, 15, 150, 15, 50, 2, 10]
    ];
    var rateRows = rateDefaults.map(function (r) {
      return {
        rate_id: newId_('RAT', 5), category_code: r[0], category_name: r[1],
        rate_type: r[2], flat_rate: r[3], base_hours: r[4], base_rate: r[5],
        extra_per_hour: r[6], daily_max_cap: r[7], grace_minutes: r[8],
        overnight_penalty: r[9], night_from: '22:00', night_to: '06:00',
        lost_ticket_fine: 200, weekly_pass_rate: r[5] * 20,
        monthly_pass_rate: r[5] * 60, total_slots: r[11],
        slot_prefix: r[0], is_active: true, updated_at: now
      };
    });
    repoT.appendMany(TT.PARK_RATES, rateRows);
  }

  if (mods.dining) {
    var sections = [
      ['AC', 4, 6], ['Non-AC', 4, 6], ['Garden', 6, 4], ['Takeaway', 0, 2]
    ];
    var tableRows = [];
    var order = 1;
    for (var s = 0; s < sections.length; s++) {
      var name = sections[s][0], cap = sections[s][1], count = sections[s][2];
      for (var i = 1; i <= count; i++) {
        tableRows.push({
          table_id: newId_('TBL', 5), section_name: name,
          table_name: (name === 'Takeaway' ? 'TA' : name.substring(0, 1).toUpperCase()) + i,
          capacity: cap || 0, status: 'FREE', current_order_id: '',
          current_kot_count: 0, guest_count: 0, waiter_user_id: '',
          occupied_since: '', merged_into: '', is_active: true,
          sort_order: order++, notes: ''
        });
      }
    }
    repoT.appendMany(TT.TABLES, tableRows);
  }
  return true;
}

/** Sample catalogue so the demo tenant is usable the moment it is created. */
function seedDemoData_(tenant) {
  var repo = Repo_Tenant(tenant.tenant_sheet_id);
  var now = nowIso_();

  var products = [
    ['SKU001', '8901030510212', 'Aashirvaad Atta 5kg', 'Grocery', 'Aashirvaad', 'pcs', '1101', 5, 310, 258, 285, 40],
    ['SKU002', '8901058000108', 'Maggi Noodles 70g', 'Grocery', 'Nestle', 'pcs', '1902', 12, 14, 10.5, 14, 120],
    ['SKU003', '8901725100018', 'Amul Butter 500g', 'Dairy', 'Amul', 'pcs', '0405', 12, 285, 252, 278, 25],
    ['SKU004', '8904004400018', 'Tata Salt 1kg', 'Grocery', 'Tata', 'pcs', '2501', 5, 28, 21, 26, 90],
    ['SKU005', '8901030865278', 'Lifebuoy Soap 125g', 'Personal Care', 'HUL', 'pcs', '3401', 18, 42, 31, 39, 75],
    ['SKU006', '8901764012345', 'Red Label Tea 500g', 'Beverages', 'Brooke Bond', 'pcs', '0902', 5, 275, 232, 262, 30],
    ['SKU007', '8901719110016', 'Colgate Paste 200g', 'Personal Care', 'Colgate', 'pcs', '3306', 18, 115, 86, 108, 48],
    ['SKU008', '8906001230014', 'Sunflower Oil 1L', 'Grocery', 'Fortune', 'ltr', '1512', 5, 165, 139, 158, 60]
  ];
  repo.appendMany(TT.PRODUCTS, products.map(function (p) {
    return {
      product_id: newId_('PRD', 5), sku: p[0], barcode: p[1], name: p[2],
      category: p[3], brand: p[4], unit: p[5], hsn_code: p[6], gst_rate: p[7],
      cess_rate: 0, mrp: p[8], purchase_price: p[9], selling_price: p[10],
      tax_inclusive: true, opening_stock: p[11], current_stock: p[11],
      low_stock_alert: 10, batch_no: '', expiry_date: '', supplier_id: '',
      is_active: true, created_at: now, updated_at: now, notes: 'Demo seed'
    };
  }));

  var menu = [
    ['M01', 'Paneer Butter Masala', 'Main Course', 'VEG', 280, 'KITCHEN', 18],
    ['M02', 'Dal Makhani', 'Main Course', 'VEG', 220, 'KITCHEN', 15],
    ['M03', 'Butter Naan', 'Breads', 'VEG', 50, 'TANDOOR', 8],
    ['M04', 'Tandoori Chicken (Half)', 'Starters', 'NONVEG', 320, 'TANDOOR', 22],
    ['M05', 'Veg Fried Rice', 'Chinese', 'VEG', 190, 'KITCHEN', 12],
    ['M06', 'Masala Papad', 'Starters', 'VEG', 70, 'KITCHEN', 5],
    ['M07', 'Gulab Jamun (2 pc)', 'Desserts', 'VEG', 90, 'BAKERY', 3],
    ['M08', 'Masala Chai', 'Beverages', 'VEG', 40, 'BAR', 5],
    ['M09', 'Fresh Lime Soda', 'Beverages', 'VEG', 80, 'BAR', 4],
    ['M10', 'Egg Curry', 'Main Course', 'EGG', 200, 'KITCHEN', 14]
  ];
  repo.appendMany(TT.MENU, menu.map(function (m, i) {
    var variants = (m[2] === 'Main Course')
      ? [{ name: 'Half', price: round2_(m[4] * 0.6) }, { name: 'Full', price: m[4] }]
      : [];
    return {
      item_id: newId_('MNU', 5), code: m[0], name: m[1], category: m[2],
      food_type: m[3], variants_json: jsonString_(variants),
      addons_json: jsonString_(m[2] === 'Main Course'
        ? [{ name: 'Extra Gravy', price: 40 }, { name: 'Extra Butter', price: 20 }] : []),
      combo_json: '', price: m[4], gst_rate: 5, hsn_code: '996331',
      station: m[5], prep_minutes: m[6], is_sold_out: false, is_active: true,
      description: '', sort_order: i + 1, created_at: now, updated_at: now
    };
  }));

  repo.appendMany(TT.CUSTOMERS, [
    { customer_id: newId_('CUS', 5), name: 'Rakesh Kumar', mobile: '+919812345678',
      email: '', gstin: '', address: 'Sanjauli', state_code: '02', credit_limit: 5000,
      balance_due: 0, loyalty_points: 0, total_business: 0, last_bill_at: '',
      is_active: true, created_at: now, updated_at: now, notes: 'Demo seed' },
    { customer_id: newId_('CUS', 5), name: 'Sunita Sharma', mobile: '+919876501234',
      email: '', gstin: '', address: 'Lower Bazaar', state_code: '02', credit_limit: 0,
      balance_due: 0, loyalty_points: 0, total_business: 0, last_bill_at: '',
      is_active: true, created_at: now, updated_at: now, notes: 'Demo seed' }
  ]);

  repo.append(TT.SUPPLIERS, {
    supplier_id: newId_('SUP', 5), name: 'Himachal Wholesale Traders',
    mobile: '+919418000000', email: '', gstin: '02ABCDE1234F1Z5',
    address: 'Sabzi Mandi', city: 'Shimla', state_code: '02',
    opening_balance: 0, current_balance: 0, total_purchases: 0, is_active: true,
    created_at: now, updated_at: now, notes: 'Demo seed'
  });

  return true;
}

/* =============================================================================
 * 8. TENANT STAFF MANAGEMENT (owner-scoped, tenant-locked)
 * ========================================================================== */

function api_staffList_(payload, ctx) {
  var repo = Repo_Master();
  var users = repo.query(MT.USERS, function (u) {
    return str_(u.tenant_id) === ctx.tenant_id;
  });
  users.sort(function (a, b) { return str_(a.role) < str_(b.role) ? -1 : 1; });
  return ok_({
    staff: users.map(publicUser_),
    allowed_roles: STAFF_ROLES,
    count: users.length
  });
}

function api_staffCreate_(payload, ctx) {
  requireFields_(payload, ['full_name', 'mobile', 'role']);
  var role = oneOf_(payload.role, STAFF_ROLES, 'role');
  var mobile = normalizeMobile_(payload.mobile);
  if (!mobile) throw appError_(CODE.VALIDATION_ERROR, 'Please enter a valid 10-digit mobile number.');

  /* Most people on a shop floor have no email address of their own, and
     this used to insist on one - so a waiter could not be added at all,
     and the usual workaround is the manager inventing an address or,
     worse, lending out their own. Somebody with no address signs in by
     PIN on a shop phone instead. The row still needs an address because
     it is what rows are found by, so it gets one that is reserved by
     standard and can never reach anybody. */
  var pinOnly = !str_(payload.email);
  var email, pw;
  if (pinOnly) {
    var pin = str_(payload.pin).replace(/\D/g, '');
    if (pin.length < 4 || pin.length > 6) {
      throw appError_(CODE.VALIDATION_ERROR,
        'Give either an email address or a 4 to 6 digit PIN, so they have a way to sign in.');
    }
    email = 'staff-' + mobile.replace(/\D/g, '') + '@pin.invalid';
    /* Long, random and never shown to anybody: there is no password
       sign-in for this person, and an empty one would be a way in. */
    pw = newId_('PW', 18) + 'aA1';
  } else {
    email = normalizeEmail_(payload.email);
    if (!isEmail_(email)) throw appError_(CODE.VALIDATION_ERROR, 'Please enter a valid email address.');
    pw = validatePassword_(payload.password);
  }

  var repo = Repo_Master();
  if (repo.exists(MT.USERS, 'email', email)) {
    throw appError_(CODE.VALIDATION_ERROR, 'This email is already registered on the platform.');
  }
  if (repo.exists(MT.USERS, 'mobile', mobile)) {
    throw appError_(CODE.VALIDATION_ERROR, 'This mobile number is already registered.');
  }

  var cred = makeCredential_(pw);
  var user = {
    user_id: newId_('USR', 6),
    tenant_id: ctx.tenant_id,              /* tenant lock — never from payload */
    full_name: str_(payload.full_name),
    email: email,
    mobile: mobile,
    role: role,
    pass_hash: cred.hash,
    pass_salt: cred.salt,
    pin_hash: '', pin_salt: '',
    status: 'ACTIVE',
    email_verified: true,
    must_reset: bool_(payload.must_reset),
    failed_attempts: 0, locked_until: '', last_login_at: '',
    created_at: nowIso_(ctx.now), updated_at: nowIso_(ctx.now),
    created_by: ctx.session.user_id, notes: str_(payload.notes)
  };
  if (pinOnly) {
    var pinCred = makeCredential_(str_(payload.pin).replace(/\D/g, ''));
    user.pin_hash = pinCred.hash;
    user.pin_salt = pinCred.salt;
    /* What marks the address above as a placeholder rather than a real
       one: it is never shown back, never signed in with and never sent
       a reset code. */
    user.pin_only = true;
  }
  if (payload.denied_screens !== undefined) {
    user.denied_screens = jsonString_(screenList_(payload.denied_screens, deniableScreens_()));
  }
  if (payload.granted_screens !== undefined) {
    user.granted_screens = jsonString_(
      screenList_(payload.granted_screens, Object.keys(SCREEN_GRANTS)));
  }
  repo.append(MT.USERS, user);

  tenantAudit_(ctx, { module: 'STAFF', action: 'STAFF_CREATE', entity: 'USER',
                      entity_id: user.user_id,
                      new_value: role + ' / ' + (pinOnly ? 'PIN only' : email) });
  return ok_({ user: publicUser_(user) }, {}, str_(payload.full_name) + ' can now sign in.');
}

/** A list of screens somebody sent, checked against the ones there are. */
function screenList_(wanted, allowed) {
  var clean = [];
  for (var d = 0; d < (wanted || []).length; d++) {
    var screen = str_(wanted[d]).toUpperCase();
    if (allowed.indexOf(screen) === -1) {
      throw appError_(CODE.VALIDATION_ERROR, 'There is no screen called ' + screen + '.');
    }
    if (clean.indexOf(screen) === -1) clean.push(screen);
  }
  return clean;
}

/**
 * ACTION staff_names - who works here, by name and role and nothing else.
 *
 * For choosing a waiter at a table or a rider for an order. Any member of
 * staff may read it: it is what they can see by looking round the shop.
 */
function api_staffNames_(payload, ctx) {
  var users = Repo_Master().query(MT.USERS, function (u) {
    return str_(u.tenant_id) === ctx.tenant_id && str_(u.status) === 'ACTIVE';
  });
  var out = users.map(function (u) {
    return { user_id: str_(u.user_id), full_name: str_(u.full_name), role: str_(u.role) };
  });
  out.sort(function (a, b) { return a.full_name.toLowerCase() < b.full_name.toLowerCase() ? -1 : 1; });
  return ok_({ staff: out, count: out.length });
}

function api_staffUpdate_(payload, ctx) {
  requireFields_(payload, ['user_id']);
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', str_(payload.user_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Staff member not found.');
  var user = repo.getRow(MT.USERS, rowNum);
  if (str_(user.tenant_id) !== ctx.tenant_id) {
    throw appError_(CODE.FORBIDDEN, 'That user does not belong to your business.');
  }
  if (user.role === ROLE.OWNER && str_(payload.role) && payload.role !== ROLE.OWNER) {
    throw appError_(CODE.FORBIDDEN, 'The owner role cannot be changed.');
  }

  var patch = { updated_at: nowIso_(ctx.now) };
  if (str_(payload.full_name)) patch.full_name = str_(payload.full_name);
  if (str_(payload.mobile)) {
    var mob = normalizeMobile_(payload.mobile);
    if (!mob) throw appError_(CODE.VALIDATION_ERROR, 'Please enter a valid 10-digit mobile number.');
    patch.mobile = mob;
  }
  if (str_(payload.role) && user.role !== ROLE.OWNER) {
    patch.role = oneOf_(payload.role, STAFF_ROLES, 'role');
  }
  if (payload.notes !== undefined) patch.notes = str_(payload.notes);

  /* Which parts of the app this person may not open, on top of whatever
     their role already allows. The owner's own access is not theirs to
     restrict - that would be a way to lock the only full account out of
     its own settings. */
  if (payload.denied_screens !== undefined || payload.granted_screens !== undefined) {
    if (user.role === ROLE.OWNER) {
      throw appError_(CODE.FORBIDDEN, 'The owner always has the whole app.');
    }
    if (payload.denied_screens !== undefined) {
      patch.denied_screens = jsonString_(screenList_(payload.denied_screens, deniableScreens_()));
    }
    if (payload.granted_screens !== undefined) {
      patch.granted_screens = jsonString_(
        screenList_(payload.granted_screens, Object.keys(SCREEN_GRANTS)));
    }
    /* The rule rides on the session, so an open one has to be dropped or
       the change would not take effect until they next signed in. Saving
       a phone number is not a change to it, and used to sign them out
       all the same. */
    var before = [jsonString_(jsonParse_(user.denied_screens, []) || []),
                  jsonString_(jsonParse_(user.granted_screens, []) || [])];
    if ((patch.denied_screens !== undefined && patch.denied_screens !== before[0])
        || (patch.granted_screens !== undefined && patch.granted_screens !== before[1])) {
      revokeUserSessions_(str_(user.user_id));
      tenantAudit_(ctx, { module: 'STAFF', action: 'ACCESS_CHANGE', entity: 'USER',
                          entity_id: str_(user.user_id), old_value: before.join(' '),
                          new_value: (patch.denied_screens || before[0]) + ' '
                                     + (patch.granted_screens || before[1]) });
    }
  }

  repo.updateRow(MT.USERS, rowNum, patch);
  if (patch.role && patch.role !== user.role) {
    revokeUserSessions_(user.user_id);
    tenantAudit_(ctx, { module: 'STAFF', action: 'ROLE_CHANGE', entity: 'USER',
                        entity_id: user.user_id, old_value: user.role,
                        new_value: patch.role, reason: str_(payload.reason) });
  }
  return ok_({ user: publicUser_(repo.getRow(MT.USERS, rowNum)) }, {}, 'Staff details updated.');
}

function api_staffResetPassword_(payload, ctx) {
  requireFields_(payload, ['user_id', 'new_password']);
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', str_(payload.user_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Staff member not found.');
  var user = repo.getRow(MT.USERS, rowNum);
  if (str_(user.tenant_id) !== ctx.tenant_id) {
    throw appError_(CODE.FORBIDDEN, 'That user does not belong to your business.');
  }
  var pw = validatePassword_(payload.new_password);
  var cred = makeCredential_(pw);
  repo.updateRow(MT.USERS, rowNum, {
    pass_hash: cred.hash, pass_salt: cred.salt, must_reset: true,
    failed_attempts: 0, locked_until: '', updated_at: nowIso_(ctx.now)
  });
  var killed = revokeUserSessions_(user.user_id);
  tenantAudit_(ctx, { module: 'STAFF', action: 'STAFF_PASSWORD_RESET', entity: 'USER',
                      entity_id: user.user_id, new_value: killed + ' sessions revoked',
                      reason: str_(payload.reason) });
  return ok_({ sessions_revoked: killed }, {},
             'Password reset. They will be asked to set a new one at next sign-in.');
}

function api_staffSetStatus_(payload, ctx) {
  requireFields_(payload, ['user_id', 'status']);
  var status = oneOf_(payload.status, ['ACTIVE', 'DISABLED'], 'status');
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', str_(payload.user_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Staff member not found.');
  var user = repo.getRow(MT.USERS, rowNum);
  if (str_(user.tenant_id) !== ctx.tenant_id) {
    throw appError_(CODE.FORBIDDEN, 'That user does not belong to your business.');
  }
  if (user.role === ROLE.OWNER) {
    throw appError_(CODE.FORBIDDEN, 'The owner account cannot be disabled here.');
  }
  repo.updateRow(MT.USERS, rowNum, { status: status, updated_at: nowIso_(ctx.now) });
  if (status === 'DISABLED') revokeUserSessions_(user.user_id);
  tenantAudit_(ctx, { module: 'STAFF', action: 'STAFF_' + status, entity: 'USER',
                      entity_id: user.user_id, old_value: user.status,
                      new_value: status, reason: str_(payload.reason) });
  return ok_({ user: publicUser_(repo.getRow(MT.USERS, rowNum)) }, {},
             'Staff member ' + (status === 'ACTIVE' ? 'enabled' : 'disabled') + '.');
}

/* =============================================================================
 * 9. TRIAL / TOKEN / CREDIT ENGINE  +  PAYMENT ADAPTER
 * ========================================================================== */

function api_publicPlans_(payload, ctx) {
  var repo = Repo_Master();
  var plans = repo.query(MT.PLANS, function (p) { return bool_(p.is_active); });
  plans.sort(function (a, b) { return num_(a.sort_order) - num_(b.sort_order); });
  return ok_({
    plans: plans.map(function (p) {
      return {
        plan_code: p.plan_code, plan_name: p.plan_name, price_inr: num_(p.price_inr),
        price_display: formatInr_(p.price_inr), duration_days: num_(p.duration_days),
        bill_credits: num_(p.bill_credits, -1), wa_credits: num_(p.wa_credits),
        modules: jsonParse_(p.modules_json, {}) || {},
        features: jsonParse_(p.features_json, []) || []
      };
    }),
    trial_days: APP.TRIAL_DAYS
  });
}

function api_billingStatus_(payload, ctx) {
  var access = syncTenantStatus_(ctx.tenant);
  var repo = Repo_Master();
  var ledger = repo.query(MT.TOKEN_LEDGER, function (l) {
    return str_(l.tenant_id) === ctx.tenant_id;
  });
  ledger.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  return ok_({
    access: access,
    tenant: publicTenant_(ctx.tenant),
    plans: api_publicPlans_({}, ctx).data.plans,
    recent_ledger: ledger.slice(0, 20).map(function (l) {
      return { at: l.at, action: l.action, token_type: l.token_type,
               value_num: num_(l.value_num), token_code: l.token_code, notes: l.notes };
    }),
    server_time: nowIso_(ctx.now)
  });
}

/**
 * ACTION checkout_start — dummy checkout. Returns a simulated order so the UI
 * can show a UPI/Card modal. Swap verifyPaymentAndActivate_ for a real gateway
 * webhook and this contract never changes.
 */
function api_checkoutStart_(payload, ctx) {
  requireFields_(payload, ['plan_code']);
  var repo = Repo_Master();
  var plan = repo.findOne(MT.PLANS, 'plan_code', str_(payload.plan_code));
  if (!plan || !bool_(plan.is_active)) {
    throw appError_(CODE.VALIDATION_ERROR, 'That plan is not available.');
  }
  /* The trial is given once, at sign-up, and never bought again. */
  if (num_(plan.price_inr) <= 0) {
    throw appError_(CODE.VALIDATION_ERROR, 'The free trial cannot be taken again. Choose a paid plan.');
  }
  var orderId = 'ORD-' + compactStamp_(ctx.now) + '-' + randomHex_(4).toUpperCase();
  var order = {
    order_id: orderId,
    tenant_id: ctx.tenant_id,
    plan_code: plan.plan_code,
    plan_name: plan.plan_name,
    amount_inr: num_(plan.price_inr),
    amount_display: formatInr_(plan.price_inr),
    duration_days: num_(plan.duration_days),
    /* A real gateway the moment its keys are on the server, and a
       harmless simulation until then. Which one it was is written on
       the order here and read back at confirmation, so the browser
       never gets to say which checks apply to it. */
    provider: str_(prop_('RAZORPAY_KEY_ID')) ? 'RAZORPAY' : 'DUMMY',
    gateway_order_id: '',
    created_at: nowIso_(ctx.now),
    upi_intent: 'upi://pay?pa=demo@upi&pn=' + encodeURIComponent(APP.NAME) +
                '&tr=' + orderId + '&am=' + num_(plan.price_inr) + '&cu=INR'
  };
  repo.append(MT.CHECKOUTS, {
    order_id: orderId, tenant_id: ctx.tenant_id, plan_code: order.plan_code,
    plan_name: order.plan_name, amount_inr: order.amount_inr,
    duration_days: order.duration_days, provider: order.provider,
    gateway_order_id: '', status: 'OPEN', payment_id: '', result_json: '',
    created_by: str_(ctx.session && ctx.session.user_id), created_at: order.created_at, paid_at: ''
  });
  return ok_({
    order: order,
    /* The publishable half of the key pair. It is meant to be in the
       page; the secret never leaves the server. */
    key_id: str_(prop_('RAZORPAY_KEY_ID')),
    note: order.provider === 'RAZORPAY' ? '' : 'Dummy payment mode. No money is charged.'
  });
}

/**
 * ACTION checkout_attach_order — the gateway's own order id, written on
 * ours.
 *
 * The order at the gateway is made by the Worker, because making it
 * needs a call out to the network and a handler here cannot wait for
 * one. The id that comes back has to be remembered against our order,
 * or the signature at confirmation has nothing to check against.
 */
function api_checkoutAttachOrder_(payload, ctx) {
  requireFields_(payload, ['order_id', 'gateway_order_id']);
  var order = checkoutOrder_(payload.order_id);
  if (!order || str_(order.tenant_id) !== ctx.tenant_id || str_(order.status) === 'PAID') {
    throw appError_(CODE.VALIDATION_ERROR, 'This checkout session has expired. Please start again.');
  }
  /* Once, and by whoever got here first - which is the server, before the
     browser has even heard of the order. Changing it later would let a
     signature from an old payment be shown again for a new plan. */
  if (str_(order.gateway_order_id)) {
    throw appError_(CODE.VALIDATION_ERROR, 'This checkout session has expired. Please start again.');
  }
  Repo_Master().updateRow(MT.CHECKOUTS, order._row,
    { gateway_order_id: str_(payload.gateway_order_id) });
  return ok_({ order_id: order.order_id, gateway_order_id: str_(payload.gateway_order_id) });
}

/** The order as it was written down when the checkout started. */
function checkoutOrder_(orderId) {
  return Repo_Master().findOne(MT.CHECKOUTS, 'order_id', str_(orderId));
}

/**
 * Turns the plan on and marks the order paid, in that order and once.
 *
 * The browser and the gateway both report the same payment, in either
 * order and sometimes seconds apart. Whichever comes second is given the
 * answer the first one got, so nobody is granted the days twice and
 * nobody who has paid is told that something went wrong.
 */
function settleCheckout_(order, args) {
  if (str_(order.status) === 'PAID') return jsonParse_(order.result_json, {}) || {};
  /* One payment buys one plan. */
  var payment = str_(args.payment_id);
  if (payment && Repo_Master().query(MT.CHECKOUTS, function (o) {
    return str_(o.payment_id) === payment && str_(o.status) === 'PAID';
  }, 1).length) {
    throw appError_(CODE.UNAUTHORIZED, 'This payment has already been used.');
  }
  var result = verifyPaymentAndActivate_(args);
  Repo_Master().updateRow(MT.CHECKOUTS, order._row, {
    status: 'PAID', payment_id: str_(args.payment_id), paid_at: nowIso_(),
    result_json: jsonString_(result)
  });
  return result;
}

/** ACTION checkout_confirm — dummy "payment captured" callback. */
function api_checkoutConfirm_(payload, ctx) {
  requireFields_(payload, ['order_id']);
  var order = checkoutOrder_(payload.order_id);
  if (!order || str_(order.tenant_id) !== ctx.tenant_id) {
    throw appError_(CODE.VALIDATION_ERROR, 'This checkout session has expired. Please start again.');
  }
  /* Razorpay's checkout hands back three fields with its own names.
     Which provider this was is decided by what the order was made
     with, never by what the browser claims - a page that sends
     provider DUMMY on a real order would otherwise skip the check. */
  var provider = str_(order.provider).toUpperCase() || 'DUMMY';
  /* A simulated order made before the gateway was set up must not turn a
     plan on for nothing after it. */
  if (provider === 'DUMMY' && str_(order.status) !== 'PAID' && str_(prop_('RAZORPAY_KEY_ID'))) {
    throw appError_(CODE.VALIDATION_ERROR, 'This checkout session has expired. Please start again.');
  }
  var result = settleCheckout_(order, {
    tenant_id: ctx.tenant_id,
    plan_code: order.plan_code,
    order_id: order.order_id,
    /* The one written down with our order. What the browser sends is only
       used to look it up, never to decide what was paid for. */
    gateway_order_id: str_(order.gateway_order_id),
    payment_id: str_(payload.razorpay_payment_id) || str_(payload.payment_id)
                || (provider === 'DUMMY' ? 'DUMMY-' + randomHex_(6).toUpperCase() : ''),
    provider: provider,
    signature: str_(payload.razorpay_signature) || str_(payload.signature),
    user_id: ctx.session.user_id
  });
  return ok_(result, {}, 'Plan activated. Billing is live again.');
}

/**
 * ACTION checkout_webhook — the gateway telling us the money arrived.
 *
 * There is no session on a webhook, so this cannot ask who is calling.
 * What makes it safe is that it is never reachable from outside: the
 * Worker refuses this action on the public endpoint and only calls it
 * itself, after checking Razorpay's signature over the raw body. If
 * that guard is ever removed, anyone could turn a plan on for nothing,
 * so it is tested rather than trusted.
 *
 * The amount is checked against the order this system made, not
 * against anything in the message - a payment of one rupee must not
 * activate a plan that costs four thousand.
 */
function api_checkoutWebhook_(payload, ctx) {
  requireFields_(payload, ['order_id', 'payment_id']);
  var order = checkoutOrder_(payload.order_id);
  if (!order || str_(order.status) === 'PAID') {
    /* Already activated, or an order this shop never made. Either way
       there is nothing to do and the gateway should stop retrying. */
    return ok_({ already_done: true }, {}, 'Nothing is waiting on this order.');
  }

  var paid = num_(payload.amount_paise);
  var want = Math.round(num_(order.amount_inr) * 100);
  if (paid && want && paid < want) {
    throw appError_(CODE.VALIDATION_ERROR,
      'The amount paid is less than the plan costs.');
  }

  var result = settleCheckout_(order, {
    tenant_id: order.tenant_id,
    plan_code: order.plan_code,
    order_id: order.order_id,
    gateway_order_id: str_(payload.gateway_order_id),
    payment_id: str_(payload.payment_id),
    /* The signature was checked at the edge, over the whole body, with
       the webhook secret. Checking a per-payment signature here as
       well would mean checking one the webhook never carries. */
    provider: 'RAZORPAY_WEBHOOK',
    user_id: str_(order.created_by),
    plan_name: str_(order.plan_name)
  });
  return ok_(result, {}, 'Payment received. The plan is live.');
}

/**
 * PAYMENT PROVIDER ADAPTER.
 * Today: provider DUMMY is trusted after a session check.
 * Tomorrow: add a `case 'RAZORPAY'` that verifies the HMAC signature with a
 * Script Property secret, and call this same function from a webhook handler.
 * Nothing else in the codebase has to change.
 */
function verifyPaymentAndActivate_(args) {
  var provider = str_(args.provider).toUpperCase() || 'DUMMY';

  switch (provider) {
    case 'DUMMY':
      break;
    case 'RAZORPAY':
    case 'CASHFREE':
      /* The browser handed these back, so none of it is trusted until
         the signature made with the key secret matches. */
      verifyGatewaySignature_(provider, args);
      break;
    case 'RAZORPAY_WEBHOOK':
      /* Already proved at the edge, over the whole raw body, with the
         webhook secret - and unreachable from outside. */
      break;
    default:
      throw appError_(CODE.VALIDATION_ERROR, 'Unsupported payment provider: ' + provider);
  }

  return withLock_(function () {
    var repo = Repo_Master();
    var plan = repo.findOne(MT.PLANS, 'plan_code', str_(args.plan_code));
    if (!plan) throw appError_(CODE.VALIDATION_ERROR, 'Plan not found.');

    var tRow = repo.findRow(MT.TENANTS, 'tenant_id', str_(args.tenant_id));
    if (!tRow) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
    var tenant = repo.getRow(MT.TENANTS, tRow);

    var before = snapshotEntitlement_(tenant);
    var applied = applyEntitlement_(tenant, {
      days: num_(plan.duration_days),
      bill_credits: num_(plan.bill_credits, -1),
      wa_credits: num_(plan.wa_credits),
      plan_code: plan.plan_code,
      modules: jsonParse_(plan.modules_json, null)
    });

    repo.updateRow(MT.TENANTS, tRow, applied.patch);
    invalidateTenantCache_(tenant.tenant_id, 'tenant');

    repo.append(MT.TOKEN_LEDGER, {
      ledger_id: newId_('LED', 6), at: nowIso_(), token_code: '',
      token_type: 'PLAN', value_num: num_(plan.price_inr),
      tenant_id: tenant.tenant_id, user_id: str_(args.user_id), action: 'PAYMENT',
      before_json: jsonString_(before), after_json: jsonString_(applied.after),
      reference: provider + ':' + str_(args.payment_id) + ':' + str_(args.order_id),
      notes: plan.plan_name
    });

    masterAudit_({
      actor_user_id: str_(args.user_id), actor_role: ROLE.OWNER,
      tenant_id: tenant.tenant_id, action: 'PLAN_ACTIVATED', entity: 'TENANT',
      entity_id: tenant.tenant_id, old_value: jsonString_(before),
      new_value: jsonString_(applied.after),
      reason: provider + ' payment ' + str_(args.payment_id)
    });

    return {
      plan_code: plan.plan_code, plan_name: plan.plan_name,
      paid_until_at: applied.patch.paid_until_at, status: applied.patch.status,
      bill_credits: applied.patch.bill_credits, wa_credits: applied.patch.wa_credits,
      payment_id: str_(args.payment_id), provider: provider
    };
  });
}

/**
 * Proof that the money was really taken.
 *
 * Razorpay signs `<its order id>|<its payment id>` with the account's
 * KEY SECRET and hands the result to the browser. The browser is not
 * trusted with any of it: the same string is signed here and the two
 * are compared, so a page that invents a payment id gets nowhere.
 *
 * The webhook is signed with a DIFFERENT secret over the whole raw
 * body, which is why the two are kept apart below. Using one where the
 * other belongs fails closed, which is the right way round.
 *
 * Razorpay also returns its signature in lower-case hex, not base64.
 * Comparing the wrong encoding would reject every genuine payment, so
 * the digest is written out as hex here.
 */
function verifyGatewaySignature_(provider, args) {
  var secret = str_(prop_(provider + '_KEY_SECRET'))
            || str_(prop_(provider + '_WEBHOOK_SECRET'));
  if (!secret) {
    throw appError_(CODE.SERVER_ERROR,
      provider + ' is not configured. Set ' + provider + '_KEY_SECRET on the server.');
  }
  /* Razorpay signs its own order id, which is not the one this system
     made - the receipt carries ours and the signature carries theirs. */
  var orderId = str_(args.gateway_order_id) || str_(args.order_id);
  var body = orderId + '|' + str_(args.payment_id);
  var expected = hmacSha256Hex_(body, secret);
  var given = str_(args.signature).toLowerCase();
  if (!safeEquals_(expected, given)) {
    throw appError_(CODE.UNAUTHORIZED, 'Payment signature verification failed.');
  }
  return true;
}

/** The HMAC as lower-case hex, which is what Razorpay sends. */
function hmacSha256Hex_(body, secret) {
  var raw = Utilities.computeHmacSha256Signature(body, secret);
  var out = '';
  for (var i = 0; i < raw.length; i++) {
    var b = raw[i] < 0 ? raw[i] + 256 : raw[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

/**
 * The same proof, for a webhook.
 *
 * A payment that finishes after the browser is closed - the customer
 * switched apps, the phone died, UPI took its time - only ever reaches
 * us this way. Signed over the whole raw body with the webhook secret.
 */
function verifyWebhookSignature_(provider, rawBody, signature) {
  var secret = str_(prop_(provider + '_WEBHOOK_SECRET'));
  if (!secret) {
    throw appError_(CODE.SERVER_ERROR,
      provider + ' webhooks are not configured. Set ' + provider + '_WEBHOOK_SECRET.');
  }
  if (!safeEquals_(hmacSha256Hex_(str_(rawBody), secret), str_(signature).toLowerCase())) {
    throw appError_(CODE.UNAUTHORIZED, 'Webhook signature verification failed.');
  }
  return true;
}

function snapshotEntitlement_(tenant) {
  return {
    status: str_(tenant.status), plan_code: str_(tenant.plan_code),
    trial_end_at: str_(tenant.trial_end_at), paid_until_at: str_(tenant.paid_until_at),
    bill_credits: num_(tenant.bill_credits, -1), wa_credits: num_(tenant.wa_credits)
  };
}

/** Pure entitlement maths — extends from whichever of now / current expiry is later. */
function applyEntitlement_(tenant, grant) {
  var now = new Date();
  var current = parseIso_(tenant.paid_until_at);
  var trialEnd = parseIso_(tenant.trial_end_at);
  var base = now;
  if (current && current > base) base = current;
  if (trialEnd && trialEnd > base && !current) base = trialEnd;

  var patch = { updated_at: nowIso_(now) };

  if (num_(grant.days) > 0) {
    patch.paid_until_at = nowIso_(addDays_(base, num_(grant.days)));
    patch.status = TENANT_STATUS.ACTIVE;
    patch.suspend_reason = '';
    patch.suspended_at = '';
  } else {
    patch.paid_until_at = str_(tenant.paid_until_at);
    patch.status = (str_(tenant.status) === TENANT_STATUS.SUSPENDED)
      ? TENANT_STATUS.SUSPENDED : str_(tenant.status);
  }

  if (grant.plan_code) patch.plan_code = grant.plan_code;

  var curBill = num_(tenant.bill_credits, -1);
  if (grant.bill_credits === -1) patch.bill_credits = -1;
  else if (num_(grant.bill_credits) > 0) {
    patch.bill_credits = (curBill === -1) ? -1 : curBill + num_(grant.bill_credits);
  } else patch.bill_credits = curBill;

  if (num_(grant.wa_credits) > 0) {
    patch.wa_credits = num_(tenant.wa_credits) + num_(grant.wa_credits);
  } else patch.wa_credits = num_(tenant.wa_credits);

  if (grant.modules) patch.modules_json = jsonString_(grant.modules);

  /* A grant of days revives an expired account but never un-suspends one
     that an admin suspended on purpose. */
  if (str_(tenant.status) === TENANT_STATUS.SUSPENDED && !grant.force_unsuspend) {
    patch.status = TENANT_STATUS.SUSPENDED;
  }

  var after = {
    status: patch.status, plan_code: patch.plan_code || str_(tenant.plan_code),
    trial_end_at: str_(tenant.trial_end_at), paid_until_at: patch.paid_until_at,
    bill_credits: patch.bill_credits, wa_credits: patch.wa_credits
  };
  return { patch: patch, after: after };
}

/**
 * ACTION token_redeem — atomic, one-time redemption.
 * Works while the account is expired (that is the whole point of a token).
 */
function api_tokenRedeem_(payload, ctx) {
  requireFields_(payload, ['token_code']);
  var code = str_(payload.token_code).toUpperCase().replace(/\s/g, '');

  return withLock_(function () {
    var repo = Repo_Master();
    var tokRow = repo.findRow(MT.TOKEN_CATALOG, 'token_code', code);
    if (!tokRow) throw appError_(CODE.VALIDATION_ERROR, 'This token code is not valid.');
    var tok = repo.getRow(MT.TOKEN_CATALOG, tokRow);

    if (str_(tok.status) === 'REDEEMED') {
      throw appError_(CODE.CONFLICT, 'This token has already been used.');
    }
    if (str_(tok.status) === 'REVOKED') {
      throw appError_(CODE.VALIDATION_ERROR, 'This token has been revoked.');
    }
    var tokExp = parseIso_(tok.expires_at);
    if (tokExp && tokExp < new Date()) {
      repo.updateRow(MT.TOKEN_CATALOG, tokRow, { status: 'EXPIRED' });
      throw appError_(CODE.VALIDATION_ERROR, 'This token has expired.');
    }
    if (str_(tok.redeemed_by_tenant)) {
      throw appError_(CODE.CONFLICT, 'This token has already been used.');
    }

    var tRow = repo.findRow(MT.TENANTS, 'tenant_id', ctx.tenant_id);
    var tenant = repo.getRow(MT.TENANTS, tRow);
    var before = snapshotEntitlement_(tenant);

    var grant = { days: 0, bill_credits: 0, wa_credits: 0 };
    var type = str_(tok.token_type).toUpperCase();
    if (type === 'DAYS') grant.days = num_(tok.value_num);
    else if (type === 'BILL_CREDITS') grant.bill_credits = num_(tok.value_num);
    else if (type === 'WA_CREDITS') grant.wa_credits = num_(tok.value_num);
    else if (type === 'PLAN') {
      var plan = repo.findOne(MT.PLANS, 'plan_code', str_(tok.plan_code));
      if (!plan) throw appError_(CODE.VALIDATION_ERROR, 'The plan on this token no longer exists.');
      grant.days = num_(plan.duration_days);
      grant.bill_credits = num_(plan.bill_credits, -1);
      grant.wa_credits = num_(plan.wa_credits);
      grant.plan_code = plan.plan_code;
      grant.modules = jsonParse_(plan.modules_json, null);
    } else {
      throw appError_(CODE.VALIDATION_ERROR, 'Unknown token type.');
    }

    var applied = applyEntitlement_(tenant, grant);
    repo.updateRow(MT.TENANTS, tRow, applied.patch);
    repo.updateRow(MT.TOKEN_CATALOG, tokRow, {
      status: 'REDEEMED', redeemed_by_tenant: ctx.tenant_id,
      redeemed_by_user: ctx.session.user_id, redeemed_at: nowIso_(ctx.now)
    });
    repo.append(MT.TOKEN_LEDGER, {
      ledger_id: newId_('LED', 6), at: nowIso_(ctx.now), token_code: code,
      token_type: type, value_num: num_(tok.value_num), tenant_id: ctx.tenant_id,
      user_id: ctx.session.user_id, action: 'REDEEM',
      before_json: jsonString_(before), after_json: jsonString_(applied.after),
      reference: '', notes: str_(tok.notes)
    });

    invalidateTenantCache_(ctx.tenant_id, 'tenant');
    masterAudit_({
      actor_user_id: ctx.session.user_id, actor_email: ctx.session.email,
      actor_role: ctx.session.role, tenant_id: ctx.tenant_id,
      action: 'TOKEN_REDEEM', entity: 'TOKEN', entity_id: code,
      old_value: jsonString_(before), new_value: jsonString_(applied.after),
      client_hint: ctx.hint
    });

    var fresh = loadTenant_(ctx.tenant_id);
    return ok_({
      token_type: type, value_num: num_(tok.value_num),
      access: evaluateTenantAccess_(fresh), tenant: publicTenant_(fresh)
    }, {}, redeemMessage_(type, num_(tok.value_num)));
  });
}

function redeemMessage_(type, value) {
  if (type === 'DAYS') return value + ' day' + (value === 1 ? '' : 's') + ' added. Billing is live again.';
  if (type === 'BILL_CREDITS') return value + ' bill credits added.';
  if (type === 'WA_CREDITS') return value + ' WhatsApp credits added.';
  return 'Plan activated.';
}

/** Consumes one WhatsApp credit. Returns false when the balance is empty. */
function consumeWaCredit_(tenantId, count) {
  return withLock_(function () {
    var repo = Repo_Master();
    var rowNum = repo.findRow(MT.TENANTS, 'tenant_id', tenantId);
    if (!rowNum) return false;
    var t = repo.getRow(MT.TENANTS, rowNum);
    var have = num_(t.wa_credits);
    var need = num_(count, 1);
    if (have < need) return false;
    repo.updateRow(MT.TENANTS, rowNum, { wa_credits: have - need, updated_at: nowIso_() });
    repo.append(MT.TOKEN_LEDGER, {
      ledger_id: newId_('LED', 6), at: nowIso_(), token_code: '',
      token_type: 'WA_CREDITS', value_num: -need, tenant_id: tenantId,
      user_id: 'SYSTEM', action: 'CONSUME',
      before_json: jsonString_({ wa_credits: have }),
      after_json: jsonString_({ wa_credits: have - need }),
      reference: '', notes: 'Cloud API message'
    });
    invalidateTenantCache_(tenantId, 'tenant');
    return true;
  }, 10000);
}

/** Consumes one bill credit when the tenant is on a metered plan. */
function consumeBillCredit_(tenantId) {
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.TENANTS, 'tenant_id', tenantId);
  if (!rowNum) return true;
  var t = repo.getRow(MT.TENANTS, rowNum);
  var have = num_(t.bill_credits, -1);
  if (have === -1) return true;                 /* unlimited */
  if (have <= 0) return false;
  repo.updateRow(MT.TENANTS, rowNum, { bill_credits: have - 1, updated_at: nowIso_() });
  invalidateTenantCache_(tenantId, 'tenant');
  return true;
}

/* =============================================================================
 * 10. SUPPORT TICKETS
 * ========================================================================== */

function api_ticketCreate_(payload, ctx) {
  requireFields_(payload, ['subject', 'message']);
  var repo = Repo_Master();
  var ticket = {
    ticket_id: newId_('TKT', 5),
    tenant_id: ctx.tenant_id,
    business_name: str_(ctx.tenant.business_name),
    raised_by_user_id: ctx.session.user_id,
    raised_by_email: ctx.session.email,
    category: oneOf_(payload.category || 'OTHER',
                     ['RENEWAL', 'BILLING', 'TECHNICAL', 'FEATURE', 'OTHER'], 'category'),
    priority: oneOf_(payload.priority || 'NORMAL',
                     ['LOW', 'NORMAL', 'HIGH', 'URGENT'], 'priority'),
    subject: str_(payload.subject),
    message: str_(payload.message),
    status: 'OPEN',
    admin_reply: '', replied_by: '', replied_at: '',
    created_at: nowIso_(ctx.now), updated_at: nowIso_(ctx.now)
  };
  repo.append(MT.TICKETS, ticket);
  masterAudit_({ actor_user_id: ctx.session.user_id, actor_email: ctx.session.email,
                 actor_role: ctx.session.role, tenant_id: ctx.tenant_id,
                 action: 'TICKET_CREATE', entity: 'TICKET', entity_id: ticket.ticket_id,
                 new_value: ticket.subject, client_hint: ctx.hint });
  try {
    var admin = prop_('SUPER_ADMIN_EMAIL');
    if (admin) {
      sendMail_(admin, '[' + ticket.priority + '] ' + ticket.category + ' — ' + ticket.subject,
        '<p><b>' + ticket.business_name + '</b> (' + ticket.tenant_id + ')</p>' +
        '<p>From: ' + ticket.raised_by_email + '</p><hr>' +
        '<p>' + ticket.message.replace(/</g, '&lt;') + '</p>');
    }
  } catch (e) { /* ticket is saved either way */ }
  return ok_({ ticket: ticket }, {},
             'Ticket ' + ticket.ticket_id + ' raised. We will get back to you shortly.');
}

function api_ticketList_(payload, ctx) {
  var repo = Repo_Master();
  var list = repo.query(MT.TICKETS, function (t) {
    return str_(t.tenant_id) === ctx.tenant_id;
  });
  list.sort(function (a, b) { return str_(b.created_at) < str_(a.created_at) ? -1 : 1; });
  return ok_({ tickets: list, count: list.length });
}

/* =============================================================================
 * 11. SINGLE SUPER ADMIN CONSOLE
 * ========================================================================== */

function adminRequireReason_(payload) {
  var reason = str_(payload.reason);
  if (reason.length < 5) {
    throw appError_(CODE.VALIDATION_ERROR,
      'A reason of at least 5 characters is mandatory for this action.');
  }
  return reason;
}

function adminAudit_(ctx, entry) {
  entry.actor_user_id = 'SUPER_ADMIN';
  entry.actor_email = ctx.session.email;
  entry.actor_role = ROLE.SUPER_ADMIN;
  entry.client_hint = ctx.hint;
  masterAudit_(entry);
}

function tenantRowSummary_(t) {
  var access = evaluateTenantAccess_(t);
  return {
    tenant_id: t.tenant_id, business_name: t.business_name,
    business_type: t.business_type, owner_name: t.owner_name,
    owner_email: t.owner_email, owner_mobile: t.owner_mobile,
    city: str_(t.city), state_name: str_(t.state_name),
    status: t.status, plan_code: t.plan_code,
    modules: jsonParse_(t.modules_json, {}) || {},
    trial_end_at: str_(t.trial_end_at), paid_until_at: str_(t.paid_until_at),
    valid_until: access.valid_until, days_left: access.days_left,
    bill_credits: num_(t.bill_credits, -1), wa_credits: num_(t.wa_credits),
    created_at: str_(t.created_at), last_activity_at: str_(t.last_activity_at),
    suspend_reason: str_(t.suspend_reason), can_write: access.can_write
  };
}

/** ACTION admin_overview — the console landing tiles. */
/**
 * ACTION admin_ping - is this really the super admin?
 *
 * The Worker asks this before it sends anything to a shop on the super
 * admin's behalf. Reaching this line is the answer: the route is only
 * open to a verified super-admin session.
 */
function api_adminPing_() {
  return ok_({ super_admin: true });
}

function api_adminOverview_(payload, ctx) {
  var repo = Repo_Master();
  var tenants = repo.readAll(MT.TENANTS);
  var buckets = { total: tenants.length, active: 0, trial: 0, expiring_7d: 0,
                  expired: 0, suspended: 0 };
  var expiring = [];
  var lapsed = [];

  for (var i = 0; i < tenants.length; i++) {
    var a = evaluateTenantAccess_(tenants[i]);
    var st = str_(tenants[i].status);
    if (st === TENANT_STATUS.SUSPENDED) buckets.suspended++;
    else if (!a.can_write && a.reason !== 'CREDITS_EXHAUSTED') buckets.expired++;
    else if (st === TENANT_STATUS.TRIAL) buckets.trial++;
    else buckets.active++;

    if (a.can_write && a.days_left >= 0 && a.days_left <= 7) {
      buckets.expiring_7d++;
      expiring.push(tenantRowSummary_(tenants[i]));
    } else if (!a.can_write && renewalDue_(a, ctx.now)) {
      lapsed.push(tenantRowSummary_(tenants[i]));
    }
  }
  lapsed.sort(function (a, b) { return str_(b.valid_until) < str_(a.valid_until) ? -1 : 1; });
  expiring.sort(function (a, b) { return a.days_left - b.days_left; });

  var tickets = repo.readAll(MT.TICKETS);
  var openTickets = tickets.filter(function (t) {
    return str_(t.status) === 'OPEN' || str_(t.status) === 'IN_PROGRESS';
  });
  var tokens = repo.readAll(MT.TOKEN_CATALOG);

  var recent = tenants.slice().sort(function (a, b) {
    return str_(b.created_at) < str_(a.created_at) ? -1 : 1;
  }).slice(0, 10).map(tenantRowSummary_);

  return ok_({
    counts: buckets,
    tokens: {
      total: tokens.length,
      active: tokens.filter(function (t) { return str_(t.status) === 'ACTIVE'; }).length,
      redeemed: tokens.filter(function (t) { return str_(t.status) === 'REDEEMED'; }).length,
      revoked: tokens.filter(function (t) { return str_(t.status) === 'REVOKED'; }).length
    },
    tickets: { open: openTickets.length, total: tickets.length },
    expiring_soon: expiring.slice(0, 20),
    lapsed_lately: lapsed.slice(0, 20),
    recent_signups: recent,
    mail_used_today: num_(prop_(mailQuotaKey_(), '0')),
    signups_today: num_(prop_(signupCapKey_(), '0')),
    server_time: nowIso_(ctx.now)
  });
}

/** ACTION admin_tenants_list — filter: ALL | TRIAL | ACTIVE | EXPIRED | SUSPENDED | EXPIRING */
function api_adminTenantsList_(payload, ctx) {
  var filter = str_(payload.filter).toUpperCase() || 'ALL';
  var search = str_(payload.search).toLowerCase();
  var repo = Repo_Master();
  var tenants = repo.readAll(MT.TENANTS);
  var out = [];

  for (var i = 0; i < tenants.length; i++) {
    var row = tenantRowSummary_(tenants[i]);
    var keep = true;
    if (filter === 'EXPIRING') keep = row.can_write && row.days_left <= 7;
    else if (filter === 'EXPIRED') keep = !row.can_write && row.status !== TENANT_STATUS.SUSPENDED;
    else if (filter !== 'ALL') keep = (row.status === filter);

    if (keep && search) {
      var hay = (row.business_name + ' ' + row.owner_name + ' ' + row.owner_email + ' ' +
                 row.owner_mobile + ' ' + row.tenant_id + ' ' + row.city).toLowerCase();
      keep = hay.indexOf(search) !== -1;
    }
    if (keep) out.push(row);
  }
  out.sort(function (a, b) { return str_(b.created_at) < str_(a.created_at) ? -1 : 1; });
  return ok_({ tenants: out, count: out.length, filter: filter });
}

function api_adminTenantGet_(payload, ctx) {
  requireFields_(payload, ['tenant_id']);
  var repo = Repo_Master();
  var t = repo.findOne(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
  if (!t) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
  var users = repo.query(MT.USERS, function (u) { return str_(u.tenant_id) === t.tenant_id; });
  var ledger = repo.query(MT.TOKEN_LEDGER, function (l) { return str_(l.tenant_id) === t.tenant_id; });
  ledger.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  return ok_({
    tenant: tenantRowSummary_(t),
    sheet_url: tenantSheetUrl_(t.tenant_sheet_id),
    users: users.map(publicUser_),     /* password hashes are never included */
    ledger: ledger.slice(0, 50),
    notes: str_(t.notes)
  });
}

/** ACTION admin_tenant_create — manual onboarding without the OTP flow. */
function api_adminTenantCreate_(payload, ctx) {
  requireFields_(payload, ['business_name', 'owner_name', 'email', 'mobile',
                           'password', 'state_code', 'business_type']);
  var email = normalizeEmail_(payload.email);
  var mobile = normalizeMobile_(payload.mobile);
  if (!isEmail_(email)) throw appError_(CODE.VALIDATION_ERROR, 'Invalid email.');
  if (!mobile) throw appError_(CODE.VALIDATION_ERROR, 'Invalid mobile number.');

  var result = withLock_(function () {
    var repo = Repo_Master();
    if (repo.exists(MT.USERS, 'email', email)) {
      throw appError_(CODE.VALIDATION_ERROR, 'That email is already registered.');
    }
    if (repo.exists(MT.USERS, 'mobile', mobile)) {
      throw appError_(CODE.VALIDATION_ERROR, 'That mobile number is already registered.');
    }
    return provisionTenant_({
      business_name: str_(payload.business_name),
      business_type: oneOf_(payload.business_type, BUSINESS_TYPES, 'business_type'),
      owner_name: str_(payload.owner_name), email: email, mobile: mobile,
      password: validatePassword_(payload.password),
      state_code: pad_(str_(payload.state_code), 2), gstin: str_(payload.gstin),
      address: str_(payload.address), city: str_(payload.city),
      pincode: str_(payload.pincode), terms_accepted_at: nowIso_(ctx.now),
      signup_source: 'ADMIN_CREATED'
    });
  });

  adminAudit_(ctx, { tenant_id: result.tenant.tenant_id, action: 'TENANT_CREATE',
                     entity: 'TENANT', entity_id: result.tenant.tenant_id,
                     new_value: result.tenant.business_name,
                     reason: str_(payload.reason) || 'Manual onboarding' });
  return ok_({ tenant: tenantRowSummary_(result.tenant) }, {},
             result.tenant.business_name + ' created with a ' + APP.TRIAL_DAYS + '-day trial.');
}

/** ACTION admin_tenant_status — SUSPEND / REACTIVATE. Reason mandatory. */
function api_adminTenantStatus_(payload, ctx) {
  requireFields_(payload, ['tenant_id', 'status']);
  var status = oneOf_(payload.status,
    [TENANT_STATUS.ACTIVE, TENANT_STATUS.SUSPENDED, TENANT_STATUS.EXPIRED], 'status');
  var reason = adminRequireReason_(payload);

  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
  var t = repo.getRow(MT.TENANTS, rowNum);

  var patch = { status: status, updated_at: nowIso_(ctx.now) };
  if (status === TENANT_STATUS.SUSPENDED) {
    patch.suspended_at = nowIso_(ctx.now);
    patch.suspend_reason = reason;
  } else {
    patch.suspended_at = '';
    patch.suspend_reason = '';
  }
  repo.updateRow(MT.TENANTS, rowNum, patch);
  invalidateTenantCache_(t.tenant_id, 'tenant');

  if (status === TENANT_STATUS.SUSPENDED) {
    var users = repo.query(MT.USERS, function (u) { return str_(u.tenant_id) === t.tenant_id; });
    for (var i = 0; i < users.length; i++) revokeUserSessions_(users[i].user_id);
  }

  adminAudit_(ctx, { tenant_id: t.tenant_id, action: 'TENANT_' + status, entity: 'TENANT',
                     entity_id: t.tenant_id, old_value: t.status, new_value: status,
                     reason: reason });
  return ok_({ tenant: tenantRowSummary_(loadTenant_(t.tenant_id)) }, {},
             t.business_name + ' is now ' + status + '.');
}

/** ACTION admin_tenant_extend — +7 / +30 / any number of days. */
function api_adminTenantExtend_(payload, ctx) {
  requireFields_(payload, ['tenant_id', 'days']);
  var days = num_(payload.days);
  if (days === 0) throw appError_(CODE.VALIDATION_ERROR, 'Days must not be zero.');
  var reason = adminRequireReason_(payload);

  return withLock_(function () {
    var repo = Repo_Master();
    var rowNum = repo.findRow(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
    if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
    var t = repo.getRow(MT.TENANTS, rowNum);
    var before = snapshotEntitlement_(t);

    var patch = { updated_at: nowIso_(ctx.now) };
    if (str_(t.status) === TENANT_STATUS.TRIAL && !str_(t.paid_until_at)) {
      /* Extend the trial itself so the UI still shows "trial". */
      var base = parseIso_(t.trial_end_at) || ctx.now;
      if (base < ctx.now) base = ctx.now;
      patch.trial_end_at = nowIso_(addDays_(base, days));
      patch.status = TENANT_STATUS.TRIAL;
    } else {
      var applied = applyEntitlement_(t, { days: days, force_unsuspend: false });
      patch = applied.patch;
    }
    if (str_(t.status) === TENANT_STATUS.EXPIRED) patch.status = TENANT_STATUS.TRIAL;
    repo.updateRow(MT.TENANTS, rowNum, patch);
    invalidateTenantCache_(t.tenant_id, 'tenant');

    var after = snapshotEntitlement_(repo.getRow(MT.TENANTS, rowNum));
    repo.append(MT.TOKEN_LEDGER, {
      ledger_id: newId_('LED', 6), at: nowIso_(ctx.now), token_code: '',
      token_type: 'MANUAL', value_num: days, tenant_id: t.tenant_id,
      user_id: 'SUPER_ADMIN', action: 'ADJUST',
      before_json: jsonString_(before), after_json: jsonString_(after),
      reference: '', notes: reason
    });
    adminAudit_(ctx, { tenant_id: t.tenant_id, action: 'TRIAL_EXTEND', entity: 'TENANT',
                       entity_id: t.tenant_id, old_value: jsonString_(before),
                       new_value: jsonString_(after), reason: reason });

    return ok_({ tenant: tenantRowSummary_(loadTenant_(t.tenant_id)) }, {},
               days + ' day' + (Math.abs(days) === 1 ? '' : 's') + ' applied.');
  });
}

/** ACTION admin_tenant_modules — per-tenant feature toggles. */
function api_adminTenantModules_(payload, ctx) {
  requireFields_(payload, ['tenant_id', 'modules']);
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
  var t = repo.getRow(MT.TENANTS, rowNum);

  var incoming = (typeof payload.modules === 'object') ? payload.modules
                                                       : jsonParse_(payload.modules, {});
  var current = jsonParse_(t.modules_json, {}) || {};
  var allowed = ['retail', 'dining', 'parking', 'whatsapp_api', 'claude_reports'];
  for (var i = 0; i < allowed.length; i++) {
    if (incoming[allowed[i]] !== undefined) current[allowed[i]] = bool_(incoming[allowed[i]]);
  }
  repo.updateRow(MT.TENANTS, rowNum, {
    modules_json: jsonString_(current), updated_at: nowIso_(ctx.now)
  });
  invalidateTenantCache_(t.tenant_id, 'tenant');
  adminAudit_(ctx, { tenant_id: t.tenant_id, action: 'MODULES_UPDATE', entity: 'TENANT',
                     entity_id: t.tenant_id, old_value: t.modules_json,
                     new_value: jsonString_(current),
                     reason: str_(payload.reason) || 'Module toggle' });
  return ok_({ modules: current }, {}, 'Module access updated.');
}

/** ACTION admin_tenant_credits — grant or deduct bill / WhatsApp credits. */
function api_adminTenantCredits_(payload, ctx) {
  requireFields_(payload, ['tenant_id']);
  var reason = adminRequireReason_(payload);
  return withLock_(function () {
    var repo = Repo_Master();
    var rowNum = repo.findRow(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
    if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
    var t = repo.getRow(MT.TENANTS, rowNum);
    var before = snapshotEntitlement_(t);

    var patch = { updated_at: nowIso_(ctx.now) };
    if (payload.bill_credits !== undefined && payload.bill_credits !== '') {
      patch.bill_credits = num_(payload.bill_credits, -1);
    }
    if (payload.wa_credits !== undefined && payload.wa_credits !== '') {
      patch.wa_credits = Math.max(0, num_(payload.wa_credits));
    }
    repo.updateRow(MT.TENANTS, rowNum, patch);
    invalidateTenantCache_(t.tenant_id, 'tenant');

    var after = snapshotEntitlement_(repo.getRow(MT.TENANTS, rowNum));
    repo.append(MT.TOKEN_LEDGER, {
      ledger_id: newId_('LED', 6), at: nowIso_(ctx.now), token_code: '',
      token_type: 'MANUAL', value_num: 0, tenant_id: t.tenant_id,
      user_id: 'SUPER_ADMIN', action: 'ADJUST', before_json: jsonString_(before),
      after_json: jsonString_(after), reference: '', notes: reason
    });
    adminAudit_(ctx, { tenant_id: t.tenant_id, action: 'CREDITS_ADJUST', entity: 'TENANT',
                       entity_id: t.tenant_id, old_value: jsonString_(before),
                       new_value: jsonString_(after), reason: reason });
    return ok_({ tenant: tenantRowSummary_(loadTenant_(t.tenant_id)) }, {}, 'Credits updated.');
  });
}

/** ACTION admin_user_reset — force a new password for any tenant user. */
function api_adminUserReset_(payload, ctx) {
  requireFields_(payload, ['user_id', 'new_password']);
  var reason = adminRequireReason_(payload);
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.USERS, 'user_id', str_(payload.user_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'User not found.');
  var user = repo.getRow(MT.USERS, rowNum);
  var cred = makeCredential_(validatePassword_(payload.new_password));
  repo.updateRow(MT.USERS, rowNum, {
    pass_hash: cred.hash, pass_salt: cred.salt, must_reset: true,
    failed_attempts: 0, locked_until: '', status: 'ACTIVE', updated_at: nowIso_(ctx.now)
  });
  var killed = revokeUserSessions_(user.user_id);
  adminAudit_(ctx, { tenant_id: user.tenant_id, action: 'ADMIN_PASSWORD_RESET',
                     entity: 'USER', entity_id: user.user_id,
                     new_value: killed + ' sessions revoked', reason: reason });
  return ok_({ sessions_revoked: killed }, {}, 'Password reset for ' + user.email + '.');
}

/** ACTION admin_tokens_generate — bulk dummy/licence tokens. */
function api_adminTokensGenerate_(payload, ctx) {
  requireFields_(payload, ['token_type', 'count']);
  var type = oneOf_(payload.token_type, ['DAYS', 'BILL_CREDITS', 'WA_CREDITS', 'PLAN'], 'token_type');
  var count = Math.min(200, Math.max(1, num_(payload.count, 1)));
  var value = num_(payload.value_num);
  var planCode = str_(payload.plan_code);

  if (type !== 'PLAN' && value <= 0) {
    throw appError_(CODE.VALIDATION_ERROR, 'value_num must be greater than zero.');
  }
  var repo = Repo_Master();
  if (type === 'PLAN') {
    if (!planCode) throw appError_(CODE.VALIDATION_ERROR, 'plan_code is required for PLAN tokens.');
    if (!repo.exists(MT.PLANS, 'plan_code', planCode)) {
      throw appError_(CODE.VALIDATION_ERROR, 'That plan does not exist.');
    }
  }

  var tag = (type === 'DAYS') ? (value + 'D')
          : (type === 'BILL_CREDITS') ? (value + 'C')
          : (type === 'WA_CREDITS') ? (value + 'W')
          : planCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().substring(0, 6);

  var batchId = 'BATCH-' + compactStamp_(ctx.now) + '-' + randomHex_(3).toUpperCase();
  var expiresAt = num_(payload.shelf_days) > 0
    ? nowIso_(addDays_(ctx.now, num_(payload.shelf_days))) : '';

  var rows = [], codes = [];
  for (var i = 0; i < count; i++) {
    var code = 'TOK-' + tag + '-' + randomHex_(3).toUpperCase();
    while (repo.exists(MT.TOKEN_CATALOG, 'token_code', code)) {
      code = 'TOK-' + tag + '-' + randomHex_(3).toUpperCase();
    }
    codes.push(code);
    rows.push({
      token_code: code, batch_id: batchId, token_type: type, value_num: value,
      plan_code: planCode, status: 'ACTIVE', created_at: nowIso_(ctx.now),
      created_by: ctx.session.email, expires_at: expiresAt,
      redeemed_by_tenant: '', redeemed_by_user: '', redeemed_at: '',
      revoked_at: '', revoked_by: '', notes: str_(payload.notes)
    });
  }
  repo.appendMany(MT.TOKEN_CATALOG, rows);

  var ledgerRows = rows.map(function (r) {
    return {
      ledger_id: newId_('LED', 6), at: nowIso_(ctx.now), token_code: r.token_code,
      token_type: type, value_num: value, tenant_id: '', user_id: 'SUPER_ADMIN',
      action: 'GENERATE', before_json: '', after_json: '', reference: batchId,
      notes: str_(payload.notes)
    };
  });
  repo.appendMany(MT.TOKEN_LEDGER, ledgerRows);

  adminAudit_(ctx, { action: 'TOKENS_GENERATE', entity: 'TOKEN', entity_id: batchId,
                     new_value: count + ' x ' + type + ' ' + value,
                     reason: str_(payload.reason) || 'Token batch' });
  return ok_({ batch_id: batchId, codes: codes, count: codes.length,
               token_type: type, value_num: value, expires_at: expiresAt },
             {}, count + ' token(s) generated.');
}

function api_adminTokensList_(payload, ctx) {
  var status = str_(payload.status).toUpperCase();
  var batch = str_(payload.batch_id);
  var repo = Repo_Master();
  var list = repo.query(MT.TOKEN_CATALOG, function (t) {
    if (status && str_(t.status) !== status) return false;
    if (batch && str_(t.batch_id) !== batch) return false;
    return true;
  });
  list.sort(function (a, b) { return str_(b.created_at) < str_(a.created_at) ? -1 : 1; });
  var limit = Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200));
  return ok_({ tokens: list.slice(0, limit), count: list.length });
}

/** ACTION admin_token_assign — hand a token straight to a business. */
function api_adminTokenAssign_(payload, ctx) {
  requireFields_(payload, ['token_code', 'tenant_id']);
  var reason = adminRequireReason_(payload);
  var code = str_(payload.token_code).toUpperCase();

  return withLock_(function () {
    var repo = Repo_Master();
    var tokRow = repo.findRow(MT.TOKEN_CATALOG, 'token_code', code);
    if (!tokRow) throw appError_(CODE.VALIDATION_ERROR, 'Token not found.');
    var tok = repo.getRow(MT.TOKEN_CATALOG, tokRow);
    if (str_(tok.status) !== 'ACTIVE') {
      throw appError_(CODE.CONFLICT, 'Only ACTIVE tokens can be assigned.');
    }
    var tRow = repo.findRow(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
    if (!tRow) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
    var tenant = repo.getRow(MT.TENANTS, tRow);
    var before = snapshotEntitlement_(tenant);

    var grant = { days: 0, bill_credits: 0, wa_credits: 0 };
    var type = str_(tok.token_type);
    if (type === 'DAYS') grant.days = num_(tok.value_num);
    else if (type === 'BILL_CREDITS') grant.bill_credits = num_(tok.value_num);
    else if (type === 'WA_CREDITS') grant.wa_credits = num_(tok.value_num);
    else if (type === 'PLAN') {
      var plan = repo.findOne(MT.PLANS, 'plan_code', str_(tok.plan_code));
      if (!plan) throw appError_(CODE.VALIDATION_ERROR, 'Plan on this token no longer exists.');
      grant.days = num_(plan.duration_days);
      grant.bill_credits = num_(plan.bill_credits, -1);
      grant.wa_credits = num_(plan.wa_credits);
      grant.plan_code = plan.plan_code;
      grant.modules = jsonParse_(plan.modules_json, null);
    }

    var applied = applyEntitlement_(tenant, grant);
    repo.updateRow(MT.TENANTS, tRow, applied.patch);
    repo.updateRow(MT.TOKEN_CATALOG, tokRow, {
      status: 'REDEEMED', redeemed_by_tenant: tenant.tenant_id,
      redeemed_by_user: 'SUPER_ADMIN', redeemed_at: nowIso_(ctx.now)
    });
    repo.append(MT.TOKEN_LEDGER, {
      ledger_id: newId_('LED', 6), at: nowIso_(ctx.now), token_code: code,
      token_type: type, value_num: num_(tok.value_num), tenant_id: tenant.tenant_id,
      user_id: 'SUPER_ADMIN', action: 'REDEEM', before_json: jsonString_(before),
      after_json: jsonString_(applied.after), reference: 'ADMIN_ASSIGN', notes: reason
    });
    invalidateTenantCache_(tenant.tenant_id, 'tenant');
    adminAudit_(ctx, { tenant_id: tenant.tenant_id, action: 'TOKEN_ASSIGN', entity: 'TOKEN',
                       entity_id: code, old_value: jsonString_(before),
                       new_value: jsonString_(applied.after), reason: reason });
    return ok_({ tenant: tenantRowSummary_(loadTenant_(tenant.tenant_id)) }, {},
               'Token ' + code + ' applied to ' + tenant.business_name + '.');
  });
}

function api_adminTokenRevoke_(payload, ctx) {
  requireFields_(payload, ['token_code']);
  var reason = adminRequireReason_(payload);
  var code = str_(payload.token_code).toUpperCase();
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.TOKEN_CATALOG, 'token_code', code);
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Token not found.');
  var tok = repo.getRow(MT.TOKEN_CATALOG, rowNum);
  if (str_(tok.status) === 'REDEEMED') {
    throw appError_(CODE.CONFLICT,
      'This token was already redeemed. Adjust the business credits instead.');
  }
  repo.updateRow(MT.TOKEN_CATALOG, rowNum, {
    status: 'REVOKED', revoked_at: nowIso_(ctx.now), revoked_by: ctx.session.email,
    notes: reason
  });
  repo.append(MT.TOKEN_LEDGER, {
    ledger_id: newId_('LED', 6), at: nowIso_(ctx.now), token_code: code,
    token_type: str_(tok.token_type), value_num: num_(tok.value_num), tenant_id: '',
    user_id: 'SUPER_ADMIN', action: 'REVOKE', before_json: jsonString_({ status: tok.status }),
    after_json: jsonString_({ status: 'REVOKED' }), reference: '', notes: reason
  });
  adminAudit_(ctx, { action: 'TOKEN_REVOKE', entity: 'TOKEN', entity_id: code,
                     old_value: tok.status, new_value: 'REVOKED', reason: reason });
  return ok_({ token_code: code }, {}, 'Token revoked.');
}

function api_adminLedgerList_(payload, ctx) {
  var repo = Repo_Master();
  var tenantId = str_(payload.tenant_id);
  var list = repo.query(MT.TOKEN_LEDGER, function (l) {
    return !tenantId || str_(l.tenant_id) === tenantId;
  });
  list.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  var limit = Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200));
  return ok_({ ledger: list.slice(0, limit), count: list.length });
}

function api_adminPlansList_(payload, ctx) {
  var plans = Repo_Master().readAll(MT.PLANS);
  plans.sort(function (a, b) { return num_(a.sort_order) - num_(b.sort_order); });
  return ok_({ plans: plans });
}

function api_adminPlanSave_(payload, ctx) {
  requireFields_(payload, ['plan_code', 'plan_name', 'price_inr', 'duration_days']);
  var repo = Repo_Master();
  var code = str_(payload.plan_code).toUpperCase().replace(/[^A-Z0-9_]/g, '');
  var row = {
    plan_code: code, plan_name: str_(payload.plan_name),
    price_inr: num_(payload.price_inr), duration_days: num_(payload.duration_days),
    bill_credits: num_(payload.bill_credits, -1), wa_credits: num_(payload.wa_credits),
    modules_json: jsonString_(payload.modules || { retail: true, dining: true,
      parking: true, whatsapp_api: true, claude_reports: true }),
    features_json: jsonString_(payload.features || []),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    sort_order: num_(payload.sort_order, 99), updated_at: nowIso_(ctx.now)
  };
  var existing = repo.findRow(MT.PLANS, 'plan_code', code);
  if (existing) repo.updateRow(MT.PLANS, existing, row);
  else repo.append(MT.PLANS, row);
  adminAudit_(ctx, { action: 'PLAN_SAVE', entity: 'PLAN', entity_id: code,
                     new_value: jsonString_(row), reason: str_(payload.reason) || 'Plan edit' });
  return ok_({ plan: row }, {}, 'Plan saved.');
}

function api_adminTicketsList_(payload, ctx) {
  var status = str_(payload.status).toUpperCase();
  var list = Repo_Master().query(MT.TICKETS, function (t) {
    return !status || str_(t.status) === status;
  });
  list.sort(function (a, b) { return str_(b.created_at) < str_(a.created_at) ? -1 : 1; });
  return ok_({ tickets: list, count: list.length });
}

function api_adminTicketReply_(payload, ctx) {
  requireFields_(payload, ['ticket_id', 'reply', 'status']);
  var status = oneOf_(payload.status, ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'], 'status');
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.TICKETS, 'ticket_id', str_(payload.ticket_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'Ticket not found.');
  var t = repo.getRow(MT.TICKETS, rowNum);
  repo.updateRow(MT.TICKETS, rowNum, {
    admin_reply: str_(payload.reply), replied_by: ctx.session.email,
    replied_at: nowIso_(ctx.now), status: status, updated_at: nowIso_(ctx.now)
  });
  try {
    sendMail_(t.raised_by_email, 'Re: [' + t.ticket_id + '] ' + t.subject,
      '<p>Hello,</p><p>' + str_(payload.reply).replace(/</g, '&lt;') + '</p>' +
      '<p style="color:#6b7280;font-size:12px">Ticket status: <b>' + status + '</b></p>');
  } catch (e) { /* reply is stored regardless */ }
  adminAudit_(ctx, { tenant_id: t.tenant_id, action: 'TICKET_REPLY', entity: 'TICKET',
                     entity_id: t.ticket_id, old_value: t.status, new_value: status,
                     reason: 'Support reply' });
  return ok_({ ticket_id: t.ticket_id, status: status }, {}, 'Reply sent.');
}

/* =============================================================================
 * PEOPLE WHO MADE A BILL IN THE DEMO
 * ========================================================================== */

var LEAD_STATUSES = ['NEW', 'CALLED', 'SOLD', 'NOT_INTERESTED'];

/** Adds to a comma list without saying anything twice. */
function mergeWords_(before, more, max) {
  var out = str_(before).split(', ').filter(Boolean);
  (Array.isArray(more) ? more : []).slice(0, 12).forEach(function (w) {
    var word = str_(w).replace(/[^\w &-]/g, '').trim().substring(0, 40);
    if (word && out.indexOf(word) === -1) out.push(word);
  });
  return out.join(', ').substring(0, max || 300);
}

/**
 * The bill somebody made in the demo, written out for WhatsApp.
 *
 * It is written here and not taken from the page, because it goes out
 * under the shop's own name to a number a stranger typed. Names keep
 * letters, digits and plain punctuation, so nobody can slip a link into
 * a message that ThermoX appears to be sending.
 */
function demoBillText_(bill) {
  if (!bill || !Array.isArray(bill.items) || !bill.items.length) return null;
  var plain = function (v, max) {
    return str_(v).replace(/[^\p{L}\p{M}\p{N} &()+,'%\/-]/gu, ' ').replace(/\/{2,}/g, '/').replace(/\s+/g, ' ').trim().substring(0, max);
  };
  var amount = function (v) { return formatInr_(Math.max(0, Math.min(9999999, num_(v)))); };
  var items = bill.items.slice(0, 25).map(function (i) {
    return { name: plain(i && i.name, 40) || 'Item', qty: Math.max(0, Math.min(9999, num_(i && i.qty))), amount: amount(i && i.amount) };
  });
  var no = plain(bill.no, 24), mode = plain(bill.mode, 20), total = amount(bill.total);
  return {
    no: no, total: total,
    line: items.map(function (i) { return i.qty + ' x ' + i.name; }).join(', ').substring(0, 300),
    text: '*Your bill from the ' + APP.NAME + ' demo*\n' + (no ? 'Bill ' + no + '\n' : '') + '\n'
      + items.map(function (i) { return i.qty + ' x ' + i.name + ': ' + i.amount; }).join('\n')
      + '\n\n*Total: ' + total + '*' + (mode ? ' (' + mode + ')' : '')
      + '\n\nYou made this bill on our website demo. Want ' + APP.NAME + ' in your shop? Reply here, or see https://www.thermoxsolutions.in/tx360\nThermoX Solutions'
  };
}

/**
 * ACTION demo_lead (public)
 *
 * Somebody printed a bill in the demo on the website and gave their
 * number for a copy of it. One row per number: coming back, or making
 * another bill, adds to the row they already have. The answer is the
 * same whether the number was known or not, so nobody can use this to
 * find out who has been here.
 *
 * With the WhatsApp Cloud API set up, the reply also carries what the
 * Worker has to send. It takes that off before anything leaves.
 */
function api_demoLead_(payload, ctx) {
  var mobile = normalizeMobile_(payload.mobile);
  if (!mobile || /^\+91(\d)\1{9}$/.test(mobile)) {
    throw appError_(CODE.VALIDATION_ERROR, 'Enter your 10 digit mobile number.');
  }
  var repo = Repo_Master();
  var now = nowIso_(ctx.now);
  var today = now.substring(0, 10);
  var visit = payload.visit === true;
  var rowNum = repo.findRow(MT.LEADS, 'mobile', mobile);

  if (!rowNum) {
    var callerKey = cacheKey_('lead', now.substring(0, 13), sha256b64_(str_(ctx.client) || 'anon').substring(0, 16));
    var byCaller = num_(cacheGet_(callerKey));
    var todays = repo.query(MT.LEADS, function (l) { return str_(l.first_at).substring(0, 10) === today; });
    if (byCaller >= APP.LEADS_PER_CALLER_HOUR || todays.length >= APP.LEADS_PER_DAY) {
      throw appError_(CODE.RATE_LIMITED, 'Too many requests. Please try again later.');
    }
    cachePut_(callerKey, byCaller + 1, 3600);
    repo.append(MT.LEADS, {
      lead_id: newId_('LEAD'), mobile: mobile, status: 'NEW', visits: 0, looked_at: '', screens: '',
      bills_made: 0, asked: false, bill_text: '', wa_status: '', wa_at: '', note: '',
      first_at: now, last_at: now, emailed_at: '', updated_at: now, updated_by: ''
    });
    rowNum = repo.findRow(MT.LEADS, 'mobile', mobile);
    visit = true;
  }

  var lead = repo.getRow(MT.LEADS, rowNum);
  var asksNow = payload.asked === true && !bool_(lead.asked);
  var bill = demoBillText_(payload.bill);
  var change = {
    visits: num_(lead.visits) + (visit ? 1 : 0),
    looked_at: mergeWords_(lead.looked_at, payload.looked_at),
    screens: mergeWords_(lead.screens, payload.screens, 40),
    bills_made: Math.min(999, num_(lead.bills_made) + (bill ? 1 : 0)),
    asked: bool_(lead.asked) || payload.asked === true,
    last_at: now
  };
  /* The copy that was promised is of the first bill. Later ones are
     counted, not sent: a person playing with the demo for ten minutes
     must not get ten messages. */
  var firstBill = !!bill && !str_(lead.bill_text);
  if (firstBill) change.bill_text = bill.text;

  /* A mail for a new visit, but not a second one the same day, and never
     so many that a sign-up code cannot go out. */
  var to = str_(prop_('SUPER_ADMIN_EMAIL'));
  var fresh = visit && str_(lead.emailed_at).substring(0, 10) !== today;
  if (to && (fresh || asksNow || firstBill)) {
    var sent = repo.query(MT.LEADS, function (l) { return str_(l.emailed_at).substring(0, 10) === today; }).length;
    if (sent < APP.LEAD_MAILS_PER_DAY) {
      try {
        sendMail_(to, leadMailSubject_(mobile, change, bill, asksNow),
                  leadMailHtml_(mobile, change, firstBill ? bill : null, asksNow, now));
        change.emailed_at = now;
      } catch (e) {
        console.error('demo lead mail failed: ' + e.message);
      }
    }
  }

  var answer = { saved: true };
  if (firstBill && prop_('WHATSAPP_CLOUD_TOKEN') && prop_('WHATSAPP_PHONE_ID')) {
    change.wa_status = 'SENDING';
    answer.wa_send = { lead_id: lead.lead_id, to: mobileDigits_(mobile), values: [bill.no || '-', bill.line, bill.total] };
  }
  repo.updateRow(MT.LEADS, rowNum, change);
  return ok_(answer);
}

/** ACTION demo_lead_sent - the Worker saying how sending the copy went. */
function api_demoLeadSent_(payload, ctx) {
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.LEADS, 'lead_id', str_(payload.lead_id));
  if (!rowNum) return ok_({ saved: false });
  repo.updateRow(MT.LEADS, rowNum, {
    wa_status: payload.ok === true ? 'SENT' : ('FAILED ' + str_(payload.why)).substring(0, 200),
    wa_at: nowIso_(ctx.now)
  });
  return ok_({ saved: true });
}

function leadMailSubject_(mobile, lead, bill, asksNow) {
  var ten = mobileDigits_(mobile).slice(-10);
  if (asksNow) return ten + ' wants ' + APP.NAME + ' for their shop';
  if (bill) return ten + ' made a bill in the ' + APP.NAME + ' demo';
  return ten + ' opened the ' + APP.NAME + ' demo again';
}

function leadMailHtml_(mobile, lead, bill, asksNow, now) {
  var digits = mobileDigits_(mobile);
  var automatic = !!(prop_('WHATSAPP_CLOUD_TOKEN') && prop_('WHATSAPP_PHONE_ID'));
  var text = bill ? bill.text : 'Hello, this is ThermoX Solutions. You tried the ' + APP.NAME
    + ' billing demo on our website. Can I help you with it?';
  var safe = function (v) { return str_(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  var button = 'display:inline-block;padding:12px 20px;border-radius:6px;color:#fff;text-decoration:none;font-weight:700;margin:0 8px 8px 0';
  var line = asksNow ? 'They pressed the WhatsApp button in the demo.'
    : bill ? 'They made a bill in the demo on your website and gave this number for a copy of it.'
    : 'They have opened the demo ' + lead.visits + ' times.';
  var next = !bill ? '' : automatic ? 'The copy is being sent from your WhatsApp by itself.'
    : 'They are waiting for the copy. Press the green button: WhatsApp opens with the bill already written, and you only press send.';
  return '<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:8px">'
    + '<p style="margin:0;font-size:28px;font-weight:700;color:#111">' + digits.slice(-10) + '</p>'
    + '<p style="margin:6px 0 0;font-size:15px;color:#374151">' + line + '</p>'
    + (next ? '<p style="margin:6px 0 0;font-size:15px;color:#374151">' + next + '</p>' : '')
    + '<p style="margin:18px 0 10px"><a href="https://wa.me/' + digits + '?text=' + encodeURIComponent(text) + '" style="' + button + ';background:#1fa855">'
    + (bill && !automatic ? 'Send the bill on WhatsApp' : 'WhatsApp') + '</a>'
    + '<a href="tel:+' + digits + '" style="' + button + ';background:#e33a07">Call</a></p>'
    + (bill ? '<pre style="margin:0 0 14px;padding:12px 14px;border-radius:6px;background:#f3f4f6;color:#111;font:14px/1.5 Segoe UI,Roboto,Arial,sans-serif;white-space:pre-wrap">'
      + safe(bill.text) + '</pre>' : '')
    + (lead.looked_at ? '<p style="margin:0 0 6px;font-size:14px;color:#374151">Looked at: ' + safe(lead.looked_at) + '</p>' : '')
    + '<p style="margin:0;font-size:13px;color:#6b7280">' + now.substring(0, 16).replace('T', ' ')
    + '. All of them are in Super Admin, Demo leads.</p></div>';
}

function api_adminLeadsList_(payload, ctx) {
  var status = str_(payload.status).toUpperCase();
  var all = Repo_Master().readAll(MT.LEADS);
  var counts = { ALL: all.length };
  LEAD_STATUSES.forEach(function (s) { counts[s] = 0; });
  all.forEach(function (l) { counts[str_(l.status)] = num_(counts[str_(l.status)]) + 1; });
  var leads = all.filter(function (l) { return !status || str_(l.status) === status; });
  leads.sort(function (a, b) { return str_(b.last_at) < str_(a.last_at) ? -1 : 1; });
  return ok_({
    leads: leads.slice(0, 500).map(function (l) {
      return { lead_id: l.lead_id, mobile: l.mobile, status: l.status, visits: num_(l.visits),
               looked_at: l.looked_at, screens: l.screens, bills_made: num_(l.bills_made),
               asked: bool_(l.asked), bill_text: l.bill_text, wa_status: l.wa_status,
               note: l.note, first_at: l.first_at, last_at: l.last_at, updated_at: l.updated_at };
    }),
    counts: counts
  });
}

function api_adminLeadUpdate_(payload, ctx) {
  requireFields_(payload, ['lead_id', 'status']);
  var status = oneOf_(payload.status, LEAD_STATUSES, 'status');
  var repo = Repo_Master();
  var rowNum = repo.findRow(MT.LEADS, 'lead_id', str_(payload.lead_id));
  if (!rowNum) throw appError_(CODE.VALIDATION_ERROR, 'That number is not in the list any more.');
  repo.updateRow(MT.LEADS, rowNum, {
    status: status, note: str_(payload.note).substring(0, 500),
    updated_at: nowIso_(ctx.now), updated_by: str_(ctx.session.email)
  });
  return ok_({ lead_id: str_(payload.lead_id), status: status }, {}, 'Saved.');
}

function api_adminAuditLogs_(payload, ctx) {
  var repo = Repo_Master();
  var tenantId = str_(payload.tenant_id);
  var action = str_(payload.action).toUpperCase();
  var list = repo.query(MT.AUDIT, function (l) {
    if (tenantId && str_(l.tenant_id) !== tenantId) return false;
    if (action && str_(l.action).toUpperCase().indexOf(action) === -1) return false;
    return true;
  });
  list.sort(function (a, b) { return str_(b.at) < str_(a.at) ? -1 : 1; });
  var limit = Math.min(APP.MAX_PAGE_SIZE, num_(payload.limit, 200));
  return ok_({ logs: list.slice(0, limit), count: list.length });
}

/**
 * ACTION admin_support_view
 * Issues a short-lived, READ-ONLY session scoped to one tenant. A reason is
 * mandatory and is written to the master audit log and to the tenant's own
 * audit log, so the business can see exactly when support looked at their data.
 * Passwords and hashes are never exposed by any route this session can call.
 */
function api_adminSupportView_(payload, ctx) {
  requireFields_(payload, ['tenant_id']);
  var reason = adminRequireReason_(payload);
  var repo = Repo_Master();
  var tenant = repo.findOne(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
  if (!tenant) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');

  var supportUser = {
    user_id: 'SUPER_ADMIN', tenant_id: tenant.tenant_id, role: ROLE.SUPER_ADMIN,
    email: ctx.session.email, full_name: 'Platform Support (read-only)'
  };
  var issued = createSession_(supportUser, {
    hours: APP.SUPPORT_SESSION_MINUTES / 60,
    scope: 'SUPPORT_READONLY',
    client_hint: ctx.hint
  });

  adminAudit_(ctx, { tenant_id: tenant.tenant_id, action: 'SUPPORT_VIEW', entity: 'TENANT',
                     entity_id: tenant.tenant_id, new_value: 'Read-only session opened',
                     reason: reason });
  try {
    var repoT = Repo_Tenant(tenant.tenant_sheet_id);
    repoT.append(TT.AUDIT, {
      log_id: newId_('LOG', 6), at: nowIso_(ctx.now), user_id: 'SUPER_ADMIN',
      user_name: 'Platform Support', role: ROLE.SUPER_ADMIN, module: 'AUTH',
      action: 'SUPPORT_VIEW', entity: 'TENANT', entity_id: tenant.tenant_id,
      old_value: '', new_value: 'Read-only support session', reason: reason,
      client_hint: ctx.hint
    });
  } catch (e) { /* tenant audit is best-effort */ }

  return ok_({
    session_token: issued.token,
    scope: 'SUPPORT_READONLY',
    expires_at: issued.session.expires_at,
    tenant: publicTenant_(tenant),
    access: evaluateTenantAccess_(tenant)
  }, {}, 'Read-only support session opened for ' + APP.SUPPORT_SESSION_MINUTES + ' minutes.');
}

/* =============================================================================
 * A SHOP'S OWN DATA, FOR SUPPORT
 *
 * A shopkeeper rings to say a report is wrong, and the answer is in rows.
 * Looking used to mean opening the shop's database and writing SQL. These
 * two read the same rows for the console: read-only, with a reason, written
 * in the platform's audit log and in the shop's own.
 * ========================================================================== */

/** What can be looked at: the tab, the column its days are counted on, and
    the columns that matter first. Photos are left out; they are pictures. */
function ADMIN_SHOP_TABLES_() {
  return {
    bills: { label: 'Bills', tab: TT.BILLS, date: 'bill_date' },
    bill_items: { label: 'Bill items', tab: TT.BILL_ITEMS },
    returns: { label: 'Returns', tab: TT.RETURNS, date: 'return_date' },
    products: { label: 'Products and stock', tab: TT.PRODUCTS },
    stock: { label: 'Stock movements', tab: TT.STOCK, date: 'at' },
    customers: { label: 'Customers and khata', tab: TT.CUSTOMERS },
    suppliers: { label: 'Suppliers', tab: TT.SUPPLIERS },
    payments: { label: 'Khata payments', tab: TT.PAYMENTS, date: 'at' },
    kot: { label: 'Kitchen orders', tab: TT.KOT, date: 'placed_at' },
    menu: { label: 'Menu', tab: TT.MENU },
    tables: { label: 'Dining tables', tab: TT.TABLES },
    parking: { label: 'Parking tickets', tab: TT.PARK_TICKETS, date: 'entry_at' },
    passes: { label: 'Parking passes', tab: TT.PARK_PASSES },
    bus_tickets: { label: 'Bus tickets', tab: TT.BUS_TICKETS, date: 'service_date' },
    shifts: { label: 'Shifts and expenses', tab: TT.SHIFT, date: 'shift_date' },
    whatsapp: { label: 'WhatsApp log', tab: TT.WA_LOGS, date: 'at' },
    audit: { label: 'Who did what', tab: TT.AUDIT, date: 'at' },
    settings: { label: 'Settings', tab: TT.SETTINGS },
    staff: { label: 'Staff and sign-in', tab: MT.USERS, master: true },
    checkouts: { label: 'Plan payments', tab: MT.CHECKOUTS, master: true },
    tickets: { label: 'Support tickets', tab: MT.TICKETS, master: true }
  };
}

/** Never leaves the shop, whoever is asking. */
function adminHidden_(column) {
  return /(hash|salt|password|secret|otp|idempotency|result_json|payload_json)/i.test(column);
}

function adminShopRow_(columns, row) {
  var out = {};
  for (var i = 0; i < columns.length; i++) {
    var v = row[columns[i]];
    out[columns[i]] = v === null || v === undefined ? '' : v;
  }
  if (out.setting_key !== undefined
      && /(password|secret|api_key|access_token|auth_token|_pin$)/i.test(str_(out.setting_key))) {
    out.setting_value = 'hidden';
  }
  return out;
}

function adminShop_(payload) {
  requireFields_(payload, ['tenant_id']);
  var tenant = Repo_Master().findOne(MT.TENANTS, 'tenant_id', str_(payload.tenant_id));
  if (!tenant) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
  return tenant;
}

/** Said once for each thing opened, not for every page of it turned over. */
function adminLooked_(ctx, tenant, repo, what, reason) {
  var since = nowIso_(new Date(ctx.now.getTime() - 30 * 60000));
  var lately = repo.lastRows(TT.AUDIT, 60).some(function (r) {
    return str_(r.action) === 'SUPPORT_DATA_VIEW' && str_(r.entity_id) === what
      && str_(r.reason) === reason && str_(r.at) >= since;
  });
  if (lately) return;
  adminAudit_(ctx, { tenant_id: tenant.tenant_id, action: 'SUPPORT_DATA_VIEW', entity: 'TENANT',
                     entity_id: what, new_value: 'Read only', reason: reason });
  repo.append(TT.AUDIT, {
    log_id: newId_('LOG', 6), at: nowIso_(ctx.now), user_id: 'SUPER_ADMIN',
    user_name: 'Platform Support', role: ROLE.SUPER_ADMIN, module: 'AUTH',
    action: 'SUPPORT_DATA_VIEW', entity: 'TENANT', entity_id: what,
    old_value: '', new_value: 'Read only', reason: reason, client_hint: ctx.hint
  });
}

function adminRange_(payload, ctx) {
  var today = todayStr_(ctx.now);
  var to = str_(payload.to).substring(0, 10) || today;
  var from = str_(payload.from).substring(0, 10) || todayStr_(addDays_(ctx.now, -30));
  if (from > to) throw appError_(CODE.VALIDATION_ERROR, 'The first date is after the last one.');
  return { from: from, to: to };
}

/** ACTION admin_shop_open - one shop at a glance, and what does not add up. */
function api_adminShopOpen_(payload, ctx) {
  var reason = adminRequireReason_(payload);
  var tenant = adminShop_(payload);
  var repo = Repo_Tenant(tenant.tenant_sheet_id);
  var range = adminRange_(payload, ctx);
  adminLooked_(ctx, tenant, repo, 'OVERVIEW', reason);

  var tables = ADMIN_SHOP_TABLES_();
  var shelf = [];
  for (var key in tables) {
    if (!Object.prototype.hasOwnProperty.call(tables, key)) continue;
    var def = tables[key];
    shelf.push({ key: key, label: def.label, dated: !!def.date,
                 count: def.master
                   ? Repo_Master().findAll(def.tab, 'tenant_id', tenant.tenant_id).length
                   : repo.count(def.tab) });
  }

  var bills = repo.between(TT.BILLS, 'bill_date', range.from, range.to);
  var sale = { completed: 0, void_count: 0, held: 0, gross: 0, discount: 0, tax: 0, net: 0,
               cash: 0, upi: 0, card: 0, credit: 0, returns: 0, after_returns: 0 };
  var numbers = {};
  var unpaid = [], twice = [], ids = [];
  bills.forEach(function (b) {
    var status = str_(b.bill_status);
    if (status === 'VOID') { sale.void_count++; return; }
    if (status === 'HELD') { sale.held++; return; }
    if (status !== 'COMPLETED') return;
    var paid = round2_(num_(b.paid_cash) + num_(b.paid_upi) + num_(b.paid_card) + num_(b.paid_credit));
    sale.completed++;
    sale.gross = round2_(sale.gross + num_(b.gross_amount));
    sale.discount = round2_(sale.discount + num_(b.item_discount_total) + num_(b.bill_discount_amount));
    sale.tax = round2_(sale.tax + num_(b.cgst_amount) + num_(b.sgst_amount) + num_(b.igst_amount) + num_(b.cess_amount));
    sale.net = round2_(sale.net + num_(b.net_amount));
    sale.cash = round2_(sale.cash + num_(b.paid_cash));
    sale.upi = round2_(sale.upi + num_(b.paid_upi));
    sale.card = round2_(sale.card + num_(b.paid_card));
    sale.credit = round2_(sale.credit + num_(b.paid_credit));
    if (Math.abs(paid - num_(b.net_amount)) > 0.05) {
      unpaid.push(str_(b.invoice_no) + ': bill ' + num_(b.net_amount) + ', paid ' + paid);
    }
    var no = str_(b.invoice_no);
    if (no && numbers[no]) twice.push(no);
    numbers[no] = true;
    ids.push(str_(b.bill_id));
  });
  repo.between(TT.RETURNS, 'return_date', range.from, range.to).forEach(function (r) {
    sale.returns = round2_(sale.returns + num_(r.net_amount));
  });
  sale.after_returns = round2_(sale.net - sale.returns);

  var hasLines = {};
  var looked = ids.slice(-500);
  if (looked.length) {
    repo.whereIn(TT.BILL_ITEMS, 'bill_id', looked).forEach(function (l) { hasLines[str_(l.bill_id)] = true; });
  }
  var empty = bills.filter(function (b) {
    return looked.indexOf(str_(b.bill_id)) !== -1 && !hasLines[str_(b.bill_id)]
      && str_(b.source) !== 'PARKING';
  }).map(function (b) { return str_(b.invoice_no); });

  /* The newest movement of each product says what its stock should be. */
  var last = {};
  repo.lastRows(TT.STOCK, 2000).forEach(function (r) {
    var id = str_(r.product_id);
    if (!last[id] || str_(r.at) >= str_(last[id].at)) last[id] = r;
  });
  var off = [], below = [];
  repo.readAll(TT.PRODUCTS).forEach(function (p) {
    var have = num_(p.current_stock);
    var row = last[str_(p.product_id)];
    if (row && Math.abs(num_(row.balance_after) - have) > 0.001) {
      off.push(str_(p.name) + ': stock ' + have + ', movements say ' + num_(row.balance_after));
    }
    if (have < 0) below.push(str_(p.name) + ': ' + have);
  });

  var check = function (key, label, found) {
    return { key: key, label: label, count: found.length, examples: found.slice(0, 8) };
  };
  return ok_({
    tenant: tenantRowSummary_(tenant),
    range: range, sale: sale, tables: shelf,
    checks: [
      check('PAID', 'Bills where the payment is not the bill amount', unpaid),
      check('TWICE', 'Bill numbers used twice', twice),
      check('EMPTY', 'Bills with no items in them', empty),
      check('STOCK', 'Products whose stock does not match their movements', off),
      check('BELOW', 'Products with stock below zero', below)
    ]
  });
}

/** ACTION admin_shop_data - the rows of one table, newest first. */
function api_adminShopData_(payload, ctx) {
  var reason = adminRequireReason_(payload);
  var tables = ADMIN_SHOP_TABLES_();
  var key = str_(payload.table);
  if (!Object.prototype.hasOwnProperty.call(tables, key)) {
    throw appError_(CODE.VALIDATION_ERROR, 'That is not something this screen can show.');
  }
  var def = tables[key];
  var tenant = adminShop_(payload);
  var repo = Repo_Tenant(tenant.tenant_sheet_id);
  adminLooked_(ctx, tenant, repo, key.toUpperCase(), reason);

  var schema = def.master ? MASTER_SCHEMA[def.tab] : TENANT_SCHEMA[def.tab];
  var columns = schema.filter(function (c) { return !adminHidden_(c); });
  var range = null, rows;
  if (key === 'bill_items' && str_(payload.bill_id)) {
    rows = repo.findAll(def.tab, 'bill_id', str_(payload.bill_id));
  } else if (def.master) {
    rows = Repo_Master().findAll(def.tab, 'tenant_id', tenant.tenant_id);
  } else if (def.date) {
    range = adminRange_(payload, ctx);
    /* A moment on the last day sorts after the bare date. */
    rows = repo.between(def.tab, def.date, range.from, range.to + '~');
  } else if (key === 'bill_items') {
    rows = repo.lastRows(def.tab, 2000);
  } else {
    rows = repo.readAll(def.tab);
  }

  var q = str_(payload.search).toLowerCase();
  if (q) {
    rows = rows.filter(function (r) {
      for (var i = 0; i < columns.length; i++) {
        if (str_(r[columns[i]]).toLowerCase().indexOf(q) !== -1) return true;
      }
      return false;
    });
  }
  if (!str_(payload.bill_id)) {
    rows = rows.slice().sort(function (a, b) { return num_(b._row) - num_(a._row); });
  }
  var skip = Math.max(0, Math.floor(num_(payload.skip)));
  var take = Math.min(200, Math.max(1, Math.floor(num_(payload.limit, 50))));
  return ok_({
    table: key, label: def.label, columns: columns, range: range, count: rows.length,
    skip: skip, rows: rows.slice(skip, skip + take).map(function (r) { return adminShopRow_(columns, r); }),
    more: rows.length > skip + take
  });
}

/** ACTION admin_backup — one tenant or every tenant, straight to Drive. */
function api_adminBackup_(payload, ctx) {
  var tenantId = str_(payload.tenant_id);
  var repo = Repo_Master();
  var targets = tenantId
    ? [repo.findOne(MT.TENANTS, 'tenant_id', tenantId)]
    : repo.readAll(MT.TENANTS);
  if (!targets[0]) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');

  /* With no Drive behind it a backup is not filed anywhere - it is
     handed back to whoever asked, to keep. That works for one business
     and not for all of them at once: the answer would carry every
     shop's entire data in a single response. So the all-at-once run is
     refused plainly rather than quietly doing nothing and reporting
     success, which is what it would otherwise have done. */
  if (!hasDriveStorage_() && !tenantId) {
    throw appError_(CODE.VALIDATION_ERROR,
      'There is no Drive to file backups in here. Back one business up at a time ' +
      'and the copy is handed to you to save, or let each shop export its own data.');
  }

  var results = [];
  for (var i = 0; i < targets.length; i++) {
    try {
      results.push(backupTenantSnapshot_(targets[i]));
    } catch (e) {
      results.push({ tenant_id: targets[i].tenant_id, ok: false, error: e.message });
    }
  }
  adminAudit_(ctx, { tenant_id: tenantId, action: 'BACKUP_RUN', entity: 'PLATFORM',
                     entity_id: tenantId || 'ALL', new_value: results.length + ' tenant(s)',
                     reason: str_(payload.reason) || 'Manual backup' });
  return ok_({ results: results, count: results.length }, {}, 'Backup complete.');
}

/* =============================================================================
 * 12. SCHEDULED MAINTENANCE (installed by setupMasterPlatform)
 * ========================================================================== */

/* When an owner is written to about a plan that is ending: this many days
   before the last day, and this many after it. */
var REMIND_BEFORE = [7, 3, 1, 0];
var REMIND_AFTER = [1, 7, 15];
/* Past this, a shop that has not renewed is left alone. */
var REMIND_UNTIL = 21;

/** Which reminder a plan has reached, or '' when there is nothing to say. */
function renewalMark_(access, now) {
  if (access.reason === 'SUSPENDED' || access.reason === 'CREDITS_EXHAUSTED') return '';
  var ends = parseIso_(access.valid_until);
  if (!ends) return '';
  var left = daysBetween_(now, ends);
  var i;
  if (left >= 0) {
    for (i = REMIND_BEFORE.length - 1; i >= 0; i--) {
      /* A trial is a week long: seven days before its end is the day it began. */
      if (access.is_trial && REMIND_BEFORE[i] >= APP.TRIAL_DAYS) continue;
      if (left <= REMIND_BEFORE[i]) return 'BEFORE_' + REMIND_BEFORE[i];
    }
    return '';
  }
  var gone = -left;
  if (gone > REMIND_UNTIL) return '';
  for (i = REMIND_AFTER.length - 1; i >= 0; i--) {
    if (gone >= REMIND_AFTER[i]) return 'AFTER_' + REMIND_AFTER[i];
  }
  return '';
}

/** Is this a shop somebody should be ringing up about its renewal? */
function renewalDue_(access, now) {
  return renewalMark_(access, now) !== '';
}

/**
 * Writes to the owner once for each stage, and notes it in the audit log.
 *
 * The note is what stops a second letter: it names the date the plan ends
 * and the stage, so a renewal starts the count again by itself, and a
 * night the job did not run is caught up the next night.
 */
function remindRenewal_(repo, t, access, now) {
  var mark = renewalMark_(access, now);
  if (!mark) return false;
  var email = str_(t.owner_email);
  if (!email || email.indexOf('@') < 1 || /\.test$/i.test(email)) return false;

  var note = access.valid_until + ' ' + mark;
  var sent = repo.query(MT.AUDIT, function (row) {
    return str_(row.action) === 'RENEWAL_REMINDER' &&
           str_(row.tenant_id) === str_(t.tenant_id) && str_(row.entity_id) === note;
  }, 1);
  if (sent.length || !canSendMail_()) return false;

  var letter = renewalLetter_(t, access, now);
  sendMail_(email, letter.subject, letter.html);
  masterAudit_({
    actor_user_id: 'SYSTEM', actor_role: 'SYSTEM', tenant_id: t.tenant_id,
    action: 'RENEWAL_REMINDER', entity: 'TENANT', entity_id: note,
    reason: letter.subject
  });
  return true;
}

function mailSafe_(value) {
  return str_(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** What the letter says: when it ends, what stops, what does not, what to press. */
function renewalLetter_(t, access, now) {
  var ends = parseIso_(access.valid_until);
  var left = daysBetween_(now, ends);
  var day = Utilities.formatDate(ends, APP.TZ, 'dd MMM yyyy');
  var plan = (access.is_trial || access.reason === 'TRIAL_EXPIRED') ? 'free trial' : 'plan';
  var planHi = plan === 'free trial' ? 'free trial' : 'plan';
  var over = !access.can_write;
  var when = left <= 0 ? 'today' : (left === 1 ? 'tomorrow' : 'in ' + left + ' days');
  var whenHi = left <= 0 ? 'aaj' : (left === 1 ? 'kal' : left + ' din mein');
  var subject = over
    ? 'Your ' + APP.NAME + ' ' + plan + ' has ended - your data is safe'
    : 'Your ' + APP.NAME + ' ' + plan + ' ends ' + when;

  var first = over
    ? 'The ' + plan + ' for <b>' + mailSafe_(t.business_name) + '</b> ended on <b>' + day +
      '</b>. New bills are paused until you renew.'
    : 'The ' + plan + ' for <b>' + mailSafe_(t.business_name) + '</b> ends ' + when +
      ', on <b>' + day + '</b>. Renew before then and billing does not stop.';
  var firstHi = over
    ? 'Aapka ' + planHi + ' ' + day + ' ko khatam ho gaya hai. Renew karte hi naye bill phir se banne lagenge.'
    : 'Aapka ' + planHi + ' ' + whenHi + ' (' + day + ') khatam ho raha hai. Pehle renew karne par billing rukegi nahi.';
  var keep = 'All your bills, items, customers and reports stay as they are. Nothing is deleted.' +
    (over ? '' : ' Days you have left are added on top when you renew early.');

  var html = '<div style="font-family:Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;' +
    'border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">' +
    '<div style="background:#14764f;color:#ffffff;padding:18px 24px;font-size:18px;font-weight:700">' +
    APP.NAME + '</div><div style="padding:24px;font-size:15px;line-height:1.55;color:#1f2937">' +
    '<p style="margin:0 0 12px">Hello ' + (mailSafe_(t.owner_name) || 'there') + ',</p>' +
    '<p style="margin:0 0 12px">' + first + '</p>' +
    '<p style="margin:0 0 12px">' + firstHi + '</p>' +
    '<p style="margin:0 0 20px">' + keep + '</p>' +
    '<p style="margin:0 0 20px"><a href="' + APP.APP_URL + '#/settings?section=plan" ' +
    'style="background:#14764f;color:#ffffff;text-decoration:none;padding:12px 22px;' +
    'border-radius:8px;font-weight:600;display:inline-block">Renew now</a></p>' +
    '<p style="margin:0;font-size:13px;color:#4b5563">In the app: Settings, then Plan &amp; modules, then Pay now. ' +
    'Shop ID: ' + mailSafe_(t.tenant_id) + '</p></div></div>';
  return { subject: subject, html: html };
}

/**
 * Nightly at ~01:15 IST (09:30 IST on Cloudflare):
 *   - expire trials/subscriptions whose server-clock window has closed
 *   - email the owner before and after the plan ends (see REMIND_BEFORE)
 *   - mark lapsed parking passes EXPIRED and queue reminder messages
 *   - retry failed WhatsApp Cloud API messages
 *   - write a JSON backup of every tenant database to Drive
 */
function dailyMaintenance() {
  var started = new Date();
  var repo = Repo_Master();
  var tenants = repo.readAll(MT.TENANTS);
  var summary = { expired: 0, warned: 0, passes_expired: 0, wa_retried: 0,
                  backups: 0, follow_up: [], errors: [] };

  for (var i = 0; i < tenants.length; i++) {
    var t = tenants[i];
    try {
      var access = evaluateTenantAccess_(t);

      if ((access.reason === 'TRIAL_EXPIRED' || access.reason === 'SUBSCRIPTION_EXPIRED') &&
          str_(t.status) !== TENANT_STATUS.EXPIRED &&
          str_(t.status) !== TENANT_STATUS.SUSPENDED) {
        repo.updateWhere(MT.TENANTS, 'tenant_id', t.tenant_id,
          { status: TENANT_STATUS.EXPIRED, updated_at: nowIso_() });
        invalidateTenantCache_(t.tenant_id, 'tenant');
        summary.expired++;
      }

      if (remindRenewal_(repo, t, access, started)) summary.warned++;
      if (renewalDue_(access, started)) {
        summary.follow_up.push({
          tenant_id: t.tenant_id, business_name: str_(t.business_name),
          plan_code: str_(t.plan_code), valid_until: access.valid_until,
          days: daysBetween_(started, parseIso_(access.valid_until))
        });
      }

      if (!str_(t.tenant_sheet_id)) continue;
      var repoT = Repo_Tenant(t.tenant_sheet_id);

      summary.passes_expired += expireLapsedPasses_(repoT);
      summary.wa_retried += processWaQueue_(repoT, t, 10);

      /* Nothing to file a nightly copy into without Drive, and building
         one only to drop it would cost every shop a full export a night
         for nothing. */
      if (hasDriveStorage_()) {
        backupTenantSnapshot_(t);
        summary.backups++;
      }
    } catch (e) {
      summary.errors.push(t.tenant_id + ': ' + e.message);
    }
  }

  masterAudit_({
    actor_user_id: 'SYSTEM', actor_role: 'SYSTEM', action: 'DAILY_MAINTENANCE',
    entity: 'PLATFORM', entity_id: compactStamp_(started),
    new_value: jsonString_(summary),
    reason: 'Scheduled run (' + diffMinutes_(started, new Date()) + ' min)'
  });
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

/* =========================================================================
 *  MODULE CATALOGUE, PRICING AND ADD-ONS
 *  -----------------------------------------------------------------------
 *  A business pays for what it actually uses. At signup it picks the modules
 *  it needs; later it can buy more as add-ons without starting over.
 *
 *  Prices live in the Module_Catalog sheet and the discount rules live in a
 *  PRICING_RULES script property, so the Super Admin can change both from
 *  the console without anyone touching code.
 * ========================================================================= */

/** Default catalogue. Seeded once; after that the sheet is the truth. */
function seedModules_(repo) {
  var defaults = [
    { module_key: 'retail', module_name: 'Retail billing',
      tagline: 'Counter billing, barcode, stock, khata and GST invoices',
      price_monthly: 299, price_yearly: 2990, is_addon: false,
      features: ['Barcode POS', 'Stock and low-stock alerts', 'Customer khata',
                 'GST invoices and HSN summary', 'Purchase and suppliers'] },

    { module_key: 'dining', module_name: 'Restaurant dine-in',
      tagline: 'Table map, KOT, kitchen display and split billing',
      price_monthly: 399, price_yearly: 3990, is_addon: false,
      features: ['Table and section map', 'KOT with station routing',
                 'Kitchen display (KDS)', 'Split by item or equally',
                 'Service charge and waiter summary'] },

    { module_key: 'order_taking', module_name: 'Order taking (takeaway & delivery)',
      tagline: 'Counter and parcel orders without table management',
      price_monthly: 199, price_yearly: 1990, is_addon: false,
      requires: [],
      features: ['Takeaway and parcel orders', 'Packaging charge',
                 'Customer mobile capture', 'WhatsApp bill link'] },

    { module_key: 'parking', module_name: 'Smart parking',
      tagline: 'Entry, slot map, slab fare, monthly passes and handover',
      price_monthly: 349, price_yearly: 3490, is_addon: false,
      features: ['Vehicle entry and exit', 'Slot map and allocation',
                 'Slab fare with daily cap and grace', 'Monthly and weekly passes',
                 'Operator handover report'] },

    { module_key: 'bus', module_name: 'Bus ticketing',
      tagline: 'Routes and stage fares, tickets in the bus and at the counter',
      price_monthly: 449, price_yearly: 4490, is_addon: false,
      features: ['Routes with stops and stage fares',
                 'Conductor ticketing on a handheld',
                 'Counter booking with a seat map',
                 'Cancellation and refund',
                 'Passenger manifest and trip waybill',
                 'Daily collection by route and conductor'] },

    { module_key: 'whatsapp_api', module_name: 'WhatsApp automation',
      tagline: 'Bills and reminders sent automatically, not by hand',
      price_monthly: 199, price_yearly: 1990, is_addon: true,
      features: ['WhatsApp Cloud API sending', 'Automatic bill receipts',
                 'Payment reminders', 'Daily owner summary'] },

    { module_key: 'claude_reports', module_name: 'AI business reports',
      tagline: 'Ask questions about your own numbers in plain language',
      price_monthly: 149, price_yearly: 1490, is_addon: true,
      features: ['Ask AI Analyst', 'Anonymised report pack',
                 'CFO-style monthly brief'] }
  ];

  for (var i = 0; i < defaults.length; i++) {
    var m = defaults[i];
    if (repo.exists(MT.MODULES, 'module_key', m.module_key)) continue;
    repo.append(MT.MODULES, {
      module_key: m.module_key, module_name: m.module_name, tagline: m.tagline,
      price_monthly: m.price_monthly, price_yearly: m.price_yearly,
      is_addon: !!m.is_addon, requires_json: jsonString_(m.requires || []),
      features_json: jsonString_(m.features || []),
      sort_order: i + 1, is_active: true, updated_at: nowIso_()
    });
  }
  return defaults.length;
}

/** Discount and tax rules. Script property wins; warna APP defaults. */
function pricingRules_() {
  var raw = prop_('PRICING_RULES');
  var parsed = raw ? jsonParse_(raw, null) : null;
  if (!parsed) return APP.PRICING_DEFAULTS;
  return {
    currency: str_(parsed.currency) || APP.PRICING_DEFAULTS.currency,
    gst_pct: parsed.gst_pct === undefined
      ? APP.PRICING_DEFAULTS.gst_pct : num_(parsed.gst_pct),
    yearly_months_charged: num_(parsed.yearly_months_charged)
      || APP.PRICING_DEFAULTS.yearly_months_charged,
    bundle_discounts: (parsed.bundle_discounts && parsed.bundle_discounts.length)
      ? parsed.bundle_discounts : APP.PRICING_DEFAULTS.bundle_discounts
  };
}

function moduleCatalog_(includeInactive) {
  var rows = Repo_Master().readAll(MT.MODULES);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!includeInactive && !bool_(r.is_active)) continue;
    out.push({
      module_key: str_(r.module_key),
      module_name: str_(r.module_name),
      tagline: str_(r.tagline),
      price_monthly: num_(r.price_monthly),
      price_yearly: num_(r.price_yearly),
      is_addon: bool_(r.is_addon),
      requires: jsonParse_(r.requires_json, []) || [],
      features: jsonParse_(r.features_json, []) || [],
      sort_order: num_(r.sort_order),
      is_active: bool_(r.is_active)
    });
  }
  out.sort(function (a, b) { return a.sort_order - b.sort_order; });
  return out;
}

/**
 * Chuni hui modules ka quote.
 *
 * Hisaab seedha hai aur poora dikhta hai: har module ki line, bundle
 * discount, GST, aur total. Koi chhupi hui cheez nahi.
 */
function quoteModules_(moduleKeys, billingCycle) {
  var rules = pricingRules_();
  var yearly = str_(billingCycle).toLowerCase() === 'yearly';
  var catalog = moduleCatalog_(false);
  var byKey = {};
  for (var i = 0; i < catalog.length; i++) byKey[catalog[i].module_key] = catalog[i];

  var keys = [];
  for (var k = 0; k < (moduleKeys || []).length; k++) {
    var key = str_(moduleKeys[k]);
    if (!key || keys.indexOf(key) > -1) continue;
    if (!byKey[key]) {
      throw appError_(CODE.VALIDATION_ERROR, 'Unknown module: ' + key);
    }
    keys.push(key);
  }
  if (!keys.length) {
    throw appError_(CODE.VALIDATION_ERROR, 'Choose at least one module.');
  }

  /* Jo module kisi dusre par nirbhar hai, uske bina aage nahi badh sakte. */
  for (var r = 0; r < keys.length; r++) {
    var needs = byKey[keys[r]].requires || [];
    for (var n = 0; n < needs.length; n++) {
      if (keys.indexOf(str_(needs[n])) === -1) {
        throw appError_(CODE.VALIDATION_ERROR,
          byKey[keys[r]].module_name + ' also needs ' +
          (byKey[needs[n]] ? byKey[needs[n]].module_name : needs[n]) + '.');
      }
    }
  }

  var lines = [];
  var subtotal = 0;
  for (var j = 0; j < keys.length; j++) {
    var m = byKey[keys[j]];
    var price = yearly ? m.price_yearly : m.price_monthly;
    subtotal = round2_(subtotal + price);
    lines.push({
      module_key: m.module_key, module_name: m.module_name,
      tagline: m.tagline, is_addon: m.is_addon,
      price: price, price_display: formatInr_(price)
    });
  }

  /* Bundle discount: jitne zyada module, utni zyada chhoot. */
  var discountPct = 0;
  var tiers = rules.bundle_discounts || [];
  for (var d = 0; d < tiers.length; d++) {
    if (keys.length >= num_(tiers[d].min_modules) && num_(tiers[d].pct) > discountPct) {
      discountPct = num_(tiers[d].pct);
    }
  }
  var discountAmount = round2_(subtotal * discountPct / 100);
  var afterDiscount = round2_(subtotal - discountAmount);
  var taxAmount = round2_(afterDiscount * num_(rules.gst_pct) / 100);
  var total = round2_(afterDiscount + taxAmount);

  var days = yearly ? 365 : 30;

  return {
    modules: keys,
    billing_cycle: yearly ? 'yearly' : 'monthly',
    duration_days: days,
    lines: lines,
    subtotal: subtotal,
    discount_pct: discountPct,
    discount_amount: discountAmount,
    taxable: afterDiscount,
    gst_pct: num_(rules.gst_pct),
    tax_amount: taxAmount,
    total: total,
    currency: rules.currency,
    display: {
      subtotal: formatInr_(subtotal),
      discount: formatInr_(discountAmount),
      taxable: formatInr_(afterDiscount),
      tax: formatInr_(taxAmount),
      total: formatInr_(total),
      per_month: formatInr_(yearly ? round2_(total / 12) : total)
    },
    note: yearly
      ? 'Yearly billing charges ' + num_(rules.yearly_months_charged) + ' months.'
      : ''
  };
}

/** modules array -> wahi shape jo tenant.modules_json rakhta hai */
function modulesMapFrom_(keys) {
  var map = {};
  var catalog = moduleCatalog_(true);
  for (var i = 0; i < catalog.length; i++) map[catalog[i].module_key] = false;
  for (var j = 0; j < (keys || []).length; j++) map[str_(keys[j])] = true;
  return map;
}

/* ---------- public actions ------------------------------------------- */

function api_publicModules_(payload, ctx) {
  return ok_({
    modules: moduleCatalog_(false),
    rules: pricingRules_(),
    trial_days: APP.TRIAL_DAYS
  });
}

function api_modulesQuote_(payload, ctx) {
  return ok_(quoteModules_(payload.modules || [], payload.billing_cycle));
}

/* ---------- tenant actions ------------------------------------------- */

/** Tenant ke paas abhi kya hai, aur kya kharida ja sakta hai. */
function api_addonCatalog_(payload, ctx) {
  var owned = jsonParse_(ctx.tenant.modules_json, {}) || {};
  var catalog = moduleCatalog_(false);
  var available = [];
  for (var i = 0; i < catalog.length; i++) {
    if (owned[catalog[i].module_key] === true) continue;
    available.push(catalog[i]);
  }
  var pending = Repo_Master().query(MT.ORDERS, function (o) {
    return str_(o.tenant_id) === str_(ctx.tenant_id) && str_(o.status) === 'PENDING';
  });
  return ok_({
    owned: owned, available: available, rules: pricingRules_(),
    pending_orders: pending.map(publicOrder_)
  });
}

function api_addonQuote_(payload, ctx) {
  var owned = jsonParse_(ctx.tenant.modules_json, {}) || {};
  var wanted = [];
  for (var i = 0; i < (payload.modules || []).length; i++) {
    var key = str_(payload.modules[i]);
    if (owned[key] === true) {
      throw appError_(CODE.VALIDATION_ERROR, 'That module is already active.');
    }
    wanted.push(key);
  }
  return ok_(quoteModules_(wanted, payload.billing_cycle));
}

/**
 * Add-on order banata hai.
 *
 * Yahan paisa nahi liya jaata. Order PENDING rehta hai jab tak Super Admin
 * use approve na kare ya owner token redeem na kare - yaani hum kabhi ye
 * dikhawa nahi karte ki payment ho gaya jab wo hua hi nahi.
 */
function api_addonPurchase_(payload, ctx) {
  var quote = quoteModules_(payload.modules || [], payload.billing_cycle);
  var repo = Repo_Master();
  var orderId = 'ORD-' + Utilities.getUuid().replace(/-/g, '').substring(0, 12).toUpperCase();

  repo.append(MT.ORDERS, {
    order_id: orderId,
    tenant_id: str_(ctx.tenant_id),
    order_type: 'ADDON',
    modules_json: jsonString_(quote.modules),
    billing_cycle: quote.billing_cycle,
    subtotal: quote.subtotal,
    discount_pct: quote.discount_pct,
    discount_amount: quote.discount_amount,
    tax_amount: quote.tax_amount,
    total: quote.total,
    status: 'PENDING',
    created_at: nowIso_(ctx.now),
    created_by: str_(ctx.user_id),
    approved_at: '', approved_by: '',
    notes: str_(payload.notes)
  });

  masterAudit_(ctx, { action: 'ADDON_ORDER', entity: 'ORDER', entity_id: orderId,
                      tenant_id: str_(ctx.tenant_id),
                      new_value: quote.modules.join(',') + ' ' + formatInr_(quote.total) });

  return ok_({
    order_id: orderId, quote: quote, status: 'PENDING',
    next_step: 'Your order is recorded. Pay by the agreed method and it will be ' +
               'activated, or redeem a token if you already have one.'
  }, {}, 'Add-on order ' + orderId + ' created.');
}

function publicOrder_(o) {
  return {
    order_id: str_(o.order_id), tenant_id: str_(o.tenant_id),
    order_type: str_(o.order_type),
    modules: jsonParse_(o.modules_json, []) || [],
    billing_cycle: str_(o.billing_cycle),
    subtotal: num_(o.subtotal), discount_amount: num_(o.discount_amount),
    tax_amount: num_(o.tax_amount), total: num_(o.total),
    total_display: formatInr_(o.total),
    status: str_(o.status), created_at: str_(o.created_at),
    approved_at: str_(o.approved_at), notes: str_(o.notes)
  };
}

/* ---------- Super Admin ---------------------------------------------- */

function api_adminModulesList_(payload, ctx) {
  return ok_({ modules: moduleCatalog_(true), rules: pricingRules_() });
}

function api_adminModuleSave_(payload, ctx) {
  var key = str_(payload.module_key);
  if (!key) throw appError_(CODE.VALIDATION_ERROR, 'module_key is required.');

  var repo = Repo_Master();
  var row = repo.findOne(MT.MODULES, 'module_key', key);
  var patch = {
    module_key: key,
    module_name: str_(payload.module_name) || (row ? str_(row.module_name) : key),
    tagline: payload.tagline === undefined ? (row ? str_(row.tagline) : '') : str_(payload.tagline),
    price_monthly: num_(payload.price_monthly),
    price_yearly: num_(payload.price_yearly),
    is_addon: bool_(payload.is_addon),
    requires_json: jsonString_(payload.requires || (row ? jsonParse_(row.requires_json, []) : [])),
    features_json: jsonString_(payload.features || (row ? jsonParse_(row.features_json, []) : [])),
    sort_order: num_(payload.sort_order) || (row ? num_(row.sort_order) : 99),
    is_active: payload.is_active === undefined ? true : bool_(payload.is_active),
    updated_at: nowIso_(ctx.now)
  };

  if (row) repo.updateRow(MT.MODULES, row._row, patch);
  else repo.append(MT.MODULES, patch);

  masterAudit_(ctx, { action: row ? 'MODULE_UPDATE' : 'MODULE_CREATE', entity: 'MODULE',
                      entity_id: key, reason: str_(payload.reason),
                      new_value: formatInr_(patch.price_monthly) + ' / month' });

  return ok_({ module_key: key }, {}, 'Module saved.');
}

function api_adminPricingSave_(payload, ctx) {
  var rules = {
    currency: str_(payload.currency) || 'INR',
    gst_pct: num_(payload.gst_pct),
    yearly_months_charged: num_(payload.yearly_months_charged) || 10,
    bundle_discounts: []
  };
  var tiers = payload.bundle_discounts || [];
  for (var i = 0; i < tiers.length; i++) {
    var min = num_(tiers[i].min_modules);
    var pct = num_(tiers[i].pct);
    if (min < 1 || pct < 0 || pct > 90) {
      throw appError_(CODE.VALIDATION_ERROR,
        'A discount tier needs at least 1 module and a percentage between 0 and 90.');
    }
    rules.bundle_discounts.push({ min_modules: min, pct: pct });
  }
  setProp_('PRICING_RULES', jsonString_(rules));
  masterAudit_(ctx, { action: 'PRICING_UPDATE', entity: 'PRICING', entity_id: 'rules',
                      reason: str_(payload.reason), new_value: jsonString_(rules) });
  return ok_({ rules: rules }, {}, 'Pricing rules saved.');
}

function api_adminOrdersList_(payload, ctx) {
  var status = str_(payload.status).toUpperCase();
  var rows = Repo_Master().readAll(MT.ORDERS);
  var out = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    if (status && str_(rows[i].status) !== status) continue;
    out.push(publicOrder_(rows[i]));
    if (out.length >= 200) break;
  }
  return ok_({ orders: out, count: out.length });
}

/** Order approve: modules chalu, validity badhti hai, order CLOSED. */
function api_adminOrderApprove_(payload, ctx) {
  var orderId = str_(payload.order_id);
  var repo = Repo_Master();
  var order = repo.findOne(MT.ORDERS, 'order_id', orderId);
  if (!order) throw appError_(CODE.VALIDATION_ERROR, 'Order not found.');
  if (str_(order.status) !== 'PENDING') {
    throw appError_(CODE.CONFLICT, 'That order is already ' + str_(order.status) + '.');
  }

  var tenant = loadTenant_(str_(order.tenant_id));
  if (!tenant) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');

  var owned = jsonParse_(tenant.modules_json, {}) || {};
  var adding = jsonParse_(order.modules_json, []) || [];
  for (var i = 0; i < adding.length; i++) owned[str_(adding[i])] = true;

  var days = str_(order.billing_cycle) === 'yearly' ? 365 : 30;
  var applied = applyEntitlement_(tenant, { days: days, modules: owned });

  /* applyEntitlement_ only builds the patch; writing it is the caller's job. */
  var tenantRow = repo.findOne(MT.TENANTS, 'tenant_id', str_(order.tenant_id));
  if (!tenantRow) throw appError_(CODE.VALIDATION_ERROR, 'Business not found.');
  repo.updateRow(MT.TENANTS, tenantRow._row, applied.patch);

  repo.updateRow(MT.ORDERS, order._row, {
    status: 'APPROVED', approved_at: nowIso_(ctx.now),
    approved_by: str_(ctx.user_id)
  });

  masterAudit_(ctx, { action: 'ADDON_APPROVE', entity: 'ORDER', entity_id: orderId,
                      tenant_id: str_(order.tenant_id),
                      reason: str_(payload.reason),
                      new_value: adding.join(',') + ' +' + days + 'd' });

  invalidateTenantCache_(str_(order.tenant_id));
  return ok_({ order_id: orderId, modules: owned, days_added: days }, {},
             'Add-on activated.');
}

function api_adminOrderReject_(payload, ctx) {
  var orderId = str_(payload.order_id);
  var repo = Repo_Master();
  var order = repo.findOne(MT.ORDERS, 'order_id', orderId);
  if (!order) throw appError_(CODE.VALIDATION_ERROR, 'Order not found.');
  if (str_(order.status) !== 'PENDING') {
    throw appError_(CODE.CONFLICT, 'That order is already ' + str_(order.status) + '.');
  }
  if (str_(payload.reason).length < 3) {
    throw appError_(CODE.VALIDATION_ERROR, 'A reason is required to reject an order.');
  }
  repo.updateRow(MT.ORDERS, order._row, {
    status: 'REJECTED', approved_at: nowIso_(ctx.now),
    approved_by: str_(ctx.user_id), notes: str_(payload.reason)
  });
  masterAudit_(ctx, { action: 'ADDON_REJECT', entity: 'ORDER', entity_id: orderId,
                      tenant_id: str_(order.tenant_id), reason: str_(payload.reason) });
  return ok_({ order_id: orderId }, {}, 'Order rejected.');
}
