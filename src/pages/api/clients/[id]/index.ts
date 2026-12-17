import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getClient, allArtifacts, latestRuns } from "../../../../lib/db";
import { json, fail } from "../../../../lib/http";
export const prerender = false;
export const GET: APIRoute = async ({ params }) => {
  const db = (env as Env).DB;
  const client = await getClient(db, params.id!);
  if (!client) return fail("Client not found", 404);
  const { artifacts, updated } = await allArtifacts(db, client.client_id);
  return json({ client, artifacts, updated, runs: await latestRuns(db, client.client_id) });
};
