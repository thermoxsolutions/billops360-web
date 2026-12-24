# Tests

These run against the backend in `../backend` (Apps Script) and, through
`../cloudflare`, against the SQLite port.

    node harness.js        routes, schema and error codes
    node e2e.js            394 end-to-end tests against the Sheets backend
    node smoke.mjs         the frontend, in jsdom
    node check-imports.mjs every helper used is imported
    node check-scroll.mjs  nothing is laid out so it cannot be scrolled

The same `e2e.js` is reused by `../cloudflare` with only the repository
swapped, which is how the port was shown not to change behaviour. Its
test bodies are read verbatim, so edit them here and both sides follow.
