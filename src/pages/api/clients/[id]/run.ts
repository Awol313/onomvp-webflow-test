// Start one stage. Mirrors app.py: each stage needs the saved outputs of the stages before it,
// and the Visibility Tracker refuses to run without real platform evidence.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getClient, allArtifacts } from "../../../../lib/db";
import { stageDef, buildInput, startStage } from "../../../../lib/stages";
import { json, fail, body } from "../../../../lib/http";
export const prerender = false;
export const POST: APIRoute = async ({ params, request }) => {
  const e = env as Env, db = e.DB;
  const b = await body(request);
  const def = stageDef(String(b.stage || ""));
  if (!def) return fail("Unknown stage.");
  const client = await getClient(db, params.id!);
  if (!client) return fail("Client not found", 404);
  const { artifacts } = await allArtifacts(db, client.client_id);
  const missing = def.needs.filter((k) => !artifacts[k]);
  if (missing.length) return fail(`Run ${missing.join(", ")} first.`);
  if (def.key === "client_report" && !b.approved) return fail("Approve the GEO Execution Builder output before generating the Client Report.");
  let evidence: unknown[] | undefined;
  if (def.key === "visibility_tracker") {
    evidence = Array.isArray(b.evidence) ? b.evidence : [];
    if (!evidence.length) return fail("Add at least one real platform observation before running Visibility Tracker.");
  }
  try {
    const { id, model } = await startStage(e, def, buildInput(def.key, client, artifacts, evidence));
    const runId = crypto.randomUUID();
    await db.prepare("INSERT INTO runs (id, client_id, stage, model, response_id, status) VALUES (?, ?, ?, ?, ?, 'running')")
      .bind(runId, client.client_id, def.key, model, id).run();
    return json({ run_id: runId, status: "running" });
  } catch (err: any) {
    return fail(String(err?.message || err), 502);
  }
};
