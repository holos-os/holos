import { createRouter } from "@tanstack/react-router";

import { createQueryClient } from "@/lib/query-client";
import { transport } from "@/lib/transport";
import { routeTree } from "@/routeTree.gen";

export const queryClient = createQueryClient();

export const router = createRouter({
  routeTree,
  context: { queryClient, transport },
  // TanStack Query decides what is stale.
  defaultPreloadStaleTime: 0,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
