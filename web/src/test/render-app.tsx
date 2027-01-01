import { createRouterTransport } from "@connectrpc/connect";
import { TransportProvider } from "@connectrpc/connect-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import { afterEach } from "vitest";

import { createQueryClient } from "@/lib/query-client";
import { routeTree } from "@/routeTree.gen";

// jsdom has no layout, and the router restores scroll positions.
window.scrollTo = () => {};

/** Renders the whole app at path, with the given services in place of a server. */
export function renderApp(path: string, services: Parameters<typeof createRouterTransport>[0]) {
  const transport = createRouterTransport(services);
  const queryClient = createQueryClient();
  const router = createRouter({
    routeTree,
    context: { queryClient, transport },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(
    <TransportProvider transport={transport}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </TransportProvider>,
  );
  return { queryClient, router };
}

afterEach(cleanup);
