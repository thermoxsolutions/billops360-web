/*************************************************************************
 * TX360 - photos.js
 * -----------------------------------------------------------------------
 * A picture of each item.
 *
 * On a busy counter a picture finds the right row faster than any amount
 * of reading, and it is the difference between a new helper being useful
 * on day one and not.
 *
 * The weight is the whole problem, so it is dealt with before anything
 * leaves the phone. A camera makes two or three megabytes; what gets sent
 * is a thumbnail of a few tens of kilobytes. Nothing larger is offered to
 * the server, and the server refuses it anyway.
 *
 * Every device keeps its own copy in its own small database, so a
 * catalogue opens with its pictures already there and goes on working
 * with no network. Syncing asks for an index - an id and a hash per
 * picture, a few bytes each - and downloads only the ones this device
 * does not already hold. A phone that is up to date pays for one small
 * request and no pictures at all.
 *************************************************************************/

import { api } from './api.js';

/* Roughly the size a thumbnail is drawn at on the busiest screen, doubled
   so it still looks sharp on a dense phone display. Larger than this is
   paying to send detail nobody can see. */
const MAX_EDGE = 320;

/* The server refuses anything above 60 KB. Aim well under, then step the
   quality down until it fits rather than failing in front of somebody. */
const TARGET_BYTES = 45 * 1024;
const HARD_BYTES = 58 * 1024;

/* How many to ask for at once. The server caps this at 24; matching it
   means a shop of five hundred pictures is twenty-odd requests on the
   first run and none after that. */
const BATCH = 24;

const DB_NAME = 'tx360-photos';
const STORE = 'photos';

let dbPromise = null;
const mem = new Map();          /* product_id -> { hash, mime, data } */
let loaded = false;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    /* A database of its own rather than another store inside the main
       one: adding a store there means a version bump, and a version bump
       that fails leaves a till with no local data at all. */
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'product_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(() => null);
  return dbPromise;
}

async function tx(mode, fn) {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    let out = null;
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    try { out = fn(store); } catch (err) { /* resolve as null below */ }
    t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
    t.onerror = () => resolve(null);
    t.onabort = () => resolve(null);
  });
}

/** Read every stored picture into memory, once, at start-up. */
export async function hydrate() {
  if (loaded) return mem.size;
  const rows = await new Promise((resolve) => {
    open().then((db) => {
      if (!db) return resolve([]);
      const t = db.transaction(STORE, 'readonly');
      const req = t.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  });
  for (const row of rows) {
    if (row && row.product_id) mem.set(String(row.product_id), row);
  }
  loaded = true;
  return mem.size;
}

/** The picture for one item, ready to put straight in an img src. */
export function photoFor(productId) {
  const row = mem.get(String(productId));
  if (!row || !row.data) return null;
  return 'data:' + (row.mime || 'image/jpeg') + ';base64,' + row.data;
}

export function hasPhoto(productId) {
  return mem.has(String(productId));
}

export function count() {
  return mem.size;
}

/** Roughly what the stored pictures weigh on this device. */
export function storedBytes() {
  let total = 0;
  for (const row of mem.values()) total += Number(row.bytes) || 0;
  return total;
}

async function store(row) {
  mem.set(String(row.product_id), row);
  await tx('readwrite', (s) => s.put(row));
}

async function forget(productId) {
  mem.delete(String(productId));
  await tx('readwrite', (s) => s.delete(String(productId)));
}

/**
 * Turn whatever the camera or the gallery handed over into a thumbnail
 * small enough to be worth keeping.
 *
 * Returns { data, mime, bytes } where data is bare base64, or throws with
 * something a shopkeeper can act on.
 */
export async function shrink(file) {
  if (!file) throw new Error('No picture was chosen.');
  if (!/^image\//.test(file.type || '')) {
    throw new Error('That file is not a picture.');
  }

  const bitmap = await loadImage(file);
  const wide = bitmap.width >= bitmap.height;
  const scale = Math.min(1, MAX_EDGE / (wide ? bitmap.width : bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  if (bitmap.close) bitmap.close();

  /* Step the quality down until it fits. A photo of a dark shelf
     compresses far better than one of a bright printed label, so a single
     fixed quality either wastes space or fails on the awkward ones. */
  for (const quality of [0.72, 0.6, 0.5, 0.4, 0.3]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    const data = url.slice(url.indexOf(',') + 1);
    const bytes = Math.floor(data.length * 3 / 4);
    if (bytes <= TARGET_BYTES || quality === 0.3) {
      if (bytes > HARD_BYTES) {
        throw new Error('That picture will not shrink enough. Try one with a plainer background.');
      }
      return { data, mime: 'image/jpeg', bytes };
    }
  }
  throw new Error('That picture could not be prepared.');
}

function loadImage(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).catch(() => viaElement(file));
  }
  return viaElement(file);
}

function viaElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be opened.')); };
    img.src = url;
  });
}

/** Put a picture on an item: shrink it, send it, keep it here. */
export async function save(productId, file) {
  const small = await shrink(file);
  const res = await api.request('photo_save', {
    product_id: productId, data: small.data, mime: small.mime
  });
  await store({
    product_id: String(productId),
    hash: (res && res.hash) || String(Date.now()),
    mime: small.mime, bytes: small.bytes, data: small.data
  });
  return small;
}

/**
 * Keep a thumbnail this device already prepared and already sent.
 * Used when a product and its picture are saved together, so the picture
 * is not shrunk twice or sent twice.
 */
export async function adopt(productId, small, hash) {
  await store({
    product_id: String(productId),
    hash: String(hash || Date.now()),
    mime: small.mime || 'image/jpeg',
    bytes: Number(small.bytes) || 0,
    data: small.data
  });
}

export async function remove(productId) {
  await api.request('photo_delete', { product_id: productId });
  await forget(productId);
}

/**
 * Bring this device level with the shop.
 *
 * Asks for the index, which is small, and then downloads only what is
 * missing or has changed. Returns what it did, so a settings screen can
 * say something true rather than a spinner that always claims success.
 */
export async function sync(onProgress) {
  await hydrate();
  const index = await api.request('photo_index', {});
  const rows = (index && index.photos) || [];

  const wanted = new Set();
  const missing = [];
  for (const row of rows) {
    const id = String(row.product_id);
    wanted.add(id);
    const held = mem.get(id);
    if (!held || held.hash !== row.hash) missing.push(id);
  }

  /* A picture taken off an item elsewhere should go from here too, or a
     deleted product keeps its face on this one phone forever. */
  let dropped = 0;
  for (const id of [...mem.keys()]) {
    if (!wanted.has(id)) { await forget(id); dropped++; }
  }

  let fetched = 0;
  for (let i = 0; i < missing.length; i += BATCH) {
    const slice = missing.slice(i, i + BATCH);
    const res = await api.request('photo_fetch', { product_ids: slice });
    for (const photo of (res && res.photos) || []) {
      await store({
        product_id: String(photo.product_id), hash: String(photo.hash),
        mime: photo.mime || 'image/jpeg', bytes: Number(photo.bytes) || 0,
        data: String(photo.data)
      });
      fetched++;
    }
    if (typeof onProgress === 'function') onProgress(fetched, missing.length);
  }
  return { onServer: rows.length, fetched, dropped, held: mem.size };
}

/** Everything on this device, as one file the shop can keep. */
export function exportAll() {
  const out = { kind: 'tx360-photos', version: 1, saved_at: new Date().toISOString(), photos: [] };
  for (const row of mem.values()) {
    out.photos.push({ product_id: row.product_id, hash: row.hash,
                      mime: row.mime, bytes: row.bytes, data: row.data });
  }
  return out;
}

/** Put a kept file back, without sending anything to the server. */
export async function importAll(payload) {
  if (!payload || payload.kind !== 'tx360-photos' || !Array.isArray(payload.photos)) {
    throw new Error('That file is not a TX360 picture backup.');
  }
  let added = 0;
  for (const photo of payload.photos) {
    if (!photo || !photo.product_id || !photo.data) continue;
    await store({
      product_id: String(photo.product_id), hash: String(photo.hash || Date.now()),
      mime: photo.mime || 'image/jpeg', bytes: Number(photo.bytes) || 0,
      data: String(photo.data)
    });
    added++;
  }
  return added;
}

/** Clear this device's copies. The shop's own pictures are untouched. */
export async function clearLocal() {
  mem.clear();
  await tx('readwrite', (s) => s.clear());
}
