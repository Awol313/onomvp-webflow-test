import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listClients } from "../../lib/db";
import { configuredProviders } from "../../lib/providers";
import { STAGES } from "../../lib/stages";
import { ASSET_STATUSES } from "../../lib/schemas";
import { json } from "../../lib/http";
export const prerender = false;
export const GET: APIRoute = async () => {
  const e = env as Env;
  return json({
    clients: await listClients(e.DB),
    providers: configuredProviders(e),
    openai: !!e.OPENAI_API_KEY,
    stages: STAGES.map((s) => ({ key: s.key, name: s.name, model: s.model(e), webSearch: s.webSearch, needs: s.needs })),
    assetStatuses: ASSET_STATUSES,
    logo: e.ONOMARIS_LOGO_URL || "https://onomaris.ai/assets/onomaris-logo.png",
  });
};
