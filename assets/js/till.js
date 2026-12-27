/*************************************************************************
 * TX360 - till.js
 * -----------------------------------------------------------------------
 * The pieces the billing counter and the dining order screen share.
 *
 * They are the same job - pick things off a list, see what it comes to,
 * take the money or send it to the kitchen - and they had drifted into
 * two copies of the same markup with the same faults: on a phone the
 * tiles were cut off at the bottom, and the plus and minus were behind a
 * panel that had shrunk to nothing. One copy, so fixing it once is
 * fixing it.
 *************************************************************************/

import { el, clear, money, qty as fmtQty, round2, isTouch } from './core.js';
import { t as tr } from './i18n.js';
import { icon } from './icons.js';
import { prefs, setPref } from './store.js';

/** Minus, the number, plus. The number can be typed over. */
export function stepper({ qty, name = '', onChange }) {
  const box = el('input', {
    value: String(qty), inputmode: 'decimal', 'aria-label': tr('Quantity of {name}', { name }),
    onFocus: (ev) => ev.target.select(),
    onChange: (ev) => {
      const v = Number(ev.target.value);
      onChange(Number.isFinite(v) && v > 0 ? round2(v) : 0);
    }
  });
  return el('span', { class: 'qty-ctl' }, [
    el('button', { type: 'button', text: '\u2212', 'aria-label': tr('Less'),
                   onClick: () => onChange(Math.max(0, round2(qty - 1))) }),
    box,
    el('button', { type: 'button', text: '+', 'aria-label': tr('More'),
                   onClick: () => onChange(round2(qty + 1)) })
  ]);
}

/**
 * One thing that can be sold.
 *
 * The whole of it is the button that adds one. How many are already on
 * the bill sits on it, with its own plus and minus, so putting three on
 * and taking one off never means opening the bill to find the line.
 */
export function itemTile({ name, meta, price, photo, withPics, out, low, note, qty = 0,
                           onAdd, onLess }) {
  const has = qty > 0;
  return el('div', { class: `tile${out ? ' is-out' : ''}${low ? ' is-low' : ''}${has ? ' has-qty' : ''}` }, [
    el('button', { class: 'prod', type: 'button', onClick: onAdd }, [
      photo
        ? el('img', { class: 'prod__shot', src: photo, alt: '', loading: 'lazy' })
        /* Where some items have a picture, one without gets its first
           letter in the same space, so the names still line up. */
        : withPics ? el('span', { class: 'prod__shot prod__shot--none', 'aria-hidden': 'true',
                                  text: String(name || '?').trim().charAt(0).toUpperCase() })
                   : null,
      el('span', { class: 'prod__text' }, [
        el('span', { class: 'prod__name', text: name }),
        el('span', { class: 'prod__sub' }, [
          el('span', { class: 'prod__price', text: money(price) }),
          note ? el('span', { class: 'prod__stock', text: note }) : null,
          meta ? el('span', { class: 'prod__meta', text: meta }) : null
        ])
      ])
    ]),
    el('div', { class: 'tile__qty' }, [
      has ? el('button', { type: 'button', class: 'tile__step', text: '\u2212',
                           'aria-label': tr('One less {name}', { name }), onClick: onLess }) : null,
      has ? el('span', { class: 'tile__n', text: fmtQty(qty) }) : null,
      el('button', { type: 'button', class: 'tile__step tile__step--add', text: '+',
                     'aria-label': tr('Add {name}', { name }), onClick: onAdd })
    ])
  ]);
}

/* A list on a phone, tiles on anything wider, until somebody says
   otherwise on this device. */
export function tillView() {
  return prefs().till_view
    || (isTouch() && window.matchMedia('(max-width: 700px)').matches ? 'list' : 'grid');
}

export function applyTillView(grid) {
  grid.classList.toggle('pos__items--list', tillView() === 'list');
}

export function viewToggle(grid, redraw) {
  const btn = el('button', { class: 'btn btn--ghost btn--icon', type: 'button' });
  const draw = () => {
    const list = tillView() === 'list';
    const label = list ? tr('Show as tiles') : tr('Show as a list');
    btn.setAttribute('aria-label', label);
    btn.title = label;
    clear(btn).appendChild(icon(list ? 'grid' : 'list', 18));
    applyTillView(grid);
  };
  btn.addEventListener('click', () => {
    setPref('till_view', tillView() === 'list' ? 'grid' : 'list');
    draw();
    if (redraw) redraw();
  });
  draw();
  return btn;
}

/**
 * The bill, as a sheet that lives at the bottom of a phone.
 *
 * What it comes to is always in sight, and so is the button that comes
 * next; the rest slides up when it is wanted. On a wide screen it is
 * simply the column on the right and none of this shows.
 */
export function cartSheet(cartNode, { title }) {
  const peek = el('div', { class: 'cart__peek' });
  const scrim = el('div', { class: 'cart-scrim', 'aria-hidden': 'true' });
  let open = false;
  let state = { count: 0, total: 0, next: null };

  function paint() {
    clear(peek).append(
      el('button', { class: 'cart__peek-open', type: 'button', 'aria-expanded': String(open),
                     onClick: () => toggle() }, [
        el('span', { class: 'cart__peek-count', text: String(state.count) }),
        el('span', { class: 'cart__peek-total', text: open ? title() : money(state.total) }),
        el('span', { class: `cart__peek-arrow${open ? ' is-open' : ''}` },
           [icon('chevron-right', 20)])
      ])
    );
    if (!open && state.next) {
      peek.appendChild(el('button', {
        class: 'btn btn--primary', type: 'button', text: state.next.label,
        disabled: state.next.disabled, onClick: state.next.onClick
      }));
    }
  }
  function toggle(force) {
    open = force === undefined ? !open : force;
    cartNode.classList.toggle('is-open', open);
    scrim.classList.toggle('is-on', open);
    paint();
  }
  scrim.addEventListener('click', () => toggle(false));
  cartNode.prepend(peek);
  cartNode.before(scrim);
  paint();
  return {
    toggle,
    get isOpen() { return open; },
    update(next) { state = Object.assign({}, state, next); paint(); }
  };
}

export default { stepper, itemTile, tillView, applyTillView, viewToggle, cartSheet };
