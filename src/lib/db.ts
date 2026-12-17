// D1 (Webflow Cloud SQLite) versions of services/database.py.
import type { ClientIdentityT } from "./schemas";

export const STAGE_KEYS = ["site_audit", "prompt_finder", "visibility_tracker", "visibility_rx", "geo_execution", "client_report"] as const;

export async function listClients(db: D1Database) {
  const r = await db.prepare("SELECT * FROM clients ORDER BY created_at DESC").all();
  return r.results as any[];
}
export async function getClient(db: D1Database, id: string): Promise<ClientIdentityT | null> {
  const row: any = await db.prepare("SELECT * FROM clients WHERE id = ?").bind(id).first();
  if (!row) return null;
  return { client_id: row.id, business_name: row.business_name, website: row.website, industry: row.industry, service_area: row.service_area, country: row.country || "US" };
}
export async function saveClient(db: D1Database, c: ClientIdentityT) {
  await db.prepare(
    "INSERT INTO clients (id, business_name, website, industry, service_area, country) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(id) DO UPDATE SET business_name=excluded.business_name, website=excluded.website, industry=excluded.industry, service_area=excluded.service_area, country=excluded.country"
  ).bind(c.client_id, c.business_name, c.website, c.industry, c.service_area, c.country || "US").run();
}
export async function saveArtifact(db: D1Database, clientId: string, stage: string, payload: unknown) {
  await db.prepare(
    "INSERT INTO artifacts (client_id, stage, payload_json, updated_at) VALUES (?, ?, ?, datetime('now')) " +
    "ON CONFLICT(client_id, stage) DO UPDATE SET payload_json=excluded.payload_json, updated_at=excluded.updated_at"
  ).bind(clientId, stage, JSON.stringify(payload)).run();
}
export async function getArtifact(db: D1Database, clientId: string, stage: string): Promise<any | null> {
  const row: any = await db.prepare("SELECT payload_json FROM artifacts WHERE client_id = ? AND stage = ?").bind(clientId, stage).first();
  return row ? JSON.parse(row.payload_json) : null;
}
export async function allArtifacts(db: D1Database, clientId: string) {
  const r = await db.prepare("SELECT stage, payload_json, updated_at FROM artifacts WHERE client_id = ?").bind(clientId).all();
  const out: Record<string, any> = {}, updated: Record<string, string> = {};
  for (const row of r.results as any[]) { out[row.stage] = JSON.parse(row.payload_json); updated[row.stage] = row.updated_at; }
  return { artifacts: out, updated };
}
export async function latestRuns(db: D1Database, clientId: string) {
  const r = await db.prepare(
    "SELECT r.* FROM runs r JOIN (SELECT stage, MAX(started_at) m FROM runs WHERE client_id = ? GROUP BY stage) x ON r.stage = x.stage AND r.started_at = x.m WHERE r.client_id = ?"
  ).bind(clientId, clientId).all();
  return r.results as any[];
}
