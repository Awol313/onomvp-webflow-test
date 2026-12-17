// Browser side of the MVP test. Replaces the Streamlit pages: app.py (Workspace),
// pages/3_API_Visibility.py, pages/7_Execution_Asset_Library.py and the report download.
import { marked } from "marked";

// The report is model-written Markdown: show any raw HTML in it as text, never as markup.
marked.use({ renderer: { html(token: any) { return esc(token.text ?? token.raw ?? ""); } } });

const app = document.getElementById("app")!;
const BASE = app.dataset.base || "";
type Any = any;

const S: Any = { tab: "workspace", state: null, clientId: null, data: null, polling: {}, bench: null, assetFilter: "", newClient: false, flash: "", err: "" };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pct = (v: unknown) => (typeof v === "number" ? `${Math.round(v * 1000) / 10}%` : "—");

async function api(method: string, path: string, body?: unknown) {
  const r = await fetch(`${BASE}/api${path}`, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) { location.href = `${BASE}/login`; throw new Error("Not signed in"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}
function download(name: string, text: string, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function loadState() { S.state = await api("GET", "/state"); }
async function loadClient() {
  if (!S.clientId) { S.data = null; return; }
  S.data = await api("GET", `/clients/${encodeURIComponent(S.clientId)}`);
  for (const r of S.data.runs || []) if (r.status === "running") poll(r.id, r.stage);
}

/* ---------- stage runs (background on OpenAI, polled here) ---------- */
function runningStage(stage: string) { return Object.values(S.polling).some((p: Any) => p.stage === stage); }
async function startRun(stage: string, extra: Any = {}) {
  S.err = "";
  try {
    const j = await api("POST", `/clients/${encodeURIComponent(S.clientId)}/run`, { stage, ...extra });
    poll(j.run_id, stage);
  } catch (e: Any) { S.err = `${stage}: ${e.message}`; }
  render();
}
function poll(runId: string, stage: string) {
  if (S.polling[runId]) return;
  S.polling[runId] = { stage, started: Date.now() };
  const tick = async () => {
    try {
      const j = await api("GET", `/runs/${runId}`);
      if (j.status === "running") { setTimeout(tick, 5000); renderStatusOnly(); return; }
      delete S.polling[runId];
      if (j.status === "complete") S.flash = `${stageName(stage)} complete.`; else S.err = `${stageName(stage)} failed: ${j.error || "unknown error"}`;
      await loadClient(); render();
    } catch (e: Any) { delete S.polling[runId]; S.err = e.message; render(); }
  };
  setTimeout(tick, 4000);
}
const stageName = (k: string) => (S.state?.stages || []).find((s: Any) => s.key === k)?.name || k;
function renderStatusOnly() {
  for (const p of Object.values(S.polling) as Any[]) {
    const el = document.querySelector(`[data-status="${p.stage}"]`);
    if (el) el.textContent = `Running… ${Math.round((Date.now() - p.started) / 1000)}s`;
  }
}

/* ---------- views ---------- */
function nav() {
  const t = (k: string, l: string) => `<button class="tab" data-tab="${k}"${S.tab === k ? ' aria-current="page"' : ""}>${l}</button>`;
  return `<nav class="nav noprint"><span class="brand"><img class="logo" src="${esc(S.state?.logo)}" alt="" onerror="this.hidden=true"><span>Onomaris.ai<small>AI Visibility Intelligence · test build</small></span></span>
    <div class="tabs">${t("workspace", "Workspace")}${t("visibility", "API Visibility")}${t("assets", "Asset Library")}${t("report", "Report")}</div></nav>`;
}
function clientBar() {
  const opts = (S.state.clients || []).map((c: Any) => `<option value="${esc(c.id)}"${c.id === S.clientId ? " selected" : ""}>${esc(c.business_name)} — ${esc(c.id)}</option>`).join("");
  return `<div class="row spread noprint" style="margin-top:20px"><div class="f" style="min-width:320px;flex:1;max-width:520px"><label for="pick">Client workspace</label>
    <select id="pick" data-act="pick"><option value="">Choose a client…</option>${opts}</select></div>
    <button class="btn" data-act="new-client">+ New client</button></div>
    ${S.err ? `<p class="banner">${esc(S.err)}</p>` : ""}${S.flash ? `<p class="banner" style="background:var(--accent-soft);color:var(--accent-dark)">${esc(S.flash)}</p>` : ""}
    ${!S.state.openai ? `<p class="banner">OPENAI_API_KEY is not set in this app's Webflow Cloud environment. Add it before running an agent.</p>` : ""}`;
}
function newClientForm() {
  const f = (id: string, l: string, ph = "", v = "") => `<div class="f"><label for="nc-${id}">${l}</label><input id="nc-${id}" name="${id}" placeholder="${esc(ph)}" value="${esc(v)}"></div>`;
  return `<div class="panel" style="margin-top:16px"><h2>Create client</h2><form id="newclient" class="form">
    ${f("business_name", "Business name")}${f("website", "Website", "https://example.com")}${f("industry", "Industry")}${f("service_area", "Primary service area")}
    ${f("country", "Country", "", "US")}${f("client_id", "Client ID", "", `ONM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`)}
    <div class="full row"><button class="btn primary" type="submit">Create client</button><button class="btn" type="button" data-act="cancel-new">Cancel</button></div></form></div>`;
}
function outputBox(stage: string, label: string) {
  const d = S.data.artifacts[stage]; if (!d) return "";
  return `<details style="margin-top:10px"><summary>View ${esc(label)} output <span class="muted" style="font-weight:500;margin-left:8px">saved ${esc(S.data.updated[stage] || "")} UTC</span></summary>
    <div class="row" style="margin:8px 0"><button class="btn small" data-act="dl" data-stage="${stage}">Download JSON</button></div><pre class="out">${esc(JSON.stringify(d, null, 2))}</pre></details>`;
}
function workspace() {
  if (!S.data) return `<div class="empty show" style="margin-top:20px">Choose a client or create a new one.</div>`;
  const c = S.data.client, A = S.data.artifacts, stages = S.state.stages;
  const done = stages.filter((s: Any) => A[s.key]).length;
  const lastRun = (k: string) => (S.data.runs || []).find((r: Any) => r.stage === k);
  const panels = stages.map((s: Any, i: number) => {
    const ready = s.needs.every((n: string) => A[n]), running = runningStage(s.key), lr = lastRun(s.key);
    const st = running ? `<span class="status run" data-status="${s.key}">Running…</span>` : lr && lr.status === "failed" ? `<span class="status bad">Last run failed: ${esc(lr.error)}</span>` : "";
    let extra = "", disabled = !ready || running || !S.state.openai;
    if (s.key === "visibility_tracker") {
      const saved = (A.visibility_api_evidence?.evidence || []).filter((e: Any) => !e.error);
      extra = `<p class="banner">MVP safeguard: provide real platform observations. The tracker won't pretend one model tested another platform. Use the API Visibility tab to collect live API evidence, or paste observations as JSON.</p>
        <div class="f" style="margin-top:10px"><label for="ev">Platform evidence (JSON)</label><textarea id="ev" class="code">${esc(S.evDraft ?? "[]")}</textarea>
        <div class="hint">Example: [{"prompt_id":"PF001","platform":"Perplexity","response":"...","citations":["..."]}]</div></div>
        ${saved.length ? `<p class="muted" style="margin-top:6px">${saved.length} saved API observations available. <button class="btn small" data-act="use-saved">Score saved API evidence</button></p>` : ""}`;
    }
    if (s.key === "client_report") {
      extra = `<div class="checks"><label><input type="checkbox" id="approve" ${S.approved ? "checked" : ""} ${A.geo_execution ? "" : "disabled"}> I reviewed the GEO Execution Builder output and approve it for the Client Report.</label></div>`;
      disabled = disabled || !S.approved;
    }
    return `<div class="stage"><div class="row spread"><h3><span class="dot${A[s.key] ? " ok" : ""}">${A[s.key] ? "✓" : i + 1}</span>${esc(s.name)}</h3>
      <span class="muted" style="font-size:.85rem">${esc(s.model)}${s.webSearch ? " + web search" : ""}</span></div>${extra}
      <div class="row" style="margin-top:12px"><button class="btn primary" data-act="run" data-stage="${s.key}" ${disabled ? "disabled" : ""}>${A[s.key] ? "Run again" : "Run"} ${esc(s.name)}</button>${st}
      ${!ready ? `<span class="muted">Needs: ${s.needs.filter((n: string) => !A[n]).map(stageName).join(", ")}</span>` : ""}</div>${outputBox(s.key, s.name)}</div>`;
  }).join("");
  return `<div class="metrics"><div class="metric"><span>Client</span><b>${esc(c.business_name)}</b></div><div class="metric"><span>Website</span><b>${esc(c.website.replace(/^https?:\/\//, ""))}</b></div>
    <div class="metric"><span>Service area</span><b>${esc(c.service_area)}</b></div><div class="metric"><span>Stages</span><b>${done}/6</b></div></div>
    <div class="bar"><i style="width:${(done / 6) * 100}%"></i></div>
    <p class="muted" style="margin-top:10px">Each stage uses the saved output from the stages before it. Stages run in the background, so you can leave this page and come back.</p>${panels}`;
}

function visibility() {
  if (!S.data) return `<div class="empty show" style="margin-top:20px">Choose a client first.</div>`;
  const A = S.data.artifacts, pf = A.prompt_finder;
  if (!pf) return `<p class="banner">This client doesn't have a Prompt Finder output yet. Complete Stage 2 first.</p>`;
  const prov = S.state.providers;
  const chosen = S.provChosen || Object.keys(prov).filter((k) => prov[k]);
  const b = S.bench;
  const raw = A.visibility_api_evidence?.evidence || [];
  const ok = raw.filter((e: Any) => !e.error).length;
  const tracker = A.visibility_tracker, m = tracker?.metrics || {};
  const lookup: Record<string, string> = Object.fromEntries(pf.prompts.map((p: Any) => [p.prompt_id, p.prompt]));
  const vq = verificationIds(pf).map((id: string) => ({ prompt_id: id, prompt: lookup[id] || "", surfaces: ["ChatGPT", "Claude.ai", "Gemini", "Perplexity", "Google AI Overviews"] }));
  return `<p class="muted" style="margin-top:16px">Automated API benchmark plus separate consumer-surface verification. API results are never labeled as consumer ChatGPT, Claude, Gemini or Perplexity results.</p>
  <h2 style="margin-top:22px">1. Provider connections</h2>
  <div class="metrics">${Object.keys(prov).map((k) => `<div class="metric"><span>${esc(k)}</span><b>${prov[k] ? "Connected" : "Key needed"}</b></div>`).join("")}</div>
  <div class="checks">${Object.keys(prov).map((k) => `<label><input type="checkbox" data-prov="${esc(k)}" ${chosen.includes(k) ? "checked" : ""}>${esc(k)}</label>`).join("")}</div>
  <p class="note" style="margin-top:12px">Methodology: the same Prompt Finder wording is sent to each selected API. Responses, citations, provider and model labels, and timestamps are kept as raw evidence. Meta Llama rows have no web search, so they measure training-only answers.</p>
  <div class="checks">${["3|Test run — top 3 prompts", "10|Commercial sample — top 10 prompts", "0|Full Prompt Market"].map((o) => { const [v, l] = o.split("|"); return `<label><input type="radio" name="size" value="${v}" ${String(S.size ?? 3) === v ? "checked" : ""}>${l}</label>`; }).join("")}</div>
  <div class="row" style="margin-top:12px"><button class="btn primary" data-act="bench" ${b?.running || !chosen.length ? "disabled" : ""}>Run API visibility benchmark</button>
  ${b ? `<span class="status ${b.running ? "run" : ""}">${b.running ? `Collecting… ${b.done}/${b.total} calls` : esc(b.msg || "")}</span>` : ""}</div>
  ${b?.running ? `<div class="bar"><i style="width:${(b.done / Math.max(1, b.total)) * 100}%"></i></div>` : ""}
  ${raw.length ? `<div class="metrics"><div class="metric"><span>API observations</span><b>${raw.length}</b></div><div class="metric"><span>Successful</span><b>${ok}</b></div><div class="metric"><span>Errors</span><b>${raw.length - ok}</b></div><div class="metric"><span>Scored</span><b>${tracker ? "Yes" : "No"}</b></div></div>
    <div class="row" style="margin-top:10px"><button class="btn" data-act="use-saved" ${ok && !runningStage("visibility_tracker") ? "" : "disabled"}>Rescore saved API evidence</button><button class="btn" data-act="dl-ev">Download API evidence JSON</button>
    ${runningStage("visibility_tracker") ? `<span class="status run" data-status="visibility_tracker">Scoring…</span>` : ""}</div>
    <details><summary>View raw API evidence</summary><pre class="out">${esc(JSON.stringify(raw, null, 2))}</pre></details>` : ""}
  <h2 style="margin-top:28px">2. Consumer-surface verification</h2>
  <p class="muted">The highest-value prompts to check by hand in the real consumer products. This layer stays separate from the API benchmark.</p>
  <div class="scroll"><table class="t"><tr><th>Prompt ID</th><th>Prompt</th></tr>${vq.map((r: Any) => `<tr><th>${esc(r.prompt_id)}</th><td>${esc(r.prompt)}</td></tr>`).join("")}</table></div>
  <div class="row" style="margin-top:10px"><button class="btn" data-act="dl-queue">Download consumer verification queue</button></div>
  <div class="f" style="margin-top:14px"><label for="cev">Observed consumer-surface evidence (JSON, optional)</label><textarea id="cev" class="code">${esc(JSON.stringify(A.visibility_consumer_evidence?.evidence || [], null, 2))}</textarea>
  <div class="hint">Example: [{"prompt_id":"PF001","platform":"ChatGPT UI","surface_type":"Consumer UI","response":"...","citations":["..."]}]</div></div>
  <div class="row" style="margin-top:8px"><button class="btn" data-act="save-consumer">Save consumer verification evidence</button></div>
  <h2 style="margin-top:28px">3. Current scored visibility</h2>
  ${tracker ? `<div class="metrics"><div class="metric"><span>AI visibility</span><b>${pct(m.ai_visibility_score)}</b></div><div class="metric"><span>Share of model</span><b>${pct(m.share_of_model)}</b></div><div class="metric"><span>Citation rate</span><b>${pct(m.citation_rate)}</b></div><div class="metric"><span>Recommendation rate</span><b>${pct(m.recommendation_rate)}</b></div></div>
    <p class="muted" style="margin-top:8px">These metrics reflect the API evidence passed to the scorer, recalculated from the result rows. Consumer verification stays a separately labeled layer.</p>` : `<p class="muted">Run a benchmark to create the scored Visibility Tracker output.</p>`}`;
}
function verificationIds(pf: Any, max = 10): string[] {
  const pref = pf.top_10_commercial_prompt_ids || [];
  if (pref.length) return pref.slice(0, max);
  const rank = (p: Any) => [p.commercial_intent !== "High", p.priority !== "High", !["Purchase", "Comparison", "Evaluation"].includes(p.intent_stage)].map(Number);
  return [...pf.prompts].sort((a: Any, b: Any) => { const x = rank(a), y = rank(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; }).slice(0, max).map((p: Any) => p.prompt_id);
}

async function runBenchmark() {
  const pf = S.data.artifacts.prompt_finder, prov = S.provChosen || Object.keys(S.state.providers).filter((k) => S.state.providers[k]);
  const size = Number(S.size ?? 3), rows = size ? pf.prompts.slice(0, size) : pf.prompts;
  const tasks: Any[] = [];
  for (const p of rows) for (const pr of prov) tasks.push({ provider: pr, prompt_id: p.prompt_id, prompt: p.prompt });
  const results: Any[] = new Array(tasks.length);
  S.bench = { running: true, done: 0, total: tasks.length }; S.err = ""; render();
  let next = 0;
  const worker = async () => { while (next < tasks.length) { const i = next++;
    try { results[i] = await api("POST", "/evidence/one", tasks[i]); } catch (e: Any) { results[i] = { ...tasks[i], platform: tasks[i].provider, surface_type: "API", response: "", citations: [], error: e.message }; }
    S.bench.done++; render(); } };
  await Promise.all(Array.from({ length: Math.min(6, tasks.length) }, worker));
  await api("POST", `/clients/${encodeURIComponent(S.clientId)}/evidence`, { kind: "api", evidence: results });
  const ok = results.filter((r) => !r.error);
  S.bench = { running: false, msg: ok.length ? `${ok.length} successful tests; ${results.length - ok.length} failed. Scoring now…` : "All provider calls failed. Open the raw evidence to see each provider's error." };
  await loadClient();
  if (ok.length) await startRun("visibility_tracker", { evidence: ok });
  render();
}

function assets() {
  if (!S.data) return `<div class="empty show" style="margin-top:20px">Choose a client first.</div>`;
  const ex = S.data.artifacts.geo_execution;
  if (!ex) return `<p class="banner">This client doesn't have a GEO Execution Builder output yet. Complete Stage 5 first.</p>`;
  const list: Any[] = ex.assets || [], count = (s: string) => list.filter((a) => a.status === s).length;
  const shown = list.filter((a) => !S.assetFilter || a.status === S.assetFilter);
  const statuses: string[] = S.state.assetStatuses;
  return `<p class="muted" style="margin-top:16px">The working deliverables from the GEO Execution Builder, for review, editing, approval, assignment and publication.</p>
  <div class="metrics"><div class="metric"><span>Assets</span><b>${list.length}</b></div><div class="metric"><span>Approved</span><b>${count("APPROVED")}</b></div><div class="metric"><span>Needs client</span><b>${count("NEEDS CLIENT INPUT") + count("READY FOR CLIENT APPROVAL")}</b></div><div class="metric"><span>Complete</span><b>${count("COMPLETE")}</b></div></div>
  <div class="row" style="margin-top:14px"><div class="f"><label for="af">Filter by status</label><select id="af" data-act="filter"><option value="">All statuses</option>${statuses.filter((s) => list.some((a) => a.status === s)).map((s) => `<option${s === S.assetFilter ? " selected" : ""}>${s}</option>`).join("")}</select></div>
  <button class="btn" data-act="dl-assets" style="align-self:flex-end">Download all as Markdown</button></div>
  ${shown.map((a) => `<details class="asset"><summary>${esc(a.asset_id)} · ${esc(a.title)} <span class="badge" style="margin-left:10px">${esc(a.status)}</span></summary>
    <p class="muted">${esc(a.asset_type)}${a.target_page ? ` · ${esc(a.target_page)}` : ""}${(a.rx_ids || []).length ? ` · ${esc(a.rx_ids.join(", "))}` : ""}</p>
    <form class="form" data-asset="${esc(a.asset_id)}">
      <div class="f"><label>Status</label><select name="status">${statuses.map((s) => `<option${s === a.status ? " selected" : ""}>${s}</option>`).join("")}</select></div>
      <div class="f"><label>Owner</label><input name="owner" value="${esc(a.owner || "")}"></div>
      <div class="f full"><label>Title</label><input name="title" value="${esc(a.title)}"></div>
      <div class="f full"><label>Content</label><textarea name="content" style="min-height:220px">${esc(a.content)}</textarea></div>
      <div class="f full"><label>Notes</label><textarea name="notes">${esc(a.notes || "")}</textarea></div>
      ${(a.placeholders || []).length ? `<p class="full muted">Placeholders to fill: ${esc(a.placeholders.join(", "))}</p>` : ""}
      <div class="full row"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" data-quick="APPROVED">Approve</button><button class="btn danger" type="button" data-quick="REJECTED">Reject</button><button class="btn" type="button" data-quick="COMPLETE">Mark complete</button><button class="btn" type="button" data-dl-asset="${esc(a.asset_id)}">Download .md</button></div>
    </form></details>`).join("")}`;
}
const assetMd = (a: Any) => [`# ${a.title}`, "", `**Asset ID:** ${a.asset_id}`, `**Type:** ${a.asset_type}`, `**Status:** ${a.status}`, a.target_page ? `**Target page:** ${a.target_page}` : "", a.owner ? `**Owner:** ${a.owner}` : "", (a.rx_ids || []).length ? `**Rx:** ${a.rx_ids.join(", ")}` : "", "", a.content, a.notes ? `\n---\n**Notes:** ${a.notes}` : ""].filter((x) => x !== "").join("\n");

function report() {
  if (!S.data) return `<div class="empty show" style="margin-top:20px">Choose a client first.</div>`;
  const r = S.data.artifacts.client_report;
  if (!r) return `<p class="banner">No Client Report yet. Run Stage 6 in the Workspace.</p>`;
  const c = S.data.client;
  return `<div class="row spread noprint" style="margin-top:16px"><p class="muted">Print, or choose "Save as PDF" in the print dialog, for the branded Authority Audit.</p>
    <div class="row"><button class="btn primary" data-act="print">Print or save as PDF</button><button class="btn" data-act="dl-md">Download .md</button><button class="btn" data-act="dl" data-stage="client_report">Download JSON</button></div></div>
    <article class="report-doc"><div class="cover"><img src="${esc(S.state.logo)}" alt="Onomaris.ai" onerror="this.hidden=true"><div><p class="mono muted">Onomaris.ai · AI Authority Audit</p><h2 style="margin:4px 0 0">${esc(c.business_name)}</h2><p class="muted">${esc(r.report_date)} · ${esc(c.website)}</p></div></div>
    ${marked.parse(r.report_markdown || "_Report markdown was not returned._", { async: false }) as string}
    <p class="conf">Confidential · Prepared by Onomaris.ai for ${esc(c.business_name)}</p></article>`;
}

function render() {
  if (!S.state) return;
  const body = S.newClient ? newClientForm() : S.tab === "visibility" ? visibility() : S.tab === "assets" ? assets() : S.tab === "report" ? report() : workspace();
  const keep = (document.getElementById("ev") as HTMLTextAreaElement | null)?.value; if (keep != null) S.evDraft = keep;
  app.innerHTML = nav() + clientBar() + `<div class="view" style="padding-top:8px">${body}</div><footer class="noprint"><span>Onomaris.ai · MVP test build on Webflow Cloud</span><span>Ported from the Streamlit MVP. The live Streamlit app is unchanged.</span></footer>`;
}

/* ---------- events ---------- */
app.addEventListener("click", async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tab],[data-act],[data-quick],[data-dl-asset]"); if (!t) return;
  if (t.dataset.tab) { S.tab = t.dataset.tab; S.newClient = false; S.flash = ""; render(); return; }
  if (t.dataset.quick) { const form = t.closest("form") as HTMLFormElement; (form.elements.namedItem("status") as HTMLSelectElement).value = t.dataset.quick; form.requestSubmit(); return; }
  if (t.dataset.dlAsset) { const a = S.data.artifacts.geo_execution.assets.find((x: Any) => x.asset_id === t.dataset.dlAsset); download(`${S.clientId}_${a.asset_id}.md`, assetMd(a), "text/markdown"); return; }
  const act = t.dataset.act; S.flash = "";
  try {
    if (act === "new-client") { S.newClient = true; render(); }
    else if (act === "cancel-new") { S.newClient = false; render(); }
    else if (act === "run") {
      const stage = t.dataset.stage!;
      if (stage === "visibility_tracker") {
        const txt = (document.getElementById("ev") as HTMLTextAreaElement).value;
        let ev: Any; try { ev = JSON.parse(txt); } catch (x: Any) { S.err = `Platform evidence is not valid JSON: ${x.message}`; render(); return; }
        if (!Array.isArray(ev) || !ev.length) { S.err = "Add at least one real platform observation before running Visibility Tracker."; render(); return; }
        await startRun(stage, { evidence: ev });
      } else await startRun(stage, stage === "client_report" ? { approved: !!S.approved } : {});
    }
    else if (act === "use-saved") { const ev = (S.data.artifacts.visibility_api_evidence?.evidence || []).filter((x: Any) => !x.error); await startRun("visibility_tracker", { evidence: ev }); }
    else if (act === "dl") { const st = t.dataset.stage!; download(`${S.clientId}_${st}.json`, JSON.stringify(S.data.artifacts[st], null, 2)); }
    else if (act === "dl-ev") download(`${S.clientId}_api_visibility_evidence.json`, JSON.stringify(S.data.artifacts.visibility_api_evidence?.evidence || [], null, 2));
    else if (act === "dl-queue") { const pf = S.data.artifacts.prompt_finder, look = Object.fromEntries(pf.prompts.map((p: Any) => [p.prompt_id, p.prompt]));
      download(`${S.clientId}_consumer_verification_queue.json`, JSON.stringify(verificationIds(pf).map((id) => ({ prompt_id: id, prompt: look[id] || "", surfaces: ["ChatGPT", "Claude.ai", "Gemini", "Perplexity", "Google AI Overviews"] })), null, 2)); }
    else if (act === "save-consumer") { const txt = (document.getElementById("cev") as HTMLTextAreaElement).value; let ev: Any;
      try { ev = JSON.parse(txt); if (!Array.isArray(ev)) throw new Error("Evidence must be a JSON list."); } catch (x: Any) { S.err = `Could not save consumer evidence: ${x.message}`; render(); return; }
      const j = await api("POST", `/clients/${encodeURIComponent(S.clientId)}/evidence`, { kind: "consumer", evidence: ev }); S.flash = `Saved ${j.saved} consumer-surface observations.`; await loadClient(); render(); }
    else if (act === "bench") await runBenchmark();
    else if (act === "dl-assets") { const list = S.data.artifacts.geo_execution.assets || [];
      download(`${S.clientId}_execution_assets.md`, `# Execution Asset Library — ${S.data.client.business_name}\n\n` + list.map(assetMd).join("\n\n---\n\n"), "text/markdown"); }
    else if (act === "print") window.print();
    else if (act === "dl-md") download(`${S.clientId}_client_report.md`, S.data.artifacts.client_report.report_markdown || "", "text/markdown");
  } catch (x: Any) { S.err = x.message; render(); }
});
app.addEventListener("change", async (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.act === "pick") { S.clientId = t.value || null; S.newClient = false; S.err = ""; S.flash = ""; S.evDraft = undefined; S.approved = false; S.bench = null; try { localStorage.setItem("onomvp.client", S.clientId || ""); } catch {} await loadClient(); render(); }
  else if (t.dataset.act === "filter") { S.assetFilter = t.value; render(); }
  else if (t.dataset.prov) { S.provChosen = [...document.querySelectorAll<HTMLInputElement>("[data-prov]")].filter((x) => x.checked).map((x) => x.dataset.prov!); render(); }
  else if (t.name === "size") { S.size = t.value; }
  else if (t.id === "approve") { S.approved = t.checked; render(); }
});
app.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement, fd = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.id === "newclient") { const j = await api("POST", "/clients", fd); S.newClient = false; S.clientId = j.client.client_id; await loadState(); await loadClient(); S.flash = "Client created."; }
    else if (form.dataset.asset) { await api("PATCH", `/clients/${encodeURIComponent(S.clientId)}/assets/${encodeURIComponent(form.dataset.asset)}`, fd); await loadClient(); S.flash = `Saved ${form.dataset.asset}.`; }
    S.err = "";
  } catch (x: Any) { S.err = x.message; }
  render();
});

(async () => {
  try {
    await loadState();
    let last = ""; try { last = localStorage.getItem("onomvp.client") || ""; } catch {}
    if (last && S.state.clients.some((c: Any) => c.id === last)) { S.clientId = last; await loadClient(); }
    render();
  } catch (x: Any) { app.innerHTML = `<p class="banner">Could not load the app: ${esc(x.message)}</p>`; }
})();
