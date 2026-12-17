// Save API benchmark evidence or consumer-surface evidence, as the MVP's API Visibility page did.
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getClient, saveArtifact } from "../../../../lib/db";
import { json, fail, body } from "../../../../lib/http";
export const prerender = false;
const KINDS: Record<string, string> = { api: "visibility_api_evidence", consumer: "visibility_consumer_evidence" };
export const POST: APIRoute = async ({ params, request }) => {
  const db = (env as Env).DB;
  const b = await body(request);
  const stage = KINDS[String(b.kind)];
  if (!stage) return fail("kind must be 'api' or 'consumer'.");
  if (!Array.isArray(b.evidence)) return fail("Evidence must be a JSON list.");
  if (!(await getClient(db, params.id!))) return fail("Client not found", 404);
  await saveArtifact(db, params.id!, stage, { evidence: b.evidence });
  return json({ saved: b.evidence.length });
};
