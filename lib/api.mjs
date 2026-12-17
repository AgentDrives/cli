// The AgentDrives public API, as the CLI reads it: the directory index (/api/tools.json), one product's record
// (/api/tools/<slug>.json) and the MCP server's directory edition (/api/mcp). None takes a key: AgentDrives has no
// accounts or API keys, and the old account, key and order routes (/api/me, /api/agents, /api/orders) answer 410.
// Orders and reports are pages: the order form (/vendors/order) and the account (/account). Plain fetch: Node 18+ and
// Bun. The open data files are fetched with via=cli, so lookups from the CLI can be counted; never /api/mcp.
import { VERSION } from "./version.mjs";

export const DEFAULT_BASE = "https://agentdrives.com";
const UA = `agentdrives-cli/${VERSION}`;
const TIMEOUT_MS = 20_000;
/** The MCP tool that finds a product by slug, name or domain, newest name first. */
const SLUG_TOOLS = ["get_provider", "get_tool"];

export class ApiError extends Error {
  constructor(message, { status = 0, code = "", fix = "" } = {}) { super(message); this.status = status; this.code = code; this.fix = fix; }
}

export function client({ base = DEFAULT_BASE } = {}) {
  base = base.replace(/\/+$/, "");
  async function call(method, path, body, extra = {}) {
    const headers = { accept: "application/json", "user-agent": UA, ...extra };
    if (body !== undefined) headers["content-type"] = "application/json";
    let r;
    try {
      r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      throw new ApiError(`Couldn't reach ${base}${path}: ${e?.cause?.code ?? e?.name ?? e?.message ?? e}`);
    }
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON: an HTML error page, say */ }
    return { status: r.status, ok: r.ok, data };
  }
  const fail = (path, r) => new ApiError(r.data?.fix ? `${r.data.error ?? `HTTP ${r.status}`}: ${r.data.fix}` : `${base}${path} answered HTTP ${r.status}`,
    { status: r.status, code: r.data?.error ?? "", fix: r.data?.fix ?? "" });

  let indexP = null;
  return {
    base,
    /** The directory: every driven product, the level names, the methodology. Fetched once per run. */
    index() {
      indexP ??= call("GET", "/api/tools.json?via=cli").then((r) => {
        if (!r.ok || !Array.isArray(r.data?.tools)) throw fail("/api/tools.json", r);
        return r.data;
      });
      return indexP;
    },
    /** One product's full public record, or null when the slug isn't in the directory. */
    async product(slug) {
      const path = `/api/tools/${encodeURIComponent(slug)}.json`;
      const r = await call("GET", `${path}?via=cli`);
      if (r.status === 404) return null;
      if (!r.ok || !r.data) throw fail(path, r);
      return r.data;
    },
    /** A product's slug from the MCP server, which knows every driven product by slug, name or domain (the index lists
     *  only the directory): get_provider, or get_tool on an older server. null when it knows none, or has neither. */
    async slugOf(input) {
      for (const name of SLUG_TOOLS) {
        try {
          const r = await this.mcpCall(name, { slug: String(input), brief: true });
          return typeof r?.slug === "string" ? r.slug : null;
        } catch (e) {
          if (e.code === "not_found" || e.status === 404 || /\bno tool\b/i.test(e.message)) return null;
          if (!/^unknown tool\b/i.test(e.message)) throw e;
        }
      }
      return null;
    },
    /** One tool over HTTP (POST /api/<tool>, the same tools as MCP): its whole answer ({result, ...paging, as_of,
     *  attribution}), or an ApiError with the tool's error code, message and fix, and the HTTP status. */
    async tool(name, args = {}, headers = {}) {
      const path = `/api/${name}`;
      const r = await call("POST", path, args, headers);
      if (!r.ok || !r.data || typeof r.data !== "object") {
        throw new ApiError(r.data?.message ? `${r.data.error}: ${r.data.message}` : `${base}${path} answered HTTP ${r.status}`,
          { status: r.status, code: r.data?.error ?? "", fix: r.data?.fix ?? "" });
      }
      return r.data;
    },
    /** One account tool (the agent-first account: POST /api/account/<tool>, the spine's answer as it is): its answer,
     *  or an ApiError with the refusal's reason as its code and the HTTP status. sign_up takes no key; every other
     *  tool takes the API key as Authorization: Bearer. */
    async account(name, args = {}, headers = {}) {
      const path = `/api/account/${name}`;
      const r = await call("POST", path, args, headers);
      if (!r.ok || !r.data || typeof r.data !== "object") {
        const code = r.data?.reason ?? r.data?.error ?? "";
        throw new ApiError(r.data?.error ? String(r.data.message ?? r.data.error) : `${base}${path} answered HTTP ${r.status}`,
          { status: r.status, code, fix: r.data?.fix ?? (code === "limit" ? "wait, then try again" : code === "unavailable" ? "try again in a minute" : "") });
      }
      return r.data;
    },
    /** The MCP directory edition's tools (tools/list), or null when it can't be reached. */
    async mcpTools() {
      const r = await call("POST", "/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" }).catch(() => null);
      return Array.isArray(r?.data?.result?.tools) ? r.data.result.tools : null;
    },
    /** One MCP tool call on the directory edition: its result as data, or an ApiError with the tool's message. */
    async mcpCall(name, args) {
      const r = await call("POST", "/api/mcp", { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } });
      const res = r.data?.result;
      if (!r.ok || !res) throw new ApiError(r.data?.error?.message ?? `/api/mcp answered HTTP ${r.status}`, { status: r.status });
      const text = res.content?.find((c) => c.type === "text")?.text ?? "";
      if (res.isError) throw new ApiError(text || `${name} failed`, { code: res.structuredContent?.error ?? "", fix: res.structuredContent?.fix ?? "" });
      if (res.structuredContent && "result" in res.structuredContent) return res.structuredContent.result;
      try { return JSON.parse(text); } catch { return text; }
    },
  };
}
