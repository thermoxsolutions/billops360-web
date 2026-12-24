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

export function feed(lines = 4) {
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
export function jobFromCanvas(canvas, { cut = true, drawer = false, feedLines = 4 } = {}) {
  const parts = [initPrinter(), align('left'), rasterFromCanvas(canvas), feed(feedLines)];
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
  PAPER, initPrinter, feed, cutPaper, openDrawer, align,
  rasterFromCanvas, concat, jobFromCanvas, chunk
};
