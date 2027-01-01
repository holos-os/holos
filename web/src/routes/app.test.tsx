import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { Code, ConnectError } from "@connectrpc/connect";
import { screen, waitFor, within } from "@testing-library/react";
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
import { leaveTo } from "@/lib/redirects";
import { appStates } from "@/test/fixtures";
import { renderApp } from "@/test/render-app";

vi.mock(import("@/lib/redirects"), async (original) => ({
  ...(await original()),
  leaveTo: vi.fn<(url: string) => void>(),
}));

const at = (time: string) => timestampFromDate(new Date(time));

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

  test("Admin does not exist for other users", async () => {
    renderApp("/admin", ({ service }) => {
      service(AppService, { getAppState: () => appStates.user });
    });
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
  });
});

describe("the account menu", () => {
  test("changes the theme at once, and back if it is not saved", async () => {
    const updatePreferences = vi
      .fn<(request: UpdatePreferencesRequest) => Promise<{ preferences: object }>>()
      .mockResolvedValueOnce({ preferences: { ...appStates.admin.viewer.preferences } })
      .mockRejectedValueOnce(new ConnectError("Something went wrong.", Code.Internal));
    renderApp("/people", ({ service }) => {
      service(AppService, { getAppState: () => appStates.admin });
      service(PreferencesService, { updatePreferences });
    });
    const user = userEvent.setup();
    const { classList } = document.documentElement;
    await user.click(await screen.findByRole("button", { name: /Account menu/ }));

    await user.click(await screen.findByRole("menuitemradio", { name: "Dark" }));
    expect(classList.contains("dark")).toBe(true);
    await waitFor(() => expect(updatePreferences).toHaveBeenCalledTimes(1));
    expect(updatePreferences.mock.calls[0]?.[0]).toMatchObject({ theme: Theme.DARK });

    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect((await screen.findAllByText("Your theme was not saved")).length).toBeGreaterThan(0);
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
  });
});

test("a session that ends leads to the sign-in page and back", async () => {
  let isSignedIn = true;
  const { router, queryClient } = renderApp("/people", ({ service }) => {
    service(AppService, {
      getAppState: () => (isSignedIn ? appStates.admin : appStates.signedOut),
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

  isSignedIn = false;
  await queryClient.invalidateQueries();
  expect((await screen.findByRole("alert")).textContent).toContain("Your session has ended");
  expect(router.state.location.pathname).toBe("/login");
  // Nothing of the user's stays behind.
  expect(queryClient.getQueryCache().getAll()).toHaveLength(1);
});

test("an unreachable server is reported while the page stays", async () => {
  let isUp = true;
  const { queryClient } = renderApp("/", ({ service }) => {
    service(AppService, { getAppState: () => appStates.admin });
    service(DashboardService, {
      getDashboard: () => {
        if (!isUp) throw new ConnectError("HTTP 502", Code.Unavailable);
        return { today: "2027-07-02" };
      },
    });
  });
  await screen.findByText("Nothing on your calendar today");

  queryClient.setDefaultOptions({ queries: { retry: false } });
  isUp = false;
  await queryClient.invalidateQueries();
  expect(await screen.findByText(/Holos cannot be reached/, {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText("Nothing on your calendar today")).toBeTruthy();

  isUp = true;
  await queryClient.invalidateQueries();
  await waitFor(() => expect(screen.queryByText(/Holos cannot be reached/)).toBeNull());
});
