/**
 * A QR encoder, in full, with no network and no library.
 *
 * A shop shows this to a customer to be paid. That makes two things
 * non-negotiable: it has to be correct - a QR that scans to the wrong
 * amount takes real money off a real till - and it has to work with no
 * signal, because the back of a dhaba is exactly where the signal goes.
 * A CDN script would fail both.
 *
 * Model 2, byte mode, error correction level M (recovers about 15%),
 * versions 1 to 20, which is far more than a UPI string ever needs.
 */

/* ---------------------------------------------------------------- *
 * Galois field GF(256), the arithmetic Reed-Solomon is built on.
 * ---------------------------------------------------------------- */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(function buildTables() {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;          /* the QR primitive polynomial */
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
}());

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

/** The generator polynomial for `degree` error-correction codewords. */
function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, degree) {
  const gen = rsGenerator(degree);
  const out = new Array(degree).fill(0);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ out[0];
    out.shift();
    out.push(0);
    for (let j = 0; j < degree; j += 1) out[j] ^= gfMul(gen[j + 1], factor);
  }
  return out;
}

/* ---------------------------------------------------------------- *
 * Capacity tables for level M: [ec codewords per block,
 * blocks in group 1, blocks in group 2] by version.
 * ---------------------------------------------------------------- */
const EC_M = [
  null,
  [10, 1, 0], [16, 1, 0], [26, 1, 0], [18, 2, 0], [24, 2, 0],
  [16, 4, 0], [18, 4, 0], [22, 2, 2], [22, 3, 2], [26, 4, 1],
  [30, 1, 4], [22, 6, 2], [22, 8, 1], [24, 4, 5], [24, 5, 5],
  [28, 7, 3], [28, 10, 1], [26, 9, 4], [26, 3, 11], [26, 3, 13]
];

/** Total codewords (data + error correction) by version. */
const TOTAL_CODEWORDS = [
  0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346,
  404, 466, 532, 581, 655, 733, 815, 901, 991, 1085
];

const ALIGN_POS = [
  null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
  [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
  [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]
];

function sizeOf(version) { return version * 4 + 17; }

function dataCodewords(version) {
  const [ecPer, g1, g2] = EC_M[version];
  return TOTAL_CODEWORDS[version] - ecPer * (g1 + g2);
}

/* ---------------------------------------------------------------- *
 * Bit stream
 * ---------------------------------------------------------------- */
function BitStream() {
  this.bits = [];
}
BitStream.prototype.put = function put(value, length) {
  for (let i = length - 1; i >= 0; i -= 1) this.bits.push((value >>> i) & 1);
};

/* ---------------------------------------------------------------- *
 * Encoding
 * ---------------------------------------------------------------- */
function toBytes(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    let c = text.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f)); }
  }
  return Uint8Array.from(out);
}

function pickVersion(byteLength) {
  for (let v = 1; v <= 20; v += 1) {
    const countBits = v < 10 ? 8 : 16;
    const needed = 4 + countBits + byteLength * 8;
    if (needed <= dataCodewords(v) * 8) return v;
  }
  throw new Error('That is too long to put in a QR code.');
}

function buildCodewords(bytes, version) {
  const capacity = dataCodewords(version);
  const bs = new BitStream();
  bs.put(0b0100, 4);                                  /* byte mode */
  bs.put(bytes.length, version < 10 ? 8 : 16);
  for (let i = 0; i < bytes.length; i += 1) bs.put(bytes[i], 8);

  /* Terminator, then pad to a whole byte, then the two alternating pad
     bytes the specification names. */
  const room = capacity * 8;
  for (let i = 0; i < 4 && bs.bits.length < room; i += 1) bs.bits.push(0);
  while (bs.bits.length % 8 !== 0) bs.bits.push(0);

  const data = [];
  for (let i = 0; i < bs.bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bs.bits[i + j];
    data.push(b);
  }
  const PADS = [0xec, 0x11];
  for (let i = 0; data.length < capacity; i += 1) data.push(PADS[i % 2]);

  /* Split into blocks, give each its own error correction, then
     interleave - codeword 0 of every block, then codeword 1, and so on. */
  const [ecPer, g1, g2] = EC_M[version];
  const blocks = g1 + g2;
  const shortLen = Math.floor(capacity / blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  let at = 0;
  for (let b = 0; b < blocks; b += 1) {
    const len = b < g1 ? shortLen : shortLen + 1;
    const block = data.slice(at, at + len);
    at += len;
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPer));
  }

  const out = [];
  const longest = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < longest; i += 1) {
    for (let b = 0; b < blocks; b += 1) {
      if (i < dataBlocks[b].length) out.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < ecPer; i += 1) {
    for (let b = 0; b < blocks; b += 1) out.push(ecBlocks[b][i]);
  }
  return out;
}

/* ---------------------------------------------------------------- *
 * The matrix
 * ---------------------------------------------------------------- */
function blankMatrix(size) {
  const m = [];
  for (let r = 0; r < size; r += 1) m.push(new Array(size).fill(null));
  return m;
}

function placeFinder(m, row, col) {
  for (let r = -1; r <= 7; r += 1) {
    for (let c = -1; c <= 7; c += 1) {
      const rr = row + r;
      const cc = col + c;
      if (rr < 0 || cc < 0 || rr >= m.length || cc >= m.length) continue;
      const onRing = (r >= 0 && r <= 6 && (c === 0 || c === 6))
                  || (c >= 0 && c <= 6 && (r === 0 || r === 6));
      const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      m[rr][cc] = onRing || inCore ? 1 : 0;
    }
  }
}

function placeFunctionPatterns(m, version) {
  const size = m.length;
  placeFinder(m, 0, 0);
  placeFinder(m, 0, size - 7);
  placeFinder(m, size - 7, 0);

  /* Timing: the alternating row and column at index 6. */
  for (let i = 8; i < size - 8; i += 1) {
    const bit = i % 2 === 0 ? 1 : 0;
    if (m[6][i] === null) m[6][i] = bit;
    if (m[i][6] === null) m[i][6] = bit;
  }

  for (const r of ALIGN_POS[version]) {
    for (const c of ALIGN_POS[version]) {
      /* The three that would sit on a finder are left out - but only
         those three. Testing "is this cell already taken" instead also
         threw away the patterns that sit on the timing line at index 6,
         which are real and which every version from 7 up has. */
      const nearFinder = (r <= 8 && c <= 8)
                      || (r <= 8 && c >= size - 9)
                      || (r >= size - 9 && c <= 8);
      if (nearFinder) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const edge = Math.max(Math.abs(dr), Math.abs(dc));
          m[r + dr][c + dc] = (edge === 1) ? 0 : 1;
        }
      }
    }
  }

  m[size - 8][8] = 1;                              /* the lone dark module */

  /* Version information, two copies, for version 7 and up. */
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i += 1) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const bit = (bits >>> i) & 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      m[r][c] = bit;
      m[c][r] = bit;
    }
  }
}

/** Which cells are reserved: function patterns plus the format strips. */
function reservedMask(version) {
  const size = sizeOf(version);
  const m = blankMatrix(size);
  placeFunctionPatterns(m, version);
  for (let i = 0; i < 9; i += 1) {
    if (m[8][i] === null) m[8][i] = 0;
    if (m[i][8] === null) m[i][8] = 0;
  }
  for (let i = 0; i < 8; i += 1) {
    if (m[8][size - 1 - i] === null) m[8][size - 1 - i] = 0;
    if (m[size - 1 - i][8] === null) m[size - 1 - i][8] = 0;
  }
  return m;
}

function placeData(m, reserved, codewords) {
  const size = m.length;
  let bitIndex = 0;
  const nextBit = () => {
    const byte = codewords[bitIndex >> 3];
    const bit = byte === undefined ? 0 : (byte >>> (7 - (bitIndex & 7))) & 1;
    bitIndex += 1;
    return bit;
  };

  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;                    /* the timing column */
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let k = 0; k < 2; k += 1) {
        const col = right - k;
        if (reserved[row][col] !== null) continue;
        m[row][col] = nextBit();
      }
    }
    upward = !upward;
  }
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
];

function applyMask(m, reserved, maskIndex) {
  const out = m.map((row) => row.slice());
  const fn = MASKS[maskIndex];
  for (let r = 0; r < out.length; r += 1) {
    for (let c = 0; c < out.length; c += 1) {
      if (reserved[r][c] !== null) continue;
      if (fn(r, c)) out[r][c] ^= 1;
    }
  }
  return out;
}

function placeFormat(m, maskIndex) {
  const size = m.length;
  const data = (0b00 << 3) | maskIndex;            /* 00 is level M */
  let rem = data;
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0b101010000010010;

  for (let i = 0; i < 15; i += 1) {
    const bit = (bits >>> i) & 1;
    /* The copy that wraps the top-left finder: down column 8 first, then
       along row 8, skipping the timing line at index 6. */
    if (i < 6) m[i][8] = bit;
    else if (i === 6) m[7][8] = bit;
    else if (i === 7) m[8][8] = bit;
    else if (i === 8) m[8][7] = bit;
    else m[8][14 - i] = bit;
    /* And the copy split between the other two finders. The lone dark
       module at m[size - 8][8] sits between the halves and is not part
       of either. */
    if (i < 8) m[8][size - 1 - i] = bit;
    else m[size - 15 + i][8] = bit;
  }
}

/* The four penalty rules, which decide which mask to keep. */
function penalty(m) {
  const n = m.length;
  let score = 0;

  const runScore = (line) => {
    let total = 0;
    let run = 1;
    for (let i = 1; i <= line.length; i += 1) {
      if (i < line.length && line[i] === line[i - 1]) { run += 1; continue; }
      if (run >= 5) total += 3 + (run - 5);
      run = 1;
    }
    return total;
  };
  for (let r = 0; r < n; r += 1) {
    score += runScore(m[r]);
    score += runScore(m.map((row) => row[r]));
  }

  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  }

  const BAD = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const BAD2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  const hasAt = (line, i, pat) => pat.every((p, k) => line[i + k] === p);
  const patScore = (line) => {
    let total = 0;
    for (let i = 0; i + 11 <= line.length; i += 1) {
      if (hasAt(line, i, BAD) || hasAt(line, i, BAD2)) total += 40;
    }
    return total;
  };
  for (let r = 0; r < n; r += 1) {
    score += patScore(m[r]);
    score += patScore(m.map((row) => row[r]));
  }

  let dark = 0;
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) dark += m[r][c];
  const pct = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

/**
 * Encode `text`, returning a square array of 0/1 rows.
 * 1 is a dark module.
 */
export function encode(text) {
  const bytes = toBytes(String(text));
  const version = pickVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const reserved = reservedMask(version);

  const base = blankMatrix(sizeOf(version));
  placeFunctionPatterns(base, version);
  for (let r = 0; r < base.length; r += 1) {
    for (let c = 0; c < base.length; c += 1) {
      if (reserved[r][c] !== null && base[r][c] === null) base[r][c] = reserved[r][c];
    }
  }
  placeData(base, reserved, codewords);

  let best = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = applyMask(base, reserved, mask);
    placeFormat(candidate, mask);
    const score = penalty(candidate);
    if (score < bestScore) { bestScore = score; best = candidate; }
  }
  return best;
}

/**
 * The UPI payment string a scanner expects.
 *
 * The amount is fixed into the code so the customer cannot mistype it,
 * and the transaction note carries the invoice number so the shop can
 * match the credit to the bill in their passbook.
 */
export function upiUri({ upiId, payeeName, amount, note }) {
  const id = String(upiId || '').trim();
  if (!id || id.indexOf('@') === -1) {
    throw new Error('A UPI ID looks like yourshop@okaxis.');
  }
  const parts = ['pa=' + encodeURIComponent(id)];
  if (payeeName) parts.push('pn=' + encodeURIComponent(String(payeeName).slice(0, 50)));
  const value = Number(amount);
  if (value > 0) {
    parts.push('am=' + value.toFixed(2));
    /* Without this a payer app lets the amount be edited, which defeats
       the point of showing the code at all. */
    parts.push('cu=INR');
  }
  if (note) parts.push('tn=' + encodeURIComponent(String(note).slice(0, 50)));
  return 'upi://pay?' + parts.join('&');
}

/** Draw a matrix onto a canvas, `scale` device pixels per module. */
export function toCanvas(matrix, scale = 6, quiet = 4) {
  const n = matrix.length;
  const px = (n + quiet * 2) * scale;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#000';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (!matrix[r][c]) continue;
      ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
  }
  return canvas;
}

/**
 * A matrix as an SVG string.
 *
 * A canvas has to be drawn before it shows anything, and inside a print
 * iframe it is not reliably rasterised before the dialog opens - which
 * is a square of blank paper where the code should be. SVG is part of
 * the document, so what the screen shows is what the printer gets, and
 * it stays sharp at any size.
 */
export function toSvg(matrix, px = 160, quiet = 4) {
  const n = matrix.length;
  if (!n) return '';
  const side = n + quiet * 2;
  let dots = '';
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r][c]) dots += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}"`
    + ` width="${px}" height="${px}" shape-rendering="crispEdges">`
    + `<rect width="${side}" height="${side}" fill="#fff"/>`
    + `<g fill="#000">${dots}</g></svg>`;
}

/** Everything at once: a canvas showing a UPI payment code. */
export function upiCanvas(opts, scale = 6) {
  return toCanvas(encode(upiUri(opts)), scale);
}
