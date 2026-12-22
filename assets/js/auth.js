/*************************************************************************
 * BillOps360 - auth.js
 * -----------------------------------------------------------------------
 * Login, signup (email OTP ke saath), forgot password, aur pehli baar
 * login par forced password change.
 *************************************************************************/

import { api, ApiError } from './api.js';
import { setSession, clearSession } from './store.js';
import { CONFIG } from './config.js';
import {
  el, clear, input, select, field, toastOk, normalizeMobile, modal, sleep
} from './core.js';
import { STATE_OPTIONS, BUSINESS_TYPE_OPTIONS } from './consts.js';

let onSignedIn = () => {};

export function initAuth(handler) {
  onSignedIn = handler;
}

/* ======================================================================
 * Chhote helpers
 * ==================================================================== */

function logoMark() {
  return el('div', { class: 'nav__logo', text: 'B3' });
}

function authShell(title, sub, bodyNode, footNode) {
  const card = el('div', { class: 'auth__card' }, [
    el('div', { class: 'auth__brand' }, [
      logoMark(),
      el('div', {}, [
        el('div', { class: 'nav__biz-name', text: CONFIG.APP_NAME }),
        el('div', { class: 'nav__biz-sub', text: 'Billing & Operations' })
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

function busy(button, isBusy, labelWhenBusy = 'Ruk jaiye...') {
  if (isBusy) {
    button.dataset.label = button.textContent;
    button.textContent = labelWhenBusy;
    button.disabled = true;
  } else {
    if (button.dataset.label) button.textContent = button.dataset.label;
    button.disabled = false;
  }
}

function errText(err) {
  if (err instanceof ApiError) return err.message;
  return 'Kuch galat ho gaya. Dobara koshish kijiye.';
}

/* ======================================================================
 * Login
 * ==================================================================== */

export function renderLogin(mount) {
  const email = input({ type: 'email', autocomplete: 'username', placeholder: 'aap@business.com',
                        required: true });
  const password = input({ type: 'password', autocomplete: 'current-password',
                           placeholder: 'Password', required: true });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: 'Sign in' });

  const form = el('form', { class: 'stack' }, [
    error,
    field('Email', email),
    field('Password', password),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    const e = email.value.trim().toLowerCase();
    const p = password.value;
    if (!e || !p) { showError(error, 'Email aur password dono daaliye.'); return; }

    busy(submit, true, 'Sign in ho raha hai...');
    try {
      const data = await api.request('login', { email: e, password: p },
                                     { allowQueue: false, retries: 1 });
      setSession(data);
      toastOk(`Namaste, ${(data.user && data.user.full_name) || ''}`.trim());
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
    el('button', { class: 'auth__link', type: 'button', text: 'Password bhool gaye?',
                   onClick: () => renderForgot(mount) }),
    el('button', { class: 'auth__link', type: 'button', text: 'Naya business? Sign up',
                   onClick: () => renderSignup(mount) })
  ]);

  clear(mount).appendChild(
    authShell('Welcome back', 'Apne business account mein sign in kijiye.', form, foot)
  );
  email.focus();
}

/* ======================================================================
 * Signup - step 1: business details
 * ==================================================================== */

export function renderSignup(mount) {
  const businessName = input({ placeholder: 'Sharma General Store', required: true });
  const businessType = select(BUSINESS_TYPE_OPTIONS, { value: 'RETAIL' });
  const ownerName = input({ placeholder: 'Aapka poora naam', required: true });
  const email = input({ type: 'email', autocomplete: 'username', placeholder: 'aap@business.com',
                        required: true });
  const mobile = input({ type: 'tel', placeholder: '98765 43210', required: true });
  const password = input({ type: 'password', autocomplete: 'new-password',
                           placeholder: 'Kam se kam 8 characters', required: true });
  const stateCode = select([{ value: '', label: 'State chuniye' }].concat(STATE_OPTIONS));
  const city = input({ placeholder: 'Jaipur' });
  const pincode = input({ placeholder: '302001', inputmode: 'numeric', maxlength: '6' });
  const address = input({ placeholder: 'Shop no, street' });
  const gstin = input({ placeholder: '08ABCDE1234F1Z5 (optional)', style: 'text-transform:uppercase' });

  const terms = el('input', { type: 'checkbox' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: 'Account banaiye' });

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
      el('span', { class: 'step-dot' })
    ]),
    field('Business ka naam', businessName),
    field('Business type', businessType),
    el('div', { class: 'field-row' }, [
      field('Aapka naam', ownerName),
      field('Mobile', mobile, { hint: '+91 apne aap lag jayega' })
    ]),
    field('Email', email, { hint: 'Isi par 6-digit code aayega' }),
    field('Password', password, { hint: 'Kam se kam 8 characters, ek letter aur ek digit' }),
    el('div', { class: 'field-row' }, [
      field('State', stateCode, { hint: 'GST CGST/SGST vs IGST isi se tay hota hai' }),
      field('City', city)
    ]),
    el('div', { class: 'field-row' }, [
      field('Pincode', pincode),
      field('GSTIN (optional)', gstin)
    ]),
    field('Address', address),
    el('label', { class: 'check' }, [
      terms,
      el('span', { text: 'Main terms aur privacy policy se sehmat hoon.' })
    ]),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');

    const mob = normalizeMobile(mobile.value);
    if (!businessName.value.trim()) { showError(error, 'Business ka naam daaliye.'); return; }
    if (!ownerName.value.trim()) { showError(error, 'Apna naam daaliye.'); return; }
    if (!mob) { showError(error, 'Mobile number sahi nahi lag raha (10 digit, 6-9 se shuru).'); return; }
    if (!email.value.trim()) { showError(error, 'Email daaliye.'); return; }
    if (password.value.length < 8) { showError(error, 'Password kam se kam 8 characters ka ho.'); return; }
    if (!stateCode.value) { showError(error, 'State chuniye - GST isi par depend karta hai.'); return; }
    if (!terms.checked) { showError(error, 'Terms accept kijiye.'); return; }

    busy(submit, true, 'Code bhej rahe hain...');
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
        terms_accepted: true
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
    el('span', { text: '30 din free trial, card ki zaroorat nahi.' }),
    el('button', { class: 'auth__link', type: 'button', text: 'Pehle se account hai? Sign in',
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell('Business shuru kijiye',
              'Account banne ke baad seedha 30-din ka free trial milega.', form, foot)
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
                                text: 'Verify karke shuru kijiye' });
  const resend = el('button', { class: 'auth__link', type: 'button', text: 'Code dobara bhejiye' });

  let cooldown = Number(startData.resend_after_seconds || 60);
  const tick = async () => {
    while (cooldown > 0) {
      resend.textContent = `Dobara bhejein (${cooldown}s)`;
      resend.disabled = true;
      await sleep(1000);
      cooldown -= 1;
    }
    resend.textContent = 'Code dobara bhejiye';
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
      toastOk('Naya code bhej diya gaya.');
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
    if (otp.value.length !== 6) { showError(error, 'Poora 6-digit code daaliye.'); return; }

    busy(submit, true, 'Verify ho raha hai...');
    try {
      const data = await api.request('signup_verify_otp',
                                     { otp_id: otpId, otp: otp.value },
                                     { allowQueue: false, retries: 1 });
      setSession(data);
      toastOk('Account ban gaya - 30 din ka trial shuru!');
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
    el('button', { class: 'auth__link', type: 'button', text: 'Email badalni hai?',
                   onClick: () => renderSignup(mount) })
  ]);

  clear(mount).appendChild(
    authShell('Email verify kijiye',
              `Humne ${masked} par 6-digit code bheja hai. Spam folder bhi dekh lijiye.`,
              form, foot)
  );
  otp.focus();
}

/* ======================================================================
 * Forgot password
 * ==================================================================== */

export function renderForgot(mount) {
  const email = input({ type: 'email', placeholder: 'aap@business.com', required: true });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: 'Reset code bhejiye' });

  const form = el('form', { class: 'stack' }, [error, field('Email', email), submit]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    if (!email.value.trim()) { showError(error, 'Email daaliye.'); return; }

    busy(submit, true, 'Bhej rahe hain...');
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
    el('button', { class: 'auth__link', type: 'button', text: 'Wapas sign in par',
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell('Password reset',
              'Email daaliye - agar account hai to reset code bhej denge.', form, foot)
  );
  email.focus();
}

function renderResetStep(mount, startData, emailUsed) {
  const otp = input({ class: 'input input--big otp-input', inputmode: 'numeric',
                      maxlength: '6', placeholder: '______', autocomplete: 'one-time-code' });
  const pass1 = input({ type: 'password', autocomplete: 'new-password',
                        placeholder: 'Naya password' });
  const pass2 = input({ type: 'password', autocomplete: 'new-password',
                        placeholder: 'Dobara likhiye' });
  const error = el('div', { class: 'banner banner--err', style: 'display:none' });
  const submit = el('button', { class: 'btn btn--primary btn--lg btn--block', type: 'submit',
                                text: 'Password badliye' });

  otp.addEventListener('input', () => { otp.value = otp.value.replace(/\D/g, '').slice(0, 6); });

  const form = el('form', { class: 'stack' }, [
    error,
    field('6-digit code', otp),
    field('Naya password', pass1, { hint: 'Kam se kam 8 characters, ek letter aur ek digit' }),
    field('Password dobara', pass2),
    submit
  ]);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    showError(error, '');
    if (otp.value.length !== 6) { showError(error, 'Poora 6-digit code daaliye.'); return; }
    if (pass1.value.length < 8) { showError(error, 'Password kam se kam 8 characters ka ho.'); return; }
    if (pass1.value !== pass2.value) { showError(error, 'Dono password alag hain.'); return; }

    busy(submit, true, 'Badal rahe hain...');
    try {
      await api.request('forgot_password_verify', {
        otp_id: startData.otp_id, otp: otp.value, new_password: pass1.value
      }, { allowQueue: false, retries: 1 });
      toastOk('Password badal gaya. Ab naye password se sign in kijiye.');
      renderLogin(mount);
    } catch (err) {
      showError(error, errText(err));
    } finally {
      busy(submit, false);
    }
  });

  const foot = el('div', { class: 'auth__foot' }, [
    el('button', { class: 'auth__link', type: 'button', text: 'Wapas sign in par',
                   onClick: () => renderLogin(mount) })
  ]);

  clear(mount).appendChild(
    authShell('Naya password',
              `Code ${startData.masked_email || emailUsed} par bheja gaya hai.`, form, foot)
  );
  otp.focus();
}

/* ======================================================================
 * Forced password change (must_reset)
 * ==================================================================== */

export function forceChangePassword() {
  return new Promise((resolve) => {
    const current = input({ type: 'password', placeholder: 'Jo password aapko diya gaya tha' });
    const pass1 = input({ type: 'password', placeholder: 'Naya password' });
    const pass2 = input({ type: 'password', placeholder: 'Dobara likhiye' });
    const error = el('div', { class: 'banner banner--err', style: 'display:none' });

    const body = el('div', { class: 'stack' }, [
      error,
      el('p', { class: 'modal__text',
                text: 'Security ke liye pehli baar login par password badalna zaroori hai.' }),
      field('Abhi wala password', current),
      field('Naya password', pass1, { hint: 'Kam se kam 8 characters, ek letter aur ek digit' }),
      field('Naya password dobara', pass2)
    ]);

    const dialog = modal({
      title: 'Password badliye', body, dismissable: false, width: '440px',
      actions: [{
        label: 'Save kijiye', class: 'btn--primary',
        onClick: async (close) => {
          showError(error, '');
          if (pass1.value.length < 8) { showError(error, 'Password kam se kam 8 characters ka ho.'); return; }
          if (pass1.value !== pass2.value) { showError(error, 'Dono password alag hain.'); return; }
          try {
            await api.request('change_password', {
              current_password: current.value, new_password: pass1.value
            }, { allowQueue: false, retries: 0 });
            toastOk('Password badal gaya.');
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
  if (!silent) toastOk('Sign out ho gaye.');
}

export default { renderLogin, renderSignup, renderForgot, logout, initAuth, forceChangePassword };
