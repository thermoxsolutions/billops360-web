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

Both copies install a Sheets mock, so both of them prove the handlers
work *on Apps Script*. Neither runs the path a customer is actually on,
where `SpreadsheetApp` is a stub that throws and a shop's database is
the Durable Object the request is already inside. Sign-up went straight
at `SpreadsheetApp` and nothing here noticed until a shopkeeper typed
the code from their email and was told a tenant is a database, not a
spreadsheet. That path has its own test now:

    node ../cloudflare/tools/t-signup.mjs   a whole sign-up, real shims,
                                            and the paths that used to
                                            reach for Drive

Anything new that touches how a shop is created or where its data lives
belongs there as well as here, because a green run on this side says
nothing about the side that is deployed.

`node demo/build/build.cjs --check` says whether the website demo still runs the
same handlers as `backend/`. If not, `node demo/build/build.cjs` rebuilds it.
