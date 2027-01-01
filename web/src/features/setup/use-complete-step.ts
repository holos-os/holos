import { useMutation } from "@connectrpc/connect-query";
import { useQueryClient } from "@tanstack/react-query";

import { SetupService, type SetupStep } from "@/gen/holos/setup/v1/setup_pb";
import { useUpdateAppState } from "@/lib/app-state";
import { appStateKey } from "@/lib/query-client";

/** Records that a step is done. Once the last one is, the root route leaves setup. */
export function useCompleteStep() {
  const client = useQueryClient();
  const updateAppState = useUpdateAppState();
  const { mutateAsync } = useMutation(SetupService.method.completeSetupStep, {
    onSuccess: ({ state: setupState, currentStep: setupStep }) =>
      updateAppState((state) => ({
        ...state,
        setupState,
        viewer: state.viewer && { ...state.viewer, setupStep },
      })),
    // Setup may have moved on in another tab.
    onError: () => client.invalidateQueries({ queryKey: appStateKey }),
  });
  return (step: SetupStep) => mutateAsync({ step });
}
