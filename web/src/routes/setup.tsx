import { createFileRoute, redirect } from "@tanstack/react-router";

import { Setup } from "@/features/setup/setup";
import { entryPage } from "@/lib/app-state";

export const Route = createFileRoute("/setup")({
  validateSearch: ({ error }: Record<string, unknown>): { error?: string } => ({
    error: typeof error === "string" ? error : undefined,
  }),
  beforeLoad: ({ context }) => {
    const entry = entryPage(context.appState);
    if (entry !== "/setup") throw redirect({ to: entry ?? "/" });
  },
  component: SetupPage,
});

function SetupPage() {
  return <Setup signInError={Route.useSearch().error} />;
}
