/*************************************************************************
 * TX360 - scan.js
 * -----------------------------------------------------------------------
 * The camera, reading a code.
 *
 * At a parking exit the attendant is holding a paper ticket with a QR on
 * it and a phone in the other hand. Typing the number off the ticket is
 * the slowest thing at the gate and the easiest to get wrong, so the
 * camera reads it instead.
 *
 * This uses BarcodeDetector, which Android's own WebView and Chrome
 * provide, and which costs nothing to ship because it is already in the
 * system. Where it is missing - a desktop browser, an older phone - the
 * caller is told so plainly and goes on typing; nothing here is ever the
 * only way to do something.
 *************************************************************************/

import { t as tr } from './i18n.js';
import { el, modal, toastErr } from './core.js';

/**
 * A barcode gun, on a device with no box selected.
 *
 * A gun is a keyboard that types very fast and presses Enter. The billing
 * screen used to keep its search box selected so the typing had somewhere
 * to land, and on a phone that kept the on-screen keyboard open over half
 * the shop. This listens instead: a run of characters faster than any
 * hand, ending in Enter, with nothing else selected, is a scan. It stops
 * by itself when the screen it belongs to goes away.
 */
export function onGun(node, handler) {
  let run = '';
  let last = 0;
  const listen = (ev) => {
    if (!node.isConnected) { document.removeEventListener('keydown', listen); return; }
    const at = document.activeElement;
    if (at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const now = Date.now();
    if (now - last > 80) run = '';
    last = now;
    if (ev.key === 'Enter') {
      const code = run;
      run = '';
      if (code.length >= 4) { ev.preventDefault(); handler(code); }
    } else if (ev.key.length === 1) {
      run += ev.key;
    }
  };
  document.addEventListener('keydown', listen);
}

/** Formats worth looking for. QR for our own tickets, the rest for goods. */
const FORMATS = ['qr_code', 'code_128', 'ean_13', 'ean_8', 'code_39', 'upc_a', 'upc_e'];

/**
 * Whether this device can read a code with its camera.
 *
 * Both halves have to be there: the detector, and a camera the page is
 * allowed to open. A page served over plain http has the second taken
 * away from it, which is worth knowing before a button is drawn.
 */
export function scanSupported() {
  return typeof window.BarcodeDetector === 'function'
      && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

/**
 * Open the camera and resolve with the first code seen.
 *
 * Resolves with null if the person closes it, and with null after
 * telling them why if the camera cannot be opened at all. The caller
 * never has to handle an error to stay on its feet.
 */
export async function scanOnce({ title, formats } = {}) {
  if (!scanSupported()) {
    toastErr(tr('This device cannot read a code with its camera. Type the number instead.'));
    return null;
  }

  const video = el('video', { class: 'scan__video', playsinline: 'true', muted: 'true' });
  video.muted = true;                     /* iOS reads the property, not the attribute */
  const hint = el('p', { class: 'faint mt-3',
                         text: tr('Hold the code inside the box.') });
  const box = el('div', { class: 'scan' }, [
    video,
    el('div', { class: 'scan__frame' })
  ]);

  let stream = null;
  let stop = false;
  let settle = null;
  const done = new Promise((resolve) => { settle = resolve; });

  const { close } = modal({
    title: title || tr('Scan a code'),
    body: el('div', {}, [box, hint]),
    width: '420px',
    actions: [{ label: tr('Cancel'), class: 'btn--ghost' }],
    onClose: (result) => {
      stop = true;
      shutCamera();
      settle(result == null ? null : result);
    }
  });

  function shutCamera() {
    if (!stream) return;
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }

  try {
    /* The back camera is the one pointed at the ticket. A phone that has
       only one camera ignores this and gives what it has. */
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } }, audio: false
    });
  } catch (err) {
    close(null);
    toastErr(err && err.name === 'NotAllowedError'
      ? tr('The camera is blocked for this app. Allow it in the phone\u2019s settings, or type the number.')
      : tr('No camera could be opened. Type the number instead.'));
    return null;
  }

  video.srcObject = stream;
  try { await video.play(); } catch (err) { /* a paused video still yields frames */ }

  const detector = new window.BarcodeDetector({ formats: formats || FORMATS });

  /* Reading every frame would heat the phone for no gain; a ticket held
     up to a camera is not going anywhere in a tenth of a second. */
  while (!stop) {
    try {
      const found = await detector.detect(video);
      if (found && found.length) {
        const value = String(found[0].rawValue || '').trim();
        if (value) {
          stop = true;
          shutCamera();
          close(value);
          return value;
        }
      }
    } catch (err) {
      /* A frame that arrives half-drawn throws; the next one will not. */
    }
    await new Promise((r) => setTimeout(r, 120));
  }

  return done;
}
