# BillOps360 on Cloudflare Workers

The same backend, moved off Apps Script. Nothing in the 159 handlers
changed; what changed is what sits under them.

## Why it is shaped this way

Measured on the live Apps Script deployment: a warm request spent about
**250 ms in the handler, 0–8 ms reading the sheet, and ~2,400 ms on
Apps Script's own request overhead**. Making the handler faster was
never going to matter. Getting off that overhead is the whole point.

One **Durable Object per shop**, each owning one SQLite database that
holds both that shop's tables and its rows of the master tables.

Three things follow from that, and all three are why this design was
chosen over D1:

- **SQLite inside a Durable Object answers synchronously.** There are
  398 repository calls across 383 functions and not one `await`. On D1
  every one would have to become async, and a single missed `await`
  leaves a Promise where a row should be — `if (row)` on a Promise is
  always true, so a lookup that found nothing reads as success. In
  billing code that is not a risk worth taking.
- **A Durable Object handles one request at a time**, so gapless
  financial-year invoice numbering is safe by construction. The script
  lock is gone because what it prevented cannot happen.
- **Each shop's data is physically its own database.** No tenant id on
  every query, no row-level-security policy to get wrong.

## Layout

    src/worker.js            the Worker, the Tenant object, the Directory
    src/repo-sql.js          the repository, same surface, SQLite underneath
    src/appsscript-shims.js  Utilities, CacheService, LockService and friends
    src/backend-bundle.js    GENERATED - the handlers, bundled
    tools/                   build, tests, migration

`src/backend-bundle.js` is generated from `billing-ops-saas/backend/*.gs`
by `npm run build`. Edit the handlers there, never the bundle.

## Tests

    npm test

- **21** hash and date shims, checked byte-for-byte against Node's
  crypto, including the iterated salted hash at 120 rounds. This is what
  guarantees a password stored by the Apps Script version still verifies
  after the move.
- **15** end-to-end through the real bundle: sign in, add a product, cut
  a bill, check the GST split, replay for idempotency, confirm invoice
  numbers run on without a gap.
- **394** the existing suite, unchanged, run against SQLite. The test
  bodies are read from `verify/e2e.js` verbatim; only the repository is
  swapped. Three assertions that read a Sheet directly ask SQLite the
  same question instead.

## What is proven and what is not

Proven here: every handler behaves identically on SQLite, hashes match
byte-for-byte, and the production bundle works end to end.

**Not yet proven: the Cloudflare runtime itself.** This workspace has no
Cloudflare account and no network route to one, so nothing has been
deployed or timed on real Workers. The expected figure is 50–150 ms
against ~2,700 ms today, but it is an expectation until measured.

Also still to do: the super-admin screens that read across all shops.
Each shop is its own object now, so those need a fan-out through the
Directory rather than one query. Everything a shop itself does is done.

## Deploying

These steps need an account, so they are yours to run.

1. **Create a Cloudflare account** and add the Workers Paid plan ($5/mo).
   Durable Objects with SQLite work on the free plan too, but it caps
   storage at 5 GB for the whole account — fine to try, not to sell on.
2. `npm install -g wrangler && wrangler login`
3. Set the secrets — none of these ever go in a file:

       wrangler secret put SUPER_ADMIN_EMAIL
       wrangler secret put SUPER_ADMIN_PASS_HASH
       wrangler secret put SUPER_ADMIN_SALT
       wrangler secret put REPORT_FEED_KEY
       wrangler secret put WHATSAPP_CLOUD_TOKEN
       wrangler secret put WHATSAPP_PHONE_ID
       wrangler secret put ANTHROPIC_API_KEY

4. `npm run deploy`
5. Point the app at the new URL: `assets/js/config.js`, `API_URL`.

## Moving a shop across

    node tools/migrate.mjs --url <current-exec-url> \
      --email <owner-email> --password <owner-password> \
      --out ./migrated/TNT-10004.json

It reads through the live API, so it needs no Google credentials and
sees exactly what the app sees. **It deletes nothing.** Run it, check
the counts it prints against the shop's own screens, and only then
point that shop at the new backend. Keep the Sheets deployment running
until every shop is across and has had a week of quiet.

## Fifty shops

A shop doing 100 bills a day writes roughly 1,500 rows a day.

    50 shops × 1,500 rows   =  75,000 row writes a day
    50 shops × 2,000 calls  = 100,000 requests a day  (3M a month)
    50 shops × 50 MB a year =    2.5 GB a year, each in its own object

Workers Paid includes 10M requests a month, and Durable Objects are
unlimited in number at 10 GB each. Fifty shops sit inside the $5 plan
with room to spare; the first real cost is storage, years out.
