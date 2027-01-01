import type { Transport } from "@connectrpc/connect";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";

import { appStateQuery } from "@/lib/app-state";

interface RouterContext {
  queryClient: QueryClient;
  transport: Transport;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  // Every route can rely on context.appState, for example to redirect.
  beforeLoad: async ({ context }) => ({
    appState: await context.queryClient.ensureQueryData(appStateQuery(context.transport)),
  }),
  component: Outlet,
  pendingComponent: () => <output>Loading…</output>,
  errorComponent: () => <p role="alert">Holos could not be reached. Reload the page to try again.</p>,
});
