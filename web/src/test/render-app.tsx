import { createRouterTransport } from "@connectrpc/connect";
import { TransportProvider } from "@connectrpc/connect-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { cleanup, configure, render } from "@testing-library/react";
import { afterEach } from "vitest";

import { createQueryClient } from "@/lib/query-client";
import { createAppRouter } from "@/router";

// The first test to open a page also waits for its code to be compiled and loaded.
// On a busy machine that takes longer than the default of one second. Keep this
// well below testTimeout, so that a broken page fails with what it looked like.
configure({ asyncUtilTimeout: 10_000 });

// jsdom has no layout and no media queries.
window.scrollTo = () => {};
window.matchMedia = (media) =>
  Object.assign(new EventTarget(), {
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
  });

/** Renders the whole app at path, with the given services in place of a server. */
export function renderApp(path: string, services: Parameters<typeof createRouterTransport>[0]) {
  const transport = createRouterTransport(services);
  const queryClient = createQueryClient();
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createAppRouter({ queryClient, transport, history });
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
