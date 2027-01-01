import { useMutation } from "@connectrpc/connect-query";
import { type Mutation, useMutationState, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import { PreferencesService, type Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { usePreferences, useUpdatePreferences } from "@/lib/app-state";
import { errorMessage } from "@/lib/errors";
import { appStateKey } from "@/lib/query-client";

const mutationKey = ["theme"];

/**
 * The user's theme, or the one that is being saved. The app state only ever holds
 * what the server has accepted, so a failure leaves nothing to undo.
 */
export function useTheme(): Theme {
  const { theme } = usePreferences();
  const saving = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: ({ state }: Mutation<unknown, Error, { theme?: Theme }>) => state.variables?.theme,
  });
  return saving.at(-1) ?? theme;
}

/** Changes the theme at once, and back again if the server does not accept it. */
export function useSetTheme() {
  const client = useQueryClient();
  const theme = useTheme();
  const updatePreferences = useUpdatePreferences();
  // These callbacks run for every change. Those given to mutate only run for the last.
  const { mutate } = useMutation(PreferencesService.method.updatePreferences, {
    mutationKey,
    // One at a time, so that the last choice is the one that stays.
    scope: { id: "theme" },
    onSuccess: ({ preferences }) => preferences && updatePreferences(preferences),
    onError: (error) => {
      toast.add({
        id: "theme",
        title: "Your theme was not saved",
        description: errorMessage(error),
        priority: "high",
      });
      // The change may have been saved even though the answer got lost.
      void client.invalidateQueries({ queryKey: appStateKey });
    },
  });
  const setTheme = (next: Theme) => {
    if (next !== theme) mutate({ theme: next });
  };
  return { theme, setTheme };
}
