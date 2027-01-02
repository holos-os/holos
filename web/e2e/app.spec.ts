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
  const account = page.getByRole("button", { name: "Account menu" });
  for (const name of ["People", "Calendar", "Admin", "Settings"]) {
    if (name === "Settings") {
      await expect(navigation.getByRole("link", { name })).toHaveCount(0);
      await account.click();
      await page.getByRole("menuitem", { name }).click();
      await expect(account).toHaveAttribute("aria-current", "true");
      await expect(navigation.locator("[aria-current]")).toHaveCount(0);
    } else {
      await navigation.getByRole("link", { name }).click();
    }
    await expect(page).toHaveURL(`/${name.toLowerCase()}`);
    await expect(page.getByRole("heading", { level: 1, name })).toBeFocused();
    await expect(page.getByText(`${name} is not available yet`)).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Admin" })).toBeVisible();

  await navigation.getByRole("link", { name: "People" }).click();
  const tabs = page.getByRole("navigation", { name: "People" });
  const tags = tabs.getByRole("link", { name: "Tags" });
  await tags.click();
  await expect(page).toHaveTitle("Tags · Holos");
  await expect(tags).toBeFocused();
  await page.reload();
  await expect(page).toHaveURL("/people/tags");
  await expect(tags).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page).toHaveTitle("People · Holos");
  await expect(tabs.locator("[aria-current]")).toHaveText("All people");
});

test("the accent colour and the theme last until signing out", async ({ page }) => {
  const purple = "rgb(124, 58, 237)";
  const orange = "rgb(194, 65, 12)";
  await page.goto("/");
  const link = page.getByRole("link", { name: "Sign in with your identity provider" });
  await expect(link).toHaveCSS("background-color", purple);

  await signIn(page);
  await saveTheme(page, "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Account menu" });
  // Setup chose this one.
  await expect(menu.getByText("O", { exact: true })).toHaveCSS("background-color", orange);
  await expectTheme(page, "light");

  await menu.click();
  for (const row of ["Settings", "Light", "Dark", "Sign out"]) {
    await expect(page.getByRole("menu").getByText(row, { exact: true })).toHaveCSS(
      "cursor",
      "pointer",
    );
  }
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expectTheme(page, "light dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(link).toHaveCSS("background-color", purple);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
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
