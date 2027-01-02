import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError } from "@connectrpc/connect";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { AppService } from "@/gen/holos/app/v1/app_pb";
import { AuthService } from "@/gen/holos/auth/v1/auth_pb";
import { DashboardService, EventKind } from "@/gen/holos/dashboard/v1/dashboard_pb";
import {
  PreferencesService,
  Theme,
  type UpdatePreferencesRequest,
} from "@/gen/holos/preferences/v1/preferences_pb";
import { appStateKey } from "@/lib/query-client";
import { leaveTo } from "@/lib/redirects";
import { appStates } from "@/test/fixtures";
import { renderApp } from "@/test/render-app";

vi.mock(import("@/lib/redirects"), async (original) => ({
  ...(await original()),
  leaveTo: vi.fn<(url: string) => void>(),
}));

const at = (time: string) => timestampFromDate(new Date(time));

/** Time still passes by itself, which findBy and waitFor rely on. */
const startClock = (now: string) =>
  vi.useFakeTimers({ now: new Date(now), shouldAdvanceTime: true });
const advance = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));

afterEach(() => vi.useRealTimers());

describe("the dashboard", () => {
  test("lists today's events in the user's formats", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-07-02T10:00:00Z") });
    renderApp("/", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(DashboardService, {
        getDashboard: () => ({
          today: "2027-07-02",
          events: [
            {
              id: "1",
              kind: EventKind.BIRTHDAY,
              title: "Grace Hopper",
              schedule: {
                case: "allDay",
                value: { startDate: "2027-07-02", endDate: "2027-07-02" },
              },
            },
            {
              id: "2",
              kind: EventKind.EVENT,
              title: "Dentist",
              location: "High Street",
              schedule: {
                case: "timed",
                value: { start: at("2027-07-02T08:00:00Z"), end: at("2027-07-02T08:30:00Z") },
              },
            },
          ],
        }),
      });
    });
    await screen.findByText("Dentist");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Friday 2 Jul 2027");
    const agenda = screen.getByRole("region", { name: "Today" });
    const rows = within(agenda).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "All dayBirthday: Grace Hopper",
      "09:00 – 09:30Dentist (over)Location: High Street",
      "Now: 11:00",
    ]);
  });

  test("the line for the current time moves every minute", async () => {
    startClock("2027-07-02T10:00:30Z");
    renderApp("/", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(DashboardService, {
        getDashboard: () => ({
          today: "2027-07-02",
          events: [
            {
              id: "1",
              title: "Dentist",
              schedule: {
                case: "timed",
                value: { start: at("2027-07-02T12:00:00Z"), end: at("2027-07-02T13:00:00Z") },
              },
            },
          ],
        }),
      });
    });
    expect(await screen.findByText("11:00")).toBeTruthy();
    await advance(30);
    expect(screen.getByText("11:01")).toBeTruthy();
    await advance(60);
    expect(screen.getByText("11:02")).toBeTruthy();
  });

  test("moves on at midnight, even if the server's clock is behind", async () => {
    startClock("2027-07-02T22:59:30Z"); // Half a minute before midnight in London.
    let today = "2027-07-02";
    const getDashboard = vi.fn<() => { today: string }>(() => ({ today }));
    renderApp("/", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(DashboardService, { getDashboard });
    });
    await screen.findByText("Nothing on your calendar today");
    expect(getDashboard).toHaveBeenCalledTimes(1);

    await advance(40);
    expect(getDashboard).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Friday 2 Jul 2027");

    today = "2027-07-03";
    await advance(60);
    expect(await screen.findByRole("heading", { name: "Saturday 3 Jul 2027" })).toBeTruthy();
    expect(getDashboard).toHaveBeenCalledTimes(3);

    await advance(180);
    expect(getDashboard).toHaveBeenCalledTimes(3);
  });

  test("says what went wrong and can try again", async () => {
    let works = false;
    renderApp("/", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(DashboardService, {
        getDashboard: () => {
          if (!works) throw new ConnectError("Something went wrong.", Code.Internal);
          return { today: "2027-07-02" };
        },
      });
    });
    expect((await screen.findByRole("alert")).textContent).toContain("did not load");
    works = true;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Nothing on your calendar today")).toBeTruthy();
  });
});

describe("navigation", () => {
  test("names each page and moves the focus to its heading", async () => {
    renderApp("/settings", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
    });
    await userEvent.click(await screen.findByRole("link", { name: "People" }));
    const heading = await screen.findByRole("heading", { name: "People" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.title).toBe("People · Holos");
    expect(screen.getByText("People is not available yet")).toBeTruthy();
  });

  test("switches between the pages of a section and stays on the tab", async () => {
    const { router } = renderApp("/calendar", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
    });
    const module = await screen.findByRole("link", { name: "People" });
    await userEvent.click(module);
    const heading = await screen.findByRole("heading", { name: "People" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    const tabs = within(screen.getByRole("navigation", { name: "People" }));
    const people = tabs.getByRole("link", { name: "All people", current: "page" });
    const tags = tabs.getByRole("link", { name: "Tags", current: false });
    expect(document.title).toBe("People · Holos");

    await userEvent.click(tags);
    expect(await screen.findByText("Tags is not available yet")).toBeTruthy();
    await waitFor(() => expect(router.state.status).toBe("idle"));
    expect(router.state.location.pathname).toBe("/people/tags");
    expect(document.title).toBe("Tags · Holos");
    expect(tags.getAttribute("aria-current")).toBe("page");
    expect(people.getAttribute("aria-current")).toBeNull();
    expect(module.getAttribute("aria-current")).toBe("page");
    expect(document.activeElement).toBe(tags);
    expect(screen.getByRole("heading", { level: 1 })).toBe(heading);
  });

  test("keeps the focus on a tab after opening its section directly", async () => {
    renderApp("/people/tags", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
    });
    expect(await screen.findByText("Tags is not available yet")).toBeTruthy();
    expect(document.title).toBe("Tags · Holos");
    const people = screen.getByRole("link", { name: "All people" });
    await userEvent.click(people);
    expect(await screen.findByText("People is not available yet")).toBeTruthy();
    await waitFor(() => expect(people.getAttribute("aria-current")).toBe("page"));
    expect(document.activeElement).toBe(people);
  });

  test("an unknown address below a section is not part of it", async () => {
    renderApp("/people/nowhere", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
    });
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "People" })).toBeNull();
  });

  test("leads to the settings from the account menu only", async () => {
    renderApp("/", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(DashboardService, { getDashboard: () => ({ today: "2027-07-02" }) });
    });
    const account = await screen.findByRole("button", { name: /Account menu/ });
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
    expect(account.getAttribute("aria-current")).toBeNull();

    await userEvent.click(account);
    // The sidebar has it.
    expect(screen.queryByRole("menuitem", { name: "Admin" })).toBeNull();
    await userEvent.click(await screen.findByRole("menuitem", { name: "Settings" }));
    const heading = await screen.findByRole("heading", { name: "Settings" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.title).toBe("Settings · Holos");
    expect(account.getAttribute("aria-current")).toBe("true");
    const navigation = screen.getByRole("navigation", { name: "Main" });
    expect(navigation.querySelector("[aria-current]")).toBeNull();
  });

  test("Admin does not exist for other users", async () => {
    renderApp("/admin", ({ service }) => {
      service(AppService, { getAppState: () => appStates.user });
    });
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "People" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
  });
});

const failure = () => new ConnectError("Something went wrong.", Code.Internal);

/** Opens the menu of somebody who has the light theme. */
async function openMenu(updatePreferences: (request: UpdatePreferencesRequest) => Promise<void>) {
  let { viewer } = appStates.admin;
  const getAppState = vi.fn<() => Promise<object>>(async () => ({ ...appStates.admin, viewer }));
  const { queryClient } = renderApp("/people", ({ service }) => {
    service(AppService, { getAppState });
    service(PreferencesService, {
      updatePreferences: async (request) => {
        await updatePreferences(request);
        const preferences = { ...viewer.preferences, theme: request.theme! };
        viewer = { ...viewer, preferences };
        return { preferences };
      },
    });
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /Account menu/ }));
  const choose = async (name: string) =>
    user.click(await screen.findByRole("menuitemradio", { name }));
  return { choose, getAppState, queryClient };
}

describe("the account menu", () => {
  const { classList } = document.documentElement;

  test("changes the theme at once, and back if it is not saved", async () => {
    const save = Promise.withResolvers<void>();
    const updatePreferences = vi
      .fn<(request: UpdatePreferencesRequest) => Promise<void>>()
      .mockReturnValueOnce(save.promise)
      .mockRejectedValueOnce(failure());
    const { choose } = await openMenu(updatePreferences);

    await choose("Dark");
    await waitFor(() => expect(classList.contains("dark")).toBe(true));
    await waitFor(() => expect(updatePreferences).toHaveBeenCalledTimes(1));
    expect(updatePreferences.mock.calls[0]?.[0]).toMatchObject({ theme: Theme.DARK });
    save.resolve();

    await choose("Light");
    expect((await screen.findAllByText("Your theme was not saved")).length).toBeGreaterThan(0);
    await waitFor(() => expect(classList.contains("dark")).toBe(true));
  });

  test("returns to the saved theme if two quick changes both fail", async () => {
    const first = Promise.withResolvers<void>();
    const updatePreferences = vi
      .fn<(request: UpdatePreferencesRequest) => Promise<void>>()
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce(failure());
    const { choose, getAppState } = await openMenu(updatePreferences);

    await choose("Dark");
    await waitFor(() => expect(classList.contains("dark")).toBe(true));
    await choose("Light");
    await waitFor(() => expect(classList.contains("light")).toBe(true));
    first.reject(failure());
    await waitFor(() => expect(updatePreferences).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(getAppState).toHaveBeenCalledTimes(3));
    expect(classList.contains("light")).toBe(true);
  });

  test("keeps the chosen theme when an older app state arrives late", async () => {
    const { choose, getAppState, queryClient } = await openMenu(async () => {});
    const late = Promise.withResolvers<object>();
    getAppState.mockReturnValueOnce(late.promise);
    void queryClient.invalidateQueries({ queryKey: appStateKey });
    await waitFor(() => expect(getAppState).toHaveBeenCalledTimes(2));

    await choose("Dark");
    await waitFor(() => expect(localStorage.getItem("holos-theme")).toBe("dark"));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    late.resolve(appStates.admin);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(classList.contains("dark")).toBe(true);
  });

  test("signs out", async () => {
    const logout = vi.fn<() => object>(() => ({}));
    renderApp("/people", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(AuthService, { logout });
    });
    await userEvent.click(await screen.findByRole("button", { name: /Account menu/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("/login"));
    expect(logout).toHaveBeenCalledOnce();
    // The sign-in page does not begin with this user's theme.
    expect(localStorage).toHaveLength(0);
  });
});

/** What an administrator with another accent sees. */
const withAccent = (accentColor: string) => {
  const { viewer } = appStates.admin;
  return {
    ...appStates.admin,
    viewer: { ...viewer, preferences: { ...viewer.preferences, accentColor } },
  };
};
const shownAccent = () => document.documentElement.style.getPropertyValue("--primary");

test("a session that ends leads to the sign-in page and back", async () => {
  let isSignedIn = true;
  const { router, queryClient } = renderApp("/people", ({ service }) => {
    service(AppService, {
      getAppState: () => (isSignedIn ? withAccent("#15803d") : appStates.signedOut),
    });
    service(DashboardService, {
      getDashboard: () => {
        if (!isSignedIn) throw new ConnectError("Sign in to continue.", Code.Unauthenticated);
        return { today: "2027-07-02" };
      },
    });
  });
  await userEvent.click(await screen.findByRole("link", { name: "Dashboard" }));
  await screen.findByText("Nothing on your calendar today");
  expect(shownAccent()).toContain("#15803d");

  isSignedIn = false;
  await queryClient.invalidateQueries();
  expect((await screen.findByRole("alert")).textContent).toContain("Your session has ended");
  expect(router.state.location.pathname).toBe("/login");
  // Nothing of the user's stays behind.
  expect(queryClient.getQueryCache().getAll()).toHaveLength(1);
  expect(shownAccent()).toBe("");
});

test("another person's data goes away when they sign in from another tab", async () => {
  let isOther = false;
  const { queryClient } = renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () =>
        isOther
          ? {
              ...appStates.user,
              viewer: { ...appStates.user.viewer, user: { id: "2", name: "Alan Turing" } },
            }
          : withAccent("#15803d"),
    });
    service(DashboardService, {
      getDashboard: () =>
        isOther
          ? new Promise<never>(() => {})
          : { today: "2027-07-02", events: [{ id: "1", title: "Dentist" }] },
    });
  });
  await screen.findByText("Dentist");
  expect(shownAccent()).toContain("#15803d");

  isOther = true;
  await queryClient.invalidateQueries({ queryKey: appStateKey });
  await waitFor(() => expect(screen.queryByText("Dentist")).toBeNull());
  expect(screen.getByText("Loading today's events…")).toBeTruthy();
  expect(shownAccent()).toContain("#7c3aed");
});

/** Shows the dashboard, and then the banner. */
async function loseConnection() {
  startClock("2027-07-02T10:00:00Z");
  const server = { isUp: true };
  const check = () => {
    if (!server.isUp) throw new ConnectError("HTTP 502", Code.Unavailable);
  };
  const { queryClient } = renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () => {
        check();
        return appStates.admin;
      },
    });
    service(DashboardService, {
      getDashboard: () => {
        check();
        return { today: "2027-07-02" };
      },
    });
  });
  await screen.findByText("Nothing on your calendar today");
  queryClient.setDefaultOptions({ queries: { retry: false } });
  server.isUp = false;
  await act(() => queryClient.invalidateQueries());
  expect(await screen.findByText(/Holos cannot be reached/)).toBeTruthy();
  return server;
}

describe("an unreachable server", () => {
  test("is reported while the page stays, and tried again until it answers", async () => {
    const server = await loseConnection();
    expect(screen.getByText("Nothing on your calendar today")).toBeTruthy();
    await advance(11);
    expect(screen.getByText(/Holos cannot be reached/)).toBeTruthy();

    server.isUp = true;
    await advance(11);
    expect(screen.queryByText(/Holos cannot be reached/)).toBeNull();
  });

  test("is forgotten once it answers, even if another page had failed", async () => {
    const server = await loseConnection();
    await userEvent.click(screen.getByRole("link", { name: "People" }), {
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });
    await screen.findByText("People is not available yet");
    expect(screen.getByText(/Holos cannot be reached/)).toBeTruthy();

    server.isUp = true;
    await advance(11);
    expect(screen.queryByText(/Holos cannot be reached/)).toBeNull();
  });
});
