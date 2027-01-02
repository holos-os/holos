import { devices } from "@playwright/test";

import { expect, expectAccessible, signIn, test } from "./test";

test.use(devices["Pixel 7"]);

test("everything can be reached by touch on a phone", async ({ page }) => {
  await signIn(page);
  const navigation = page.getByRole("navigation", { name: "Main" });
  const account = page.getByRole("button", { name: "Account menu" });
  await expect(page.getByText("Nothing on your calendar today")).toBeVisible();
  await expectAccessible(page);

  for (const name of ["People", "Calendar", "Dashboard"]) {
    const link = navigation.getByRole("link", { name });
    await expect(link).toBeInViewport({ ratio: 1 });
    await link.tap();
    await expect(page).toHaveTitle(`${name} · Holos`);
    await expect(link).toHaveAttribute("aria-current", "page");
  }

  await expect(account).not.toHaveAttribute("aria-current");
  for (const name of ["Settings", "Admin"]) {
    await expect(navigation.getByRole("link", { name })).toBeHidden();
    await account.tap();
    const item = page.getByRole("menuitem", { name });
    await expect(item).toBeInViewport({ ratio: 1 });
    await item.tap();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(account).toHaveAttribute("aria-current", "true");
  }

  await account.tap();
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeInViewport({ ratio: 1 });
  await expectAccessible(page);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
