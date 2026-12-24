// Minimal in-memory Google Sheets mock, enough for Repo_() and the full flows.
/**
 * Asli Google Sheets ek date-jaisi string ko apne aap Date value bana deta
 * hai, aur padhne par wahi Date wapas aata hai - string nahi. Mock yahi
 * karta hai, warna aise bug test mein kabhi nahi pakde jaayenge.
 */
function coerceLikeSheets(v) {
  if (typeof v !== 'string') return v;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return new Date(v + 'T00:00:00+05:30');
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(v)) {
    return new Date(v + '+05:30');
  }
  if (/^\d{2}:\d{2}:\d{2}$/.test(v)) {
    return new Date('1899-12-30T' + v + '+05:30');
  }
  return v;
}

function makeSheet(name) {
  const data = [];           // array of rows (arrays)
  let maxCols = 26;
  const api = {
    _name: name,
    getName: () => name,
    getLastRow: () => {
      for (let r = data.length - 1; r >= 0; r--) {
        if (data[r] && data[r].some(v => v !== '' && v !== null && v !== undefined)) return r + 1;
      }
      return 0;
    },
    getLastColumn: () => {
      let last = 0;
      data.forEach(row => { if (!row) return;
        for (let c = row.length - 1; c >= 0; c--) {
          if (row[c] !== '' && row[c] !== null && row[c] !== undefined) { last = Math.max(last, c + 1); break; }
        } });
      return last;
    },
    getMaxColumns: () => maxCols,
    setFrozenRows: () => api,
    deleteColumns: (start, count) => {
      /* Sheets really removes the cells and shifts the rest left. The mock
         used to only shrink the column count, so a test could not show
         what happens to a sheet that is genuinely missing a column. */
      data.forEach((row) => { if (row) row.splice(start - 1, count); });
      maxCols = Math.max(1, maxCols - count);
      return api;
    },
    deleteColumn: (col) => api.deleteColumns(col, 1),
    insertColumnsAfter: (col, count) => { maxCols += count; return api; },
    deleteRow: (r) => { data.splice(r - 1, 1); return api; },
    getRange: (row, col, numRows = 1, numCols = 1) => ({
      getValues: () => {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const src = data[row - 1 + r] || [];
          const line = [];
          for (let c = 0; c < numCols; c++) {
            const v = src[col - 1 + c];
            line.push(v === undefined ? '' : v);
          }
          out.push(line);
        }
        return out;
      },
      setValues: (vals) => {
        vals.forEach((line, r) => {
          const ri = row - 1 + r;
          if (!data[ri]) data[ri] = [];
          line.forEach((v, c) => { data[ri][col - 1 + c] = coerceLikeSheets(v); });
        });
        maxCols = Math.max(maxCols, col - 1 + numCols);
        return api;
      },
      setFontWeight: () => api.getRange(row, col, numRows, numCols),
      setBackground: () => api.getRange(row, col, numRows, numCols),
      setFontColor: () => api.getRange(row, col, numRows, numCols),
    }),
  };
  // chainable formatting
  const r = api.getRange;
  api.getRange = (...a) => {
    const range = r(...a);
    range.setFontWeight = () => range; range.setBackground = () => range; range.setFontColor = () => range;
    return range;
  };
  return api;
}

function makeSpreadsheet(id, name) {
  const sheets = [makeSheet('Sheet1')];
  return {
    getId: () => id,
    getName: () => name,
    getSheets: () => sheets,
    getSheetByName: n => sheets.find(s => s._name === n) || null,
    insertSheet: n => { const s = makeSheet(n); sheets.push(s); return s; },
    deleteSheet: s => { const i = sheets.indexOf(s); if (i >= 0) sheets.splice(i, 1); },
  };
}

const BOOKS = {};
let seq = 0;
module.exports = {
  SpreadsheetApp: {
    create: (name) => { const id = 'SS' + (++seq); BOOKS[id] = makeSpreadsheet(id, name); return BOOKS[id]; },
    openById: (id) => { if (!BOOKS[id]) throw new Error('No sheet ' + id); return BOOKS[id]; },
  },
  BOOKS,
};
