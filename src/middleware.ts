import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { COOKIE, sessionToken, safeEqual } from "./lib/auth";

export const onRequest = defineMiddleware(async (ctx, next) => {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const path = ctx.url.pathname.slice(base.length) || "/";
  if (path === "/login" || path.startsWith("/_astro/") || path === "/favicon.svg") return next();
  const pw = (env as Env).APP_PASSWORD;
  const cookie = ctx.cookies.get(COOKIE)?.value || "";
  if (pw && cookie && safeEqual(cookie, await sessionToken(pw))) return next();
  if (path.startsWith("/api/")) return new Response(JSON.stringify({ error: "Not signed in" }), { status: 401, headers: { "Content-Type": "application/json" } });
  return ctx.redirect(`${base}/login`);
});
