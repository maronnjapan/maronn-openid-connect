import { expect, test } from '@playwright/test';
import { AHEAD, caseSelect, fitList, fitToggle, flowNode, formValue, mismatchWarning, openFlow, passedSteps, playbackPosition, player, previewReplayLine, requestForm, responseLine, wayPlayed } from './test-helpers';

/**
 * The flow fits itself to the request it follows (useRun.ts RequestRun.fit):
 * a step of a feature whose function came back with nothing for the request
 * is left out of the chart and of the playback, the player lists the steps
 * left out, and the reader may ask for every step again (the choice is kept
 * for the next flow). A feature that is off is shown when a step of it
 * refused the request. Without a request followed the flow is whole.
 */
test.describe('the flow fitted to the request it follows', () => {
  test('should leave out the steps of features the prepared code exchange passes through, list them, and show every step again when asked', async ({ page }) => {
    await openFlow(page, 'token');

    await test.step('no request followed: every step of the features that are on, and nothing to fit', async () => {
      await expect(wayPlayed(page)).toContainText('決まっていない分岐は、仮の側へ進みます');
      await expect(flowNode(page, 'client_credentials グラントに応答する')).toBeVisible();
      await expect(fitList(page)).toHaveCount(0);
    });

    await test.step('the prepared code exchange: the dispatch of client_credentials and the steps of refresh_token it passes through are gone, the steps that work stay', async () => {
      await caseSelect(page).selectOption({ label: '認可コードをトークンに交換する → 200' });
      await expect(previewReplayLine(page)).toContainText('終わり方: return respondToken(tokenResponse)');
      await expect(passedSteps(page)).toContainText('外したステップ（3）');
      await expect(flowNode(page, 'client_credentials グラントに応答する')).toHaveCount(0);
      await expect(flowNode(page, 'refresh_token グラントを検証する')).toHaveCount(0);
      await expect(flowNode(page, 'authorization_code グラントを検証する')).toHaveAccessibleName(AHEAD);
      await expect(flowNode(page, 'リフレッシュトークンを発行して保存する')).toHaveAccessibleName(AHEAD);
      await expect(mismatchWarning(page)).toHaveCount(0);
    });

    await test.step('the steps left out are listed by their names', async () => {
      const list = passedSteps(page);
      await expect(list).toContainText('外したステップ（3）');
      await list.getByText('外したステップ（3）').click();
      await expect(list.getByRole('listitem')).toHaveText([/^client_credentials グラントに応答する/, /^refresh_token グラントを検証する/, /^古いリフレッシュトークンを失効させる/]);
      // The choice to see every step is in the list, checked while the steps are left out.
      await expect(fitToggle(page)).toBeChecked();
    });

    await test.step('every step asked for: the steps passed through are back on the way, and the choice outlives a reload', async () => {
      await fitToggle(page).uncheck();
      await expect(flowNode(page, 'client_credentials グラントに応答する')).toHaveAccessibleName(AHEAD);
      await expect(flowNode(page, 'refresh_token グラントを検証する')).toHaveAccessibleName(AHEAD);
      await expect(passedSteps(page)).toHaveCount(0);
      await expect(fitList(page)).toContainText('すべてのステップを表示中');
      await expect(mismatchWarning(page)).toHaveCount(0);
      await page.reload();
      await expect(previewReplayLine(page)).toContainText('終わり方: return respondToken(tokenResponse)');
      await fitList(page).getByText('すべてのステップを表示中').click();
      await expect(fitToggle(page)).not.toBeChecked();
      await expect(flowNode(page, 'client_credentials グラントに応答する')).toHaveAccessibleName(AHEAD);
    });

    await test.step('fitted again: the steps are left out again', async () => {
      await fitToggle(page).check();
      await expect(flowNode(page, 'client_credentials グラントに応答する')).toHaveCount(0);
      await expect(passedSteps(page)).toContainText('外したステップ（3）');
    });
  });

  test('should show the step of a feature that is off when it refuses the request, and say which feature', async ({ page }) => {
    await openFlow(page, 'token');
    await caseSelect(page).selectOption({ label: '認可コードをトークンに交換する → 200' });
    await expect(previewReplayLine(page)).toContainText('終わり方: return respondToken(tokenResponse)');
    // DPoP is off as the page opens: its steps are not in the flow of the code exchange.
    await expect(flowNode(page, 'DPoP proof を検証し、トークンを束縛する鍵を決める')).toHaveCount(0);

    const headers = requestForm(page).getByRole('group', { name: 'ヘッダー' });
    await headers.getByRole('button', { name: '+ 行を足す' }).click();
    await headers.getByRole('textbox', { name: 'ヘッダーの3 行目の名前' }).fill('DPoP');
    await formValue(page, 'DPoP').fill('not-a-proof');

    await expect(responseLine(page)).toContainText('400 Bad Request');
    await expect(responseLine(page)).toContainText('invalid_dpop_proof');
    await expect(player(page)).toContainText('オフにしている機能（dpop）は、このリクエストに応答したか、リクエストを拒んだので表示しています。');
    await expect(async () => {
      // Home goes back to the first scene, in the endpoint's own frame, where the step that refused the request shows.
      await playbackPosition(page).press('Home');
      await expect(flowNode(page, 'DPoP proof を検証し、トークンを束縛する鍵を決める')).toHaveAccessibleName(AHEAD, { timeout: 1000 });
    }).toPass();
    await expect(mismatchWarning(page)).toHaveCount(0);
  });
});
