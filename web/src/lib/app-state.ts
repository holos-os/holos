import { create } from "@bufbuild/protobuf";
import type { Transport } from "@connectrpc/connect";
import { createQueryOptions, useSuspenseQuery } from "@connectrpc/connect-query";
import { useQueryClient } from "@tanstack/react-query";

import { AppService, type GetAppStateResponse } from "@/gen/holos/app/v1/app_pb";
import { Permission } from "@/gen/holos/authz/v1/authz_pb";
import { type Preferences, PreferencesSchema } from "@/gen/holos/preferences/v1/preferences_pb";
import { SetupState } from "@/gen/holos/setup/v1/setup_pb";
import { appStateKey } from "@/lib/query-client";

/** Who is signed in and how the instance is set up. Loaded before first render. */
export function appStateQuery(transport: Transport) {
  return createQueryOptions(AppService.method.getAppState, {}, { transport });
}

/** The current app state. Components that use it update when it changes. */
export function useAppState(): GetAppStateResponse {
  return useSuspenseQuery(AppService.method.getAppState).data;
}

/** The signed-in user's preferences. Use it only on pages that need a session. */
export function usePreferences(): Preferences {
  return useAppState().viewer?.preferences ?? create(PreferencesSchema, { timeZone: "UTC" });
}

/** Puts what an RPC returned into the app state, so that it applies at once. */
export function useUpdateAppState() {
  const client = useQueryClient();
  return async (change: (state: GetAppStateResponse) => GetAppStateResponse) => {
    // A request that is under way may bring back the state from before the change.
    await client.cancelQueries({ queryKey: appStateKey });
    client.setQueriesData<GetAppStateResponse>({ queryKey: appStateKey }, (state) =>
      state ? change(state) : state,
    );
  };
}

/** Puts the preferences that an RPC returned into the app state. */
export function useUpdatePreferences() {
  const updateAppState = useUpdateAppState();
  return (changes: Partial<Preferences>) =>
    updateAppState((state) => {
      const { viewer } = state;
      if (!viewer?.preferences) return state;
      return {
        ...state,
        viewer: { ...viewer, preferences: { ...viewer.preferences, ...changes } },
      };
    });
}

/** Whether to show Admin, which takes a permission that only administrators hold. */
export function isAdmin(state: GetAppStateResponse): boolean {
  return can(state, Permission.SETUP_MANAGE);
}

export function can(state: GetAppStateResponse, permission: Permission): boolean {
  return state.viewer?.permissions.includes(permission) ?? false;
}

/** The page that somebody has to go through before the app, if any. */
export function entryPage(state: GetAppStateResponse): "/login" | "/setup" | undefined {
  if (state.setupState === SetupState.BOOTSTRAP_REQUIRED) return "/setup";
  if (!state.viewer) return "/login";
  return state.setupState === SetupState.IN_PROGRESS ? "/setup" : undefined;
}
