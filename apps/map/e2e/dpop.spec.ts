import { expect, test } from '@playwright/test';
import { caseSelect, formValue, mismatchWarning, openFlow, replayLine, requestPanel, responseLine, runButton } from './test-helpers';

/**
 * The flows of DPoP (RFC 9449) on the live OP: a case prepares its request
 * with the DPoP proof its client signed (with a key of its own, at the OP's
 * clock), the request form keeps the proof as a header, and the replay
 * follows what the OP ran with it: a code exchanged for tokens bound to the
 * key, and UserInfo refusing the bound token presented without a proof (a
 * throw in the body of the try that answers it).
 */
test.describe('the DPoP flows', () => {
  test('should exchange the prepared code with the DPoP proof the case signed, and replay the exchange to the token response', async ({ page }) => {
    await openFlow(page, 'token');
    await caseSelect(page).selectOption({ label: 'DPoP proof を添えて認可コードを交換する → 200' });
    await expect(formValue(page, 'dpop')).toHaveValue(/^eyJ/);

    await runButton(page).click();
    await expect(responseLine(page)).toContainText('200 OK');
    await expect(requestPanel(page).getByText('✓ ステータスと OAuth のエラーは期待どおり')).toBeVisible();
    await expect(replayLine(page)).toContainText('終わり方: return respondToken(tokenResponse)');
    await expect(mismatchWarning(page)).toHaveCount(0);
  });

  test('should present the token bound to the key at UserInfo without a proof, and replay it to the failure of the DPoP reading', async ({ page }) => {
    await openFlow(page, 'userinfo');
    await caseSelect(page).selectOption({ label: 'DPoP スキームで proof を付けずに提示する → 401 invalid_dpop_proof' });
    await expect(formValue(page, 'authorization')).toHaveValue(/^DPoP /);

    await runButton(page).click();
    await expect(responseLine(page)).toContainText('401');
    await expect(responseLine(page)).toContainText('invalid_dpop_proof');
    await expect(requestPanel(page).getByText('✓ ステータスと OAuth のエラーは期待どおり')).toBeVisible();
    await expect(replayLine(page)).toContainText('失敗: userInfoEndpointErrorOf(…)（readDpopUserInfoRequest から）');
    await expect(mismatchWarning(page)).toHaveCount(0);
  });
});
