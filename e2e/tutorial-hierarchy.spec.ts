import { expect, test } from '@playwright/test';

test('explica los estados de una estadía y su relación con una reserva en la jerarquía', async ({ page }) => {
  await page.goto('/#/tutorial');
  await page.locator('nav a[title="Jerarquía"]').evaluate(element => (element as HTMLElement).click());

  const stayStates = page.getByTestId('tutorial-stay-states');
  await expect(stayStates).toBeVisible();
  await expect(stayStates).toContainText('PENDING');
  await expect(stayStates).toContainText('Por llegar / Programada');
  await expect(stayStates).toContainText('IN_PROGRESS');
  await expect(stayStates).toContainText('En curso');
  await expect(stayStates).toContainText('COMPLETED');
  await expect(stayStates).toContainText('Completada / Finalizada');

  const relationship = page.getByTestId('tutorial-reservation-stay-relationship');
  await expect(relationship).toContainText('registra quiénes llegaron');
  await expect(relationship).toContainText('check-in express');
  await expect(relationship).toContainText('estadía retroactiva puede existir sin reserva');
});