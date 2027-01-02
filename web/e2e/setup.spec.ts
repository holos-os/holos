import {
  authenticate,
  expect,
  expectAccessible,
  expectRestoredHidden,
  expectTheme,
  goBackToCached,
  owner,
  recordRestore,
  sessionCookie,
  signIn,
  test,
  withBackForwardCache,
} from "./test";

// The value in deploy/dev/holos.env.
const bootstrapToken = "holos-dev-only-bootstrap-token-0001";

test.describe.configure({ mode: "serial" });
test.use(withBackForwardCache);

test("a wrong bootstrap token is refused", async ({ page, context, consoleErrors }) => {
  await page.goto("/calendar");
  await expect(page).toHaveURL("/setup");
  const token = page.getByLabel("Bootstrap token");
  await token.fill("x".repeat(bootstrapToken.length));
  await expect(token).toHaveCSS("-webkit-text-security", "disc");
  await page.getByRole("button", { name: "Continue to sign in" }).click();

  await expect(page.getByRole("alert")).toHaveText("That bootstrap token is not correct.");
  await expect(token).toBeFocused();
  await expect(page).toHaveURL("/setup");
  expect(await context.cookies()).toEqual([]);

  // Chromium logs every response that is an error.
  await expect.poll(() => consoleErrors).toEqual([expect.stringContaining("403 (Forbidden)")]);
  consoleErrors.length = 0;
});

test("setup can be interrupted and finished in another browser", async ({ page, openBrowser }) => {
  await test.step("create the administrator", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Set up Holos" })).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expectAccessible(page);
    }
    const token = page.getByLabel("Bootstrap token");
    const submit = page.getByRole("button", { name: "Continue to sign in" });
    await token.fill(bootstrapToken);
    await recordRestore(page);
    await submit.click();

    // Going back instead of signing in allows another attempt.
    await expect(page.getByLabel("Email Address")).toBeVisible();
    await goBackToCached(page);
    await expect(submit).toBeEnabled();
    await expectRestoredHidden(page);
    await token.fill(bootstrapToken);
    await submit.click();
    await authenticate(page, owner);
  });

  await test.step("choose the appearance", async () => {
    await expect(page.getByRole("heading", { name: "Choose how Holos looks" })).toBeVisible();
    await expect(page.getByText("Signed in as Olive Owner")).toBeVisible();
    // The system is dark by now.
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Purple" })).toBeChecked();

    // Both groups work with the keyboard.
    await page.getByRole("radio", { name: "Dark" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
    await expectTheme(page, "light");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: "Pink" })).toBeChecked();

    // The popup stays open while the pointer drags, wherever that ends.
    const customColour = page.getByRole("button", { name: "Custom colour" });
    const popup = page.getByRole("dialog", { name: "Choose a colour" });
    const hex = popup.getByLabel("Hex colour");
    await page.keyboard.press("Tab");
    await expect(customColour).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(popup.getByLabel("Saturation")).toBeFocused();
    await expect(hex).toHaveValue("#be185d");
    await popup.getByLabel("Saturation").hover({ force: true });
    await page.mouse.down();
    await page.mouse.move(0, 0, { steps: 5 });
    await expect(hex).toHaveValue("#ffffff");
    await page.mouse.move(page.viewportSize()!.width - 1, 0, { steps: 5 });
    await page.mouse.up();
    await expect(hex).toHaveValue("#ff006a");

    await hex.fill("#ffff00");
    for (const theme of ["light", "dark"] as const) {
      await page.keyboard.press("Escape");
      await expect(popup).toBeHidden();
      await expect(customColour).toBeFocused();
      await page.getByRole("radio", { name: theme }).click();
      await expectTheme(page, theme);
      await expectAccessible(page);
      await customColour.click();
      await expect(hex).toHaveValue("#ffff00");
      await expectAccessible(page);
    }
    await hex.fill("#C2410C");
    await hex.press("Enter");
    await expect(popup).toBeHidden();
    await expect(customColour).toHaveAccessibleName("Custom colour, #c2410c, selected");

    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Set your preferences" })).toBeVisible();
    await expectTheme(page, "dark");
  });

  const other = await openBrowser();
  await test.step("resume without the token", async () => {
    await page.context().close();
    await other.goto("/");
    await expect(other.getByText("Setting up Holos is not finished.")).toBeVisible();
    await expect(other.getByLabel("Bootstrap token")).toBeHidden();
    await expectTheme(other, "light dark");
    await signIn(other);
    await expect(other.getByRole("heading", { name: "Set your preferences" })).toBeVisible();
    await expectTheme(other, "dark");

    // Going back shows what the first browser saved.
    await other.getByRole("button", { name: "Back" }).click();
    await expect(other.getByRole("radio", { name: "Dark" })).toBeChecked();
    await expect(
      other.getByRole("button", { name: "Custom colour, #c2410c, selected" }),
    ).toBeVisible();
    await other.getByRole("button", { name: "Continue" }).click();
    await expect(other.getByRole("heading", { name: "Set your preferences" })).toBeVisible();
  });

  await test.step("set the preferences", async () => {
    const country = other.getByRole("combobox", { name: "Country" });
    await expect(country).toHaveText("United Kingdom");
    await expect(other.getByLabel("Date format")).toHaveText("31/12/2027");
    await expect(other.getByRole("radio", { name: "14:30" })).toBeChecked();

    // Typing after a click searches, rather than adding to the name of the choice.
    // The second click is on a control that already has the focus.
    await country.click();
    await expect(other.getByRole("option", { name: "United Kingdom" })).toBeInViewport();
    await other.keyboard.press("Escape");
    await expect(other.getByRole("option")).toHaveCount(0);
    await expect(country).toBeFocused();
    await country.click();
    await other.keyboard.type("nether");
    await expect(other.getByRole("option")).toHaveText(["Caribbean Netherlands", "Netherlands"]);
    await expectAccessible(other);
    await other.keyboard.press("ArrowDown");
    await other.keyboard.press("Enter");
    await expect(country).toHaveText("Netherlands");
    await expect(country).toBeFocused();
    // The content security policy allows the flag, and the server has it.
    await expect(country.locator("img")).not.toHaveJSProperty("naturalWidth", 0);

    const timeZone = other.getByRole("combobox", { name: "Time zone" });
    await expect(timeZone).toHaveText("Europe/London");
    await timeZone.click();
    await other.keyboard.type("auckl");
    await other.getByRole("option", { name: "Pacific/Auckland" }).click();
    await expect(timeZone).toHaveText("Pacific/Auckland");
    await other.getByLabel("Date format").click();
    await other.getByRole("option", { name: "31.12.2027" }).click();
    await expect(other.getByLabel("Date format")).toHaveText("31.12.2027");

    await expectAccessible(other);
    await other.getByRole("button", { name: "Continue" }).click();
  });

  await test.step("finish", async () => {
    await expect(other.getByRole("heading", { name: "Ready to go!", exact: true })).toBeVisible();
    await expect(other).toHaveTitle(/^Ready to go! /);
    // The name of the variable moves to the next line rather than being split.
    const name = other.getByText("HOLOS_BOOTSTRAP_TOKEN", { exact: true });
    expect(await name.evaluate((element) => element.getClientRects().length)).toBe(1);
    await expectAccessible(other);
    await other.getByRole("button", { name: "Finish setup" }).click();
    await expect(other).toHaveURL("/");
    await expect(other.getByRole("region", { name: "Today" })).toBeVisible();
    await expectTheme(other, "dark");
  });

  await test.step("setup does not open again", async () => {
    await other.goto("/setup");
    await expect(other).toHaveURL("/");
    await other.context().clearCookies({ name: sessionCookie });
    await other.goto("/setup");
    await expect(other).toHaveURL("/login");
    const response = await other.request.post("/api/holos.setup.v1.SetupService/BeginSetup", {
      data: { bootstrapToken },
    });
    expect(await response.json()).toMatchObject({ code: "failed_precondition" });
  });
});
