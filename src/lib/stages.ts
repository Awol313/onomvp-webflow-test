// The six-stage workflow, ported from services/orchestrator.py and onomaris_agents/*.py.
// Models, tools and instructions match the MVP. Each stage runs as an OpenAI Responses API
// call in background mode: start it, store the response id, and poll until it finishes.
import type { z } from "zod";
import {
  SiteAuditOutput, PromptFinderOutput, VisibilityTrackerOutput, VisibilityRxOutput,
  GeoExecutionOutput, ClientReportOutput, jsonSchemaFor, type ClientIdentityT, type VisibilityTrackerT,
} from "./schemas";
import siteAuditor from "./prompts/site_auditor.md?raw";
import promptFinder from "./prompts/prompt_finder.md?raw";
import visibilityTracker from "./prompts/visibility_tracker.md?raw";
import visibilityRx from "./prompts/visibility_rx.md?raw";
import geoExecution from "./prompts/geo_execution_builder.md?raw";
import clientReport from "./prompts/client_report.md?raw";

/** Optional override, used only to test against a stand-in server. Defaults to OpenAI. */
export const openaiBase = (env: Env) => (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");

export type StageKey = "site_audit" | "prompt_finder" | "visibility_tracker" | "visibility_rx" | "geo_execution" | "client_report";

export interface StageDef {
  key: StageKey;
  name: string;
  model: (env: Env) => string;
  webSearch: boolean;
  instructions: string;
  schema: z.ZodType;
  needs: StageKey[];
}

export const STAGES: StageDef[] = [
  { key: "site_audit", name: "Site Auditor", model: () => "gpt-5.6-terra", webSearch: true, instructions: siteAuditor, schema: SiteAuditOutput, needs: [] },
  { key: "prompt_finder", name: "Prompt Finder", model: (e) => e.ONOMARIS_PROMPT_FINDER_MODEL || "gpt-5.6-terra", webSearch: false, instructions: promptFinder, schema: PromptFinderOutput, needs: ["site_audit"] },
  { key: "visibility_tracker", name: "Visibility Tracker", model: () => "gpt-5.6-terra", webSearch: true, instructions: visibilityTracker, schema: VisibilityTrackerOutput, needs: ["prompt_finder"] },
  { key: "visibility_rx", name: "Visibility Rx", model: () => "gpt-5.6-sol", webSearch: false, instructions: visibilityRx, schema: VisibilityRxOutput, needs: ["site_audit", "prompt_finder", "visibility_tracker"] },
  { key: "geo_execution", name: "GEO Execution Builder", model: () => "gpt-5.6-sol", webSearch: true, instructions: geoExecution, schema: GeoExecutionOutput, needs: ["site_audit", "prompt_finder", "visibility_tracker", "visibility_rx"] },
  { key: "client_report", name: "Client Report", model: () => "gpt-5.6-terra", webSearch: false, instructions: clientReport, schema: ClientReportOutput, needs: ["site_audit", "prompt_finder", "visibility_tracker", "visibility_rx", "geo_execution"] },
];
export const stageDef = (k: string) => STAGES.find((s) => s.key === k);

/** The JSON each stage receives, with the same keys the MVP's orchestrator sent. */
export function buildInput(stage: StageKey, client: ClientIdentityT, a: Record<string, unknown>, evidence?: unknown[]) {
  const base: Record<string, unknown> = { client };
  if (stage === "site_audit") return base;
  if (stage === "prompt_finder") return { ...base, site_audit: a.site_audit };
  if (stage === "visibility_tracker") return { ...base, prompt_finder: a.prompt_finder, platform_evidence: evidence ?? [] };
  const full: Record<string, unknown> = { ...base, site_audit: a.site_audit, prompt_finder: a.prompt_finder, visibility_tracker: a.visibility_tracker };
  if (stage === "visibility_rx") return full;
  full.visibility_rx = a.visibility_rx;
  if (stage === "geo_execution") return full;
  full.geo_execution = a.geo_execution;
  return full;
}

export async function startStage(env: Env, def: StageDef, input: unknown): Promise<{ id: string; model: string }> {
  if (!env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set in this app's Webflow Cloud environment.");
  const model = def.model(env);
  const body: Record<string, unknown> = {
    model,
    instructions: def.instructions,
    input: JSON.stringify(input, null, 2),
    background: true,
    store: true,
    text: { format: { type: "json_schema", name: def.key, schema: jsonSchemaFor(def.schema), strict: false } },
  };
  if (def.webSearch) body.tools = [{ type: "web_search", search_context_size: "medium" }];
  const r = await fetch(`${openaiBase(env)}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${j?.error?.message || "request failed"}`);
  return { id: j.id, model };
}

export interface PollResult {
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled" | "incomplete";
  text?: string;
  error?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
}

export async function pollStage(env: Env, responseId: string): Promise<PollResult> {
  const r = await fetch(`${openaiBase(env)}/responses/${encodeURIComponent(responseId)}`, {
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` },
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) return { status: "failed", error: `OpenAI ${r.status}: ${j?.error?.message || "lookup failed"}` };
  const out: PollResult = { status: j.status, usage: j.usage };
  if (j.status === "completed") {
    out.text = (j.output || []).flatMap((o: any) => (o.content || []).filter((c: any) => c.type === "output_text").map((c: any) => c.text)).join("");
  } else if (j.status === "failed" || j.status === "incomplete") {
    out.error = j.error?.message || j.incomplete_details?.reason || j.status;
  }
  return out;
}

/** Validate and post-process a finished stage. Throws with a readable message if the output doesn't fit. */
export function finishStage(def: StageDef, text: string, client: ClientIdentityT) {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new Error("The model's reply was not valid JSON."); }
  raw.client = { ...client, ...(raw.client || {}), client_id: client.client_id };
  const parsed = def.schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    throw new Error(`The output didn't match the ${def.name} schema: ${first}`);
  }
  let data: any = parsed.data;
  if (def.key === "visibility_tracker") data = normalizeVisibilityMetrics(data);
  return data;
}

/** Port of normalize_visibility_metrics: counts and rates are recomputed from the result rows. */
export function normalizeVisibilityMetrics(o: VisibilityTrackerT): VisibilityTrackerT {
  const rows = o.results || [];
  const total = rows.length;
  if (!total) return o;
  o.total_prompts_tested = new Set(rows.map((r) => r.prompt_id).filter(Boolean)).size;
  o.total_prompt_platform_tests = total;
  o.platforms_tested = [...new Set(rows.map((r) => r.platform).filter(Boolean))].sort();
  const brand = rows.filter((r) => r.brand_mentioned).length;
  const rec = rows.filter((r) => r.recommended === "Yes").length;
  const web = rows.filter((r) => r.website_cited).length;
  const third = rows.filter((r) => r.third_party_citation).length;
  const cite = rows.filter((r) => r.website_cited || r.third_party_citation || (r.citation_sources || []).length > 0).length;
  const comp = rows.reduce((n, r) => n + new Set(r.competitors_mentioned || []).size, 0);
  const acc = rows.filter((r) => r.brand_mentioned && r.description_accuracy !== "Not Applicable");
  const accurate = acc.filter((r) => r.description_accuracy === "Accurate" || r.description_accuracy === "Mostly Accurate").length;
  const m = o.metrics;
  m.ai_visibility_score = brand / total;
  m.recommendation_rate = rec / total;
  m.website_citation_rate = web / total;
  m.third_party_citation_rate = third / total;
  m.citation_rate = cite / total;
  m.share_of_model = brand + comp ? brand / (brand + comp) : null;
  m.accuracy_rate = acc.length ? accurate / acc.length : null;
  return o;
}
