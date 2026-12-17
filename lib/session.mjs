// The vendor account's session, as the CLI keeps it: the token vendor_confirm_sign_in answers (the same sign-in by a
// mailed code that /docs/api#account describes), or the API key signup's sign_up answers (ck_…, an agent's own
// account, no address), sent as Authorization: Bearer to get_vendor_account, place_order, pay_link and the account
// tools. AGENTDRIVES_SESSION wins; else the file session.json, mode 0600, in AGENTDRIVES_CONFIG_DIR, else in
// $XDG_CONFIG_HOME/agentdrives, else in ~/.config/agentdrives. The token never goes in a URL or on a command line.
import { mkdirSync, readFileSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** The session file's path for an environment. */
export function sessionPath(env = process.env) {
  const dir = env.AGENTDRIVES_CONFIG_DIR || join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), ".config"), "agentdrives");
  return join(dir, "session.json");
}

/** The session in use: { token, email, expires_at, from: "env" | path }, or null when signed out. */
export function loadSession(env = process.env) {
  const t = String(env.AGENTDRIVES_SESSION ?? "").trim();
  if (t) return { token: t, email: null, expires_at: null, from: "env" };
  const p = sessionPath(env);
  try {
    const o = JSON.parse(readFileSync(p, "utf8"));
    return typeof o?.session === "string" && o.session ? { token: o.session, email: o.email ?? null, expires_at: o.expires_at ?? null, account: o.account ?? null, from: p } : null;
  } catch {
    return null;
  }
}

/** Keeps a session in the file (0600, its folder 0700): the path, or throws when it can't be written. */
export function saveSession(env, { session, email, expires_at, account }) {
  const p = sessionPath(env), dir = dirname(p);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(p, JSON.stringify({ session, email: email ?? null, expires_at: expires_at ?? null, ...(account ? { account } : {}) }) + "\n", { mode: 0o600 });
  chmodSync(p, 0o600);
  return p;
}

/** Whether a kept token is an agent account's API key (sign_up's), not a mailed-code session. */
export const isKey = (token) => /^ck_[A-Za-z0-9_-]{43}$/.test(String(token ?? ""));

/** Removes the session file: whether there was one. */
export function forgetSession(env = process.env) {
  const p = sessionPath(env);
  try {
    readFileSync(p);
  } catch {
    return false;
  }
  rmSync(p, { force: true });
  return true;
}
