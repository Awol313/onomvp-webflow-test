export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
export const fail = (message: string, status = 400) => json({ error: message }, status);
export async function body<T = any>(req: Request): Promise<T> { try { return (await req.json()) as T; } catch { return {} as T; } }
