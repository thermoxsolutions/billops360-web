/**
 * escpos.js - talking to a thermal printer directly.
 *
 * Why raster and not text
 * ----------------------
 * The obvious way to drive an ESC/POS printer is to send text and let the
 * printer's own font draw it. That works until the receipt says "कुल" or a
 * customer is called "Śrī". Thermal printers ship Latin code pages; Hindi
 * comes out as blocks. Since this app is bilingual, every receipt is drawn
 * on a canvas first and sent as a bitmap. What the shop sees on screen is
 * exactly what comes out of the printer, in either language.
 *
 * The cost is bytes: a bitmap is larger than text. On a 58mm or 80mm roll
 * that is a fraction of a second over Bluetooth, which is a fair trade for
 * a receipt that is readable.
 */

/* A printer's paper is measured in dots, not millimetres. These are the
   two widths every thermal printer on the market uses. */
export const PAPER = {
  '58mm': { dots: 384, label: '58 mm' },
  '80mm': { dots: 576, label: '80 mm' }
};

const ESC = 0x1b;
const GS = 0x1d;

export function initPrinter() {
  return new Uint8Array([ESC, 0x40]);          /* ESC @ - reset */
}

/* How hard the head burns.
 *
 * A thermal printer's default heating time suits fresh, good paper. On
 * cheap rolls, on a cold morning, or once the head has some age on it,
 * that default comes out grey and hard to read across a counter - and
 * nothing in the application could do anything about it.
 *
 * ESC 7 sets max heating dots, heating time and heating interval. The
 * heating time is what darkens the print; the other two are left at the
 * values these printers ship with. Normal sends nothing at all, so a
 * shop that is happy today is not touched. */
export const DENSITY = { normal: 0, dark: 120, darker: 180, darkest: 240 };

export function setDensity(level) {
  const time = DENSITY[level];
  if (!time) return new Uint8Array(0);
  /* ESC 7 n1 n2 n3 - 7 heating dots, n2 heating time, 2 heating interval.
     A longer heating time burns a denser dot and costs a little speed. */
  return new Uint8Array([ESC, 0x37, 0x07, time, 0x02]);
}

/* Blank paper after the last line, in lines. Four went out on every slip,
   on top of what the cutter itself feeds, and that is an inch of roll
   nobody asked for. Each printer can be given more or less in Settings. */
export const FEED = 2;

export function feed(lines = FEED) {
  return new Uint8Array([ESC, 0x64, Math.max(0, Math.min(255, lines))]);
}

export function cutPaper(partial = true) {
  /* GS V - 66 is "feed then cut", which is what you want so the cut does
     not slice through the last line. */
  return new Uint8Array([GS, 0x56, 66, partial ? 0x01 : 0x00]);
}

export function openDrawer(pin = 0) {
  /* ESC p - the pulse that pops a cash drawer wired to the printer. */
  return new Uint8Array([ESC, 0x70, pin ? 0x01 : 0x00, 0x19, 0xfa]);
}

export function align(mode) {
  const map = { left: 0, center: 1, right: 2 };
  return new Uint8Array([ESC, 0x61, map[mode] === undefined ? 0 : map[mode]]);
}

/**
 * Turn a canvas into GS v 0 raster data.
 *
 * The format wants one bit per dot, packed eight dots to a byte, left to
 * right. Anything darker than mid-grey becomes a dot; everything else is
 * paper. Width is rounded up to a whole byte because a printer cannot
 * print half a byte.
 */
/* How many rows go in one GS v 0 command.
 *
 * A whole receipt used to go as a single raster. A printer holds the
 * command in RAM before it starts feeding, and a long bill is tens of
 * kilobytes: the cheap ones run out, and what comes off the roll is
 * broken up, half-printed, or stops partway - which over Bluetooth reads
 * as the print "stuttering". Bands let the head start on the first one
 * while the next arrives, and no single command is ever big enough to
 * overrun anything. 64 rows at 80 mm is about 4.6 kB, which every
 * printer tested takes without complaint. */
const BAND_ROWS = 64;

export function rasterFromCanvas(canvas) {
  const width = canvas.width;
  const height = canvas.height;
  const bytesPerRow = Math.ceil(width / 8);
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;

  const bands = [];
  for (let top = 0; top < height; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, height - top);
    const body = new Uint8Array(bytesPerRow * rows);
    for (let y = 0; y < rows; y++) {
      const srcY = top + y;
      for (let x = 0; x < width; x++) {
        const i = (srcY * width + x) * 4;
        const alpha = pixels[i + 3];
        /* Transparent counts as paper, so a canvas that was never cleared
           to white still prints correctly. */
        const luma = alpha === 0
          ? 255
          : (pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114);
        if (luma < 128) {
          body[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }
    const header = new Uint8Array([
      GS, 0x76, 0x30, 0x00,
      bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
      rows & 0xff, (rows >> 8) & 0xff
    ]);
    const band = new Uint8Array(header.length + body.length);
    band.set(header, 0);
    band.set(body, header.length);
    bands.push(band);
  }
  return concat(...bands);
}

/**
 * A QR matrix straight to raster, with no canvas in between.
 *
 * The fast text path has no canvas to hand - and in a test there is no
 * DOM at all - but a QR is already one bit per module, which is exactly
 * what GS v 0 wants. So it is packed here directly: a few kilobytes
 * appended to a text bill rather than the whole receipt redrawn as a
 * picture to carry one square.
 *
 * `matrix[r][c]` truthy is a dark module. `quiet` is the clear margin
 * in modules, which the spec puts at four and without which plenty of
 * phone cameras will not see the code at all.
 */
export function rasterFromMatrix(matrix, { scale = 4, quiet = 4 } = {}) {
  const n = matrix.length;
  if (!n) return new Uint8Array(0);
  const side = (n + quiet * 2) * scale;
  const bytesPerRow = Math.ceil(side / 8);

  const dark = (x, y) => {
    const c = Math.floor(x / scale) - quiet;
    const r = Math.floor(y / scale) - quiet;
    if (r < 0 || c < 0 || r >= n || c >= n) return false;
    return !!matrix[r][c];
  };

  const bands = [];
  for (let top = 0; top < side; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, side - top);
    const body = new Uint8Array(bytesPerRow * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < side; x++) {
        if (dark(x, top + y)) body[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    const header = new Uint8Array([
      GS, 0x76, 0x30, 0x00,
      bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
      rows & 0xff, (rows >> 8) & 0xff
    ]);
    const band = new Uint8Array(header.length + body.length);
    band.set(header, 0);
    band.set(body, header.length);
    bands.push(band);
  }
  return concat(...bands);
}

export function concat(...parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/**
 * A whole job: reset, print the bitmap, feed clear of the cutter, cut.
 * `drawer` pops the till, which a cash sale usually wants and a card
 * sale usually does not.
 */
export function jobFromCanvas(canvas, { cut = true, drawer = false, feedLines = FEED,
                                        density = 'normal' } = {}) {
  const parts = [initPrinter(), setDensity(density), align('left'),
                 rasterFromCanvas(canvas), feed(feedLines)];
  if (cut) parts.push(cutPaper(true));
  if (drawer) parts.push(openDrawer(0));
  return concat(...parts);
}

/**
 * Bluetooth printers take small writes. Most choke above ~512 bytes in one
 * characteristic write, and many are happier at 180. Splitting here keeps
 * the transport dumb.
 */
export function chunk(bytes, size = 180) {
  const out = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size));
  return out;
}

export default {
  setDensity, DENSITY,
  PAPER, initPrinter, feed, cutPaper, openDrawer, align,
  rasterFromCanvas, concat, jobFromCanvas, chunk
};
