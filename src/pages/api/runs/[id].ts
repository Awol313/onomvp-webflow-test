// Poll a running stage. When OpenAI reports it finished, validate the output and save it.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getClient, saveArtifact } from "../../../lib/db";
import { stageDef, pollStage, finishStage } from "../../../lib/stages";
import { json, fail } from "../../../lib/http";
export const prerender = false;
export const GET: APIRoute = async ({ params }) => {
  const e = env as Env, db = e.DB;
  const run: any = await db.prepare("SELECT * FROM runs WHERE id = ?").bind(params.id).first();
  if (!run) return fail("Run not found", 404);
  if (run.status !== "running") return json({ status: run.status, error: run.error });
  const def = stageDef(run.stage)!;
  const p = await pollStage(e, run.response_id);
  if (p.status === "queued" || p.status === "in_progress") return json({ status: "running", openai: p.status });
  let status = "failed", error: string | null = p.error || `OpenAI status: ${p.status}`;
  if (p.status === "completed") {
    try {
      const client = (await getClient(db, run.client_id))!;
      const data = finishStage(def, p.text || "", client);
      await saveArtifact(db, run.client_id, run.stage, data);
      status = "complete"; error = null;
    } catch (err: any) { error = String(err?.message || err); }
  }
  await db.prepare("UPDATE runs SET status = ?, error = ?, input_tokens = ?, output_tokens = ?, completed_at = datetime('now') WHERE id = ? AND status = 'running'")
    .bind(status, error, p.usage?.input_tokens ?? null, p.usage?.output_tokens ?? null, run.id).run();
  return json({ status, error });
};
