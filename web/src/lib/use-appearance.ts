import type { MessageInitShape } from "@bufbuild/protobuf";
import { useMutation } from "@connectrpc/connect-query";
import { type Mutation, useMutationState, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/toast";
import {
  PreferencesService,
  type Theme,
  type UpdatePreferencesRequestSchema,
} from "@/gen/holos/preferences/v1/preferences_pb";
import { usePreferences, useUpdatePreferences } from "@/lib/app-state";
import { errorMessage } from "@/lib/errors";
import { appStateKey } from "@/lib/query-client";

const mutationKey = ["appearance"];

type Change = Pick<
  MessageInitShape<typeof UpdatePreferencesRequestSchema>,
  "theme" | "accentColor"
>;

/**
 * The user's theme and accent, or those that are being saved. The app state only
 * ever holds what the server has accepted, so a failure leaves nothing to undo.
 */
export function useAppearance() {
  const { theme, accentColor } = usePreferences();
  const saving = useMutationState({
    filters: { mutationKey, status: "pending" },
    select: ({ state }: Mutation<unknown, Error, Change>) => state.variables,
  });
  return {
    theme: saving.findLast((change) => change?.theme)?.theme ?? theme,
    accent: saving.findLast((change) => change?.accentColor)?.accentColor ?? accentColor,
  };
}

/** Saves the theme, the accent or both. They show at once, and go again on failure. */
export function useSaveAppearance(onError?: (error: Error) => void) {
  const client = useQueryClient();
  const updatePreferences = useUpdatePreferences();
  // These callbacks run for every change. Those given to mutate only run for the last.
  return useMutation(PreferencesService.method.updatePreferences, {
    mutationKey,
    // One at a time, so that the last choice is the one that stays.
    scope: { id: "appearance" },
    onSuccess: ({ preferences }) => preferences && updatePreferences(preferences),
    onError: (error) => {
      onError?.(error);
      // The change may have been saved even though the answer got lost.
      void client.invalidateQueries({ queryKey: appStateKey });
    },
  });
}

/** The theme for a control that changes it on its own. */
export function useSetTheme() {
  const { theme } = useAppearance();
  const { mutate } = useSaveAppearance((error) => {
    toast.add({
      id: "theme",
      title: "Your theme was not saved",
      description: errorMessage(error),
      priority: "high",
    });
  });
  const setTheme = (next: Theme) => {
    if (next !== theme) mutate({ theme: next });
  };
  return { theme, setTheme };
}
