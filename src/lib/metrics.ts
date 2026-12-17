// Port of normalize_visibility_metrics (services/orchestrator.py): the model classifies each
// result row, but counts and rates are recomputed here so they can't drift from the rows.
import type { VisibilityTrackerT } from "./schemas";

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
