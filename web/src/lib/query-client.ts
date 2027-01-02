import { createConnectQueryKey } from "@connectrpc/connect-query";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { AppService } from "@/gen/holos/app/v1/app_pb";
import { isUnauthenticated, isUnreachable } from "@/lib/errors";

// Only failures that may go away by themselves are worth repeating.
export function shouldRetry(failures: number, error: Error): boolean {
  return failures < 2 && isUnreachable(error);
}

export function createQueryClient(): QueryClient {
  // A session can end at any time. Loading the app state again tells the root
  // route, which then shows the sign-in page.
  const onError = (error: Error) => {
    if (isUnauthenticated(error)) void client.invalidateQueries({ queryKey: appStateKey });
  };
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      // "always" because Holos may be on the local network, which the browser's
      // idea of being online says nothing about.
      queries: {
        networkMode: "always",
        refetchOnReconnect: true,
        retry: shouldRetry,
        staleTime: 30_000,
      },
      mutations: { networkMode: "always" },
    },
  });
  return client;
}

/** Matches the app state whatever transport it came through. */
export const appStateKey = createConnectQueryKey({
  schema: AppService.method.getAppState,
  cardinality: "finite",
});
