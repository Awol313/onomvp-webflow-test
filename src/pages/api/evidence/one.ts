import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { collectOne } from "../../../lib/providers";
import { json, fail, body } from "../../../lib/http";
export const prerender = false;
export const POST: APIRoute = async ({ request }) => {
  const b = await body(request);
  if (!b.provider || !b.prompt_id || !b.prompt) return fail("provider, prompt_id and prompt are required.");
  return json(await collectOne(env as Env, String(b.provider), String(b.prompt_id), String(b.prompt)));
};
