import { Code, ConnectError } from "@connectrpc/connect";

/** Whether the request failed on its way rather than in the server. */
export function isUnreachable(error: unknown): boolean {
  // Every failed request is a ConnectError. Anything else is a mistake of ours.
  if (!(error instanceof ConnectError)) return false;
  const { code, rawMessage } = error;
  // The server also says Unavailable, in its own words, when the identity
  // provider is down. For a proxy's error page, Connect makes up "HTTP 502".
  if (code === Code.Unavailable) return /^HTTP \d+$/.test(rawMessage);
  // The server reports its own failures as Internal. Unknown is a failed fetch.
  return code === Code.Unknown || code === Code.DeadlineExceeded;
}

export function isUnauthenticated(error: unknown): boolean {
  return ConnectError.from(error).code === Code.Unauthenticated;
}

/** What to tell the user. The server words its errors for them. */
export function errorMessage(error: unknown): string {
  if (isUnreachable(error)) {
    return "Holos could not be reached. Check your connection and try again.";
  }
  return (error instanceof ConnectError && error.rawMessage) || "Something went wrong.";
}
