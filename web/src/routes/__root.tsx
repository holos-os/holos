import type { Transport } from "@connectrpc/connect";
import { matchQuery, type Query, type QueryClient, useQueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { StartProblem } from "@/components/problem-page";
import { Toaster } from "@/components/ui/toast";
import { appStateQuery, useAppState } from "@/lib/app-state";
import { AppearanceProvider } from "@/lib/appearance";
import { appStateKey } from "@/lib/query-client";
import { useAppearance } from "@/lib/use-appearance";

interface RouterContext {
  queryClient: QueryClient;
  transport: Transport;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  // Every route can rely on context.appState, for example to redirect.
  beforeLoad: async ({ context }) => ({
    appState: await context.queryClient.ensureQueryData(appStateQuery(context.transport)),
  }),
  component: Root,
  pendingComponent: () => (
    <output className="grid min-h-dvh place-items-center text-muted-foreground">Loading…</output>
  ),
  errorComponent: StartProblem,
});

function Root() {
  useRedirects();
  useHeadingFocus();
  const isSignedIn = Boolean(useAppState().viewer);
  const appearance = useAppearance();
  return (
    <AppearanceProvider {...(isSignedIn && appearance)}>
      <Outlet />
      <Toaster />
    </AppearanceProvider>
  );
}

/** Lets the routes redirect again when setup or the session changes. */
function useRedirects() {
  const { setupState, viewer } = useAppState();
  const router = useRouter();
  const client = useQueryClient();
  const userId = viewer?.user?.id;
  const last = useRef({ setupState, userId });

  useEffect(() => {
    const before = last.current;
    last.current = { setupState, userId };
    const isOfUser = (query: Query) => !matchQuery({ queryKey: appStateKey }, query);
    if (before.userId && !userId) {
      // Whoever signs in next may be somebody else.
      client.removeQueries({ predicate: isOfUser });
      void router.navigate({
        to: "/login",
        search: { error: "session_ended", return_to: router.state.location.href },
      });
      return;
    }
    // Somebody else has signed in from another tab. This empties and reloads even
    // what is on the page.
    if (before.userId && before.userId !== userId) {
      void client.resetQueries({ predicate: isOfUser });
    }
    if (before.setupState !== setupState || before.userId !== userId) void router.invalidate();
  }, [setupState, userId, router, client]);
}

/**
 * Moves focus to the heading of a new page, which screen readers then announce. The
 * pages of a section share one heading, so focus stays on the tab between them.
 */
function useHeadingFocus() {
  const router = useRouter();
  useEffect(() => {
    let last: Element | null = null;
    return router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
      const heading = document.querySelector("h1");
      if (fromLocation && pathChanged && heading !== last) heading?.focus();
      last = heading;
    });
  }, [router]);
}
