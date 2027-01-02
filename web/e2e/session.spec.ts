import { expect, sessionCookie, signIn, stranger, test } from "./test";

test("nobody but the registered account can sign in", async ({ page, context }) => {
  await signIn(page, { email: stranger });
  await expect(page).toHaveURL("/login?error=not_registered");
  await expect(page.getByRole("alert")).toContainText("That account has no access to this Holos.");
  expect(await context.cookies()).toEqual([]);

  await page.goto("/");
  await expect(page).toHaveURL("/login");
});

test("signing out ends the session, and signing in continues at the requested page", async ({
  page,
  context,
}) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const cookies = await context.cookies();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/login");
  expect(await context.cookies()).toEqual([]);

  await test.step("the old cookie is worthless", async () => {
    await context.addCookies(cookies);
    await page.goto("/");
    await expect(page).toHaveURL("/login");
    await context.clearCookies();
  });

  await signIn(page, { path: "/calendar?view=week" });
  await expect(page).toHaveURL("/calendar?view=week");
  await expect(page.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
});

test("the session cookie is out of reach for scripts and other sites", async ({
  page,
  context,
}) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // The cookie for the sign-in itself is gone.
  const [cookie, ...others] = await context.cookies();
  expect(others).toEqual([]);
  expect(cookie).toMatchObject({
    name: sessionCookie,
    domain: "localhost",
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
  });
  // 64 random bytes in base64url.
  expect(cookie?.value).toMatch(/^[\w-]{86}$/);
  const days = ((cookie?.expires ?? 0) - Date.now() / 1000) / 86_400;
  expect(days).toBeCloseTo(30, 1);
  expect(await page.evaluate(() => document.cookie)).toBe("");
});
