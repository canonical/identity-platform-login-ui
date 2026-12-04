import { APIRequestContext, expect, Page } from "@playwright/test";
import { USER_EMAIL, USER_PASSWORD } from "./login";

const KRATOS_PUBLIC_URL = "http://localhost:4433";

export const clickButton = async (page: Page, name: string) => {
  await page
    .getByRole("button", {
      name,
      exact: true,
    })
    .click();
};

export const verifyBackupCode = async (
  page: Page,
  backupCode: string,
  { submitWithEnter = false } = {},
) => {
  await expect(
    page.getByRole("heading", { name: "Verify your identity" }),
  ).toBeVisible();
  const input = page.getByLabel("Backup recovery code");
  await input.fill(backupCode);
  if (submitWithEnter) {
    await input.press("Enter");
    return;
  }
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
};

// useBackupCodeWithApi signs in through the Kratos API with the password and
// a backup code. It uses up the code without a browser, which is faster when a
// test needs only a few codes to be left.
export const useBackupCodeWithApi = async (
  request: APIRequestContext,
  backupCode: string,
) => {
  const passwordFlow = await request.get(
    `${KRATOS_PUBLIC_URL}/self-service/login/api`,
  );
  expect(passwordFlow.ok()).toBeTruthy();
  const passwordLogin = await request.post(
    `${KRATOS_PUBLIC_URL}/self-service/login?flow=${(await passwordFlow.json()).id}`,
    {
      data: {
        method: "password",
        identifier: USER_EMAIL,
        password: USER_PASSWORD,
      },
    },
  );
  expect(passwordLogin.ok()).toBeTruthy();
  const headers = {
    "X-Session-Token": (await passwordLogin.json()).session_token,
  };

  const codeFlow = await request.get(
    `${KRATOS_PUBLIC_URL}/self-service/login/api?aal=aal2`,
    { headers },
  );
  expect(codeFlow.ok()).toBeTruthy();
  const codeLogin = await request.post(
    `${KRATOS_PUBLIC_URL}/self-service/login?flow=${(await codeFlow.json()).id}`,
    {
      headers,
      data: { method: "lookup_secret", lookup_secret: backupCode },
    },
  );
  expect(codeLogin.ok()).toBeTruthy();
};
