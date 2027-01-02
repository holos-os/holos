import { expect, expectAccessible, expectTheme, saveTheme, signIn, test } from "./test";

for (const theme of ["light", "dark"] as const) {
  test(`pages are accessible in the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/login?error=not_registered");
    await expect(page.getByRole("alert")).toBeVisible();
    await expectAccessible(page);

    await signIn(page);
    await expect(page.getByText("Nothing on your calendar today")).toBeVisible();
    await saveTheme(page, theme);
    // The theme is the user's from here on, whatever the system prefers.
    await page.emulateMedia({ colorScheme: theme === "light" ? "dark" : "light" });
    for (const path of ["/people", "/people/tags", "/settings", "/nowhere", "/"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectTheme(page, theme);
      await expectAccessible(page);
    }
    await expect(page.getByText("Nothing on your calendar today")).toBeVisible();
    await page.getByRole("button", { name: "Account menu" }).click();
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    await expectAccessible(page);
  });
}
