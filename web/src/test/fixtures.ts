import type { MessageInitShape } from "@bufbuild/protobuf";

import type { GetAppStateResponseSchema } from "@/gen/holos/app/v1/app_pb";
import { Permission } from "@/gen/holos/authz/v1/authz_pb";
import {
  DateFormat,
  Theme,
  TimeFormat,
  WeekStart,
} from "@/gen/holos/preferences/v1/preferences_pb";
import { SetupState, type SetupStep } from "@/gen/holos/setup/v1/setup_pb";

type AppState = MessageInitShape<typeof GetAppStateResponseSchema>;

const viewer = {
  user: { id: "1", name: "Ada Lovelace", email: "ada@example.com" },
  preferences: {
    theme: Theme.LIGHT,
    accentColor: "#7c3aed",
    country: "GB",
    timeZone: "Europe/London",
    dateFormat: DateFormat.DMY_TEXT,
    timeFormat: TimeFormat.TIME_FORMAT_24_HOUR,
    weekStart: WeekStart.MONDAY,
  },
  permissions: [
    Permission.PREFERENCES_WRITE,
    Permission.DASHBOARD_READ,
    Permission.SETUP_MANAGE,
  ],
};

const nothingChosen = { ...viewer.preferences, theme: Theme.UNSPECIFIED, country: "" };

/** Answers of GetAppState for the situations that the app can start in. */
export const appStates = {
  newInstance: { setupState: SetupState.BOOTSTRAP_REQUIRED },
  signedOut: { setupState: SetupState.COMPLETE },
  admin: { setupState: SetupState.COMPLETE, viewer },
  user: {
    setupState: SetupState.COMPLETE,
    viewer: {
      ...viewer,
      permissions: [Permission.PREFERENCES_WRITE, Permission.DASHBOARD_READ],
    },
  },
  settingUp: (setupStep: SetupStep) => ({
    setupState: SetupState.IN_PROGRESS,
    viewer: { ...viewer, preferences: nothingChosen, setupStep },
  }),
} satisfies Record<string, AppState | ((step: SetupStep) => AppState)>;
