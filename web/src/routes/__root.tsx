import type { Transport } from "@connectrpc/connect";
import { matchQuery, type QueryClient, useQueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { StartProblem } from "@/components/problem-page";
import { Toaster } from "@/components/ui/toast";
import { appStateQuery, useAppState } from "@/lib/app-state";
import { AppearanceProvider } from "@/lib/appearance";
import { appStateKey } from "@/lib/query-client";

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
  const { instanceSettings, viewer } = useAppState();
  // Until somebody has chosen their preferences, the server only has defaults.
  const theme = viewer?.preferences?.country ? viewer.preferences.theme : undefined;
  return (
    <AppearanceProvider accent={instanceSettings?.accentColor} theme={theme}>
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
  const isSignedIn = viewer !== undefined;
  const last = useRef({ setupState, isSignedIn });

  useEffect(() => {
    const before = last.current;
    last.current = { setupState, isSignedIn };
    if (before.isSignedIn && !isSignedIn) {
      // Whoever signs in next may be somebody else.
      client.removeQueries({ predicate: (query) => !matchQuery({ queryKey: appStateKey }, query) });
      void router.navigate({
        to: "/login",
        search: { error: "session_ended", return_to: router.state.location.href },
      });
    } else if (before.setupState !== setupState || before.isSignedIn !== isSignedIn) {
      void router.invalidate();
    }
  }, [setupState, isSignedIn, router, client]);
}

/** Moves focus to the heading of a new page, which screen readers then announce. */
function useHeadingFocus() {
  const router = useRouter();
  useEffect(
    () =>
      router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
        if (fromLocation && pathChanged) document.querySelector("h1")?.focus();
      }),
    [router],
  );
}
