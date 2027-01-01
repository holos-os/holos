import {
  expect,
  expectRestoredHidden,
  goBackToCached,
  recordRestore,
  signIn,
  test,
  withBackForwardCache,
} from "./test";

test.use(withBackForwardCache);

test("going back after signing out does not bring the page back", async ({ page }) => {
  await signIn(page);
  const agenda = page.getByText("Nothing on your calendar today");
  await expect(agenda).toBeVisible();
  await recordRestore(page);

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  const link = page.getByRole("link", { name: "Sign in with your identity provider" });
  await expect(link).toBeVisible();

  await goBackToCached(page);
  await expect(agenda).toBeHidden();
  await expect(link).toBeVisible();
  await expect(page).toHaveURL("/login");
  await expectRestoredHidden(page);
});
