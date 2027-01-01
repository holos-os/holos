import { Code, ConnectError } from "@connectrpc/connect";
import { screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { AppService } from "@/gen/holos/app/v1/app_pb";
import { SetupState } from "@/gen/holos/setup/v1/setup_pb";
import { renderApp } from "@/test/render-app";

test("the page shows the app state", async () => {
  renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () => ({
        setupState: SetupState.BOOTSTRAP_REQUIRED,
        instanceSettings: { accentColor: "#7c3aed" },
      }),
    });
  });
  expect(await screen.findByText("Setup: BOOTSTRAP_REQUIRED")).toBeTruthy();
  expect(screen.getByText("Accent colour: #7c3aed")).toBeTruthy();
});

test("a failed first load is reported", async () => {
  renderApp("/", ({ service }) => {
    service(AppService, {
      getAppState: () => {
        throw new ConnectError("Something went wrong.", Code.Internal);
      },
    });
  });
  expect((await screen.findByRole("alert")).textContent).toContain("could not be reached");
});
