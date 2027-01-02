import { type Query, useQueryClient } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { isUnreachable } from "@/lib/errors";
import { appStateKey } from "@/lib/query-client";

const retryEvery = 10_000;

const isLost = ({ state }: Query) => state.error !== null && isUnreachable(state.error);

/**
 * Says that the server is out of reach, for as long as it is. Meanwhile, pages
 * keep showing what they have.
 */
export function ConnectionBanner() {
  const client = useQueryClient();
  const cache = client.getQueryCache();
  const lost = useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    // Only what is on the page counts, because nothing else is tried again. The
    // root route always uses the app state.
    () => cache.findAll({ type: "active" }).some(isLost),
  );

  useEffect(() => {
    if (!lost) return undefined;
    const retry = () => {
      // The error of the app state stays until a request succeeds, which keeps the
      // banner from flickering.
      void client.refetchQueries({ queryKey: appStateKey });
      void client.refetchQueries({ type: "active", predicate: isLost });
    };
    const timer = setInterval(retry, retryEvery);
    return () => clearInterval(timer);
  }, [lost, client]);

  // The live region has to exist before its content for that to be announced.
  return (
    <output className="block">
      {lost && (
        <span className="flex items-center justify-center gap-2 border-b bg-muted px-4 py-2 text-center">
          <CloudOff aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          Holos cannot be reached. Trying again…
        </span>
      )}
    </output>
  );
}
