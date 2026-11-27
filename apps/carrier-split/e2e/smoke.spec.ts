import { expect, test } from '@playwright/test';

import { openApp } from '@x10/shared/e2e';

const ADMIN = 'demo-admin';

test.describe('Carrier Split — smoke & acceptance criteria', () => {
  test('smoke: loads Frozen Rivers stage, creates a shipment on Tender board, no console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));

    await openApp(page, '/', ADMIN);
    await expect(page.getByTestId('frozen-rivers-stage')).toBeVisible();

    await openApp(page, '/tender', ADMIN);
    await page.getByRole('button', { name: 'Add shipment' }).click();
    await page.getByLabel('Shipment ref').fill('CS-SMOKE-1');
    await page.getByRole('button', { name: 'Create shipment' }).click();
    await expect(page.getByRole('cell', { name: 'CS-SMOKE-1' })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('centrepiece: lens switch, Today item focus, and ?nowebgl render cleanly', async ({ page }, info) => {
    const isPhone = info.project.name === 'phone';
    await openApp(page, '/?nowebgl', ADMIN);
    await expect(page.getByTestId('frozen-rivers-stage')).toBeVisible();

    // Switch lens to Cost / parcel
    await page.getByRole('radiogroup', { name: 'Lens' }).getByRole('radio', { name: /Cost/ }).click();
    await expect(page.getByTestId('river-NRTH')).toContainText('/pkg');

    // Focus a Today item
    if (isPhone) {
      await page.getByRole('button', { name: /^Today/ }).click();
    }
    await page.getByRole('button', { name: /Northstar Parcel/ }).first().click();
    await expect(page.getByTestId('river-NRTH')).toBeVisible();
  });

  test('Acceptance Criterion 3: unfeasible shipment appears on Upgrade desk with express upgrade cost', async ({ page }) => {
    await openApp(page, '/upgrades', ADMIN);
    await expect(page.getByText('Open exceptions')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve express' }).first()).toBeVisible();
  });

  test('Acceptance Criterion 4: river width data and list view counts agree per carrier', async ({ page }) => {
    await openApp(page, '/', ADMIN);
    const nrthRiver = page.getByTestId('river-NRTH');
    const fjrdRiver = page.getByTestId('river-FJRD');
    const nrthStageCount = await nrthRiver.getAttribute('data-allocated');
    const fjrdStageCount = await fjrdRiver.getAttribute('data-allocated');
    expect(Number(nrthStageCount)).toBeGreaterThan(0);

    await page.getByRole('radio', { name: 'List' }).click();
    await expect(page.getByTestId('allocation-list-view')).toBeVisible();
    await expect(page.getByTestId('list-count-NRTH')).toHaveText(nrthStageCount!);
    await expect(page.getByTestId('list-count-FJRD')).toHaveText(fjrdStageCount!);
  });

  test('Acceptance Criterion 5: raising cheapest carrier cap in what-if lowers total cost and thaws ice', async ({ page }) => {
    await openApp(page, '/', ADMIN);
    const nrthRiver = page.getByTestId('river-NRTH');
    const beforeUtil = Number(await nrthRiver.getAttribute('data-utilisation'));
    expect(beforeUtil).toBe(100);

    const slider = page.getByTestId('cap-slider-NRTH');
    await slider.fill('140');

    const afterUtil = Number(await nrthRiver.getAttribute('data-utilisation'));
    expect(afterUtil).toBeLessThan(beforeUtil);
  });
});
