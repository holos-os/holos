import { createFileRoute, redirect } from "@tanstack/react-router";

import { EntryLayout } from "@/components/entry-layout";
import { SignInProblem } from "@/components/sign-in-problem";
import { buttonVariants } from "@/components/ui/button";
import { SetupState } from "@/gen/holos/setup/v1/setup_pb";
import { entryPage, useAppState } from "@/lib/app-state";
import { safeReturnPath, signInUrl } from "@/lib/redirects";

interface LoginSearch {
  /** Why signing in failed or is needed again. See SignInProblem. */
  error?: string;
  return_to?: string;
}

export const Route = createFileRoute("/login")({
  validateSearch: ({ error, return_to }: Record<string, unknown>): LoginSearch => ({
    error: typeof error === "string" ? error : undefined,
    return_to: safeReturnPath(return_to),
  }),
  beforeLoad: ({ context, search }) => {
    const entry = entryPage(context.appState);
    if (entry === "/setup") throw redirect({ to: entry, search: { error: search.error } });
    if (!entry) throw redirect({ href: search.return_to ?? "/" });
  },
  component: Login,
});

function Login() {
  const { error, return_to } = Route.useSearch();
  const { setupState } = useAppState();
  return (
    <EntryLayout title="Sign in">
      <div className="mt-4 flex flex-col gap-4">
        {setupState === SetupState.IN_PROGRESS && (
          <p className="text-pretty text-muted-foreground">
            Setting up Holos is not finished. Sign in with the account you started with to carry on.
          </p>
        )}
        <SignInProblem code={error} />
        {/* A plain link, because the server answers it with a redirect. */}
        <a href={signInUrl(return_to)} className={buttonVariants()}>
          Sign in with your identity provider
        </a>
      </div>
    </EntryLayout>
  );
}
