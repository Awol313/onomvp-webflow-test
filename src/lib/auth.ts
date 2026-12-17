// Password gate for the whole app. APP_PASSWORD is a secret set in Webflow Cloud.
// If it is not set, the app stays locked (fails closed) so API keys can't be spent by anyone with the link.
export const COOKIE = "onomvp_auth";

async function hmac(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const sessionToken = (password: string) => hmac(password, "onomvp-session-v1");

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
