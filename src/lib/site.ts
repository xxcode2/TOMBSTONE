/**
 * Absolute site base URL, for OG/Twitter meta and any other place a
 * fully-qualified URL is required (crawlers do not resolve relative
 * URLs). Order:
 * 1. NEXT_PUBLIC_SITE_URL when set (the Vercel production URL).
 * 2. The request host, when it is a real public host.
 * 3. The known production deployment, as a last resort.
 * Localhost is never returned: an OG image pointing at localhost is
 * unreachable for X's crawler and for every other reader.
 */
export function siteBaseUrl(host?: string | null): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (env) return env;
  if (host && !host.startsWith("localhost") && !host.startsWith("127.")) {
    return `https://${host}`;
  }
  return "https://tombstone-psi.vercel.app";
}
