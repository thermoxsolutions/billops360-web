const fs = require('fs');
const nodePath = require('path');
global.__req = require;
/* The harness is read as text and evaluated, so the names a module
   normally gets for free are not there. It is also read by its own
   path rather than by the current folder, so this runs from anywhere. */
global.__dirname = __dirname;
global.require = require;
const h = fs.readFileSync(nodePath.join(__dirname, 'harness.js'), 'utf8')
  .split('// ---- 1. route integrity ----')[0]
  .replace(/require\(/g, '__req(');
(0, eval)(h);
const routes = ROUTES_();
const map = {};
for (const action of Object.keys(routes)) {
  const r = routes[action];
  const entry = { auth: r.auth };
  if (r.roles) entry.roles = r.roles.slice();
  if (r.write) entry.write = true;
  if (r.module) entry.module = r.module;
  map[action] = entry;
}
const header = `/*************************************************************************
 * TX360 - routes.js  (AUTO-GENERATED - do not edit by hand)
 * -----------------------------------------------------------------------
 * Ye file backend ke ROUTES_() se banti hai, taaki UI bilkul wahi cheezein
 * dikhaye jo server actually allow karta hai.
 *
 * Dobara banane ke liye:  node verify/gen-routes-js.js
 *
 *   auth   : 'none' | 'session' | 'super'
 *   roles  : allowed tenant roles (field na ho to sabhi tenant roles)
 *   write  : true = soft-lock (trial khatam) par block ho jata hai
 *   module : feature flag jo tenant ke liye on hona chahiye
 *************************************************************************/

export const ROUTES = `;
const body = JSON.stringify(map, null, 2);
const footer = `;

export const TENANT_ROLES = ${JSON.stringify(TENANT_ROLES)};

/* The screens an owner may switch off for one member of staff, generated
   from the backend's own list so the two cannot drift. */
export const DENIABLE_SCREENS = ${JSON.stringify(deniableScreens_())};

/* What a tick against a screen opens up for somebody whose role would not
   have covered it. */
export const SCREEN_GRANTS = ${JSON.stringify(SCREEN_GRANTS, null, 2)};

export const ROLE_LABEL = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  CASHIER: 'Cashier',
  WAITER: 'Waiter',
  KITCHEN: 'Kitchen',
  DELIVERY: 'Delivery',
  PARKING_OP: 'Parking Operator',
  CONDUCTOR: 'Conductor',
  ACCOUNTANT: 'Accountant',
  SUPER_ADMIN: 'Super Admin'
};

export default ROUTES;
`;
/* A role with no label here shows the raw enum in the sidebar and the
   staff list - 'DELIVERY' instead of 'Delivery' - which is how the
   delivery role first reached a screen. Refuse to generate a file that
   would do that again. */
const labelled = (out0) => {
  const m = out0.match(/export const ROLE_LABEL = \{([\s\S]*?)\};/);
  const have = m ? [...m[1].matchAll(/(\w+):/g)].map((x) => x[1]) : [];
  return TENANT_ROLES.filter((r) => !have.includes(r));
};

const out = header + body + footer;
const unlabelled = labelled(out);
if (unlabelled.length) {
  console.error('ROLE_LABEL is missing: ' + unlabelled.join(', '));
  process.exit(1);
}
fs.writeFileSync(nodePath.join(__dirname, '..', 'assets', 'js', 'routes.js'), out);
console.log('routes.js written:', Object.keys(map).length, 'actions,', out.length, 'chars');

/* ---- consts.js ---- */
const consts = `/*************************************************************************
 * TX360 - consts.js  (AUTO-GENERATED - do not edit by hand)
 * -----------------------------------------------------------------------
 * Backend ke Code_Config.gs se nikale gaye constants, taaki dropdowns aur
 * validation dono taraf bilkul same rahein.
 *
 * Dobara banane ke liye:  node verify/gen-routes-js.js
 *************************************************************************/

export const BUSINESS_TYPES = ${JSON.stringify(BUSINESS_TYPES, null, 2)};

export const UNITS = ${JSON.stringify(UNITS, null, 2)};

export const PARKING_CATEGORIES = ${JSON.stringify(PARKING_CATEGORIES, null, 2)};

export const KOT_STATIONS = ${JSON.stringify(KOT_STATIONS, null, 2)};

export const TENANT_STATUS = ${JSON.stringify(TENANT_STATUS, null, 2)};

export const CODE = ${JSON.stringify(CODE, null, 2)};

export const GST_STATES = ${JSON.stringify(GST_STATES, null, 2)};

/** GST_STATES maps a state_code to its name */
export const STATE_NAME = GST_STATES;

export const STATE_OPTIONS = Object.keys(GST_STATES)
  .sort()
  .map((code) => ({ value: code, label: code + ' - ' + GST_STATES[code] }));

export const BUSINESS_TYPE_LABEL = {
  RETAIL: 'Retail / Kirana / Shop',
  RESTAURANT: 'Restaurant / Dhaba / Cafe',
  PARKING: 'Parking',
  ALL_IN_ONE: 'All-in-one (teeno)'
};

export const BUSINESS_TYPE_OPTIONS = BUSINESS_TYPES.map((code) => ({
  value: code,
  label: BUSINESS_TYPE_LABEL[code] || code
}));

export const UNIT_OPTIONS = UNITS.map((code) => ({ value: code, label: code }));

export const PARKING_CATEGORY_OPTIONS = PARKING_CATEGORIES.map((c) => (
  typeof c === 'string' ? { value: c, label: c } : { value: c.code, label: c.name || c.code }
));

export const STATION_OPTIONS = KOT_STATIONS.map((s) => (
  typeof s === 'string' ? { value: s, label: s } : { value: s.code, label: s.name || s.code }
));
`;
fs.writeFileSync(nodePath.join(__dirname, '..', 'assets', 'js', 'consts.js'), consts);
console.log('consts.js written:', consts.length, 'chars');
console.log('  business types:', BUSINESS_TYPES.length, '| units:', UNITS.length,
            '| states:', GST_STATES.length, '| parking cats:', PARKING_CATEGORIES.length,
            '| stations:', KOT_STATIONS.length);
