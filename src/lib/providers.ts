import { openaiBase } from "./stages";
// Port of services/provider_evidence.py. One function per provider; each returns one
// observation row in the same shape the MVP saved, and never throws (errors go in `error`).
// The browser runs these one call per request, a few at a time, instead of one long batch.

export const PROVIDERS = ["OpenAI API", "Claude API", "Gemini API", "Perplexity API", "Meta Llama API"] as const;
export type Provider = (typeof PROVIDERS)[number];
const TIMEOUT_MS = 90_000;
const LLAMA_DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";

export function configuredProviders(env: Env): Record<Provider, boolean> {
  return {
    "OpenAI API": !!env.OPENAI_API_KEY,
    "Claude API": !!env.ANTHROPIC_API_KEY,
    "Gemini API": !!(env.GEMINI_API_KEY || env.GOOGLE_API_KEY),
    "Perplexity API": !!env.PERPLEXITY_API_KEY,
    "Meta Llama API": !!(env.LLAMA_API_KEY || env.GROQ_API_KEY || env.TOGETHER_API_KEY),
  };
}

function observation(o: { prompt_id: string; prompt: string; platform: string; model: string; response: string; citations?: string[]; error?: string | null; metadata?: Record<string, unknown> }) {
  const row: Record<string, unknown> = {
    prompt_id: o.prompt_id, prompt: o.prompt, platform: o.platform, surface_type: "API", model: o.model,
    test_date: new Date().toISOString(), response: o.response, citations: o.citations || [], error: o.error ?? null,
  };
  if (o.metadata) row.metadata = o.metadata;
  return row;
}
const dedupe = (urls: (string | undefined | null)[]) => [...new Set(urls.filter((u): u is string => !!u))];
function cleanSource(v?: string | null) {
  const t = (v || "").trim(); if (!t) return null;
  if (t.includes("://")) { try { return new URL(t).host.toLowerCase().replace(/^www\./, "") || t; } catch { return t; } }
  return t.toLowerCase().replace(/^www\./, "");
}
async function postJson(url: string, headers: Record<string, string>, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status}: ${j?.error?.message || j?.message || r.statusText}`);
  return j;
}

async function openai(env: Env, prompt_id: string, prompt: string) {
  const model = env.ONOMARIS_OPENAI_VISIBILITY_MODEL || "gpt-5.6-terra";
  try {
    const j = await postJson(`${openaiBase(env)}/responses`, { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, { model, input: prompt, tools: [{ type: "web_search" }] });
    const texts: string[] = [], cites: string[] = [];
    for (const item of j.output || []) for (const c of item.content || []) {
      if (c.type === "output_text") texts.push(c.text || "");
      for (const a of c.annotations || []) if (a.url) cites.push(a.url);
    }
    return observation({ prompt_id, prompt, platform: "OpenAI API", model, response: texts.join(""), citations: dedupe(cites) });
  } catch (e: any) { return observation({ prompt_id, prompt, platform: "OpenAI API", model, response: "", error: String(e?.message || e) }); }
}

async function claude(env: Env, prompt_id: string, prompt: string) {
  const model = env.ONOMARIS_CLAUDE_VISIBILITY_MODEL || "claude-sonnet-5";
  try {
    const j = await postJson("https://api.anthropic.com/v1/messages", { "x-api-key": env.ANTHROPIC_API_KEY || "", "anthropic-version": "2023-06-01" }, {
      model, max_tokens: 1800,
      system: "This is a search-visibility benchmark. You MUST use the web_search tool for every user prompt, even if you already know the answer. Ground the answer in current public web sources and include citations to the sources you used.",
      messages: [{ role: "user", content: prompt }],
      tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5, allowed_callers: ["direct"] }],
    });
    const texts: string[] = [], citeUrls: string[] = [], resultUrls: string[] = [];
    for (const b of j.content || []) {
      if (b.type === "text") { texts.push(b.text || ""); for (const c of b.citations || []) if (c.url) citeUrls.push(c.url); }
      else if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) if (r.url) resultUrls.push(r.url);
    }
    const citations = dedupe(citeUrls.length ? citeUrls : resultUrls);
    return observation({ prompt_id, prompt, platform: "Claude API", model, response: texts.join("\n"), citations, metadata: {
      web_search_requests: j.usage?.server_tool_use?.web_search_requests || 0, citation_count: citations.length, search_result_count: dedupe(resultUrls).length,
    } });
  } catch (e: any) { return observation({ prompt_id, prompt, platform: "Claude API", model, response: "", error: String(e?.message || e) }); }
}

async function gemini(env: Env, prompt_id: string, prompt: string) {
  const model = env.ONOMARIS_GEMINI_VISIBILITY_MODEL || "gemini-3.8-flash";
  const key = env.GEMINI_API_KEY || env.GOOGLE_API_KEY || "";
  try {
    const j = await postJson(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { "x-goog-api-key": key }, {
      contents: [{ role: "user", parts: [{ text: "Use Google Search to ground this answer in current public web information. Answer the following question:\n\n" + prompt }] }],
      tools: [{ google_search: {} }],
    });
    const cand = (j.candidates || [])[0] || {};
    const text = ((cand.content || {}).parts || []).filter((p: any) => p && p.text).map((p: any) => p.text).join("\n");
    const g = cand.groundingMetadata || {}, chunks = g.groundingChunks || [];
    const rawUrls: string[] = [], titles: string[] = [], sources: string[] = [], records: Record<string, string>[] = [];
    for (const ch of chunks) {
      const web = (ch && ch.web) || {}; const uri = web.uri, title = web.title, clean = cleanSource(title);
      if (uri) rawUrls.push(uri);
      if (title && !titles.includes(title)) titles.push(title);
      if (clean && !sources.includes(clean)) sources.push(clean);
      if (uri || title) records.push({ source: clean || title || "Unknown source", title: title || "", raw_uri: uri || "" });
    }
    // As in the MVP: scoring uses clean source names; raw Google redirect URLs stay in metadata.
    return observation({ prompt_id, prompt, platform: "Gemini API", model, response: text, citations: sources.length ? sources : dedupe(rawUrls), metadata: {
      web_search_queries: g.webSearchQueries || [], grounding_support_count: (g.groundingSupports || []).length, grounding_chunk_count: chunks.length,
      source_titles: titles, normalized_sources: sources, raw_grounding_urls: dedupe(rawUrls), grounding_sources: records,
    } });
  } catch (e: any) { return observation({ prompt_id, prompt, platform: "Gemini API", model, response: "", error: String(e?.message || e) }); }
}

async function perplexity(env: Env, prompt_id: string, prompt: string) {
  const model = env.ONOMARIS_PERPLEXITY_VISIBILITY_MODEL || "sonar-pro";
  try {
    const j = await postJson("https://api.perplexity.ai/chat/completions", { Authorization: `Bearer ${env.PERPLEXITY_API_KEY}` }, { model, messages: [{ role: "user", content: prompt }] });
    const text = j.choices?.[0]?.message?.content || "";
    const urls = (j.citations || j.search_results || []).map((c: any) => (typeof c === "string" ? c : c?.url));
    return observation({ prompt_id, prompt, platform: "Perplexity API", model, response: text, citations: dedupe(urls) });
  } catch (e: any) { return observation({ prompt_id, prompt, platform: "Perplexity API", model, response: "", error: String(e?.message || e) }); }
}

// Llama has no web-search grounding on Groq/Together, so its rows measure training-only answers.
async function llama(env: Env, prompt_id: string, prompt: string) {
  const model = env.ONOMARIS_LLAMA_MODEL || "llama-3.3-70b-versatile";
  const host = env.ONOMARIS_LLAMA_BASE_URL || LLAMA_DEFAULT_BASE_URL;
  const key = env.LLAMA_API_KEY || env.GROQ_API_KEY || env.TOGETHER_API_KEY;
  try {
    if (!key) throw new Error("No Llama host key set. Add LLAMA_API_KEY (or GROQ_API_KEY / TOGETHER_API_KEY).");
    const j = await postJson(`${host.replace(/\/$/, "")}/chat/completions`, { Authorization: `Bearer ${key}` }, { model, messages: [{ role: "user", content: prompt }] });
    return observation({ prompt_id, prompt, platform: "Meta Llama API", model, response: j.choices?.[0]?.message?.content || "", citations: [], metadata: { host, web_grounded: false } });
  } catch (e: any) { return observation({ prompt_id, prompt, platform: "Meta Llama API", model, response: "", error: String(e?.message || e), metadata: { host, web_grounded: false } }); }
}

const MAP: Record<Provider, (env: Env, id: string, p: string) => Promise<Record<string, unknown>>> = {
  "OpenAI API": openai, "Claude API": claude, "Gemini API": gemini, "Perplexity API": perplexity, "Meta Llama API": llama,
};

export async function collectOne(env: Env, provider: string, prompt_id: string, prompt: string) {
  const fn = MAP[provider as Provider];
  if (!fn) return observation({ prompt_id, prompt, platform: provider || "Unknown", model: "unknown", response: "", error: "Unknown provider" });
  return fn(env, prompt_id, prompt);
}

/** Port of consumer_verification_prompt_ids. */
export function consumerVerificationPromptIds(pf: { prompts: any[]; top_10_commercial_prompt_ids?: string[] }, max = 10): string[] {
  const pref = pf.top_10_commercial_prompt_ids || [];
  if (pref.length) return pref.slice(0, max);
  const rank = (p: any) => [p.commercial_intent !== "High", p.priority !== "High", !["Purchase", "Comparison", "Evaluation"].includes(p.intent_stage)].map(Number);
  return [...pf.prompts].sort((a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; }).slice(0, max).map((p) => p.prompt_id);
}
