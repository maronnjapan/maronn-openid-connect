import { expect, test } from '@playwright/test';
import { caseSelect, flowChart, flowNode, openFlow, playbackPosition, player, previewReplayLine, replayLine, responseLine, runButton, sceneShown } from './test-helpers';

/**
 * The flow says what the statements of the request followed came to: the
 * live OP notes the value each statement gave its name, handed back or
 * threw while it answers (packages/live-op values.ts), a box of the chart
 * says the value of its statement under its words, and the scene says it
 * under the statement, a value with members opening level by level.
 * Without a request followed there is no value, and a box says its words
 * alone.
 */
test.describe('the values of the request followed', () => {
  test('should say what the statements of a code exchange came to, on the boxes and in the scene', async ({ page }) => {
    await openFlow(page, 'token');

    await test.step('no request followed: a box says its words alone', async () => {
      await expect(flowNode(page, 'grant_type を検証する')).toBeVisible();
      await expect(flowNode(page, 'grant_type を検証する')).not.toHaveAccessibleName(/結果/);
      await expect(sceneShown(page)).not.toContainText('結果');
    });

    await caseSelect(page).selectOption({ label: '認可コードをトークンに交換する → 200' });
    await expect(previewReplayLine(page)).toBeVisible();

    await test.step('the box of a step: the name its statement declares and the value it was given', async () => {
      await expect(flowNode(page, 'grant_type を検証する')).toHaveAccessibleName(/。結果 grantType = "authorization_code"。/);
      await expect(flowNode(page, 'クライアントを認証する')).toHaveAccessibleName(/。結果 \{tokenClient: \{clientId: "client-1"/);
    });

    await test.step('the scene of a step: the value under its statement, its members a list that opens level by level', async () => {
      await flowNode(page, 'クライアントを認証する').click();
      const value = sceneShown(page).getByRole('group').filter({ hasText: /^結果/ });
      await expect(value).toContainText('authenticatedClientId: "client-1"');
      await value.getByText('結果', { exact: true }).click();
      await expect(value.getByRole('listitem').filter({ hasText: /^authenticatedClientId/ })).toContainText('"client-1"');
      const client = value.getByRole('group').filter({ hasText: /^tokenClient/ });
      await client.getByText('tokenClient', { exact: true }).click();
      await expect(client.getByRole('listitem').filter({ hasText: /^clientId/ })).toContainText('"client-1"');
    });

    await test.step('the end: what the endpoint handed back, in the scene and at the terminal the request ends at', async () => {
      await playbackPosition(page).press('End');
      await expect(sceneShown(page)).toContainText('返した値 {status: 200');
      await expect(flowChart(page).getByRole('button', { name: /^応答して終わる。.*。結果 \{status: 200/ })).toBeVisible();
    });
  });

  test('should say what a refused request was answered, and what the check that refused it threw', async ({ page }) => {
    await openFlow(page, 'token');
    await caseSelect(page).selectOption({ label: '認可コードをトークンに交換する → 200' });
    await expect(previewReplayLine(page)).toBeVisible();
    await runButton(page).click();
    await expect(responseLine(page)).toContainText('200 OK');
    await runButton(page).click();
    await expect(responseLine(page)).toContainText('400 Bad Request');
    await expect(replayLine(page)).toContainText('失敗: TokenError(invalid_grant)（validateAuthorizationCodeNotUsed から）');

    await test.step('the catch of the endpoint: the response it handed back', async () => {
      await expect(async () => {
        await playbackPosition(page).press('End');
        await expect(sceneShown(page)).toContainText('返した値 {status: 400', { timeout: 1000 });
      }).toPass();
      await expect(flowNode(page, '応答して終わる。OAuth のエラーレスポンスで応答する')).toHaveAccessibleName(/。結果 \{status: 400/);
    });

    await test.step('the throw the request ended by, in the function that threw it: the error and its message', async () => {
      // The replay of a refused request goes down to the throw: it is the scene before the catch, the last one.
      await player(page).getByRole('button', { name: '前へ' }).click();
      await expect(sceneShown(page)).toContainText('↳ validateAuthorizationCodeNotUsed()');
      await expect(sceneShown(page)).toContainText('投げたエラー TokenError: ');
    });
  });
});
