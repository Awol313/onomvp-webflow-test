// Port of the MVP's Pydantic schemas (schemas/*.py in Awol313/MVP-V1), field for field.
// Each schema is sent to the OpenAI Responses API as the output format, and the reply is
// validated against it before it is saved.
import { z } from "zod";

const str = () => z.string();
const strList = () => z.array(z.string()).default([]);
const optStr = () => z.string().nullable().optional();
const optNum = () => z.number().nullable().optional();

export const Priority = z.enum(["Critical", "High", "Medium", "Low"]);
export const AssetStatus = z.enum([
  "READY TO PUBLISH", "READY FOR CLIENT APPROVAL", "NEEDS CLIENT INPUT",
  "READY FOR DEVELOPER", "RESEARCH REQUIRED", "OUTREACH REQUIRED", "MONITOR",
  "APPROVED", "REJECTED", "COMPLETE",
]);
export const ASSET_STATUSES = AssetStatus.options;
const InputStatus = z.enum(["Available", "Partial", "Not Provided"]);

export const ClientIdentity = z.object({
  client_id: str(),
  business_name: str(),
  website: str(),
  industry: str(),
  service_area: str(),
  country: z.string().default("US"),
});
export type ClientIdentityT = z.infer<typeof ClientIdentity>;

const MetricSet = z.object({
  site_readiness_score: optNum(),
  ai_visibility_score: optNum(),
  share_of_model: optNum(),
  citation_rate: optNum(),
  recommendation_rate: optNum(),
  website_citation_rate: optNum(),
  third_party_citation_rate: optNum(),
  accuracy_rate: optNum(),
});

// ---- 1. Site Auditor
export const SiteAuditOutput = z.object({
  client: ClientIdentity,
  audit_date: str(),
  site_readiness_score: z.number().min(0).max(100),
  primary_services: strList(),
  primary_products: strList(),
  primary_customer_types: strList(),
  primary_use_cases: strList(),
  primary_problems_solved: strList(),
  specialties_differentiators: strList(),
  geographic_markets: strList(),
  important_pages: z.array(z.object({
    sa_id: str(), url: str(), page_type: str(), main_topic: str(),
    commercial_importance: z.enum(["High", "Medium", "Low"]),
    answerability: z.enum(["Strong", "Moderate", "Weak"]),
    notes: z.string().default(""),
  })).default([]),
  findings: z.array(z.object({
    sa_id: str(), category: str(), finding: str(),
    evidence: z.string().default(""),
    severity: Priority.default("Medium"),
    affected_url: optStr(),
  })).default([]),
  existing_faq_topics: strList(),
  existing_schema: strList(),
  trust_authority_signals: strList(),
  authority_gaps: strList(),
  citation_signals: strList(),
  citation_gaps: strList(),
  entity_signals: strList(),
  entity_inconsistencies: strList(),
  local_geo_signals: strList(),
  internal_linking_findings: strList(),
  ai_retrieval_crawl_concerns: strList(),
  recommended_topics_for_prompt_research: strList(),
  top_10_findings: strList(),
});

// ---- 2. Prompt Finder
export const PromptFinderOutput = z.object({
  client: ClientIdentity,
  prompt_set_version: str(),
  generated_date: str(),
  prompts: z.array(z.object({
    prompt_id: str(), prompt: str(),
    intent_stage: z.enum(["Discovery", "Evaluation", "Comparison", "Purchase", "Other"]),
    intent_type: str(), topic_service: str(),
    commercial_intent: z.enum(["High", "Medium", "Low"]),
    geographic: z.boolean(),
    location: optStr(),
    priority: z.enum(["High", "Medium", "Low"]),
  })),
  discovery_prompt_ids: strList(),
  comparison_prompt_ids: strList(),
  evaluation_prompt_ids: strList(),
  local_prompt_ids: strList(),
  problem_solution_prompt_ids: strList(),
  high_purchase_intent_prompt_ids: strList(),
  top_10_commercial_prompt_ids: strList(),
  competitor_discovery_terms: strList(),
  topics_requiring_visibility_testing: strList(),
});
export type PromptFinderT = z.infer<typeof PromptFinderOutput>;

// ---- 3. Visibility Tracker
export const VisibilityResult = z.object({
  vt_id: str(), prompt_id: str(), prompt: str(), platform: str(), test_date: str(),
  intent_stage: optStr(), commercial_intent: optStr(),
  geographic: z.boolean().nullable().optional(), location: optStr(),
  brand_mentioned: z.boolean(),
  brand_position: optStr(),
  recommended: z.enum(["Yes", "No", "Neutral"]),
  recommendation_strength: z.enum(["Strong", "Moderate", "Weak", "None"]),
  website_cited: z.boolean(),
  third_party_citation: z.boolean(),
  citation_sources: strList(),
  competitors_mentioned: strList(),
  competitor_positions: z.record(z.string(), z.string()).default({}),
  brand_description: z.string().default(""),
  description_accuracy: z.enum(["Accurate", "Mostly Accurate", "Mixed", "Inaccurate", "Not Applicable"]),
  service_match: z.enum(["Yes", "Partially", "No", "Not Applicable"]),
  geographic_match: z.enum(["Correct", "Partial", "Incorrect", "Not Applicable"]),
  sentiment: z.enum(["Positive", "Neutral", "Negative", "Not Applicable"]),
  notes: z.string().default(""),
});
export const VisibilityTrackerOutput = z.object({
  client: ClientIdentity,
  tracking_date: str(),
  prompt_set_version: str(),
  tracking_version: str(),
  platforms_tested: z.array(z.string()),
  total_prompt_finder_prompts: z.number().int(),
  total_prompts_tested: z.number().int(),
  total_prompt_platform_tests: z.number().int(),
  supplemental_prompts_used: z.number().int().default(0),
  metrics: MetricSet,
  results: z.array(VisibilityResult),
  competitors: z.array(z.object({
    competitor: str(), total_mentions: z.number().int(),
    platforms: strList(), prompt_ids: strList(),
    recommendation_frequency: optNum(),
    citation_sources: strList(),
  })).default([]),
  strongest_visibility_areas: strList(),
  weakest_visibility_areas: strList(),
  high_intent_prompts_brand_missing: strList(),
  prompts_competitors_dominate: strList(),
  prompts_brand_mentioned_not_recommended: strList(),
  website_citation_gaps: strList(),
  third_party_citation_gaps: strList(),
  incorrect_or_weak_descriptions: strList(),
  local_visibility_gaps: strList(),
  recurring_citation_sources: strList(),
  sources_supporting_competitors_not_brand: strList(),
  potential_website_content_gaps: strList(),
  top_5_visibility_gaps: strList(),
  top_5_findings_for_rx: strList(),
});
export type VisibilityTrackerT = z.infer<typeof VisibilityTrackerOutput>;

// ---- 4. Visibility Rx
const score = () => z.number().int().min(1).max(5);
export const VisibilityRxOutput = z.object({
  client: ClientIdentity,
  rx_date: str(),
  inputs_available: z.object({ site_auditor: InputStatus, prompt_finder: InputStatus, visibility_tracker: InputStatus }),
  current_metrics: MetricSet,
  primary_diagnosis: z.array(z.string()),
  prescriptions: z.array(z.object({
    rx_id: str(), problem: str(), evidence_ids: strList(), source_finding: str(),
    recommended_action: str(), deliverable_needed: str(),
    target_page: optStr(), target_prompt_ids: strList(),
    impact: score(), urgency: score(), ease: score(), citation_potential: score(), commercial_relevance: score(),
    priority_score: z.number().int().min(5).max(25),
    priority: Priority,
    implementation_window: z.enum(["Now", "30 Days", "60 Days", "90 Days", "Long Term"]),
    owner_recommendation: str(),
    client_approval_required: z.boolean().default(false),
    developer_required: z.boolean().default(false),
    third_party_required: z.boolean().default(false),
    expected_outcome: str(), kpi: str(),
    retest_timing: optStr(), dependency: optStr(),
  })),
  fast_win_rx_ids: strList(),
  content_rx_ids: strList(),
  citation_rx_ids: strList(),
  schema_rx_ids: strList(),
  technical_rx_ids: strList(),
  entity_authority_rx_ids: strList(),
  digital_pr_rx_ids: strList(),
  community_rx_ids: strList(),
  original_data_rx_ids: strList(),
  monitoring_rx_ids: strList(),
  long_term_authority_rx_ids: strList(),
  top_5_execution_priorities: strList(),
  asset_request: z.object({
    direct_answers_needed: z.number().int().default(0),
    faqs_needed: z.number().int().default(0),
    page_optimizations_needed: z.number().int().default(0),
    citation_assets_needed: z.number().int().default(0),
    schema_assets_needed: z.number().int().default(0),
    internal_linking_assets_needed: z.number().int().default(0),
    monitoring_assets_needed: z.number().int().default(0),
    digital_pr_assets_needed: z.number().int().default(0),
    community_assets_needed: z.number().int().default(0),
    third_party_authority_assets_needed: z.number().int().default(0),
    original_research_assets_needed: z.number().int().default(0),
  }),
  client_inputs_required: strList(),
  client_approvals_required: strList(),
  developer_tasks_required: strList(),
  third_party_tasks_required: strList(),
});

// ---- 5. GEO Execution Builder
export const ExecutionAsset = z.object({
  asset_id: str(), asset_type: str(),
  rx_ids: strList(), upstream_ids: strList(),
  target_page: optStr(),
  title: str(), content: str(),
  status: AssetStatus,
  owner: optStr(),
  placeholders: strList(),
  notes: z.string().default(""),
});
export const GeoExecutionOutput = z.object({
  client: ClientIdentity,
  execution_date: str(),
  rx_version: optStr(),
  total_actions_reviewed: z.number().int(),
  assets: z.array(ExecutionAsset),
  client_approvals_required: strList(),
  client_inputs_required: strList(),
  developer_tasks_required: strList(),
  third_party_tasks_required: strList(),
  next_7_days: strList(),
  days_8_30: strList(),
  days_31_60: strList(),
  days_61_90: strList(),
  long_term: strList(),
  top_5_completed_or_prepared_actions: strList(),
  fastest_win: optStr(),
  highest_impact_action: optStr(),
  best_citation_opportunity: optStr(),
  biggest_content_gap: optStr(),
  biggest_competitive_opportunity: optStr(),
});

// ---- 6. Client Report
export const ClientReportOutput = z.object({
  client: ClientIdentity,
  report_date: str(),
  workflow_completed: z.object({
    site_auditor: InputStatus, prompt_finder: InputStatus, visibility_tracker: InputStatus,
    visibility_rx: InputStatus, geo_execution_builder: InputStatus, client_report: InputStatus,
  }),
  executive_summary: str(),
  current_ai_visibility: optStr(),
  biggest_opportunity: str(),
  biggest_risk: str(),
  fastest_win: str(),
  ninety_day_direction: str(),
  baseline_metrics: MetricSet,
  top_findings: z.array(z.string()),
  top_prescriptions: z.array(z.string()),
  asset_counts: z.object({
    direct_answers: z.number().int(), faqs: z.number().int(), page_optimizations: z.number().int(),
    citations: z.number().int(), schema_assets: z.number().int(), internal_links: z.number().int(),
    monitoring_assets: z.number().int(), digital_pr_assets: z.number().int(), community_assets: z.number().int(),
    third_party_authority_assets: z.number().int(), original_data_assets: z.number().int(),
  }),
  ready_to_publish: strList(),
  needs_approval: strList(),
  needs_client_input: strList(),
  needs_developer: strList(),
  needs_third_party: strList(),
  top_5_actions: z.array(z.string()),
  recommended_retest_date: optStr(),
  next_workflow_stage: z.enum(["Monthly Visibility Tracker", "Project Complete", "Other"]).default("Monthly Visibility Tracker"),
  report_markdown: str(),
});

/** JSON Schema for the OpenAI output format (non-strict, like the MVP's visibility tracker). */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}
