/*************************************************************************
 * TX360 - auth.js
 * -----------------------------------------------------------------------
 * Login, signup (email OTP ke saath), forgot password, aur pehli baar
 * login par forced password change.
 *************************************************************************/

import { api, ApiError } from './api.js';
import { t as tr } from './i18n.js';
import { setSession, clearSession } from './store.js';
import { CONFIG } from './config.js';
import {
  el, clear, input, select, field, toastOk, normalizeMobile, modal, sleep,
  spinner, busy
} from './core.js';
import { STATE_OPTIONS, BUSINESS_TYPE_OPTIONS } from './consts.js';
import { modulePicker, loadCatalog } from './modules.js';
import { rememberForPin } from './device.js';

let onSignedIn = () => {};

/* What the person has typed, kept outside the form.
 *
 * The auth screen gets rebuilt from scratch by anything that re-renders it
 * - a language change, a session event, the app deciding to show it again
 * - and every rebuild made a new, empty <input>. Someone halfway through
 * typing an email watched it vanish under them. The fields are restored
 * from here, and focus is only taken when nothing is focused already, so a
 * rebuild mid-keystroke is invisible instead of infuriating.
 *
 * The password is deliberately not kept past a successful sign-in or a
 * deliberate move to another screen. */
const draft = { email: '', password: '' };

/* The same person signs in at the same counter every morning, and was
   made to type their whole address each time - on a phone keyboard,
   with the password waiting underneath. The address is not a secret
   and is already on their screen; remembering it saves the typing and,
   more to the point, saves getting it subtly wrong. The password is
   never kept. */
const LAST_EMAIL = 'tx360.last_email';

function lastEmail() {
  try { return localStorage.getItem(LAST_EMAIL) || ''; } catch (err) { return ''; }
}

function rememberEmail(value) {
  try {
    if (value) localStorage.setItem(LAST_EMAIL, value);
  } catch (err) { /* a browser with storage switched off still signs in */ }
}

/* A password typed blind on a phone is the commonest reason a correct
   password is reported wrong, and the lockout that follows costs far
   more than the glance does. Off by default; the person chooses. */
function peekable(node) {
  const btn = el('button', {
    class: 'peek', type: 'button', 'aria-label': tr('Show password'), text: tr('Show')
  });
  btn.addEventListener('click', () => {
    const shown = node.type === 'text';
    node.type = shown ? 'password' : 'text';
    btn.textContent = shown ? tr('Show') : tr('Hide');
    btn.setAttribute('aria-label', shown ? tr('Show password') : tr('Hide password'));
    node.focus();
  });
  return el('div', { class: 'peekwrap' }, [node, btn]);
}

function keepTyping(node, key) {
  node.value = draft[key] || '';
  node.addEventListener('input', () => { draft[key] = node.value; });
  return node;
}

/* Focus helps on a fresh screen and steals the caret on a rebuild. */
function focusIfIdle(node) {
  const active = document.activeElement;
  if (!active || active === document.body) node.focus();
}

export function initAuth(handler) {
  onSignedIn = handler;
}

/* ======================================================================
 * Chhote helpers
 * ==================================================================== */

function logoMark() {
  return el('div', { class: 'nav__logo', text: 'TX' });
}

function authShell(title, sub, bodyNode, footNode, wide) {
  const card = el('div', { class: `auth__card${wide ? ' auth__card--wide' : ''}` }, [
    el('div', { class: 'auth__brand' }, [
      logoMark(),
      el('div', {}, [
        el('div', { class: 'nav__biz-name', text: CONFIG.APP_NAME }),
        el('div', { class: 'nav__biz-sub', text: tr('Billing & Operations') })
      ])
    ]),
    el('h1', { class: 'auth__title', text: title }),
    el('p', { class: 'auth__sub', text: sub }),
    bodyNode,
    footNode || null
  ]);
  return el('div', { class: 'auth' }, [card]);
}

function showError(node, message) {
  node.textContent = message || '';
  node.style.display = message ? 'block' : 'none';
}

function errText(err) {
  if (err instanceof ApiError) return err.message;
  return tr('Something went wrong. Please try again.');
}

/* ======================================================================
 * Login
 * ==================================================================== */

export function renderLogin(mount) {
  const email = keepTyping(input({ type: 'email', autocomplete: 'username',
                                   placeholder: tr('you@business.com'), required: true }), 'email');
  if (!draft.email) draft.email = lastEmail();
  const password = keepTyping(input({ type: 'password', autocomplete: 'current-password',
                                      placeholder: tr('Password'), required: true }), 'password');
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: tr('Sign in') });

  const form = el('form', { class: 'stack' }, [
    error,
    field(tr('Email'), email),
    field(tr('Password'), peekable(password)),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    const e = email.value.trim().toLowerCase();
    const p = password.value;
    if (!e || !p) { showError(error, tr('Enter both email and password.')); return; }

    busy(submit, true, tr('Signing in...'));
    try {
      const data = await api.request('login', { email: e, password: p },
                                     { allowQueue: false, retries: 1 });
      rememberEmail(e);
      draft.email = '';
      draft.password = '';
      setSession(data);
      /* The device can now offer this person a PIN next time instead of a
         password. It is a quiet, best-effort step: a shop that never sets
         a PIN simply carries on signing in the way it always has. */
      rememberForPin(data).catch(() => {});
      toastOk(tr('Welcome, {name}.', { name: (data.user && data.user.full_name) || '' }));
      if (data.must_reset) {
        await forceChangePassword();
      }
      onSignedIn(data);
    } catch (err) {
      showError(error, errText(err));
      password.value = '';
      password.focus();
    } finally {
      busy(submit, false);
    }
  });

  const foot = el('div', { class: 'auth__foot' }, [
    el('button', { class: 'auth__link', type: 'button', text: tr('Forgot password?'),
                   onClick: () => renderForgot(mount) }),
    el('button', { class: 'auth__link', type: 'button', text: tr('New business? Sign up'),
                   onClick: () => renderSignupModules(mount) })
  ]);

  /* Two kinds of people open this screen and they need different things.
     The staff way in was a line of small print under the owner's form,
     so a waiter saw "Email" and "Password" and stopped there. */
  const who = el('div', { class: 'seg', role: 'tablist' }, [
    el('button', { class: 'seg__btn is-on', type: 'button', role: 'tab',
                   'aria-selected': 'true', text: tr('Owner') }),
    el('button', { class: 'seg__btn', type: 'button', role: 'tab',
                   'aria-selected': 'false', text: tr('Staff'),
                   onClick: async () => {
                     const { renderStaffPicker } = await import('./device.js');
                     renderStaffPicker(mount, {
                       onSignedIn: (data) => onSignedIn(data),
                       onUseEmail: () => renderLogin(mount)
                     });
                   } })
  ]);

  clear(mount).appendChild(
    authShell(tr('Sign in'), tr('Owner: email and password. Staff: shop code and PIN.'),
              el('div', {}, [who, form]), foot)
  );
  /* With the address already filled in, the caret belongs in the only
     box still empty. */
  focusIfIdle(email.value ? password : email);
}

/* ======================================================================
 * Signup - step 1: business details
 * ==================================================================== */

/* ======================================================================
 * Signup step 1 - what do you actually need?
 * ====================================================================== */

export async function renderSignupModules(mount, preset = []) {
  const box = el('div', { class: 'stack' }, [spinner(tr('Loading plans...'))]);
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const next = el('button', {
    class: 'btn btn--primary btn--lg btn--block', type: 'button',
    text: tr('Continue'), disabled: true
  });

  const foot = el('div', { class: 'auth__foot' }, [
    el('span', { text: tr('30-day free trial, no card needed.') }),
    el('button', { class: 'auth__link', type: 'button', text: tr('Already have an account? Sign in'),
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell(tr('What do you need?'),
              tr('Pick only what you use. You can add the rest later without starting over.'),
              el('div', {}, [error, box, next]), foot, true));

  let catalog = [];
  try {
    catalog = await loadCatalog();
  } catch (err) {
    showError(error, errText(err));
    clear(box);
    return;
  }

  let picker = null;
  let quote = null;
  picker = modulePicker({
    catalog, selected: preset,
    onQuote: (q) => {
      quote = q;
      next.disabled = !q;
      next.textContent = q
        ? tr('Continue \u00B7 {amount}', { amount: q.display.total })
        : tr('Continue');
    }
  });
  clear(box).appendChild(picker.node);

  next.addEventListener('click', () => {
    if (!quote) return;
    renderSignup(mount, { modules: picker.selection, cycle: picker.cycle, quote });
  });
}

export function renderSignup(mount, plan = null) {
  const businessName = input({ placeholder: tr('Sharma General Store'), required: true });
  const businessType = select(BUSINESS_TYPE_OPTIONS, { value: 'RETAIL' });
  const ownerName = input({ placeholder: tr('Your full name'), required: true });
  const email = input({ type: 'email', autocomplete: 'username', placeholder: tr('you@business.com'),
                        required: true });
  const mobile = input({ type: 'tel', placeholder: '98765 43210', required: true });
  const password = input({ type: 'password', autocomplete: 'new-password',
                           placeholder: tr('At least 8 characters'), required: true });
  const stateCode = select([{ value: '', label: tr('Choose a state') }].concat(STATE_OPTIONS));
  const city = input({ placeholder: tr('Jaipur') });
  const pincode = input({ placeholder: '302001', inputmode: 'numeric', maxlength: '6' });
  const address = input({ placeholder: tr('Shop no, street') });
  const gstin = input({ placeholder: tr('08ABCDE1234F1Z5 (optional)'), style: 'text-transform:uppercase' });

  const terms = el('input', { type: 'checkbox' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: tr('Create account') });

  /* GSTIN ke pehle 2 digit state code hote hain - apne aap bhar dete hain */
  gstin.addEventListener('blur', () => {
    const v = gstin.value.trim().toUpperCase();
    gstin.value = v;
    if (/^\d{2}/.test(v) && !stateCode.value) stateCode.value = v.slice(0, 2);
  });

  const form = el('form', { class: 'stack' }, [
    error,
    el('div', { class: 'steps' }, [
      el('span', { class: 'step-dot is-on' }),
      el('span', { class: 'step-dot is-on' }),
      el('span', { class: 'step-dot' })
    ]),
    plan && plan.quote ? el('div', { class: 'banner banner--ok' }, [
      el('span', { class: 'banner__text',
                   text: tr('{modules} \u00B7 {amount} after the free trial',
                            { modules: plan.quote.lines.map((l) => l.module_name).join(', '),
                              amount: plan.quote.display.total }) }),
      el('button', { class: 'btn btn--sm', type: 'button', text: tr('Change'),
                     onClick: () => renderSignupModules(mount, plan.modules) })
    ]) : null,
    field(tr('Business name'), businessName),
    field('Business type', businessType),
    el('div', { class: 'field-row' }, [
      field(tr('Your name'), ownerName),
      field(tr('Mobile'), mobile, { hint: tr('+91 is added automatically') })
    ]),
    field(tr('Email'), email, { hint: tr('The 6-digit code goes here') }),
    field(tr('Password'), password, { hint: tr('At least 8 characters, one letter and one digit') }),
    el('div', { class: 'field-row' }, [
      field(tr('State'), stateCode, { hint: tr('This decides CGST/SGST vs IGST') }),
      field(tr('City'), city)
    ]),
    el('div', { class: 'field-row' }, [
      field('Pincode', pincode),
      field('GSTIN (optional)', gstin)
    ]),
    field('Address', address),
    el('label', { class: 'check' }, [
      terms,
      el('span', { text: tr('I agree to the terms and privacy policy.') })
    ]),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');

    const mob = normalizeMobile(mobile.value);
    if (!businessName.value.trim()) { showError(error, tr('Enter the business name.')); return; }
    if (!ownerName.value.trim()) { showError(error, tr('Enter your name.')); return; }
    if (!mob) { showError(error, tr('That mobile number does not look right (10 digits, starting 6-9).')); return; }
    if (!email.value.trim()) { showError(error, tr('Enter an email.')); return; }
    if (password.value.length < 8) { showError(error, tr('The password must be at least 8 characters.')); return; }
    if (!stateCode.value) { showError(error, tr('Choose a state - GST depends on it.')); return; }
    if (!terms.checked) { showError(error, tr('Please accept the terms.')); return; }

    busy(submit, true, tr('Sending the code...'));
    try {
      const data = await api.request('signup_start', {
        business_name: businessName.value.trim(),
        business_type: businessType.value,
        owner_name: ownerName.value.trim(),
        email: email.value.trim().toLowerCase(),
        mobile: mob,
        password: password.value,
        state_code: stateCode.value,
        city: city.value.trim(),
        pincode: pincode.value.trim(),
        address: address.value.trim(),
        gstin: gstin.value.trim().toUpperCase(),
        terms_accepted: true,
        modules: plan ? plan.modules : [],
        billing_cycle: plan ? plan.cycle : 'monthly'
      }, { allowQueue: false, retries: 1 });

      renderOtpStep(mount, data, email.value.trim().toLowerCase());
    } catch (err) {
      showError(error, errText(err));
      submit.scrollIntoView({ block: 'nearest' });
    } finally {
      busy(submit, false);
    }
  });

  const foot = el('div', { class: 'auth__foot' }, [
    el('span', { text: tr('30-day free trial, no card needed.') }),
    el('button', { class: 'auth__link', type: 'button', text: tr('Already have an account? Sign in'),
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell(tr('Start your business'),
              tr('Once your account is created you get a 30-day free trial straight away.'), form, foot)
  );
  businessName.focus();
}

/* ======================================================================
 * Signup - step 2: OTP
 * ==================================================================== */

function renderOtpStep(mount, startData, emailUsed) {
  let otpId = startData.otp_id;
  const masked = startData.masked_email || emailUsed;

  const otp = input({ class: 'input input--big otp-input', inputmode: 'numeric',
                      maxlength: '6', placeholder: '______', autocomplete: 'one-time-code' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: tr('Verify and get started') });
  const resend = el('button', { class: 'auth__link', type: 'button', text: tr('Resend code') });

  let cooldown = Number(startData.resend_after_seconds || 60);
  const tick = async () => {
    while (cooldown > 0) {
      resend.textContent = tr('Resend in {n}s', { n: cooldown });
      resend.disabled = true;
      await sleep(1000);
      cooldown -= 1;
    }
    resend.textContent = tr('Resend code');
    resend.disabled = false;
  };
  tick();

  resend.addEventListener('click', async () => {
    showError(error, '');
    resend.disabled = true;
    try {
      const data = await api.request('signup_resend_otp', { otp_id: otpId },
                                     { allowQueue: false, retries: 1 });
      if (data && data.otp_id) otpId = data.otp_id;
      toastOk(tr('A new code has been sent.'));
      cooldown = Number((data && data.resend_after_seconds) || 60);
      tick();
    } catch (err) {
      showError(error, errText(err));
      resend.disabled = false;
    }
  });

  otp.addEventListener('input', () => {
    otp.value = otp.value.replace(/\D/g, '').slice(0, 6);
  });

  const form = el('form', { class: 'stack' }, [
    error,
    el('div', { class: 'steps' }, [
      el('span', { class: 'step-dot is-on' }),
      el('span', { class: 'step-dot is-on' })
    ]),
    field('6-digit code', otp),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    if (otp.value.length !== 6) { showError(error, tr('Enter the full 6-digit code.')); return; }

    busy(submit, true, tr('Verifying...'));
    try {
      const data = await api.request('signup_verify_otp',
                                     { otp_id: otpId, otp: otp.value },
                                     { allowQueue: false, retries: 1 });
      setSession(data);
      toastOk(tr('Account created - your 30-day trial has started!'));
      onSignedIn(data);
    } catch (err) {
      showError(error, errText(err));
      otp.value = '';
      otp.focus();
    } finally {
      busy(submit, false);
    }
  });

  const foot = el('div', { class: 'auth__foot' }, [
    resend,
    el('button', { class: 'auth__link', type: 'button', text: tr('Change email?'),
                   onClick: () => renderSignup(mount, null) })
  ]);

  clear(mount).appendChild(
    authShell(tr('Verify your email'),
              tr('We sent a 6-digit code to {email}. Check your spam folder too.', { email: masked }),
              form, foot)
  );
  otp.focus();
}

/* ======================================================================
 * Forgot password
 * ==================================================================== */

export function renderForgot(mount) {
  const email = input({ type: 'email', placeholder: tr('you@business.com'), required: true });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: tr('Send reset code') });

  const form = el('form', { class: 'stack' }, [error, field(tr('Email'), email), submit]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    if (!email.value.trim()) { showError(error, tr('Enter an email.')); return; }

    busy(submit, true, tr('Sending...'));
    try {
      const data = await api.request('forgot_password_start',
                                     { email: email.value.trim().toLowerCase() },
                                     { allowQueue: false, retries: 1 });
      renderResetStep(mount, data, email.value.trim().toLowerCase());
    } catch (err) {
      showError(error, errText(err));
    } finally {
      busy(submit, false);
    }
  });

  const foot = el('div', { class: 'auth__foot' }, [
    el('button', { class: 'auth__link', type: 'button', text: tr('Back to sign in'),
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell(tr('Reset password'),
              tr('Enter your email - if an account exists we will send a reset code.'), form, foot)
  );
  email.focus();
}

function renderResetStep(mount, startData, emailUsed) {
  const otp = input({ class: 'input input--big otp-input', inputmode: 'numeric',
                      maxlength: '6', placeholder: '______', autocomplete: 'one-time-code' });
  const pass1 = input({ type: 'password', autocomplete: 'new-password',
                        placeholder: tr('New password') });
  const pass2 = input({ type: 'password', autocomplete: 'new-password',
                        placeholder: tr('Type it again') });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: tr('Change password') });

  otp.addEventListener('input', () => { otp.value = otp.value.replace(/\D/g, '').slice(0, 6); });

  const form = el('form', { class: 'stack' }, [
    error,
    field('6-digit code', otp),
    field(tr('New password'), pass1, { hint: tr('At least 8 characters, one letter and one digit') }),
    field('Password dobara', pass2),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    if (otp.value.length !== 6) { showError(error, tr('Enter the full 6-digit code.')); return; }
    if (pass1.value.length < 8) { showError(error, tr('The password must be at least 8 characters.')); return; }
    if (pass1.value !== pass2.value) { showError(error, tr('The two passwords do not match.')); return; }

    busy(submit, true, tr('Changing...'));
    try {
      await api.request('forgot_password_verify', {
        otp_id: startData.otp_id, otp: otp.value, new_password: pass1.value
      }, { allowQueue: false, retries: 1 });
      toastOk(tr('Password changed. Sign in with your new password.'));
      renderLogin(mount);
    } catch (err) {
      showError(error, errText(err));
    } finally {
      busy(submit, false);
    }
  });

  const foot = el('div', { class: 'auth__foot' }, [
    el('button', { class: 'auth__link', type: 'button', text: tr('Back to sign in'),
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell(tr('New password'),
              tr('The code was sent to {email}.', { email: startData.masked_email || emailUsed }), form, foot)
  );
  otp.focus();
}

/* ======================================================================
 * Forced password change (must_reset)
 * ==================================================================== */

export function forceChangePassword() {
  return new Promise((resolve) => {
    const current = input({ type: 'password', placeholder: tr('The password you were given') });
    const pass1 = input({ type: 'password', placeholder: tr('New password') });
    const pass2 = input({ type: 'password', placeholder: tr('Type it again') });
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });

    const body = el('div', { class: 'stack' }, [
      error,
      el('p', { class: 'modal__text',
                text: tr('For security, you must change your password on first sign-in.') }),
      field(tr('Current password'), current),
      field(tr('New password'), pass1, { hint: tr('At least 8 characters, one letter and one digit') }),
      field(tr('New password again'), pass2)
    ]);

    const dialog = modal({
      title: tr('Change password'), body, dismissable: false, width: '440px',
      actions: [{
        label: tr('Save'), class: 'btn--primary',
        onClick: async (close) => {
          showError(error, '');
          if (pass1.value.length < 8) { showError(error, tr('The password must be at least 8 characters.')); return; }
          if (pass1.value !== pass2.value) { showError(error, tr('The two passwords do not match.')); return; }
          try {
            await api.request('change_password', {
              current_password: current.value, new_password: pass1.value
            }, { allowQueue: false, retries: 0 });
            toastOk(tr('Password changed.'));
            close(true);
            resolve(true);
          } catch (err) {
            showError(error, errText(err));
          }
        }
      }]
    });
    void dialog;
  });
}

/* ======================================================================
 * Logout
 * ==================================================================== */

export async function logout({ silent = false } = {}) {
  try {
    await api.request('logout', {}, { allowQueue: false, retries: 0 });
  } catch (err) {
    /* Token pehle hi mar chuka ho sakta hai - local session to saaf karni hi hai */
  }
  clearSession();
  if (!silent) toastOk(tr('Signed out.'));
}

export default { renderLogin, renderSignup, renderSignupModules, renderForgot, logout,
                 initAuth, forceChangePassword };
