import { SITE_URL } from "../site.ts";
import { HttpError } from "./http.ts";

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).origin !== new URL(SITE_URL).origin) throw new Error();
  } catch {
    throw new HttpError(403, "Nguồn yêu cầu không hợp lệ.");
  }
}

// No nonces: they force dynamic rendering, and the prerendered pages + static cache keep Workers Free inside its
// CPU budget. So scripts keep 'unsafe-inline' (Next's hydration scripts); the gain is every other directive.
// User content (photos, music, video) may live on any https host. ffmpeg (video tool) loads its core from unpkg
// as blob: + wasm; its worker is a same-origin /_next file, so it gets this same CSP and fetches those blob: URLs
// (hence blob: in connect-src). Dev adds 'unsafe-eval' and ws: for React/HMR.
export function contentSecurityPolicy(env: Record<string, string | undefined> = process.env): string {
  const dev = env.NODE_ENV !== "production";
  const supabase = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const supabaseWs = supabase.replace(/^http/, "ws");
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' blob: ${supabase} ${supabaseWs} https://unpkg.com${dev ? " ws:" : ""}`.replace(/\s+/g, " "),
    "worker-src 'self' blob:",
    "frame-src 'self' https://www.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function securityHeaders(env: Record<string, string | undefined> = process.env): Record<string, string> {
  return {
    "Content-Security-Policy": contentSecurityPolicy(env),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    // One year, this host only: no includeSubDomains/preload, which would pin every *.raystudio.com.vn site too.
    "Strict-Transport-Security": "max-age=31536000",
  };
}
