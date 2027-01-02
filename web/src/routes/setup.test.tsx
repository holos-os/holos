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

/** Its name says whether it is selected, because a button cannot be checked. */
const customColour = () => screen.getByRole("button", { name: /^Custom colour/ });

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
  await user.click(customColour());
  const colour = await screen.findByLabelText("Hex colour");
  await user.clear(colour);
  await user.type(colour, "#16A34A");
  expect(style.getPropertyValue("--primary")).toContain("#16a34a");
  // Enter closes the popup, and does not submit the step.
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.activeElement).toBe(customColour());
  expect(saved).toEqual([]);
  await continueTo("Set your preferences");
  // One call saves both.
  expect(saved).toEqual([{ theme: Theme.DARK, accentColor: "#16a34a" }]);

  // The browser prefers the light theme, and its suggestions must not bring it back.
  await user.click(screen.getByLabelText("Country"));
  await user.keyboard("holl");
  await user.click(await screen.findByRole("option", { name: "Netherlands" }));
  await continueTo("Ready to go!");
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
  await screen.findByRole("button", { name: "Custom colour, #facc15, selected" });
  expect(screen.getAllByRole("radio", { checked: true })).toHaveLength(1);
  expect(isChecked("Dark")).toBe(true);

  await userEvent.click(screen.getByRole("radio", { name: "Blue" }));
  expect(screen.getByRole("button", { name: "Custom colour" })).toBeTruthy();
  // The popup starts from the colour in use, and looking at it changes nothing.
  await userEvent.click(customColour());
  const colour = await screen.findByLabelText<HTMLInputElement>("Hex colour");
  expect(colour.value).toBe("#0369a1");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(isChecked("Blue")).toBe(true);
  expect(style.getPropertyValue("--primary")).toContain("#0369a1");
});

test("something that is not a colour is neither shown nor saved", async () => {
  const saved = startSetup();
  await screen.findByRole("radio", { name: "Purple" });
  await userEvent.click(customColour());
  const colour = await screen.findByLabelText<HTMLInputElement>("Hex colour");
  await userEvent.clear(colour);
  await userEvent.type(colour, "#16a34a0");
  expect(screen.getByText("Enter a colour such as #7c3aed.")).toBeTruthy();
  expect(colour.getAttribute("aria-invalid")).toBe("true");
  expect(style.getPropertyValue("--primary")).toContain("#16a34a");

  // Leaving the field brings the last colour back.
  await userEvent.tab({ shift: true });
  expect(colour.value).toBe("#16a34a");
  await userEvent.type(colour, "0");
  await continueTo("Set your preferences");
  expect(saved).toEqual([{ theme: Theme.LIGHT, accentColor: "#16a34a" }]);
});

test("the colour popup works with the keyboard", async () => {
  startSetup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "Pink" }));
  // The arrow keys stay among the presets.
  await user.keyboard("{ArrowRight}");
  expect(isChecked("Purple")).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();

  await user.tab();
  expect(document.activeElement).toBe(customColour());
  await user.keyboard("{Enter}");
  const saturation = await screen.findByLabelText("Saturation");
  await waitFor(() => expect(document.activeElement).toBe(saturation));
  const brightness = screen.getByLabelText("Brightness");
  const hue = screen.getByLabelText("Hue");
  const values = () =>
    [saturation, brightness, hue].map((slider) => slider.getAttribute("aria-valuetext"));
  expect(values()).toEqual(["76%", "93%", "262°"]);

  await user.keyboard("{ArrowLeft}{Shift>}{ArrowDown}{/Shift}");
  expect(values()).toEqual(["75%", "83%", "262°"]);
  expect(document.activeElement).toBe(brightness);
  // A grey has no hue of its own, and must not lose the one that was chosen.
  await user.keyboard("{Home}");
  expect(values()).toEqual(["0%", "83%", "262°"]);
  expect(screen.getByLabelText<HTMLInputElement>("Hex colour").value).toBe("#d4d4d4");
  await user.tab();
  expect(document.activeElement).toBe(hue);
  await user.keyboard("{ArrowRight}{Shift>}{ArrowRight}{/Shift}");
  expect(values()).toEqual(["0%", "83%", "273°"]);
  await user.tab({ shift: true });
  await user.keyboard("{End}");
  expect(values()).toEqual(["100%", "83%", "273°"]);
});

const options = () => screen.queryAllByRole("option").map((option) => option.textContent);

const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

test("typing in a list searches it, whatever is chosen", async () => {
  const { viewer, ...state } = appStates.settingUp(SetupStep.PREFERENCES);
  const preferences = { ...viewer.preferences, country: "GB" };
  renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => ({ ...state, viewer: { ...viewer, preferences } }) });
  });
  const user = userEvent.setup();
  const country = await screen.findByLabelText("Country");
  expect(country.textContent).toBe("United Kingdom");

  await user.click(country);
  await waitFor(() => expect(options()).toHaveLength(249));
  expect(screen.getByRole("option", { selected: true }).textContent).toBe("United Kingdom");
  await user.keyboard("nether");
  expect(options()).toEqual(["Caribbean Netherlands", "Netherlands"]);

  // Closing without a choice keeps the last one, and forgets the search.
  await user.keyboard("{Escape}");
  await closed();
  expect(country.textContent).toBe("United Kingdom");
  await waitFor(() => expect(document.activeElement).toBe(country));

  // The control has the focus by now, so this click does not move it there.
  await user.click(country);
  await waitFor(() => expect(options()).toHaveLength(249));
  await user.keyboard("fra");
  expect(options()).toEqual(["France"]);
  await user.keyboard("{Escape}");
  await closed();

  // Typing while the list is closed searches too, and Enter does not submit the step.
  await waitFor(() => expect(document.activeElement).toBe(country));
  await user.keyboard("holl{Enter}");
  await closed();
  expect(country.textContent).toBe("Netherlands");
  expect(screen.getByRole("heading", { name: "Set your preferences" })).toBeTruthy();
});

test("a time zone that shares an option is saved as it is until another is chosen", async () => {
  const { viewer, ...state } = appStates.settingUp(SetupStep.PREFERENCES);
  const preferences = {
    ...viewer.preferences,
    country: "US",
    timeZone: "America/North_Dakota/Beulah",
  };
  const saved: unknown[] = [];
  renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => ({ ...state, viewer: { ...viewer, preferences } }) });
    service(PreferencesService, {
      updatePreferences: ({ timeZone }) => {
        saved.push(timeZone);
        throw new ConnectError("Not now.", Code.Unavailable);
      },
    });
  });
  const user = userEvent.setup();
  const timeZone = await screen.findByLabelText("Time zone");
  expect(timeZone.textContent).toContain("Chicago");
  const submit = screen.getByRole("button", { name: "Continue" });
  await user.click(submit);
  await waitFor(() => expect(saved).toEqual(["America/North_Dakota/Beulah"]));

  // Another choice replaces it, and choosing its row again brings it back.
  const choose = async (search: string, city: string) => {
    await user.click(timeZone);
    await user.keyboard(search);
    await user.click(await screen.findByRole("option", { name: new RegExp(city) }));
    await closed();
    expect(timeZone.textContent).toContain(city);
    await user.click(submit);
  };
  await choose("denver", "Denver");
  await waitFor(() => expect(saved.slice(1)).toEqual(["America/Denver"]));
  await choose("dakota", "Chicago");
  await waitFor(() => expect(saved.slice(2)).toEqual(["America/North_Dakota/Beulah"]));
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
