/** Where this Volt runs, as the browser or calendar reached it. */
export function siteUrl(headers: Pick<Headers, "get">): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost";
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  return `${headers.get("x-forwarded-proto")?.split(",")[0] ?? (local ? "http" : "https")}://${host}`;
}
