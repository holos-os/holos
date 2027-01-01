import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { AppService, type GetAppStateResponseSchema } from "@/gen/holos/app/v1/app_pb";
import { DashboardService } from "@/gen/holos/dashboard/v1/dashboard_pb";
import { InstanceService } from "@/gen/holos/instance/v1/instance_pb";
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
  const input = await screen.findByLabelText("Bootstrap token");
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

test("setup goes from the accent colour to the dashboard", async () => {
  const saved: unknown[] = [];
  const steps = [SetupStep.INSTANCE_SETTINGS, SetupStep.PREFERENCES, SetupStep.FINISH];
  renderApp("/", ({ service }) => {
    let state: MessageInitShape<typeof GetAppStateResponseSchema> = appStates.settingUp(steps[0]!);
    service(AppService, { getAppState: () => state });
    service(InstanceService, {
      updateInstanceSettings: ({ accentColor }) => {
        saved.push(accentColor);
        return { settings: { accentColor } };
      },
    });
    service(PreferencesService, {
      updatePreferences: ({ theme, country }) => {
        saved.push({ theme, country });
        return { preferences: { ...appStates.admin.viewer.preferences, theme, country } };
      },
    });
    service(SetupService, {
      completeSetupStep: ({ step }) => {
        const next = steps[steps.indexOf(step) + 1];
        if (!next) state = appStates.admin;
        return next
          ? { state: SetupState.IN_PROGRESS, currentStep: next }
          : { state: SetupState.COMPLETE };
      },
    });
    service(DashboardService, { getDashboard: () => ({ today: "2027-01-01" }) });
  });
  const user = userEvent.setup();

  const colour = await screen.findByLabelText("Or any other colour");
  await user.clear(colour);
  await user.type(colour, "#16A34A");
  expect(document.documentElement.style.getPropertyValue("--primary")).toContain("#16a34a");
  await user.click(screen.getByRole("button", { name: "Continue" }));

  await screen.findByRole("heading", { name: "Set your preferences" });
  const country = screen.getByLabelText("Country");
  await user.click(country);
  await user.clear(country);
  await user.type(country, "holl");
  await user.click(await screen.findByRole("option", { name: "Netherlands" }));
  await user.click(screen.getByRole("radio", { name: "Dark" }));
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  await user.click(screen.getByRole("button", { name: "Continue" }));

  const finish = await screen.findByRole("button", { name: "Finish setup" });
  const colourAgain = watchFor(() => screen.queryByLabelText("Or any other colour"));
  await user.click(finish);
  expect(await screen.findByText("Nothing on your calendar today")).toBeTruthy();
  expect(colourAgain.current).toBe(false);
  expect(saved).toEqual(["#16a34a", { country: "NL", theme: Theme.DARK }]);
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
  const heading = await screen.findByRole("heading", { name: "Choose an accent colour" });
  expect(document.activeElement).toBe(heading);
});

test("a session that ends during setup leaves no preview and no bootstrap page", async () => {
  let isSignedIn = true;
  const { queryClient } = renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () =>
        isSignedIn
          ? appStates.settingUp(SetupStep.PREFERENCES)
          : { ...appStates.signedOut, setupState: SetupState.IN_PROGRESS },
    });
  });
  const { classList } = document.documentElement;
  await userEvent.click(await screen.findByRole("radio", { name: "Dark" }));
  expect(classList.contains("dark")).toBe(true);
  const token = watchFor(() => screen.queryByLabelText("Bootstrap token"));
  isSignedIn = false;
  await queryClient.invalidateQueries();
  expect((await screen.findByRole("alert")).textContent).toContain("Your session has ended");
  expect(token.current).toBe(false);
  expect(classList.contains("dark")).toBe(false);
});
