import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { saveClient, getClient } from "../../../lib/db";
import { ClientIdentity } from "../../../lib/schemas";
import { json, fail, body } from "../../../lib/http";
export const prerender = false;
export const POST: APIRoute = async ({ request }) => {
  const b = await body(request);
  const id = String(b.client_id || "").trim() || `ONM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const parsed = ClientIdentity.safeParse({ ...b, client_id: id });
  const c = parsed.success ? parsed.data : null;
  if (!c || !c.business_name.trim() || !c.website.trim() || !c.industry.trim() || !c.service_area.trim())
    return fail("Business name, website, industry, service area, and client ID are required.");
  const db = (env as Env).DB;
  if (await getClient(db, c.client_id)) return fail("A client with that ID already exists.");
  await saveClient(db, c);
  return json({ client: c });
};
