/** Leaves the app for another page of the server or the identity provider. */
export function leaveTo(url: string): void {
  window.location.assign(url);
}

/**
 * The path if it stays on this site, or nothing. Parsing it is the only reliable
 * check: browsers also read //host, /\host and /<tab>/host as another site.
 */
export function safeReturnPath(path: unknown): string | undefined {
  if (typeof path !== "string" || !path.startsWith("/")) return undefined;
  const { origin } = window.location;
  let url: URL;
  try {
    url = new URL(path, origin);
  } catch {
    return undefined;
  }
  if (url.origin !== origin) return undefined;
  // "/.//host" is on this site until its dots are resolved, as they are now.
  return url.pathname.startsWith("//") ? undefined : url.pathname + url.search + url.hash;
}

export function signInUrl(returnTo?: string): string {
  return returnTo ? `/auth/login?${new URLSearchParams({ return_to: returnTo })}` : "/auth/login";
}
