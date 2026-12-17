// Port of update_execution_asset: edit one Stage 5 asset and save the revised output.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getArtifact, saveArtifact } from "../../../../../lib/db";
import { ASSET_STATUSES } from "../../../../../lib/schemas";
import { json, fail, body } from "../../../../../lib/http";
export const prerender = false;
const ALLOWED = ["status", "owner", "target_page", "title", "content", "notes"];
export const PATCH: APIRoute = async ({ params, request }) => {
  const db = (env as Env).DB;
  const execution = await getArtifact(db, params.id!, "geo_execution");
  if (!execution) return fail("No GEO Execution Builder artifact exists for this client.", 404);
  const target = (execution.assets || []).find((a: any) => a.asset_id === params.assetId);
  if (!target) return fail(`Execution asset ${params.assetId} was not found.`, 404);
  const b = await body(request);
  if (b.status && !(ASSET_STATUSES as readonly string[]).includes(b.status)) return fail("Unknown status.");
  for (const k of ALLOWED) if (k in b) target[k] = b[k];
  await saveArtifact(db, params.id!, "geo_execution", execution);
  return json({ asset: target });
};
