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

## Speed, measured

`npm run bench` seeds a shop with a year of trade — 36,500 bills,
182,500 bill lines, 12,410 kitchen tickets — and times what staff
actually do. An empty database answers everything instantly, which is
why benchmarking one tells you nothing.

| | before | after |
|---|---|---|
| open the floor plan | 135 ms | **1.8 ms** |
| open the bills list | 782 ms | **3.9 ms** |
| run the day report | 830 ms | **4.3 ms** |
| open the kitchen screen | 3.0 ms | 3.6 ms |
| cut a bill | 9.2 ms | 10.5 ms |
| **five screens, back to back** | **921 ms** | **10 ms** |

The fix was not cleverness, it was asking the right question. Every
list and report in this product is "the bills for this range", and on a
Sheet the only way to answer that was to read every bill the shop had
ever cut and throw almost all of them away in JavaScript. There are 20
such reads. They now go through `repo.between()` and `repo.whereIn()`,
which on SQLite become indexed queries and on Sheets fall back to
exactly what the callers used to do inline — so one source of truth
still runs on both.

At three years of trade (109,500 bills) the same five screens take
20 ms. Before, one year already took 921 ms and three would have taken
roughly three times that: the work used to grow with the shop's whole
history, and now it grows with the range being asked for.

## Tests

    npm test

- **21** hash and date shims, checked byte-for-byte against Node's
  crypto, including the iterated salted hash at 120 rounds. This is what
  guarantees a password stored by the Apps Script version still verifies
  after the move.
- **15** end-to-end through the real bundle: sign in, add a product, cut
  a bill, check the GST split, replay for idempotency, confirm invoice
  numbers run on without a gap.
- **20** routing: which shop a request goes to, what a super admin's
  fan-out adds up to, and that a shop session cannot run super-admin
  work. Send a request to the wrong shop and somebody sees another
  shop's takings, so this is worth testing even though the Worker
  itself cannot run here.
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

## The super admin

Each shop is its own object, so there is no single place to ask "how
are all the shops doing". `src/routing.js` is that place:

- questions that span shops (`admin_overview`, `admin_tenants_list`,
  the ledger, orders and tickets) are asked of every shop and merged —
  lists join, numbers add up, and **a shop that could not answer is
  named rather than dropped**, because a total that quietly left a shop
  out is worse than no total;
- work aimed at one shop goes only to that shop;
- the shared catalogue (plans, modules, token types) is written once in
  the admin object and pushed to every shop, so each one can still read
  it without leaving its own object;
- closing a shop removes it from the directory, so nobody can sign in
  to something that has been shut.

The super admin's own credentials stay where they always were: in the
Worker's secrets, never in any shop's data.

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

   `keep_vars = true` is set, so variables added in the dashboard
   survive a deploy. Without it wrangler replaces them with whatever
   the config lists, and a setting added through the dashboard
   disappears the next time anybody pushes.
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

## Sending the verification code

A sign-up asks for a code by email, and until these are set nothing is
sent: the message is written to a variable and dropped, so nobody can
finish opening an account. The Worker logs `MAIL NOT SENT` for every one
of them rather than failing quietly.

    wrangler secret put MAIL_KEY     # the provider's API key
    wrangler secret put MAIL_FROM    # e.g. BillOps360 <no-reply@yourdomain.in>

The default provider is Resend, which is one POST and a free tier of
3,000 messages a month. Any provider that takes the same JSON works by
also setting `MAIL_ENDPOINT`.

`MAIL_FROM` has to be a domain the provider has verified. A sender it
does not know is refused, and the Worker logs `MAIL REFUSED` with the
provider's own reason.

## Taking money for a plan

Three secrets, all from the Razorpay dashboard, and they are three
different values. Using one where another belongs fails closed.

    wrangler secret put RAZORPAY_KEY_ID          # publishable; it goes into the page
    wrangler secret put RAZORPAY_KEY_SECRET      # signs the checkout; never leaves here
    wrangler secret put RAZORPAY_WEBHOOK_SECRET  # signs the webhook body

Until `RAZORPAY_KEY_ID` is set the checkout is a clearly-labelled
simulation that takes no money, so nothing pretends a payment happened.

In the Razorpay dashboard add a webhook for the event
`payment.captured`, pointing at:

    https://<your worker>/__pay/razorpay

Without it, a payment that completes after the customer closes the
browser - they switched apps, the phone died, UPI took its time - is
taken and the plan never turns on. That is the worst thing this system
can do, so the webhook is not optional.

The price is the server's, read from the plan the super admin set. The
browser never sends an amount, and a payment smaller than the plan is
refused. `checkout_webhook` is refused on the public endpoint, because
it turns a plan on and carries no session: only the Worker calls it,
after checking the signature over the raw body.
