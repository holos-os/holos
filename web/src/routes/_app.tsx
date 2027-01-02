import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/shell/app-shell";
import { entryPage } from "@/lib/app-state";

// Everything below needs a session, and gets the navigation around it.
export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context, location }) => {
    const entry = entryPage(context.appState);
    if (!entry) return;
    const returnTo = location.href === "/" ? undefined : location.href;
    throw redirect({ to: entry, search: entry === "/login" ? { return_to: returnTo } : {} });
  },
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});
