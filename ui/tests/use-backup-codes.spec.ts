import {
  APIRequestContext,
  Browser,
  test,
  expect,
  Page,
} from "@playwright/test";
import { setupTotp } from "./helpers/totp";
import { finishAuthFlow, startNewAuthFlow } from "./helpers/oidc_client";
import { resetIdentities } from "./helpers/kratosIdentities";
import { userPassLogin } from "./helpers/login";
import {
  clickButton,
  useBackupCodeWithApi,
  verifyBackupCode,
} from "./helpers/backupCode";

const setupBackupCodes = async (page: Page) => {
  resetIdentities();
  await startNewAuthFlow(page);
  await userPassLogin(page);
  await setupTotp(page);
  await finishAuthFlow(page);

  await page.goto("http://localhost/ui/setup_backup_codes");
  await clickButton(page, "Create backup codes");

  await expect(page.locator(".p-list__item").first()).toBeVisible();
  const backupCodes = (await page.locator(".p-list__item").allTextContents())
    .map((code) => code.trim())
    .filter(Boolean);
  if (backupCodes.length === 0) {
    throw new Error("Backup codes not found");
  }

  await page.getByText("I saved the backup codes").click();
  await clickButton(page, "Create backup codes");

  await expect(page.getByText("Account setup complete")).toBeVisible();
  return backupCodes;
};

// signInWithLastBackupCodes uses backup codes until only four are left, then
// signs in to the OIDC client with one of them. The Login UI then asks to
// regenerate the codes, as only three are left. The fetch of the login flow on
// that page is held until release is called, so a test can click a button
// before the flow loads.
const signInWithLastBackupCodes = async (
  browser: Browser,
  page: Page,
  request: APIRequestContext,
) => {
  const backupCodes = await setupBackupCodes(page);
  for (const code of backupCodes.slice(0, -4)) {
    await useBackupCodeWithApi(request, code);
  }

  const newContext = await browser.newContext();
  const newPage = await newContext.newPage();

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await newPage.route("**/self-service/login/flows?*", async (route) => {
    if (route.request().frame().url().includes("/backup_codes_regenerate")) {
      await held;
    }
    await route.continue();
  });

  await startNewAuthFlow(newPage);
  await userPassLogin(newPage);
  await clickButton(newPage, "Use backup code instead");
  await verifyBackupCode(newPage, backupCodes[backupCodes.length - 4]);

  await expect(
    newPage.getByText("Backup code sign in successful"),
  ).toBeVisible();
  return { newPage, release };
};

test("backup recovery code setup and usage", async ({ browser, page }) => {
  const [backupCode] = await setupBackupCodes(page);

  // Start login in a new context as user is already authenticated within the current context
  const newContext = await browser.newContext();
  const newPage = await newContext.newPage();

  await startNewAuthFlow(newPage);
  await userPassLogin(newPage);

  // Kratos attaches this message to the flow, not to a node
  await expect(
    newPage.getByText("Please complete the second authentication challenge.", {
      exact: true,
    }),
  ).toBeVisible();

  await clickButton(newPage, "Use backup code instead");
  await verifyBackupCode(newPage, backupCode);

  await finishAuthFlow(newPage);
});

test("backup recovery code submitted with Enter", async ({ browser, page }) => {
  const [backupCode] = await setupBackupCodes(page);

  const newContext = await browser.newContext();
  const newPage = await newContext.newPage();

  await startNewAuthFlow(newPage);
  await userPassLogin(newPage);

  await clickButton(newPage, "Use backup code instead");
  await verifyBackupCode(newPage, backupCode, { submitWithEnter: true });

  await finishAuthFlow(newPage);
});

const expectButtonsDisabled = async (page: Page) => {
  for (const name of [
    "Generate new codes",
    "I don't need new codes, sign in",
  ]) {
    await expect(
      page.getByRole("button", { name, exact: true }),
    ).toBeDisabled();
  }
};

test("sign in without new backup codes waits for the login flow", async ({
  browser,
  page,
  request,
}) => {
  const { newPage, release } = await signInWithLastBackupCodes(
    browser,
    page,
    request,
  );

  await expectButtonsDisabled(newPage);
  release();
  await clickButton(newPage, "I don't need new codes, sign in");

  await finishAuthFlow(newPage);
});

test("generate new backup codes waits for the login flow", async ({
  browser,
  page,
  request,
}) => {
  const { newPage, release } = await signInWithLastBackupCodes(
    browser,
    page,
    request,
  );

  const settingsFlow = newPage.waitForRequest(
    "**/self-service/settings/browser?*",
  );
  await expectButtonsDisabled(newPage);
  release();
  await clickButton(newPage, "Generate new codes");

  const returnTo = new URL((await settingsFlow).url()).searchParams.get(
    "return_to",
  );
  expect(returnTo).toContain("/ui/login?login_challenge=");
});
