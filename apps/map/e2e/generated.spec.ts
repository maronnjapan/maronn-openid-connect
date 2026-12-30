import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The code the CLI generates, set beside the code it is made from: from the
 * generated `const mutualTls = undefined;` the reader goes to the line of the
 * apps it replaces and to the function of the CLI that replaced it, in Hono
 * and in Next.js alike; and the page of a function leads there.
 */

/** A side of the comparison: 生成元, 書き換えた CLI の関数 or 生成後. */
function pane(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true });
}

/** The line of a side that has some text. */
function lineWith(side: Locator, text: string): Locator {
  return side.locator('.source-line').filter({ hasText: text });
}

for (const { framework, name, file } of [
  { framework: 'hono', name: 'Hono', file: 'apps/hono/src/oidc-provider/endpoints/token/pipeline.ts' },
  { framework: 'nextjs', name: 'Next.js', file: 'apps/nextjs/src/app/_oidc-provider/endpoints/token/pipeline.ts' },
]) {
  test(`should lead from the undefined mutualTls ${name} is generated with to the line it replaces and to transformPipeline`, async ({ page }) => {
    await page.goto(`/#${framework}--generated--token`);
    const [source, cli, generated] = [pane(page, '生成元'), pane(page, '書き換えた CLI の関数'), pane(page, '生成後')];
    await expect(source).toContainText(file);
    const line = lineWith(generated, 'const mutualTls = undefined;');
    await expect(line).toBeVisible();
    const change = generated.getByRole('group', { name: new RegExp(`（生成後 ${await line.getAttribute('data-line')} 行）$`) });

    await test.step('the line of the apps it replaces', async () => {
      const replaced = lineWith(source, 'const mutualTls = await authenticateMtlsTokenClient(');
      await change.getByRole('button', { name: `生成元 ${await replaced.getAttribute('data-line')} 行` }).click();
      await expect(source.locator('.source-line-focus')).toContainText('const mutualTls = await authenticateMtlsTokenClient(');
      await expect(replaced).toBeInViewport();
      await expect(source.getByLabel('生成元の token() のコード')).toBeFocused();
    });

    await test.step('the function of the CLI that replaced it', async () => {
      await change.getByRole('button', { name: 'transformPipeline()' }).click();
      await expect(cli.getByLabel('CLI の transformPipeline() のコード')).toBeFocused();
      await expect(cli).toContainText('packages/cli/src/generate.ts');
      await expect(lineWith(cli, 'export function transformPipeline(')).toBeInViewport();
    });

    await test.step('and back from the line of the apps', async () => {
      await source.getByRole('button', { name: `生成後 ${await line.getAttribute('data-line')} 行` }).click();
      await expect(generated.locator('.source-line-focus')).toContainText('const mutualTls = undefined;');
    });
  });
}

test('should list the functions the CLI changed or wrote, and keep the function shown when the framework changes', async ({ page }) => {
  await page.goto('/#hono--token');
  await page.getByRole('button', { name: /^生成後のコード/ }).click();
  await expect(page).toHaveURL(/#hono--generated$/);
  await page.getByRole('button', { name: /^revoke\(\)/ }).click();
  await expect(page).toHaveURL(/#hono--generated--revoke$/);
  await expect(lineWith(pane(page, '生成後'), 'const mutualTls = undefined;')).toBeVisible();
  await page.getByRole('button', { name: 'Next.js', exact: true }).click();
  await expect(page).toHaveURL(/#nextjs--generated--revoke$/);
  await expect(pane(page, '生成元')).toContainText('apps/nextjs/src/app/_oidc-provider/features/revocation/endpoints/revocation/pipeline.ts');
  await page.getByRole('button', { name: '← 一覧' }).click();
  await page.getByRole('button', { name: /^runSteps\(\)/ }).click();
  await expect(pane(page, '組み立てる CLI の関数')).toContainText('packages/cli/src/steps/steps.ts');
  await expect(pane(page, '生成元')).toHaveCount(0);
});

test('should lead from the page of a function to its generated code and to the code of the function of the CLI', async ({ page }) => {
  await page.goto('/#nextjs--fn--token--nextjs--app%2F_oidc-provider%2Fendpoints%2Ftoken%2Fpipeline.ts');
  await page.getByRole('button', { name: '図・詳細' }).click();
  await page.getByRole('tab', { name: '生成後のコード' }).click();
  const tab = page.getByRole('tabpanel');
  await expect(tab).toContainText('_oidc-provider/endpoints/token/pipeline.ts');

  await test.step('the code of the function of the CLI', async () => {
    await tab.getByRole('button', { name: 'transformPipeline()' }).click();
    const drawer = page.getByRole('dialog', { name: 'コード' });
    await expect(drawer).toContainText('packages/cli/src/generate.ts');
    await expect(drawer.locator('.source-line').filter({ hasText: 'export function transformPipeline(' })).toBeVisible();
    await drawer.getByRole('button', { name: 'コードを閉じる' }).click();
  });

  await test.step('the generated code beside its source', async () => {
    await page.getByRole('button', { name: '生成後のコードと比べる' }).click();
    await expect(page).toHaveURL(/#nextjs--generated--token$/);
    await expect(lineWith(pane(page, '生成後'), 'const mutualTls = undefined;')).toBeVisible();
  });
});
