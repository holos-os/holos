import { useMutation } from "@connectrpc/connect-query";

import { toast } from "@/components/ui/toast";
import { PreferencesService, type Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import { usePreferences, useUpdatePreferences } from "@/lib/app-state";
import { errorMessage } from "@/lib/errors";

/** Changes the theme at once, and back again if the server does not accept it. */
export function useSetTheme() {
  const { theme } = usePreferences();
  const showPreferences = useUpdatePreferences();
  const { mutate } = useMutation(PreferencesService.method.updatePreferences, {
    // One at a time, so that the last choice is the one that stays.
    scope: { id: "theme" },
  });

  const setTheme = (next: Theme) => {
    if (next === theme) return;
    showPreferences({ theme: next });
    mutate(
      { theme: next },
      {
        onError: (error) => {
          showPreferences({ theme });
          toast.add({
            title: "Your theme was not saved",
            description: errorMessage(error),
            priority: "high",
          });
        },
      },
    );
  };
  return { theme, setTheme };
}
