/*************************************************************************
 * BillOps360 - consts.js  (AUTO-GENERATED - do not edit by hand)
 * -----------------------------------------------------------------------
 * Backend ke Code_Config.gs se nikale gaye constants, taaki dropdowns aur
 * validation dono taraf bilkul same rahein.
 *
 * Dobara banane ke liye:  node verify/gen-routes-js.js
 *************************************************************************/

export const BUSINESS_TYPES = [
  "RETAIL",
  "RESTAURANT",
  "PARKING",
  "BUS",
  "ALL_IN_ONE"
];

export const UNITS = [
  "pcs",
  "kg",
  "gm",
  "ltr",
  "ml",
  "box",
  "pkt",
  "dozen"
];

export const PARKING_CATEGORIES = [
  "2W",
  "3W",
  "4W",
  "SUV",
  "HEAVY",
  "EV"
];

export const KOT_STATIONS = [
  "KITCHEN",
  "TANDOOR",
  "BAR",
  "BAKERY"
];

export const TENANT_STATUS = {
  "TRIAL": "TRIAL",
  "ACTIVE": "ACTIVE",
  "EXPIRED": "EXPIRED",
  "SUSPENDED": "SUSPENDED"
};

export const CODE = {
  "OK": "OK",
  "UNAUTHORIZED": "UNAUTHORIZED",
  "FORBIDDEN": "FORBIDDEN",
  "TRIAL_EXPIRED": "TRIAL_EXPIRED",
  "SUSPENDED": "SUSPENDED",
  "RATE_LIMITED": "RATE_LIMITED",
  "VALIDATION_ERROR": "VALIDATION_ERROR",
  "SERVER_ERROR": "SERVER_ERROR",
  "CONFLICT": "CONFLICT",
  "NOT_FOUND": "NOT_FOUND"
};

export const GST_STATES = {
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Other Country",
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh"
};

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
