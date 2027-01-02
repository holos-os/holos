import { Code, ConnectError } from "@connectrpc/connect";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";

import { AppService } from "@/gen/holos/app/v1/app_pb";
import { SetupState } from "@/gen/holos/setup/v1/setup_pb";
import { appStates } from "@/test/fixtures";
import { renderApp } from "@/test/render-app";

test("pages ask to sign in first and are remembered", async () => {
  const { router } = renderApp("/calendar?view=week", ({ service }) => {
    service(AppService, { getAppState: () => appStates.signedOut });
  });
  const link = await screen.findByRole("link", { name: /Sign in/ });
  expect(link.getAttribute("href")).toBe("/auth/login?return_to=%2Fcalendar%3Fview%3Dweek");
  expect(router.state.location.pathname).toBe("/login");
  expect(document.title).toBe("Sign in · Holos");
});

test.each([
  ["not_registered", "no access"],
  ["expired", "too long"],
  ["provider_unavailable", "not responding"],
  ["setup_closed", "already has an administrator"],
  ["failed", "could not be signed in"],
  ["something_new", "could not be signed in"],
  ["toString", "could not be signed in"],
])("error %s is explained", async (code, text) => {
  renderApp(`/login?error=${code}`, ({ service }) => {
    service(AppService, { getAppState: () => appStates.signedOut });
  });
  expect((await screen.findByRole("alert")).textContent).toContain(text);
});

test("an unfinished setup is resumed by signing in", async () => {
  renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () => ({ ...appStates.signedOut, setupState: SetupState.IN_PROGRESS }),
    });
  });
  expect(await screen.findByText(/Setting up Holos is not finished/)).toBeTruthy();
});

test("a signed-in user is sent on, but never to another site", async () => {
  const { router } = renderApp("/login?return_to=//evil.example", ({ service }) => {
    service(AppService, { getAppState: () => appStates.admin });
  });
  await waitFor(() => expect(router.state.location.href).toBe("/"));
});

test("a failed first load can be tried again", async () => {
  let works = false;
  renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () => {
        if (!works) throw new ConnectError("Something went wrong.", Code.Internal);
        return appStates.signedOut;
      },
    });
  });
  expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong.");
  works = true;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
});
