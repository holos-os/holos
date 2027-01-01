import type { Transport } from "@connectrpc/connect";
import type { QueryClient } from "@tanstack/react-query";
import { createRouter, type RouterHistory } from "@tanstack/react-router";

import { NotFound, PageProblem } from "@/components/problem-page";
import { routeTree } from "@/routeTree.gen";

interface Options {
  queryClient: QueryClient;
  transport: Transport;
  history?: RouterHistory;
}

export function createAppRouter({ queryClient, transport, history }: Options) {
  return createRouter({
    routeTree,
    context: { queryClient, transport },
    history,
    defaultErrorComponent: PageProblem,
    defaultNotFoundComponent: NotFound,
    defaultPreload: "intent",
    // TanStack Query decides what is stale.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
