import { expect, expectTheme, saveTheme, signIn, test } from "./test";

test("the dashboard shows an empty day in the user's formats", async ({ page }) => {
  await signIn(page);
  await expect(page).toHaveTitle("Dashboard · Holos");
  // Setup chose this time zone and format. The browser is in London. Asking
  // again covers a run at midnight.
  await expect(async () => {
    const [year, month, day] = new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Pacific/Auckland" })
      .split("-");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      `${day}.${month}.${year}`,
      { timeout: 1000 },
    );
  }).toPass({ timeout: 5000 });
  await expect(page.getByRole("region", { name: "Today" })).toContainText(
    "Nothing on your calendar today",
  );
});

test("every module can be reached, and every page reloaded", async ({ page }) => {
  await signIn(page);
  const navigation = page.getByRole("navigation", { name: "Main" });
  for (const name of ["People", "Calendar", "Settings", "Admin"]) {
    await navigation.getByRole("link", { name }).click();
    await expect(page).toHaveURL(`/${name.toLowerCase()}`);
    await expect(page.getByRole("heading", { level: 1, name })).toBeFocused();
    await expect(page.getByText(`${name} is not available yet`)).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Admin" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
});

test("the accent colour from setup is used everywhere", async ({ page }) => {
  const green = "rgb(21, 128, 61)";
  await page.goto("/");
  const link = page.getByRole("link", { name: "Sign in with your identity provider" });
  await expect(link).toHaveCSS("background-color", green);

  await signIn(page);
  await saveTheme(page, "light");
  await page.goto("/");
  const avatar = page.getByRole("button", { name: "Account menu" }).getByText("O", { exact: true });
  await expect(avatar).toHaveCSS("background-color", green);
});

test("a new theme reaches another browser without a reload", async ({ page, openBrowser }) => {
  await signIn(page);
  await saveTheme(page, "light");
  await page.reload();
  await expectTheme(page, "light");

  const other = await openBrowser();
  await other.clock.install();
  await signIn(other);
  await expect(other.getByRole("heading", { level: 1 })).toBeVisible();
  await expectTheme(other, "light");
  let loads = 0;
  for (const each of [page, other]) each.on("load", () => loads++);

  await page.getByRole("button", { name: "Account menu" }).click();
  const saved = page.waitForResponse(/UpdatePreferences$/);
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expectTheme(page, "dark");
  expect((await saved).ok()).toBe(true);

  // Somebody comes back to the other browser after a minute.
  await expectTheme(other, "light");
  await other.clock.fastForward("01:00");
  await other.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
  );
  await expectTheme(other, "dark");
  expect(loads).toBe(0);
});
