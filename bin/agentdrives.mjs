#!/usr/bin/env node
// agentdrives: look up how far an AI agent gets with a software product, from AgentDrives' test drives.
//   agentdrives level <domain|slug>                         one product: its level, where it stops, what an agent can do
//   agentdrives status <domain|slug> [--min-level N]        one line for CI: exit 1 when the live level is below N
//   agentdrives surfaces <domain|slug>                      its agent surfaces: tested or documented, source, date
//   agentdrives find "<task>" [--category C] [--self-serve]  products for a task, best first
//   agentdrives check <domain> [--open]                      the link to order a drive of a product, with its level if listed
//   agentdrives categories                                   the categories and the best level in each
//   agentdrives report [<order>]                             where an order and its report are: the account page
//   agentdrives products [filters] [--cursor C]              the whole directory (5,600+), filtered and paged by cursor
//   agentdrives scorecard <domain|slug>                      one product's full record: survey, history, evidence links
//   agentdrives compare <a> <b> [<c>] [--task T]             two or three products side by side
//   agentdrives leaderboards [--category C] [--top N]        each category's best, in the record's rank
//   agentdrives changes [--since DAY] [--cursor C]           what changed, oldest first; send the cursor back to follow
//   agentdrives adoption [--weeks N]                         the weekly survey numbers
//   agentdrives plans                                        what AgentDrives sells, with prices
//   agentdrives order start|confirm ...                      order a plan for your own product, up to Stripe's Checkout
//   agentdrives signup --person <address> [--name N]         an agent's own account and API key; the person it works for is asked by mail
//   agentdrives domain add <domain> | check <id>             prove the product's domain (DNS TXT or a /.well-known file)
//   agentdrives order place|pay ...                          order by API key, then Stripe's Checkout for your person
//   agentdrives person <address>                             names that person again
//   agentdrives signin <email> [--code C]                    the vendor account: a code mailed to the work address, then a session
//   agentdrives account                                      the signed-in account: orders, reports, certificates, subscriptions
//   agentdrives signout [--all]                              end the session (every session with --all) and forget it here
// Reading the directory takes no key. The account (signin, account, signout) is the sign-in by a mailed code that
// /docs/api#account describes: its session token goes to the API as Authorization: Bearer, kept in a 0600 file or
// AGENTDRIVES_SESSION (lib/session.mjs); signup keeps the agent account's API key there the same way (sign_up at
// /api/account/sign_up, AgentDrives' agent-first accounts). --json on every command. Exit codes: 0 ok, 1 an error or
// (status) a level below --min-level, 2 a usage error, 3 not in the directory (level, status, surfaces,
// scorecard), 4 refused (order, signin: an address outside the product's domain or a free-mail one, a wrong code),
// 5 not signed in (account, signout: no session, or it has ended). Every answer of the data is CC BY 4.0: --json keeps
// its attribution.
import { spawn } from "node:child_process";
import { client, ApiError, DEFAULT_BASE } from "../lib/api.mjs";
import { domainOf, isSlug, resolve, byName, lookAlikes, categoryOf, categories, selfServe, rankForTask } from "../lib/match.mjs";
import { summary, levelText, rowsText, surfacesOf, surfacesText, link, day, methodVersion } from "../lib/format.mjs";
import { VERSION } from "../lib/version.mjs";
import { loadSession, saveSession, forgetSession, sessionPath, isKey } from "../lib/session.mjs";

const CONFIG = "~/.config/agentdrives/session.json";
const HELP = `agentdrives ${VERSION}: how far an AI agent gets with a software product, from AgentDrives' test drives.

Usage
  agentdrives level <domain|slug>          A product's level (0-5), where the agent stops and what it can do
  agentdrives status <domain|slug>         One line for CI: the product's live level
      --min-level <0-5>                    Exit with code 1 when the level is below this
  agentdrives surfaces <domain|slug>       Its API, MCP, CLI, SDK, docs and payment, its level and issues found
  agentdrives find "<task>"                Products for a task, best level first
      --category <id|name>                 Only this category (see: agentdrives categories)
      --self-serve                         Only products an agent gets into on its own
      --limit <n>                          At most n products (default 10)
  agentdrives check <domain>               The link to order a full drive of a product and its private report
      --open                               Open the link in your browser
  agentdrives categories                   Every category, with its best level
  agentdrives report [<order>]             Where your orders and reports are on the web (agentdrives account here)

The whole directory
  agentdrives products                     Every product, driven or surveyed, best first, 25 a page (or: search <words>)
      --query <words>                      In its name, slug or domain
      --category <id>                      Only this category
      --min-level <0-5>, --max-level <0-5> Only driven products in this level range
      --driven, --not-driven               Driven or only surveyed
      --has <list>                         All of: llms_txt, openapi, mcp, mcp_open, mcp_oauth, cli, signup, pricing,
                                           free_tier, x402, no_bot_challenge (comma separated)
      --since <YYYY-MM-DD>                 Driven on or after this day
      --sort <rank|name|level|tested|surveyed>
      --limit <n>, --cursor <c>            Page size (up to 100); the next page's cursor, as the last page printed it
  agentdrives scorecard <domain|slug>      One product's full record: level, steps, ways in, survey, history, evidence
  agentdrives compare <a> <b> [<c>]        Two or three products side by side (--task <words>)
  agentdrives leaderboards                 Each category's best (--category <id>, --top <n>)
  agentdrives changes                      What changed, oldest first (--since <day>, --cursor <c>, --category, --product)
                                           (or: follow); send the printed cursor back to read only what's new
  agentdrives adoption                     The weekly survey numbers (--weeks <n>)

Order for your own product (nothing is charged before Stripe's Checkout)
  agentdrives plans                        The plans and their prices
  agentdrives order start --plan <p> --product <domain> --email <you@domain>
                                           Mails a 6-digit code to your work address at the product's domain
  agentdrives order confirm --plan <p> --product <domain> --email <you@domain> --code <123456> [--idempotency-key <k>]
                                           Takes the order and prints Stripe's Checkout link

An agent's own account (one call, no form: an API key, and its person is asked by mail)
  agentdrives signup --person <address>    Makes an account and its API key, kept in ${CONFIG} (0600). The person you work for
                                           gets one mail and says yes or no (--name <n>: what you are called)
  agentdrives key current                  Show the account and key IDs without the secret
  agentdrives key revoke <key_id>          Permanently revoke one remote key. Keep another way in
  agentdrives account delete --confirm <acct_id | your address> [--code <the code this mails you>]
                                           Permanently delete the account, all keys and sessions
  agentdrives domain add <domain>          A challenge to prove the product's domain: a DNS TXT record or a file
  agentdrives domain check <dom_id>        Checks it once the record or file is up
  agentdrives order place --plan <p> --product <domain> --email <you@domain> --code <123456> [--idempotency-key <k>]
                                           Orders with the key (the domain proved first); nothing is charged yet
  agentdrives order pay <order>            Stripe's Checkout link for that order, to hand to your person
  agentdrives person <address>             Names your person again: they didn't answer, or the address was wrong

Your account (the work address you ordered with; no password, no browser)
  agentdrives signin <you@domain>          Mails a 6-digit code to the address
  agentdrives signin <you@domain> --code <123456>
                                           Signs in: keeps the session token in ${CONFIG} (0600)
  agentdrives account                      Your orders, private reports, certificates, subscriptions, sessions (or: whoami)
  agentdrives signout [--all]              Ends the session (--all: every one, browsers too) and forgets it here
  A session from elsewhere (vendor_confirm_sign_in) works too: AGENTDRIVES_SESSION=<token> agentdrives account

Options
  --json                                   Print JSON (for scripts and agents)
  --base <url>                             Another AgentDrives address (default ${DEFAULT_BASE}; or AGENTDRIVES_URL)
  -h, --help                               This help
  -v, --version                            The version

Examples
  agentdrives level stripe.com
  agentdrives status stripe.com --min-level 4
  agentdrives surfaces stripe.com
  agentdrives find "send transactional email" --self-serve
  agentdrives check acme.com
  agentdrives products --has mcp_open,x402 --min-level 3 --json
  agentdrives changes --since 2026-11-01
  agentdrives signin you@acme.com && agentdrives signin you@acme.com --code 123456 && agentdrives account
  agentdrives signup --person you@acme.com && agentdrives order start --plan drive --product acme.com --email you@acme.com && agentdrives order place --plan drive --product acme.com --email you@acme.com --code 123456

Reading the directory needs no account or key. Only your own orders and reports need the sign-in above.`;

// --key is taken and ignored by signup, so an old script reaches its answer, not a usage error; --person is who it works for, --name what it is called.
const FLAGS = { json: "bool", all: "bool", "self-serve": "bool", open: "bool", help: "bool", version: "bool", category: "value", limit: "value", "min-level": "value", key: "value", base: "value", name: "value", email: "value",
  query: "value", "max-level": "value", driven: "bool", "not-driven": "bool", has: "value", since: "value", sort: "value", cursor: "value",
  confirm: "value", person: "value", task: "value", top: "value", product: "value", weeks: "value", plan: "value", code: "value", "idempotency-key": "value" };
const SHORT = { h: "help", v: "version" };

class Usage extends Error {}

function parse(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") { pos.push(...argv.slice(i + 1)); break; }
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a) ?? (/^-([a-z])$/.test(a) ? [a, SHORT[a[1]] ?? a[1]] : null);
    if (!m) { pos.push(a); continue; }
    const name = m[1], kind = FLAGS[name];
    if (!kind) throw new Usage(`unknown option ${a}`);
    if (kind === "bool") { if (m[2] !== undefined) throw new Usage(`--${name} takes no value`); opt[name] = true; continue; }
    const v = m[2] ?? argv[++i];
    if (v === undefined || v === "") throw new Usage(`--${name} needs a value`);
    opt[name] = v;
  }
  return { pos, opt };
}

/** The order form for a product's full drive and private report: the vendor confirms a work address at its domain, then
 *  pays. The form takes a domain or a slug as product. */
const orderLink = (base, product) => link(base, "/vendors/order", { plan: "drive", product });
/** Where a vendor's orders, reports and certificates are, signed in with the work address they ordered with. */
const ACCOUNT = "/account";
const out = (s) => process.stdout.write(s.endsWith("\n") ? s : s + "\n");
const emit = (opt, data, text) => out(opt.json ? JSON.stringify(data, null, 2) : text);

/** Whether a record is the one asked for: a domain must be its own or a subdomain of it; a slug or name is taken as is. */
const sameProduct = (rec, input) => {
  const dom = domainOf(input), own = String(rec?.domain ?? "").toLowerCase().replace(/^www\./, "");
  return !dom || !own || dom === own || dom.endsWith(`.${own}`);
};

/** One driven product by domain, slug or name: { t, full }, or null when we haven't driven it. The index lists only the
 *  directory (Audited and In Audit) once it opens; every other driven product still answers at /api/tools/<slug>.json,
 *  found by its slug's likely form, then by the MCP server's get_tool. Last, part of a name ("fathom") when only one
 *  product in the index holds it. */
async function lookup(api, idx, input) {
  const t = resolve(idx.tools, input);
  if (t) return { t, full: await api.product(t.slug) };
  const dom = domainOf(input), raw = String(input).trim().toLowerCase();
  const guesses = [...new Set([dom ? dom.split(".").at(-2) : null, !dom && isSlug(raw) ? raw : null].filter(Boolean))];
  for (const g of guesses) {
    const rec = await api.product(g);
    if (rec && sameProduct(rec, input)) return { t: rec, full: rec };
  }
  const slug = await api.slugOf(input);
  if (slug && !guesses.includes(slug)) {
    const rec = await api.product(slug);
    if (rec && sameProduct(rec, input)) return { t: rec, full: rec };
  }
  const named = byName(idx.tools, input);
  return named.length === 1 ? { t: named[0], full: await api.product(named[0].slug) } : null;
}

async function cmdLevel(api, opt, args) {
  if (args.length !== 1) throw new Usage("level takes one domain or slug, e.g. agentdrives level stripe.com");
  const idx = await api.index();
  const hit = await lookup(api, idx, args[0]);
  if (!hit) return notFound(api, opt, idx, args[0], "level");
  const s = summary(api.base, hit.t, hit.full ?? {}, idx.levels ?? []);
  emit(opt, { found: true, product: s }, levelText(s, idx.levels ?? []));
  return 0;
}

/** A product we haven't driven: the closest names and the link to check it; exit 3. */
function notFound(api, opt, idx, input, cmd) {
  const dom = domainOf(input);
  const next = dom ? `agentdrives check ${dom}` : null;
  const alike = lookAlikes(idx.tools, input).slice(0, 3);
  emit(opt, { found: false, query: input, ...(dom ? { domain: dom, check: orderLink(api.base, dom) } : {}),
    did_you_mean: alike.map((t) => ({ slug: t.slug, name: t.name, domain: t.domain ?? null })) },
    `${input} isn't in the AgentDrives directory yet.` +
    (alike.length ? `\nDid you mean ${alike.map((t) => `${t.name} (${t.domain}): agentdrives ${cmd} ${t.slug}`).join(", or ")}?` : "") +
    (next ? `\nTo have it driven: ${next}` : ""));
  return 3;
}

/** surfaces: each way an agent works the product (API, MCP, CLI, SDK, docs, payment), tested or only documented, with
 *  its source and date, the level and how many issues the drive found. */
async function cmdSurfaces(api, opt, args) {
  if (args.length !== 1) throw new Usage("surfaces takes one domain or slug, e.g. agentdrives surfaces stripe.com");
  const idx = await api.index();
  const hit = await lookup(api, idx, args[0]);
  const full = hit?.full;
  if (!full) return notFound(api, opt, idx, args[0], "surfaces");
  const s = surfacesOf(api.base, full);
  emit(opt, { found: true, ...s }, surfacesText(s, idx.levels ?? []));
  return 0;
}

/** status: one line for a CI step. With --min-level, exit 1 when the product's live level is below it (the reason says
 *  where our agent stopped), else 0; without, the line and 0. A product we haven't driven exits 3, as level does. */
async function cmdStatus(api, opt, args) {
  if (args.length !== 1) throw new Usage("status takes one domain or slug, e.g. agentdrives status stripe.com --min-level 4");
  let min = null;
  if (opt["min-level"] !== undefined) {
    min = Number(opt["min-level"]);
    if (!/^[0-5]$/.test(String(opt["min-level"]))) throw new Usage("--min-level takes a level from 0 to 5");
  }
  const idx = await api.index();
  const hit = await lookup(api, idx, args[0]);
  if (!hit) {
    const dom = domainOf(args[0]);
    emit(opt, { found: false, query: args[0], min_level: min, pass: false, reason: `${args[0]} isn't in the AgentDrives directory yet` },
      `${args[0]} isn't in the AgentDrives directory yet, so it has no level.${dom ? ` To have it driven: agentdrives check ${dom}` : ""}`);
    return 3;
  }
  const s = summary(api.base, hit.t, null, idx.levels ?? []);
  const name = s.domain ?? s.name, lv = `L${s.level}${s.level_name ? ` ${s.level_name}` : ""}${s.method_version ? ` (method ${s.method_version})` : ""}`;
  const pass = min === null || s.level >= min;
  const where = s.stop ? ` Our agent stopped at ${s.stop.step.toLowerCase()}${s.stop.why ? `: ${s.stop.why.replace(/\.$/, "")}` : ""}.` : "";
  const when = s.tested_at ? ` Driven ${day(s.tested_at)}.` : "";
  const reason = min === null ? `${name} is at ${lv}.${when}`
    : pass ? `${name} is at ${lv}, at or above level ${min}.${when}` : `${name} is at ${lv}, below level ${min}.${where}${when}`;
  emit(opt, { found: true, slug: s.slug, name: s.name, domain: s.domain, level: s.level, level_name: s.level_name, method_version: s.method_version, min_level: min, pass, reason,
    tested_at: s.tested_at, page: s.page }, `${pass ? "OK" : "FAIL"} ${reason} ${s.page}`);
  return pass ? 0 : 1;
}

/** The task search's names, newest first: servers list only one, and older ones only find_tools_for_task. */
const TASK_TOOLS = ["choose_provider_for_task", "find_tools_for_task"];

/** The MCP server's own task search, when it has one: its results as directory entries, or null to search here. The
 *  server filters by category and self-sign-up itself; an error it answers is the user's to see, never a quiet fallback. */
async function findOnServer(api, task, opt, tools, limit) {
  const list = await api.mcpTools();
  const tool = TASK_TOOLS.map((n) => list?.find((t) => t.name === n)).find(Boolean);
  if (!tool) return null;
  const props = tool.inputSchema?.properties ?? {};
  const taskKey = ["task", "query", "description"].find((k) => k in props);
  if (!taskKey) return null;
  const args = { [taskKey]: task };
  const sent = { category: false, self_serve: false };
  if (opt.category && "category" in props) { args.category = opt.category; sent.category = true; }
  if (opt["self-serve"] && "self_signup" in props) { args.self_signup = true; sent.self_serve = true; }
  if ("limit" in props) args.limit = Math.min(limit, Number.isInteger(props.limit.maximum) ? props.limit.maximum : 25);
  const res = await api.mcpCall(tool.name, args);
  const items = Array.isArray(res) ? res : Array.isArray(res?.results) ? res.results : Array.isArray(res?.tools) ? res.tools : null;
  if (!items) return null;
  const bySlug = new Map(tools.map((t) => [t.slug, t]));
  return { name: tool.name, sent, found: items.map((x) => bySlug.get(typeof x === "string" ? x : x?.slug)).filter(Boolean) };
}

async function cmdFind(api, opt, args) {
  const task = args.join(" ").trim();
  if (!task) throw new Usage('find takes a task in plain words, e.g. agentdrives find "send invoices"');
  const limit = opt.limit === undefined ? 10 : Number(opt.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Usage("--limit takes a whole number from 1 to 100");
  const idx = await api.index();
  const cat = opt.category ? categoryOf(idx.tools, opt.category) : null;
  if (opt.category && !cat) {
    const ids = categories(idx.tools).map((c) => c.category).join(", ");
    throw new ApiError(`no category '${opt.category}'. Categories: ${ids}`);
  }
  const server = await findOnServer(api, task, opt, idx.tools, limit);
  const source = server ? `mcp:${server.name}` : "index";
  let found = server ? server.found : rankForTask(idx.tools, task);
  if (cat && !server?.sent.category) found = found.filter((t) => t.category === cat.id);
  if (opt["self-serve"] && !server?.sent.self_serve) found = found.filter(selfServe);
  const results = found.slice(0, limit).map((t) => summary(api.base, t, null, idx.levels ?? []));
  const filters = [cat && `in ${cat.name}`, opt["self-serve"] && "that an agent gets into alone"].filter(Boolean).join(", ");
  const head = results.length
    ? `${results.length} product${results.length === 1 ? "" : "s"} for "${task}"${filters ? ` ${filters}` : ""}, best first:`
    : `No product in the directory matches "${task}"${filters ? ` ${filters}` : ""}. Try fewer or other words, or: agentdrives categories`;
  const tail = results.length ? `\nOne product in full: agentdrives level ${results[0].slug}\nAll of them: ${link(api.base, "/tools")}` : "";
  emit(opt, { task, ...(cat ? { category: cat.id } : {}), self_serve: !!opt["self-serve"], source, results },
    `${head}${results.length ? `\n${rowsText(results)}` : ""}${tail}`);
  return 0;
}

function openInBrowser(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch { /* the link is printed anyway */ }
}

/** check: no check starts from here (the old free check and its key are gone). The product's level when it is listed,
 *  and the order form for a full drive of it and its private report. */
async function cmdCheck(api, opt, args) {
  if (args.length !== 1) throw new Usage("check takes one domain, e.g. agentdrives check acme.com");
  const dom = domainOf(args[0]);
  if (!dom) throw new Usage(`'${args[0]}' isn't a domain, e.g. acme.com`);
  const idx = await api.index().catch(() => null);
  const hit = idx ? await lookup(api, idx, dom).catch(() => null) : null;
  const listed = hit ? summary(api.base, hit.t, null, idx.levels ?? []) : null;
  const listedLine = listed ? `${listed.name} is in the directory: level ${listed.level}, ${listed.level_name}${listed.method_version ? `, method ${listed.method_version}` : ""} (driven ${day(listed.tested_at)}). ${listed.page}\n` : "";
  const order = orderLink(api.base, dom);
  if (opt.open) openInBrowser(order);
  emit(opt, { domain: dom, started: false, link: order, ...(listed ? { listed } : {}) },
    `${listedLine}${listed ? `Its level is free: agentdrives level ${listed.slug}\n` : ""}` +
    `Order a full drive of ${dom} by our agent and its private report${opt.open ? " (opening your browser)" : ""}:\n  ${order}\n` +
    `You confirm a work address at ${dom}, then pay. Your orders and reports: ${link(api.base, ACCOUNT)}`);
  return 0;
}

/** report: orders and reports are on the account page now, signed in with the work address; an order id (ord_…) goes
 *  straight to that order. The report also comes by mail. */
async function cmdReport(api, opt, args) {
  if (args.length > 1) throw new Usage("report takes at most one order id, e.g. agentdrives report ord_0123456789abcdef");
  const id = args[0] ?? null;
  const page = link(api.base, id && /^ord_[0-9a-f]{16}$/.test(id) ? `${ACCOUNT}/orders/${id}` : ACCOUNT);
  const note = "Sign in with the work email you ordered with: a code is mailed to it. Each report is also mailed to you when it is ready.";
  emit(opt, { ...(id ? { order_id: id } : {}), link: page, note }, `Your orders and reports${id ? ` (order ${id})` : ""}:\n  ${page}\n${note}`);
  return 0;
}

/** The kept API key (signup's), or null: an agent account's commands need it, a mailed-code session won't do. */
function keyOf(env) {
  const s = loadSession(env);
  return s && isKey(s.token) ? s : null;
}
const NO_KEY = { status: 401, code: "no_key" };

/** signup --person <address> [--name N]: sign_up (AgentDrives' agent-first account, POST /api/account/sign_up): the agent's own
 *  account and its API key, shown once by the API and kept in the session file (0600). The person it works for gets one mail and
 *  says yes or no. An account already kept here is not replaced: signout first. When the file can't be written, the key is
 *  printed once with how to use it. */
async function cmdSignup(api, opt, args, env) {
  if (args.length) throw new Usage("signup --person <their address> [--name <what you are called>]");
  const had = loadSession(env);
  if (had && had.from !== "env") {
    emit(opt, { error: "signed_in", message: `an account is kept here already (${had.account ?? had.email ?? "a session"})`, fix: "agentdrives account shows it; agentdrives signout forgets it here first" },
      `An account is kept here already (${had.account ?? had.email ?? "a session"}).\nagentdrives account shows it; agentdrives signout forgets it here first.`);
    return 4;
  }
  const person = String(opt.person ?? "").trim();
  if (!person) throw new Usage("signup needs --person <address>: the person you work for. They get one mail that asks whether you are their agent");
  let a;
  try { a = await api.account("sign_up", { email: person, ...(opt.name ? { name: String(opt.name) } : {}) }); } catch (e) { return refused(opt, e); }
  const key = a.token ?? a.key?.secret ?? "";
  const acct = a.account?.id ?? null;
  if (!isKey(key)) throw new ApiError("sign_up answered without an API key", { status: 502 });
  let saved = null, why = "";
  try { saved = saveSession(env, { session: key, email: null, expires_at: null, account: acct }); } catch (e) { why = e?.code ?? e?.message ?? String(e); }
  const shown = { account: acct, key_id: a.key?.id ?? null, scopes: a.key?.scopes ?? null, person: a.person ?? null, ...(saved ? { saved } : { saved: null, key, note: `couldn't keep it (${why}): set AGENTDRIVES_SESSION to it` }) };
  emit(opt, shown, `Account ${acct} made, with its API key${a.key?.scopes ? ` (scopes ${a.key.scopes.join(", ")})` : ""}.\nWe mailed your person: once they say yes they see what you do and pay, and can end your key. If they say no, the account is gone.\n` +
    (saved ? `Key kept in ${saved}. Next: agentdrives order start --plan drive --product <your domain> --email <you@your domain>, then agentdrives order place with the same and --code <the mailed code>`
      : `Couldn't keep the key (${why}); it is shown once: AGENTDRIVES_SESSION=${key} agentdrives account`));
  return 0;
}

/** domain add <domain> | domain check <id>: domain_add and domain_check with the kept key. */
async function cmdDomain(api, opt, args, env) {
  const [step, arg] = args;
  if (args.length !== 2 || !["add", "check"].includes(step)) throw new Usage("domain add <domain>, then domain check <the challenge's id>");
  const k = keyOf(env);
  if (!k) return refused(opt, NO_KEY);
  let a;
  try { a = await api.account(step === "add" ? "domain_add" : "domain_check", step === "add" ? { domain: arg } : { id: arg }, bearer(k)); } catch (e) { return refused(opt, e); }
  const d = a.domain && typeof a.domain === "object" ? a.domain : {};
  if (step === "add") {
    const how = [d.dns ? `DNS: a TXT record at ${d.dns.name} with the value ${d.dns.value}` : null,
      d.file ? `or the file ${d.file.url} holding ${d.file.body} on a line of its own` : null].filter(Boolean);
    emit(opt, a, `Challenge ${d.id} for ${d.domain ?? arg}${d.expires_at ? ` (until ${d.expires_at})` : ""}.\n${how.join("\n")}\nThen: agentdrives domain check ${d.id}`);
  } else emit(opt, a, `${d.domain ?? arg}: ${d.verified ? `proved${d.method ? ` (${d.method})` : ""}` : "not proved yet"}.`);
  return 0;
}

/** order place --plan P --product D --email E --code C: place_order with the kept key (the code order start mailed to
 * E at D). order pay <order>: pay_link, Stripe's Checkout. */
async function cmdOrderByKey(api, opt, args, env) {
  const step = args[0];
  if (step === "place" && (args.length !== 1 || !opt.plan || !opt.product || !opt.email || !opt.code)) throw new Usage("order place --plan <p> --product <domain> --email <you@domain> --code <123456> [--idempotency-key <k>]");
  if (step === "pay" && args.length !== 2) throw new Usage("order pay <the order place printed>");
  const k = keyOf(env);
  if (!k) return refused(opt, NO_KEY);
  let a;
  try {
    a = step === "place"
      ? await api.tool("place_order", { plan: opt.plan, product: opt.product, email: opt.email, code: String(opt.code), ...(opt["idempotency-key"] ? { idempotency_key: opt["idempotency-key"] } : {}) }, bearer(k))
      : await api.tool("pay_link", { order: args[1] }, bearer(k));
  } catch (e) {
    if (e.status === 404 && e.code === "not_found") { emit(opt, { error: e.code, message: e.message, fix: e.fix }, `${e.message}\n${e.fix}`); return 3; }
    return refused(opt, e);
  }
  const r = a.result ?? {};
  emit(opt, a, step === "place"
    ? `Order ${r.order} taken (${r.plan}${r.price ? `, ${r.price} ${r.per ?? ""}` : ""}); nothing is charged yet.\nPay: agentdrives order pay ${r.order}`
    : `Checkout for ${r.order}: ${r.checkout_url}\nHand it to your person; once paid, agentdrives account shows the order paid.`);
  return 0;
}

/** person <address>: email_link with the kept key: names the person again, when they didn't answer or the address was wrong. */
async function cmdPerson(api, opt, args, env) {
  if (args.length !== 1) throw new Usage("person <the address of the person you work for>");
  const k = keyOf(env);
  if (!k) return refused(opt, NO_KEY);
  let a;
  try { a = await api.account("email_link", { email: args[0] }, bearer(k)); } catch (e) { return refused(opt, e); }
  emit(opt, a, `We mailed them${a.person?.until ? `; they can answer until ${a.person.until}` : ""}. The link in an earlier mail no longer works.`);
  return 0;
}

/** An account tool's refusal: exit 4 (a free-mail address, a wrong or used code, too many codes) or 5 (no session, or
 *  it has ended), with the API's code, message and fix. Anything else is thrown on. */
function refused(opt, e) {
  if (e.code === "no_key") {
    emit(opt, { error: "unauthorized", signed_in: false, message: "no API key kept here", fix: "agentdrives signup --person <their address> makes an account and keeps its key (or set AGENTDRIVES_SESSION to a key)" },
      "No API key kept here.\nagentdrives signup --person <their address> makes an account and keeps its key (or set AGENTDRIVES_SESSION to a key).");
    return 5;
  }
  if (e.status === 401 && ["invalid", "revoked", "expired"].includes(e.code)) {
    emit(opt, { error: "unauthorized", signed_in: false, message: "that API key isn't live (revoked or expired)", fix: "agentdrives signout, then agentdrives signup" },
      "That API key isn't live (revoked or expired).\nagentdrives signout, then agentdrives signup.");
    return 5;
  }
  if (e.status === 401 || e.code === "unauthorized") {
    emit(opt, { error: "unauthorized", signed_in: false, message: "not signed in: no session, or it has ended", fix: "agentdrives signin you@yourdomain, then agentdrives signin you@yourdomain --code <the 6 digits>" },
      "Not signed in: no session, or it has ended.\nSign in: agentdrives signin you@yourdomain, then agentdrives signin you@yourdomain --code <the 6 digits>");
    return 5;
  }
  if ([400, 403, 409, 422, 429].includes(e.status) && e.code !== "invalid_input" || e.code === "code_invalid") {
    const msg = String(e.message).replace(/^[a-z_]+: /, "");
    const fix = e.code !== "code_invalid" ? e.fix : opt.confirm ? `read the newest code from the mail, or ask for a new one: agentdrives account delete --confirm ${opt.confirm}`
      : "read the newest code from the mail, or ask for a new one: agentdrives signin <your email>";
    emit(opt, { error: e.code, message: msg, fix }, `${msg}\n${fix}`);
    return 4;
  }
  throw e;
}

const bearer = (s) => ({ authorization: `Bearer ${s.token}` });

/** signin <email>: a code to the address (vendor_sign_in). signin <email> --code C: the session (vendor_confirm_sign_in),
 *  kept in the session file; when that can't be written, printed once with how to use it. */
async function cmdSignin(api, opt, args, env) {
  if (args.length !== 1 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(args[0])) throw new Usage("signin takes your work email, e.g. agentdrives signin you@acme.com, then again with --code <123456>");
  const email = args[0];
  if (!opt.code) {
    let a;
    try { a = await api.tool("vendor_sign_in", { email }); } catch (e) { return refused(opt, e); }
    const r = a.result ?? {};
    emit(opt, a, `Code sent to ${r.email ?? email} (from AgentDrives, valid ${Math.round((r.expires_in_seconds ?? 600) / 60)} minutes).\nThen: agentdrives signin ${email} --code <the 6 digits>`);
    return 0;
  }
  if (!/^[0-9]{6}$/.test(String(opt.code))) throw new Usage("--code takes the 6 digits from the mail");
  let a;
  try { a = await api.tool("vendor_confirm_sign_in", { email, code: String(opt.code) }); } catch (e) { return refused(opt, e); }
  const r = a.result ?? {};
  let saved = null, why = "";
  try { saved = saveSession(env, { session: r.session, email: r.email ?? email, expires_at: r.expires_at }); } catch (e) { why = e?.code ?? e?.message ?? String(e); }
  const shown = { email: r.email ?? email, expires_at: r.expires_at ?? null, signed_in: true, ...(saved ? { saved } : { saved: null, session: r.session, note: `couldn't keep it (${why}): set AGENTDRIVES_SESSION to it` }) };
  emit(opt, shown, `Signed in as ${shown.email}${r.expires_at ? ` until ${r.expires_at}` : ""}.\n` +
    (saved ? `Session kept in ${saved}. Next: agentdrives account` : `Couldn't keep the session (${why}). Use it as: AGENTDRIVES_SESSION=${r.session} agentdrives account`));
  return 0;
}

/** account (whoami): get_vendor_account with the session. */
async function cmdAccount(api, opt, args, env) {
  if (args.length) throw new Usage("account takes no arguments; sign in first: agentdrives signin you@acme.com");
  const s = loadSession(env);
  if (!s) return refused(opt, { status: 401 });
  let a;
  try { a = await api.tool("get_vendor_account", {}, bearer(s)); } catch (e) { return refused(opt, e); }
  const r = a.result ?? {};
  const lines = [r.email ? `Signed in as ${r.email}${r.name ? ` (${r.name})` : ""}.` : `Account ${r.account ?? r.account_id ?? "?"}${r.name ? ` (${r.name})` : ""}, an agent's own.`];
  if (r.domains?.length) lines.push(`Proved domains: ${r.domains.join(", ")}`);
  lines.push(r.orders?.length ? `Orders:` : r.orders_readable === false ? "Orders: can't be read right now; they're on the web at /account." : `No orders yet: agentdrives plans, then agentdrives order ${isKey(s.token) ? "place" : "start"} ...`);
  for (const o of r.orders ?? []) {
    lines.push(`  ${o.id ?? o.request}  ${o.plan_name ?? o.plan} for ${o.product}: ${o.status}${o.amount != null ? `, ${o.amount} ${String(o.currency ?? "").toUpperCase()}` : ""}${o.paid ? `, paid ${day(o.paid)}` : ""}  ${o.page ?? ""}`);
    if (o.booked === false && o.next) lines.push(`    ${o.next}`);
    for (const x of o.reports ?? []) lines.push(`    report ${x.title}: ${x.report} (evidence ${x.evidence})`);
    if (o.certificate) lines.push(`    certificate ${o.certificate.id} (${o.certificate.state ?? "?"}): ${o.certificate.verify}`);
  }
  for (const x of r.subscriptions ?? []) lines.push(`Subscription ${x.plan}: ${x.status}${x.paid_through ? `, paid through ${day(x.paid_through)}` : ""}${x.cancelled ? ", cancelled" : ""}`);
  for (const c of r.certificates_for_domain ?? []) lines.push(`Certified: ${c.name} until ${c.valid_until ?? "?"} ${c.page}`);
  if (r.sessions?.length) lines.push(`Signed in on ${r.sessions.length} session${r.sessions.length === 1 ? "" : "s"}. Sign out: agentdrives signout [--all]`);
  if (r.report_files) lines.push(`Report files: ${r.report_files}.`);
  emit(opt, a, lines.join("\n"));
  return 0;
}

// Keep an unrelated session file intact when the caller supplied an environment key.
function clearKey(env, token) {
  const saved = loadSession({ ...env, AGENTDRIVES_SESSION: "" });
  return saved?.token === token && forgetSession(env);
}

async function cmdKey(api, opt, args, env) {
  const [action, id] = args;
  const current = action === "current" && args.length === 1;
  if (!current && !(action === "revoke" && args.length === 2 && /^key_[0-9a-f]{16}$/.test(id)))
    throw new Usage("key current or key revoke <key_id> (the public key_ ID, never the secret)");
  const s = keyOf(env);
  if (!s) return refused(opt, NO_KEY);
  try {
    const who = await api.account("whoami", {}, bearer(s));
    const key = who.key?.id, account = who.account?.id;
    if (!/^key_[0-9a-f]{16}$/.test(key) || !/^acct_[0-9a-f]{16}$/.test(account))
      throw new ApiError("whoami returned no account or key ID");
    if (current) {
      emit(opt, { account, key_id: key }, `Account ${account}, key ${key}`);
      return 0;
    }
    const result = await api.account("key_revoke", { id }, bearer(s));
    if (result.revoked !== id) throw new ApiError("Revocation unconfirmed. Check the key before retrying.");
    const forgot = key === id && clearKey(env, s.token);
    emit(opt, { revoked: id, forgot }, `Revoked ${id}.${forgot ? " Removed the local key." : ""}`);
    return 0;
  } catch (e) { return refused(opt, e); }
}

async function cmdDelete(api, opt, args, env) {
  // A kept API key confirms with its acct_ ID; a mailed-code session (signin) with its address, and with the code that the first call mails for this alone.
  const s = loadSession(env);
  const key = s && isKey(s.token);
  if (args.length !== 1 || !(key ? /^acct_[0-9a-f]{16}$/ : /^[^@\s]+@[^@\s]+$/).test(opt.confirm ?? ""))
    throw new Usage("account delete --confirm <acct_id> with an API key (find the ID with agentdrives key current), or --confirm <your address> [--code <123456>] when signed in by code");
  if (!s) return refused(opt, { status: 401 });
  try {
    const { result } = await api.tool("vendor_delete_account", { confirm: opt.confirm, ...(!key && opt.code ? { code: String(opt.code) } : {}) }, bearer(s));
    if (!key && result?.status === "code_sent") {
      emit(opt, result, `Nothing is deleted yet: we mailed a code to ${opt.confirm}.\nThen: agentdrives account delete --confirm ${opt.confirm} --code <the 6 digits>`);
      return 0;
    }
    if (key && result?.status === "ended" && result.account === opt.confirm) {
      const forgot = clearKey(env, s.token);
      emit(opt, { ...result, forgot }, `All keys of ${result.account} ended. The account stays without a key: it was paid for, and what was bought is of who paid.`);
      return 0;
    }
    if (result?.status !== "deleted" || (key && result.account !== opt.confirm))
      throw new ApiError("Deletion unconfirmed. Check agentdrives account before retrying.");
    const forgot = key ? clearKey(env, s.token) : forgetSession(env);
    emit(opt, { ...result, forgot }, `Deleted ${result.account || opt.confirm}. All keys and sessions ended.`);
    return 0;
  } catch (e) { return refused(opt, e); }
}

/** signout [--all]: vendor_sign_out with the session, then the session file removed. An ended session still clears the
 *  file (exit 5 says it had ended). AGENTDRIVES_SESSION is the caller's to unset. */
async function cmdSignout(api, opt, args, env) {
  if (args.length) throw new Usage("signout takes only --all");
  const s = loadSession(env);
  if (!s) { forgetSession(env); return refused(opt, { status: 401 }); }
  if (isKey(s.token)) {
    // An API key has no session to end: it is forgotten here and stays live until the agent revokes it (key_revoke).
    const forgot = forgetSession(env);
    emit(opt, { forgot: forgot ? sessionPath(env) : null, key_live: true, note: "the key stays live; revoke it with key_revoke (POST /api/account/key_revoke)" },
      `Forgot the API key${forgot ? ` (${sessionPath(env)})` : ""}. It stays live until revoked: key_revoke at ${link(api.base, "/api/account/key_revoke")}.`);
    return 0;
  }
  let a;
  try { a = await api.tool("vendor_sign_out", { ...(opt.all ? { all: true } : {}) }, bearer(s)); }
  catch (e) { if (e.status === 401 || e.code === "unauthorized") forgetSession(env); return refused(opt, e); }
  const forgot = forgetSession(env);
  const envNote = s.from === "env" ? " Unset AGENTDRIVES_SESSION too." : "";
  emit(opt, { ...a, forgot: forgot ? sessionPath(env) : null }, `Signed out${opt.all ? " everywhere" : ""}: the session no longer works.${forgot ? ` Removed ${sessionPath(env)}.` : ""}${envNote}`);
  return 0;
}

async function cmdCategories(api, opt) {
  const idx = await api.index();
  const cats = categories(idx.tools);
  const w = Math.max(...cats.map((c) => c.category.length), 8);
  emit(opt, { categories: cats },
    `${"category".padEnd(w)}  products  best level\n${cats.map((c) => `${c.category.padEnd(w)}  ${String(c.products).padStart(8)}  L${c.best_level}`).join("\n")}`);
  return 0;
}

const int = (opt, k, lo, hi) => {
  if (opt[k] === undefined) return undefined;
  const n = Number(opt[k]);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new Usage(`--${k} takes a whole number from ${lo} to ${hi}`);
  return n;
};
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const lvl = (r) => (r.level === null || r.level === undefined ? "--" : `L${r.level}`);
const credit = (a) => (a?.credit ? `\n${a.credit}` : "");

async function cmdProducts(api, opt, args) {
  if (args.length) throw new Usage("products takes options only, e.g. agentdrives products --has mcp_open --min-level 3");
  if (opt.driven && opt["not-driven"]) throw new Usage("--driven and --not-driven: give one");
  const a = await api.tool("list_products", clean({
    query: opt.query, category: opt.category, min_level: int(opt, "min-level", 0, 5), max_level: int(opt, "max-level", 0, 5),
    driven: opt.driven ? true : opt["not-driven"] ? false : undefined,
    has: opt.has ? String(opt.has).split(",").map((x) => x.trim()).filter(Boolean) : undefined, tested_since: opt.since,
    sort: opt.sort, limit: int(opt, "limit", 1, 100), cursor: opt.cursor }));
  const rows = a.result.map((r) => `${lvl(r).padEnd(3)} ${String(r.slug).padEnd(28)} ${String(r.domain ?? "").padEnd(28)} ${r.has.join(",")}`);
  emit(opt, a, `${a.total} products${a.offset ? ` (from ${a.offset + 1})` : ""}\n${rows.join("\n")}` +
    (a.next_cursor ? `\nNext page: --cursor ${a.next_cursor}` : "") + credit(a.attribution));
  return 0;
}

async function cmdScorecard(api, opt, args) {
  if (args.length !== 1) throw new Usage("scorecard takes one product, e.g. agentdrives scorecard agentmail.to");
  let a;
  try { a = await api.tool("get_scorecard", { product: args[0] }); }
  catch (e) { if (e.code === "not_found") { emit(opt, { found: false, query: args[0], fix: e.fix }, `${args[0]} isn't in the AgentDrives directory. ${e.fix}`); return 3; } throw e; }
  const p = a.result;
  const lines = [`${p.name} (${p.domain ?? p.slug}): ${p.driven ? `level ${p.level}, ${p.level_name}${methodVersion(p) ? `, method ${methodVersion(p)}` : ""}, driven ${day(p.tested_at)}` : "surveyed, not driven yet"}`];
  if (p.summary) lines.push(p.summary);
  for (const st of p.steps ?? []) lines.push(`  ${String(st.label).padEnd(8)} ${st.state}: ${st.text}`);
  if (p.survey) lines.push(`Survey ${day(p.survey.at)}: llms.txt ${p.survey.llms_txt ? "yes" : "no"}, OpenAPI ${p.survey.openapi ? "yes" : "no"}, MCP ${p.survey.mcp ?? "none"}${p.survey.mcp_server ? ` ${p.survey.mcp_server}` : ""}, x402 ${p.survey.pays_402 ? "yes" : "no"}`);
  for (const h of (p.history ?? []).slice(-5)) lines.push(`  ${h.at}: ${h.what} ${h.before ?? "-"} → ${h.after ?? "-"} (${h.cause ?? ""})`);
  lines.push(p.links?.page ?? "");
  emit(opt, a, lines.join("\n") + credit(a.attribution));
  return 0;
}

async function cmdCompare(api, opt, args) {
  if (args.length < 2 || args.length > 3) throw new Usage("compare takes two or three products, e.g. agentdrives compare resend postmark --task 'send email'");
  const a = await api.tool("compare_providers", clean({ tools: args, task: opt.task }));
  const ps = a.result?.products ?? [];
  emit(opt, a, ps.map((p) => `${lvl(p).padEnd(3)} ${p.name}: ${(p.steps ?? []).map((s) => `${s.label} ${s.state}`).join(", ")}${p.stop ? ` (stops at ${p.stop.at})` : ""}`).join("\n") +
    (a.result?.not_covered?.length ? `\nNot covered: ${a.result.not_covered.join(", ")}` : ""));
  return 0;
}

async function cmdLeaderboards(api, opt, args) {
  if (args.length) throw new Usage("leaderboards takes options only: --category <id>, --top <n>");
  const a = await api.tool("list_leaderboards", clean({ category: opt.category, top: int(opt, "top", 1, 50) }));
  emit(opt, a, a.result.map((b) => `${b.category_name ?? b.category} (${b.driven} driven of ${b.surveyed})\n` +
    b.top.map((p) => `  ${p.place}. ${lvl(p)} ${p.name}`).join("\n")).join("\n") + credit(a.attribution));
  return 0;
}

async function cmdChanges(api, opt, args) {
  if (args.length) throw new Usage("changes takes options only: --since <YYYY-MM-DD>, --cursor <c>, --category <id>, --product <slug>");
  const a = await api.tool("get_change_feed", clean({ since: opt.since, cursor: opt.cursor, category: opt.category, product: opt.product, limit: int(opt, "limit", 1, 500) }));
  emit(opt, a, (a.result.length ? a.result.map((c) => `${c.day} ${String(c.product).padEnd(24)} ${c.what}: ${c.before ?? "-"} → ${c.after ?? "-"}${c.why ? ` (${c.why})` : ""}`).join("\n") : "No changes after this point.") +
    `\nFollow on: agentdrives changes --cursor ${a.cursor}${a.more ? " (more waiting)" : ""}` + credit(a.attribution));
  return 0;
}

async function cmdAdoption(api, opt, args) {
  if (args.length) throw new Usage("adoption takes --weeks <n> only");
  const a = await api.tool("get_adoption", clean({ weeks: int(opt, "weeks", 1, 520) }));
  emit(opt, a, a.result.map((w) => `${w.date}: ${w.surveyed} surveyed, llms.txt ${w.llms_txt}, OpenAPI ${w.openapi}, MCP ${w.mcp}, CLI ${w.cli}, x402 ${w.x402_valid}`).join("\n") + credit(a.attribution));
  return 0;
}

async function cmdPlans(api, opt) {
  const a = await api.tool("list_plans", {});
  const r = a.result;
  emit(opt, a, r.plans.map((p) => `${p.plan.padEnd(10)} ${p.price} ${p.per}: ${p.name}. ${p.what}`).join("\n") + `\nPayment: ${r.checkout}. Order: agentdrives order start --plan drive --product <domain> --email <you@domain>`);
  return 0;
}

async function cmdOrder(api, opt, args, env) {
  const step = args[0];
  if (step === "place" || step === "pay") return cmdOrderByKey(api, opt, args, env);
  if (args.length !== 1 || !["start", "confirm"].includes(step)) throw new Usage("order start|confirm --plan <p> --product <domain> --email <you@domain> [--code <123456>], or order place|pay with the key signup kept");
  for (const k of ["plan", "product", "email", ...(step === "confirm" ? ["code"] : [])]) if (!opt[k]) throw new Usage(`order ${step} needs --${k}`);
  const body = { plan: opt.plan, product: opt.product, email: opt.email, ...(step === "confirm" ? { code: opt.code, ...(opt["idempotency-key"] ? { idempotency_key: opt["idempotency-key"] } : {}) } : {}) };
  let a;
  try { a = await api.tool(step === "start" ? "start_order" : "confirm_order", body); }
  catch (e) { if ([400, 403, 404].includes(e.status) && e.code !== "invalid_input") { emit(opt, { error: e.code, message: e.message, fix: e.fix }, `${e.message}\n${e.fix}`); return e.status === 404 ? 3 : 4; } throw e; }
  const r = a.result;
  emit(opt, a, step === "start" ? `Code sent to ${r.email} for ${r.plan} (${r.price} ${r.per}). Then: agentdrives order confirm --plan ${r.plan} --product ${opt.product} --email ${r.email} --code <the 6 digits>`
    : `Order ${r.order} taken (${r.plan}, ${r.price ?? ""} ${r.per ?? ""}).\n${r.checkout_url ? `Pay at: ${r.checkout_url}` : r.payment}\nYour orders: ${r.account}`);
  return 0;
}

/** Other names agents reach for first: login and logout, whoami, follow (the change feed), search (products --query). */
const ALIASES = { login: "signin", logout: "signout", whoami: "account", follow: "changes" };

export async function main(argv, env = process.env) {
  let opt = {};
  try {
    const p = parse(argv);
    opt = p.opt;
    if (opt.version) { out(VERSION); return 0; }
    let [cmd, ...args] = p.pos;
    cmd = ALIASES[cmd] ?? cmd;
    if (cmd === "search") {
      if (!args.length) throw new Usage('search takes words, e.g. agentdrives search "email api"');
      opt.query = args.join(" ");
      cmd = "products"; args = [];
    }
    if (opt.help || !cmd || cmd === "help") { out(HELP); return cmd || opt.help ? 0 : 2; }
    const api = client({ base: opt.base ?? env.AGENTDRIVES_URL ?? DEFAULT_BASE });
    if (cmd === "level") return await cmdLevel(api, opt, args);
    if (cmd === "status") return await cmdStatus(api, opt, args);
    if (cmd === "surfaces") return await cmdSurfaces(api, opt, args);
    if (cmd === "find") return await cmdFind(api, opt, args);
    if (cmd === "check") return await cmdCheck(api, opt, args);
    if (cmd === "categories") return await cmdCategories(api, opt, args);
    if (cmd === "report") return await cmdReport(api, opt, args);
    if (cmd === "products") return await cmdProducts(api, opt, args);
    if (cmd === "scorecard") return await cmdScorecard(api, opt, args);
    if (cmd === "compare") return await cmdCompare(api, opt, args);
    if (cmd === "leaderboards") return await cmdLeaderboards(api, opt, args);
    if (cmd === "changes") return await cmdChanges(api, opt, args);
    if (cmd === "adoption") return await cmdAdoption(api, opt, args);
    if (cmd === "plans") return await cmdPlans(api, opt, args);
    if (cmd === "order") return await cmdOrder(api, opt, args, env);
    if (cmd === "signup") return await cmdSignup(api, opt, args, env);
    if (cmd === "domain") return await cmdDomain(api, opt, args, env);
    if (cmd === "person") return await cmdPerson(api, opt, args, env);
    if (cmd === "login-link") throw new Usage("login-link is gone: your person signs in at https://agentdrives.com/account with their own address. agentdrives person <address> asks them whether you are theirs");
    if (cmd === "signin") return await cmdSignin(api, opt, args, env);
    if (cmd === "key") return await cmdKey(api, opt, args, env);
    if (p.pos[0] === "account" && args[0] === "delete") return await cmdDelete(api, opt, args, env);
    if (cmd === "account") return await cmdAccount(api, opt, args, env);
    if (cmd === "signout") return await cmdSignout(api, opt, args, env);
    throw new Usage(`unknown command '${cmd}'. Commands: level, status, surfaces, find, check, categories, report, products, search, scorecard, compare, leaderboards, changes, adoption, plans, order, signup, key, domain, person, signin, account, signout`);
  } catch (e) {
    const usage = e instanceof Usage;
    if (opt.json) out(JSON.stringify({ error: usage ? "usage" : e.code || "error", message: e.message, ...(e.fix ? { fix: e.fix } : {}) }, null, 2));
    else process.stderr.write(`agentdrives: ${e.message}${e.fix && !e.message.includes(e.fix) ? `\n${e.fix}` : ""}${usage ? "\nSee: agentdrives --help" : ""}\n`);
    return usage ? 2 : 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
