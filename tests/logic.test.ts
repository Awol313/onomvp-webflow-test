// Unit tests for the parts of the port that must match the Streamlit MVP exactly.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeVisibilityMetrics } from "../src/lib/metrics.ts";
import { VisibilityTrackerOutput, PromptFinderOutput, ClientReportOutput, jsonSchemaFor } from "../src/lib/schemas.ts";

const client = { client_id: "ONM-1", business_name: "Acme", website: "https://example.com", industry: "Mfg", service_area: "Ohio", country: "US" };
const row = (i: number, platform: string, brand: boolean, rec: string, comps: string[], acc: string, cites: string[] = []) => ({
  vt_id: `VT${i}`, prompt_id: `PF00${1 + (i % 2)}`, prompt: "p", platform, test_date: "2026-12-16", brand_mentioned: brand,
  recommended: rec, recommendation_strength: "Moderate", website_cited: brand, third_party_citation: false, citation_sources: cites,
  competitors_mentioned: comps, description_accuracy: acc, service_match: "Yes", geographic_match: "Correct", sentiment: "Positive",
});
const tracker = (results: unknown[]) => VisibilityTrackerOutput.parse({
  client, tracking_date: "2026-12-16", prompt_set_version: "v1", tracking_version: "t1", platforms_tested: ["junk"],
  total_prompt_finder_prompts: 2, total_prompts_tested: 99, total_prompt_platform_tests: 99,
  metrics: { ai_visibility_score: 0.99, share_of_model: 0.99 }, results,
});

test("visibility metrics are recomputed from the result rows", () => {
  const o = normalizeVisibilityMetrics(tracker([
    row(0, "OpenAI API", true, "Yes", ["Comp A"], "Accurate"),
    row(1, "OpenAI API", false, "No", ["Comp A", "Comp B"], "Not Applicable"),
    row(2, "Perplexity API", true, "Neutral", [], "Mixed"),
    row(3, "Perplexity API", false, "No", ["Comp B", "Comp B"], "Not Applicable", ["https://x.com"]),
  ]));
  assert.equal(o.total_prompts_tested, 2);
  assert.equal(o.total_prompt_platform_tests, 4);
  assert.deepEqual(o.platforms_tested, ["OpenAI API", "Perplexity API"]);
  assert.equal(o.metrics.ai_visibility_score, 0.5);
  assert.equal(o.metrics.recommendation_rate, 0.25);
  assert.equal(o.metrics.website_citation_rate, 0.5);
  assert.equal(o.metrics.third_party_citation_rate, 0);
  assert.equal(o.metrics.citation_rate, 0.75); // two brand rows cite the website, one other row has a source
  assert.equal(o.metrics.share_of_model, 2 / 6); // duplicate competitor in a row counts once, as in the MVP
  assert.equal(o.metrics.accuracy_rate, 0.5);
});

test("rates with no denominator are null, and empty results are left alone", () => {
  const o = normalizeVisibilityMetrics(tracker([row(0, "OpenAI API", false, "No", [], "Not Applicable")]));
  assert.equal(o.metrics.share_of_model, null);
  assert.equal(o.metrics.accuracy_rate, null);
  const empty = normalizeVisibilityMetrics(tracker([]));
  assert.equal(empty.metrics.ai_visibility_score, 0.99);
  assert.equal(empty.total_prompts_tested, 99);
});

test("schemas apply the MVP's defaults and reject out-of-range values", () => {
  const pf = PromptFinderOutput.parse({ client, prompt_set_version: "v1", generated_date: "d", prompts: [] });
  assert.deepEqual(pf.top_10_commercial_prompt_ids, []);
  assert.equal(PromptFinderOutput.safeParse({ client, prompt_set_version: "v1", generated_date: "d", prompts: [{ prompt_id: "PF001", prompt: "x", intent_stage: "Maybe" }] }).success, false);
  const bad = ClientReportOutput.safeParse({ client, report_date: "d" });
  assert.equal(bad.success, false);
});

test("every stage schema converts to a JSON Schema object for the OpenAI output format", async () => {
  const s = await import("../src/lib/schemas.ts");
  for (const name of ["SiteAuditOutput", "PromptFinderOutput", "VisibilityTrackerOutput", "VisibilityRxOutput", "GeoExecutionOutput", "ClientReportOutput"] as const) {
    const js = jsonSchemaFor((s as any)[name]);
    assert.equal(js.type, "object", name);
    assert.ok(js.properties && "client" in (js.properties as object), name);
    assert.equal("$schema" in js, false, name);
  }
});
