import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { AppService, type GetAppStateResponseSchema } from "@/gen/holos/app/v1/app_pb";
import { DashboardService } from "@/gen/holos/dashboard/v1/dashboard_pb";
import { PreferencesService, Theme } from "@/gen/holos/preferences/v1/preferences_pb";
import {
  type BeginSetupRequest,
  SetupService,
  SetupState,
  SetupStep,
} from "@/gen/holos/setup/v1/setup_pb";
import { leaveTo } from "@/lib/redirects";
import { appStates } from "@/test/fixtures";
import { renderApp } from "@/test/render-app";

vi.mock(import("@/lib/redirects"), async (original) => ({
  ...(await original()),
  leaveTo: vi.fn<(url: string) => void>(),
}));

/** Whether an element was ever there, if only for a moment. */
function watchFor(find: () => HTMLElement | null) {
  const seen = { current: find() !== null };
  const observer = new MutationObserver(() => {
    seen.current ||= find() !== null;
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return seen;
}

test("the bootstrap token leads to the identity provider", async () => {
  const beginSetup = vi.fn<(request: BeginSetupRequest) => { redirectUrl: string }>(
    ({ bootstrapToken }) => {
      if (bootstrapToken !== "right") {
        throw new ConnectError("That token is not correct.", Code.PermissionDenied);
      }
      return { redirectUrl: "https://id.example.com/authorize" };
    },
  );
  renderApp("/people", ({ service }) => {
    service(AppService, { getAppState: () => appStates.newInstance });
    service(SetupService, { beginSetup });
  });
  const input = await screen.findByLabelText<HTMLInputElement>("Bootstrap token");
  // Password managers would offer to save a password.
  expect(input.type).toBe("text");
  expect(screen.getByText(/^Enter the value of/).textContent).toBe(
    "Enter the value of HOLOS_BOOTSTRAP_TOKEN from your environment. The first account to sign in becomes the administrator.",
  );
  const user = userEvent.setup();

  await user.type(input, "{Enter}");
  expect(screen.getByText("Enter the bootstrap token.")).toBeTruthy();
  expect(beginSetup).not.toHaveBeenCalled();

  await user.type(input, "wrong{Enter}");
  expect(await screen.findByText("That token is not correct.")).toBeTruthy();
  expect(document.activeElement).toBe(input);

  // Pasting often brings a line break or a space along.
  await user.clear(input);
  await user.type(input, " right {Enter}");
  await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://id.example.com/authorize"));
});

test("an unavailable identity provider is not mistaken for an unreachable server", async () => {
  renderApp("/setup", ({ service }) => {
    service(AppService, { getAppState: () => appStates.newInstance });
    service(SetupService, {
      beginSetup: () => {
        throw new ConnectError("The identity provider is unavailable.", Code.Unavailable);
      },
    });
  });
  await userEvent.type(await screen.findByLabelText("Bootstrap token"), "right{Enter}");
  expect((await screen.findByRole("alert")).textContent).toBe(
    "The identity provider is unavailable.",
  );
});

test("a failed sign-in is explained during setup as well", async () => {
  renderApp("/login?error=provider_unavailable", ({ service }) => {
    service(AppService, { getAppState: () => appStates.newInstance });
  });
  expect((await screen.findByRole("alert")).textContent).toContain("not responding");
  expect(screen.getByLabelText("Bootstrap token")).toBeTruthy();
});

const { classList, style } = document.documentElement;

/** A server that remembers what it is told, from the first step on. */
function startSetup() {
  const saved: unknown[] = [];
  const steps = [SetupStep.APPEARANCE, SetupStep.PREFERENCES, SetupStep.FINISH];
  let { viewer } = appStates.settingUp(SetupStep.APPEARANCE);
  let setupState: SetupState = SetupState.IN_PROGRESS;
  renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => ({ setupState, viewer }) });
    service(PreferencesService, {
      updatePreferences: ({ theme, accentColor, country }) => {
        saved.push({ theme, accentColor, country });
        const before = viewer.preferences;
        const preferences = {
          ...before,
          theme: theme ?? before.theme,
          accentColor: accentColor ?? before.accentColor,
          country: country ?? before.country,
        };
        viewer = { ...viewer, preferences };
        return { preferences };
      },
    });
    service(SetupService, {
      completeSetupStep: ({ step }) => {
        const currentStep = steps[steps.indexOf(step) + 1] ?? SetupStep.UNSPECIFIED;
        setupState = currentStep ? SetupState.IN_PROGRESS : SetupState.COMPLETE;
        viewer = { ...viewer, setupStep: currentStep };
        return { state: setupState, currentStep };
      },
    });
    service(DashboardService, { getDashboard: () => ({ today: "2027-01-01" }) });
  });
  return saved;
}

const isChecked = (name: string) =>
  screen.getByRole("radio", { name }).getAttribute("aria-checked") === "true";

const continueTo = async (heading: string) => {
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: heading });
};

test("setup goes from the appearance to the dashboard", async () => {
  const saved = startSetup();
  const user = userEvent.setup();

  await user.click(await screen.findByRole("radio", { name: "Dark" }));
  expect(classList.contains("dark")).toBe(true);
  await user.click(screen.getByRole("radio", { name: "Custom colour" }));
  const colour = screen.getByLabelText("Hex colour");
  await user.clear(colour);
  await user.type(colour, "#16A34A");
  expect(style.getPropertyValue("--primary")).toContain("#16a34a");
  await continueTo("Set your preferences");
  // One call saves both.
  expect(saved).toEqual([{ theme: Theme.DARK, accentColor: "#16a34a" }]);

  // The browser prefers the light theme, and its suggestions must not bring it back.
  const country = screen.getByLabelText("Country");
  await user.click(country);
  await user.clear(country);
  await user.type(country, "holl");
  await user.click(await screen.findByRole("option", { name: "Netherlands" }));
  await continueTo("Ready to go");
  expect(saved).toEqual([{ theme: Theme.DARK, accentColor: "#16a34a" }, { country: "NL" }]);

  const appearanceAgain = watchFor(() => screen.queryByRole("radio", { name: "Dark" }));
  await user.click(screen.getByRole("button", { name: "Finish setup" }));
  expect(await screen.findByText("Nothing on your calendar today")).toBeTruthy();
  expect(appearanceAgain.current).toBe(false);
  expect(classList.contains("dark")).toBe(true);
  expect(style.getPropertyValue("--primary")).toContain("#16a34a");
});

test("the theme starts as the system's, and then as what was saved", async () => {
  const original = window.matchMedia;
  const system = vi
    .spyOn(window, "matchMedia")
    .mockImplementation((media) => Object.assign(original(media), { matches: true }));
  const saved = startSetup();
  await screen.findByRole("radio", { name: "Dark" });
  expect(isChecked("Dark")).toBe(true);
  expect(isChecked("Purple")).toBe(true);

  await userEvent.click(screen.getByRole("radio", { name: "Light" }));
  await userEvent.click(screen.getByRole("radio", { name: "Teal" }));
  await continueTo("Set your preferences");
  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  await screen.findByRole("heading", { name: "Choose how Holos looks" });
  expect(isChecked("Light")).toBe(true);
  expect(isChecked("Teal")).toBe(true);
  expect(saved).toHaveLength(1);
  system.mockRestore();
});

test("a colour that is not a preset is shown as the custom one", async () => {
  const state = appStates.settingUp(SetupStep.APPEARANCE);
  const preferences = { ...state.viewer.preferences, theme: Theme.DARK, accentColor: "#facc15" };
  renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () => ({ ...state, viewer: { ...state.viewer, preferences } }),
    });
  });
  const colour = await screen.findByLabelText<HTMLInputElement>("Hex colour");
  expect(colour.value).toBe("#facc15");
  expect(isChecked("Custom colour")).toBe(true);
  expect(isChecked("Dark")).toBe(true);

  await userEvent.click(screen.getByRole("radio", { name: "Blue" }));
  expect(screen.queryByLabelText("Hex colour")).toBeNull();
  // Going back to a custom colour starts from the one in use.
  await userEvent.click(screen.getByRole("radio", { name: "Custom colour" }));
  expect(screen.getByLabelText<HTMLInputElement>("Hex colour").value).toBe("#0369a1");
});

test("something that is not a colour is neither shown nor saved", async () => {
  const saved = startSetup();
  await userEvent.click(await screen.findByRole("radio", { name: "Custom colour" }));
  const colour = screen.getByLabelText("Hex colour");
  await userEvent.clear(colour);
  await userEvent.type(colour, "purple");
  expect(screen.getByText("Enter a colour such as #7c3aed.")).toBeTruthy();
  expect(style.getPropertyValue("--primary")).toContain("#7c3aed");

  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(document.activeElement).toBe(colour);
  expect(saved).toEqual([]);
});

test("setup resumes at the server's step and shows its errors", async () => {
  renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => appStates.settingUp(SetupStep.FINISH) });
    service(SetupService, {
      completeSetupStep: () => {
        throw new ConnectError("Finish the earlier steps first.", Code.FailedPrecondition);
      },
    });
  });
  await userEvent.click(await screen.findByRole("button", { name: "Finish setup" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Finish the earlier steps first.");
});

test("a step that fails because setup has moved on gives way to what comes next", async () => {
  let state: MessageInitShape<typeof GetAppStateResponseSchema> = appStates.settingUp(
    SetupStep.FINISH,
  );
  renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => state });
    service(SetupService, {
      completeSetupStep: () => {
        state = appStates.admin; // Finished in another tab.
        throw new ConnectError("Setup is already finished.", Code.FailedPrecondition);
      },
    });
    service(DashboardService, { getDashboard: () => ({ today: "2027-01-01" }) });
  });
  await userEvent.click(await screen.findByRole("button", { name: "Finish setup" }));
  expect(await screen.findByText("Nothing on your calendar today")).toBeTruthy();
});

test("going back moves the focus to the heading, as in Safari", async () => {
  renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => appStates.settingUp(SetupStep.PREFERENCES) });
  });
  // Safari does not focus a button that is clicked, and neither does fireEvent.
  fireEvent.click(await screen.findByRole("button", { name: "Back" }));
  const heading = await screen.findByRole("heading", { name: "Choose how Holos looks" });
  expect(document.activeElement).toBe(heading);
});

test("a session that ends during setup leaves no preview and no bootstrap page", async () => {
  let isSignedIn = true;
  const { queryClient } = renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () =>
        isSignedIn
          ? appStates.settingUp(SetupStep.APPEARANCE)
          : { ...appStates.signedOut, setupState: SetupState.IN_PROGRESS },
    });
  });
  await userEvent.click(await screen.findByRole("radio", { name: "Dark" }));
  await userEvent.click(screen.getByRole("radio", { name: "Red" }));
  expect(classList.contains("dark")).toBe(true);
  expect(style.getPropertyValue("--primary")).toContain("#dc2626");
  const token = watchFor(() => screen.queryByLabelText("Bootstrap token"));
  isSignedIn = false;
  await queryClient.invalidateQueries();
  expect((await screen.findByRole("alert")).textContent).toContain("Your session has ended");
  expect(token.current).toBe(false);
  expect(classList.contains("dark")).toBe(false);
  expect(style.getPropertyValue("--primary")).toBe("");
});
