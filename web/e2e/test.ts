import { AxeBuilder } from "@axe-core/playwright";
import { test as base, type BrowserContext, expect, type Page } from "@playwright/test";

interface Fixtures {
  /**
   * What went wrong in any page so far, including violations of the content
   * security policy. A test fails if something is left here at its end, so take
   * out what you expect.
   */
  consoleErrors: string[];
  /** Opens a page in another browser, which shares no cookies with this one. */
  openBrowser: () => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  consoleErrors: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright requires the pattern.
    async ({}, use) => {
      const errors: string[] = [];
      await use(errors);
      expect(errors, "errors in the browser's console").toEqual([]);
    },
    { auto: true },
  ],
  context: async ({ context, consoleErrors }, use) => {
    watch(context, consoleErrors);
    await use(context);
  },
  openBrowser: async ({ browser, consoleErrors }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext();
      contexts.push(context);
      watch(context, consoleErrors);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect };

function watch(context: BrowserContext, errors: string[]) {
  context.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} (${message.location().url})`);
  });
  context.on("weberror", (error) => errors.push(String(error.error())));
}

/**
 * Browser options for tests that go back to a page in the back/forward cache.
 * Playwright turns this cache off, and the smaller browser that it runs without
 * a window does not have it.
 */
export const withBackForwardCache = {
  channel: "chromium",
  launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] },
};

/** The accounts in deploy/dev/dex.yaml. Setup registers the owner. */
export const owner = "owner@example.com";
export const stranger = "stranger@example.com";

export const sessionCookie = "__Host-holos_session";

/** Fills in the identity provider's own page, which has to be open. */
export async function authenticate(page: Page, email: string) {
  await expect(page).toHaveURL(/^http:\/\/localhost:15556\/dex\//);
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Login" }).click();
}

/** Opens a page of the app without a session and signs in to get there. */
export async function signIn(page: Page, { path = "/", email = owner } = {}) {
  await page.goto(path);
  await page.getByRole("link", { name: "Sign in with your identity provider" }).click();
  await authenticate(page, email);
}

/** Call this before leaving a page that goBackToCached returns to. */
export async function recordRestore(page: Page) {
  await page.evaluate(() => {
    // Only a page from the cache still has this listener. What it stores is
    // there after a reload as well.
    window.addEventListener("pageshow", ({ persisted }) => {
      const visible = document.body.checkVisibility();
      sessionStorage.setItem("restored", JSON.stringify({ persisted, visible }));
    });
  });
}

/** Goes back without waiting for the page to load, because one from the cache does not. */
export async function goBackToCached(page: Page) {
  await page.goBack({ waitUntil: "commit" });
}

/**
 * Expects that the back/forward cache restored the page, with nothing to be seen.
 * Wait for what the page shows after its reload first.
 */
export async function expectRestoredHidden(page: Page) {
  const restored = await page.evaluate(() => sessionStorage.getItem("restored"));
  expect(JSON.parse(restored ?? "null"), "how the page came back").toEqual({
    persisted: true,
    visible: false,
  });
}

/** Saves the owner's theme, for tests that depend on it. They share one user. */
export async function saveTheme(page: Page, theme: "light" | "dark") {
  const response = await page.request.post(
    "/api/holos.preferences.v1.PreferencesService/UpdatePreferences",
    { data: { theme: `THEME_${theme.toUpperCase()}` } },
  );
  await expect(response).toBeOK();
}

/** "light dark" follows the system. */
export async function expectTheme(page: Page, theme: "light" | "dark" | "light dark") {
  await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
}

export async function expectAccessible(page: Page) {
  // Whatever is still fading in would be measured halfway. Base UI sets this
  // attribute until the fade begins.
  await expect(page.locator("[data-starting-style]")).toHaveCount(0);
  await page.evaluate(() =>
    Promise.allSettled(document.getAnimations().map(({ finished }) => finished)),
  );
  const { violations } = await new AxeBuilder({ page })
    // Menus open outside the landmarks, as is usual for them.
    .disableRules("region")
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id} at ${target.join(" ")}: ${failureSummary}`),
  );
  expect(problems, `accessibility problems on ${page.url()}`).toEqual([]);
}
