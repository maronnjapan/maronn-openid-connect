import { expect, test, type Locator } from '@playwright/test';
import { caseSelect, chartArea, flowChart, flowNode, HERE, INSIDE, insideChart, openFlow, player, previewReplayLine, requestPanelToggle, sceneShown, shownFrames } from './test-helpers';

/** The box of an element on the page, which must be drawn. */
async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('The element is not drawn');
  return box;
}

/**
 * The chart of the endpoint stays where it is while the playback goes into
 * a call: the chart of the function stands beside it, its start level with
 * the node of the call, which says the playback is inside it. The reader
 * sees both in the view, and the chart of the function goes away when the
 * playback comes back to the endpoint.
 */
test.describe('the inside of a call beside the chart that calls it', () => {
  test('should keep the chart of the endpoint and draw the function the playback goes into beside it, until the playback comes back', async ({ page }) => {
    await openFlow(page, 'token');
    await caseSelect(page).selectOption({ label: 'サービス自身のアクセストークンを取得する → 200' });
    await expect(previewReplayLine(page)).toBeVisible();
    // The laptop's stage: the request panel hidden, the scene beside the chart.
    await requestPanelToggle(page).click();
    const inside = insideChart(page, 'tokenRequestOf()');
    const insideStart = inside.getByRole('button', { name: /^tokenRequestOf\(request\)。/ });
    await expect(flowNode(page, 'POST /token')).toHaveCount(1);
    await expect(flowChart(page).getByRole('group')).toHaveCount(0);

    await test.step('中に入る in the scene: the function\'s chart beside the endpoint\'s, the playback in it', async () => {
      await sceneShown(page).getByRole('button', { name: '中に入る ▸' }).first().click();
      await expect(shownFrames(page)).toContainText('tokenRequestOf()');
      await expect(inside).toBeVisible();
      // The endpoint's chart is still drawn: its start, and the node of the call, which says the playback is inside it.
      await expect(flowNode(page, 'POST /token')).toHaveCount(1);
      await expect(flowChart(page).getByRole('button', { name: INSIDE })).toHaveCount(1);
      await expect(inside.getByRole('button', { name: INSIDE })).toHaveCount(0);
      await expect(inside.getByRole('button', { name: HERE })).toHaveCount(1);
      await expect(flowChart(page).getByRole('button', { name: HERE })).toHaveCount(1);
    });

    await test.step('the function\'s start stands to the right of the node of the call, level with it, both in the view', async () => {
      await expect(async () => {
        const call = await boxOf(flowChart(page).getByRole('button', { name: INSIDE }));
        const start = await boxOf(insideStart);
        const view = await boxOf(chartArea(page));
        expect(start.x).toBeGreaterThan(call.x + call.width);
        expect(Math.abs(start.y + start.height / 2 - (call.y + call.height / 2))).toBeLessThan(2);
        for (const shown of [call, start]) {
          expect(shown.x).toBeGreaterThanOrEqual(view.x);
          expect(shown.x + shown.width).toBeLessThanOrEqual(view.x + view.width);
          expect(shown.y).toBeGreaterThanOrEqual(view.y);
          expect(shown.y + shown.height).toBeLessThanOrEqual(view.y + view.height);
        }
      }).toPass();
    });

    await test.step('the playback comes back to the endpoint: the function\'s chart goes away', async () => {
      await player(page).getByRole('button', { name: '次へ' }).click();
      await expect(sceneShown(page)).not.toContainText('↳');
      await expect(inside).toHaveCount(0);
      await expect(flowChart(page).getByRole('button', { name: INSIDE })).toHaveCount(0);
      await expect(flowNode(page, 'POST /token')).toHaveCount(1);
    });

    await test.step('back at the scene of the call, which the playback goes into next: the function\'s chart is there already, the playback not yet in it', async () => {
      // The scene of the function, then the scene of its call in the endpoint.
      await player(page).getByRole('button', { name: '前へ' }).click();
      await expect(sceneShown(page)).toContainText('↳ tokenRequestOf()');
      await player(page).getByRole('button', { name: '前へ' }).click();
      await expect(sceneShown(page)).not.toContainText('↳');
      await expect(inside).toBeVisible();
      await expect(flowChart(page).getByRole('button', { name: INSIDE })).toHaveCount(0);
      await expect(inside.getByRole('button', { name: HERE })).toHaveCount(0);
    });
  });
});
