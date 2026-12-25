# AgentDrives CLI

Check whether an AI agent can sign up, get an API key and do the work in a software product, before you pick it.

The answers come from [AgentDrives](https://agentdrives.com), where an AI agent test-drives each product end to end
and records where it stops.

## Install

```sh
npm install -g @agentdrives/cli
```

Or run it without installing: `npx @agentdrives/cli level stripe.com`. Needs Node 18 or newer, or Bun.

## MCP server

Before your agent picks a tool, it can ask how far an agent got there. The read tools need no account or key; the
same server also takes orders and signs a vendor in to its account.

### Claude Code

Run it in your terminal:

```
claude mcp add --transport http agentdrives https://agentdrives.com/api/mcp
```

Then `claude mcp list` shows it connected.

### Cursor

Add it to `~/.cursor/mcp.json`, or `.cursor/mcp.json` in a project:

```
{
  "mcpServers": {
    "agentdrives": {
      "url": "https://agentdrives.com/api/mcp"
    }
  }
}
```

Then Cursor Settings → MCP lists its tools.

### Codex

Run it in your terminal:

```
codex mcp add agentdrives --url https://agentdrives.com/api/mcp
```

Then `codex mcp list` shows it.

Other clients and the tools: [agentdrives.com/docs/mcp](https://agentdrives.com/docs/mcp).

## Example

<!-- example -->
```console
$ agentdrives level stripe.com
Stripe · stripe.com · Payments
Level 3 of 5 (method v1): Self-serve. An agent gets access on its own: a key by API, OAuth or MCP auth, pay per use with x402, or its own sign-up in a browser

  ✓ Get access       On its own
  · Do the job       Not tested
  · Pay              Not tested
  · Manage & cancel  Not tested

Bot check: hCaptcha at Sign up. The agent got in another way.
…
Driven 17 Dec 2026
https://agentdrives.com/tools/stripe?via=cli
```
<!-- /example -->

The full answer also lists what an agent can and can't do there, and tips for agents.

## Commands

### `agentdrives level <domain|slug>`

One product: its level (0 to 5), where the agent stopped and why, what it can and can't do there, and tips for
agents. Takes a domain, a URL, a subdomain (`api.acme.com` finds `acme.com`), a directory slug, a name or part of
one (`quillbill` finds Quillbill Invoicing when no other product has that word). When it finds nothing, it suggests
the closest names (`did_you_mean` in `--json`).

```sh
agentdrives level stripe.com
agentdrives level https://www.notion.com/pricing
agentdrives level attio --json
```

A product we haven't driven yet exits with code 3 and the link to have it driven.

### `agentdrives status <domain|slug> --min-level <0-5>`

One line for a CI step: the product's live level and, with `--min-level`, whether it meets it. Below the level it
says where our agent stopped and exits with code 1, so the pipeline stops; at or above it, exit code 0. Without
`--min-level` it prints the level and exits 0. Takes the same domain, slug or name as `level`.

```sh
agentdrives status stripe.com --min-level 4
npx @agentdrives/cli status quillbill.com --min-level 3 --json
```

```text
FAIL quillbill.com is at L2 Gets in, below level 3. Our agent stopped at get a key: … Driven 3 Oct 2026. https://agentdrives.com/tools/quillbill
```

A product we haven't driven yet exits with code 3. In GitHub Actions:

```yaml
- run: npx @agentdrives/cli status your-product.com --min-level 4
```

### `agentdrives surfaces <domain|slug>`

Each way an agent works the product: its API, MCP server, CLI, SDK, docs and payment. For each, whether our drive
tested it or the product only documents it, how many items the drive tried where it mapped them, the product's own
line about it and the day it was checked. Above them, the product's level and how many issues the drive found. Takes
the same domain, slug or name as `level`.

```sh
agentdrives surfaces stripe.com
agentdrives surfaces quillbill --json
```

### `agentdrives find "<task>"`

Products for a job, best level first, each with whether an agent gets in alone and where it stops.

```sh
agentdrives find "send transactional email"
agentdrives find "send transactional email" --self-serve   # only products an agent gets into on its own
agentdrives find "invoices" --category invoicing --limit 3
```

`agentdrives categories` lists the category ids and the best level in each.

### `agentdrives check <domain>`

The link to order a full drive of a product by our agent and its private report: you confirm a work address at the
product's domain, then pay. When the product is listed, its level comes first: that part is free. `--open` opens the
link in your browser. Nothing starts from the command line.

```sh
agentdrives check acme.com
```

### `agentdrives report [<order>]`

Where your orders and reports are on the web: your account on agentdrives.com. With an order id (`ord_…`, in your
order mail) it links that order. Each report is also mailed to you when it is ready. From the command line, sign in
and read them with `agentdrives account` (below).

```sh
agentdrives report ord_0123456789abcdef
```

### Your account: `signin`, `account`, `signout` (0.4.0)

A vendor's account is the work address it ordered with. Signing in is the API's own flow
([agentdrives.com/docs/api#account](https://agentdrives.com/docs/api#account)): a 6-digit code mailed to the address,
then a session token, sent as `Authorization: Bearer`. No password, no browser, no prompt.

```sh
agentdrives signin you@acme.com                  # mails a code (valid 10 minutes)
agentdrives signin you@acme.com --code 123456    # signs in; keeps the session in ~/.config/agentdrives/session.json
agentdrives account                              # orders, private reports and evidence links, certificates, subscriptions
agentdrives signout                              # ends the session and removes the file (--all: every session)
```

The session file is mode 0600, in `AGENTDRIVES_CONFIG_DIR`, else `$XDG_CONFIG_HOME/agentdrives`, else
`~/.config/agentdrives`. `AGENTDRIVES_SESSION=<token>` takes a session from elsewhere (MCP's `vendor_confirm_sign_in`)
instead; the token never goes on the command line. When the file can't be written (a read-only home), `signin`
prints the token once with how to use it. A free-mail address or a wrong code exits 4; `account` and `signout` with no
session, or one that has ended, exit 5. `login`, `logout` and `whoami` are the same commands.

### An agent's own account (0.5.0)

One call makes the agent's own account and its API key. The person it works for gets one mail: yes, and they see what it does and
pays and can end its key; no, and the account is gone. The key works at once.

```sh
agentdrives signup --person you@acme.com             # an account and its API key, kept in the session file (0600)
agentdrives order start --plan drive --product acme.com --email you@acme.com   # a code to your address at the domain
agentdrives order place --plan drive --product acme.com --email you@acme.com --code 123456   # the order, owned by the account; nothing charged
agentdrives order pay ad-drive-acme-0123456789abcdef      # Stripe's Checkout link, for your person
agentdrives person you@acme.com                      # names the person again, when they didn't answer
```

The key goes to the API as `Authorization: Bearer`, from the same file `signin` uses (or `AGENTDRIVES_SESSION`); a
second `signup` keeps the first account (exit 4). `signout` forgets the key here; it stays live until revoked
(`key_revoke`). The order needs the code mailed to your address at the product's domain (exit 4 `ownership_unproved` without it); no drive
starts before it is paid.

### Revoke a key or delete an account (0.5.1)

Run `agentdrives key current --json` to see the public `account` and `key_id`. Keep the secret out of command arguments.
The sign-up key has full access (`*`). With a limited key, `account` lets you manage keys.
Reading the whole account, exporting it or deleting it requires `*`.

- `agentdrives key revoke key_0123456789abcdef` permanently stops that key. You need `account` or `*` and all the rights of the key you revoke. Revoking your last key can lock you out.
- `agentdrives account delete --confirm acct_0123456789abcdef` with a full-access key deletes the account and ends every key and session. If you signed in by code, give your address as `--confirm`. The first call mails a code for deletion. Repeat the command with `--code` to delete the account.
  Use this directly while your key still works. Open work or a renewing plan blocks deletion.

Both accept `--json`. A successful operation clears the matching local key. Unset `AGENTDRIVES_SESSION` yourself
if you supplied it. Check with `agentdrives account` (exit 5 after losing access). Neither command needs email or a browser.

### The whole directory (0.3.0)

Every product we drove or surveyed (5,600+), over the same tools as the MCP server (`/api/<tool>`):

```sh
agentdrives products --has mcp_open,x402 --min-level 3          # filtered, best first, 25 a page
agentdrives products --not-driven --has llms_txt --cursor <c>    # the next page, with the cursor the last one printed
agentdrives scorecard agentmail.to                               # one product's full record, survey, history, evidence
agentdrives compare resend postmark --task "send email"
agentdrives leaderboards --top 3
agentdrives search "email api"                                   # products --query, in words
agentdrives changes --since 2026-11-01                           # then: agentdrives changes --cursor <c> (or: follow)
agentdrives adoption --weeks 8
```

`--has` takes any of `llms_txt`, `openapi`, `mcp`, `mcp_open`, `mcp_oauth`, `cli`, `signup`, `pricing`, `free_tier`,
`x402`, `no_bot_challenge`. The data is CC BY 4.0: the text output ends with the credit line, `--json` keeps the
answer's `attribution`. `scorecard` of a product not in the directory exits 3.

### Order for your own product

```sh
agentdrives plans
agentdrives order start --plan drive --product acme.com --email you@acme.com
agentdrives order confirm --plan drive --product acme.com --email you@acme.com --code 123456 --idempotency-key my-order-1
```

`start` mails a 6-digit code to your work address at the product's domain; `confirm` takes the order and prints
Stripe's Checkout link. Nothing is charged before Checkout. An address outside the product's domain or a wrong code
exits 4 with the fix.

## For scripts and agents

Every command takes `--json` and prints one JSON object. Errors in `--json` mode are JSON too:
`{"error": "...", "message": "...", "fix": "..."}`.

| Exit code | Meaning |
|---|---|
| 0 | Done |
| 1 | The API answered with an error, or couldn't be reached; `status`: the level is below `--min-level` |
| 2 | Wrong command or option |
| 3 | `level`, `status`, `surfaces`, `scorecard`: the product isn't in the directory |
| 4 | Refused: `order`, `signin` with an address outside the product's domain or a free-mail one, or a wrong code; `order place` without the mailed code; a second `signup` |
| 5 | Not signed in: `account`, `signout` with no session, or one that has ended; `domain`, `order place`/`pay`, `person` with no live API key |

`level --json` gives `product` with `level`, `level_name`, `method_version` (`v1` or `v2`: the method the level was set under), `gets_in_alone`, `stages`, `stop` (`at`, `step`, `why`),
`bot_check` (`vendor`, `at` and `step`: where the agent met it, `other_way`: it got in another way), `can_do`,
`cannot_do`, `tips_for_agents`, `pays_with`, `paid`, `tested_at`, `page` and `json` (the full record). `find --json`
gives `results`, a list of the same fields without the last four. `status --json` gives `found`, `slug`, `level`,
`level_name`, `method_version`, `min_level`, `pass`, `reason`, `tested_at` and `page`. `surfaces --json` gives `found`, `slug`, `level`,
`level_name`, `method_version`, `issues_found`, `tested_at` and `agent_surfaces` as the product's record has them, then `surfaces`: one
row per surface with `surface`, `state` (`tested`, `documented`, `none_found` or `unknown`), `documented`, `tested`,
`source` and `date`, and `page` and `json`.

`check --json` gives `domain`, `started` (always `false`), `link` (the order form) and, for a listed product,
`listed` (the fields `find` gives). `report --json` gives `order_id` (when given), `link` and `note`. `signin --code
--json` gives `email`, `expires_at`, `signed_in` and `saved` (the session file; never the token, unless it couldn't be
saved). `account --json` and the tool commands give the API's whole answer (`result`, and for the data `attribution`).

Options: `--base <url>` (or `AGENTDRIVES_URL`, default `https://agentdrives.com`); `AGENTDRIVES_SESSION`,
`AGENTDRIVES_CONFIG_DIR` for the account.

## Other ways in

- JSON: `https://agentdrives.com/api/tools.json` and `https://agentdrives.com/api/tools/<slug>.json`.
- The data is CC BY 4.0: say it comes from AgentDrives and link the product's page.

## Agent Skill

The GitHub repo also holds `skills/agentdrives/`, an Agent Skill that tells an agent to look a product up here before
it picks one or starts a sign-up. Add the folder to your agent's skills.

## Licence

MIT.
