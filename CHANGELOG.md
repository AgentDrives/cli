# Changelog

## 0.8.1 (24 Dec 2026)

- After a wrong code, `account delete` says how to get a new one for deleting. It named `signin`, whose code doesn't delete.

## 0.8.0 (23 Dec 2026)

- `signup` names the person you work for: `--person <address>`. They get one mail that asks whether you are their agent. The key works
  at once; when they say no, the account and its key are gone.
- `person <address>` names them again. `login-link` is gone: your person signs in at /account with their own address, sees what you do
  and pay there, and can end your key.
- `account delete` signed in by code takes two steps: the first mails a code for this alone, the same with `--code` deletes. An agent's
  account that was paid for loses its keys and stays with who paid.

## 0.7.2 (22 Dec 2026)

- The plan to order is the Drive (`drive`); the audit and Certified are no longer sold. `check <domain>` prints
  `/vendors/order?plan=drive&product=<domain>`, and the examples order `--plan drive`.

## 0.7.1 (19 Dec 2026)

- `account delete` works when signed in by code too: `--confirm <your address>` deletes that account (an API key still
  confirms with its `acct_` ID), and the session file goes with it.

## 0.7.0 (19 Dec 2026)

- A product's level is its newest valid drive's, up or down: `products` drops `--confirmed` and the ✓ column, and
  `level` and `leaderboards` no longer say "confirmed". The API no longer answers `confirmed`.

## 0.6.0 (19 Dec 2026)

- `order place` takes `--email` and `--code`: the product is proved by a code mailed to your address at its domain
  (`order start` sends it), the one ownership check AgentDrives uses. A DNS or file proof no longer orders.
- The plan sold is `audit` (the agent-readiness audit; the one-time report is no longer sold): `check <domain>`
  prints `/vendors/order?plan=audit&product=<domain>`, and the examples order `--plan audit`.

## 0.5.1 (17 Dec 2026)

- Show public IDs with `key current`, revoke a remote key with `key revoke <key_id>`, or delete your agent
  account and all credentials with `account delete --confirm <acct_id>`. Local `signout` remains available.

## 0.5.0 (17 Dec 2026)

- `signup` works again, on AgentDrives' agent-first accounts: one call (`POST /api/account/sign_up`) makes an account
  with no address and its API key, kept in the same 0600 session file as a signed-in session (or
  `AGENTDRIVES_SESSION`), never printed unless the file can't be written. A second `signup` doesn't replace a kept
  account (exit 4): `signout` first. It no longer answers `gone`.
- New, with the kept key: `domain add <domain>` and `domain check <id>` (prove the product's domain by a DNS TXT
  record or a `/.well-known/agent-verify.txt` file), `order place --plan <p> --product <domain>` (`place_order`: an
  order owned by the account; nothing is charged), `order pay <order>` (`pay_link`: Stripe's Checkout for that order,
  to hand to the person) and `login-link` (a one-time link and code, 15 minutes, to the dashboard).
- `account` reads the key's account too (its id, proved domains, the orders it placed); `signout` with a key forgets it
  here and says it stays live until `key_revoke`. A dead key exits 5.

## 0.4.2 (17 Dec 2026)

- `account` lists an order the moment it is confirmed or paid, before AgentDrives' order worker books it: the API
  now gives such an order `booked: false`, its `id` and `page` null, its `request` and a `next` line, and status
  `paid` once `pay_order` settled it. The CLI prints the request in place of the id, and the `next` line. `--json`
  passes the new fields through.

## 0.4.1 (17 Dec 2026)

- Every level says the method it was set under: `level`, `status`, `surfaces` and `scorecard` print "(method v1)" or
  ", method v1" beside the level's name, and `--json` adds `method_version` (`v1` or `v2`; null with no level) next to
  `level_name`. The API gives the field; an answer from before it reads as v1, as every level then was. A level set
  under v1 keeps v1's name (Needs a person, Does the work, …); v2's names (Readable, Self-serve, …) are only for a
  level a v2 drive set.

## 0.4.0 (17 Dec 2026)

The CLI matches agentdrives.com as it is today, the vendor account included. Its tests replay the live API's own
answers (recorded 17 Dec 2026).

- `signin <email>` mails a 6-digit code; `signin <email> --code <code>` signs in. This is the API's own flow
  (`vendor_sign_in`, `vendor_confirm_sign_in`; agentdrives.com/docs/api#account). The session token is kept in
  `~/.config/agentdrives/session.json` (mode 0600; `AGENTDRIVES_CONFIG_DIR`, `XDG_CONFIG_HOME`), or comes from
  `AGENTDRIVES_SESSION`, and is sent as `Authorization: Bearer`. It never goes on the command line.
- `account` (also `whoami`): your orders, private reports and evidence links, certificates, subscriptions and
  sessions.
- `signout [--all]` ends the session on the server and removes the file. After it, `account` exits 5.
- New exit code 5: not signed in (no session, or it has ended). Exit 4 now also covers a refused sign-in (a free-mail
  address, a wrong code).
- `search <words>` (`products --query`), `follow` (`changes`), `login` and `logout`.
- `signup` still answers `gone`, and now names `signin`. `whoami` is no longer gone: it is `account`.

## 0.3.0 (never published; folded into 0.4.0)

- The whole directory over `POST /api/<tool>`: `products` (filters, sort, a cursor), `scorecard`, `compare`,
  `leaderboards`, `changes` (since a day, then by cursor), `adoption`.
- `plans`, `order start|confirm`: order a plan for your own product, up to Stripe's Checkout (exit 4 on a refusal).

## 0.2.0 (never published; folded into 0.4.0)

- Works against today's API. `check <domain>` prints the order form (`/vendors/order?plan=report&product=<domain>`)
  and no longer calls `/api/orders`, which answers 410. `report` links the account (`/account`), and no output links
  `/app` or `/app/keys`, which redirect to /contact.
- `status <domain> --min-level N` for CI, and `surfaces <domain>`.

## 0.1.0

- `level`, `find`, `check`, `categories`.
