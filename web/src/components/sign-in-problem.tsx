import { Alert } from "@/components/states";

// The server sends people back with one of these codes. session_ended is ours.
const messages: Record<string, string> = {
  not_registered:
    "That account has no access to this Holos. Sign in with the account it was set up with.",
  expired: "Signing in took too long. Please try again.",
  provider_unavailable: "Your identity provider is not responding. Try again in a few minutes.",
  setup_closed: "This Holos already has an administrator. Sign in with their account.",
  failed: "You could not be signed in. Please try again.",
  session_ended: "Your session has ended. Sign in to carry on where you were.",
};

/** Explains the error code in the address, if there is one. */
export function SignInProblem({ code }: { code: string | undefined }) {
  if (!code) return null;
  return <Alert>{(Object.hasOwn(messages, code) && messages[code]) || messages.failed}</Alert>;
}
