import { expect, test } from '@playwright/test';

test('guía interactivamente los ejemplos avanzados sin salir del recorrido', async ({ page }) => {
  await page.goto('/#/tutorial');
  await page.getByRole('button', { name: 'Explorar ejemplos avanzados' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'La agenda cambia con lo que ocurre' })).toBeVisible();
  await expect(dialog).toContainText('Antes del check-in');
  await dialog.getByRole('button', { name: 'Simular check-in' }).click();
  await expect(dialog.getByTestId('advanced-dashboard-occupancy')).toContainText('Ocupada');

  await dialog.getByRole('button', { name: 'Siguiente →' }).click();
  const availability = dialog.getByTestId('advanced-availability-result');
  await expect(availability).toContainText('4 h disponibles');
  await dialog.getByLabel('Llegada siguiente').fill('');
  await expect(availability).toContainText('No se puede comprobar la disponibilidad');
  await dialog.getByLabel('Llegada siguiente').fill('09:00');
  await expect(availability).toContainText('se pisan por 1 h');
  await expect(availability).toHaveClass(/border-red-300/);
  await dialog.getByLabel('Llegada siguiente').fill('12:00');
  await expect(availability).toHaveClass(/border-amber-300/);

  await dialog.getByRole('button', { name: 'Siguiente →' }).click();
  const deposit = dialog.getByTestId('advanced-deposit-result');
  await expect(deposit).toContainText('Pendiente');
  await expect(deposit).toContainText('$32.000');
  await dialog.getByRole('button', { name: 'Cubrir el mínimo' }).click();
  await expect(deposit).toContainText('Confirmada');
  await expect(deposit).toContainText('Se alcanzó el mínimo');

  await dialog.getByRole('button', { name: 'Siguiente →' }).click();
  await dialog.getByRole('button', { name: 'Simular check-in de dos personas' }).click();
  await expect(dialog).toContainText('Lucía Fernández · Pablo Suárez');
  await expect(dialog).toContainText('Carla Méndez');

  await dialog.getByRole('button', { name: 'Siguiente →' }).click();
  const arrival = dialog.getByTestId('advanced-arrival-result');
  await dialog.getByRole('button', { name: 'Un día antes' }).click();
  await expect(arrival).toContainText('$320.000');
  await expect(arrival).toContainText('requiere una justificación');
  await dialog.getByRole('button', { name: 'Un día después' }).click();
  await expect(arrival).toContainText('$240.000');
  await expect(arrival).toContainText('se conserva el total pactado');

  await dialog.getByRole('button', { name: 'Siguiente →' }).click();
  await dialog.getByLabel('Condición del ejemplo').selectOption('CLEANING_REQUIRED');
  await dialog.getByLabel('Clasificación del ejemplo').selectOption({ label: '4 estrellas' });
  await dialog.getByRole('button', { name: 'Simular check-out' }).click();
  await expect(dialog.getByTestId('advanced-stay-status')).toContainText('Completada');
  await expect(dialog.getByTestId('advanced-checkout-result')).toContainText('Limpieza requerida');
  await expect(dialog.getByTestId('advanced-checkout-result')).toContainText('(4.0/5)');
  await dialog.getByRole('button', { name: 'Finalizar recorrido' }).click();
  await expect(dialog).toHaveCount(0);
});

test('recorre la máquina del tiempo del dashboard con varias reservas y estadías', async ({ page }) => {
  await page.goto('/#/tutorial');
  await page.getByRole('button', { name: 'Explorar ejemplos avanzados' }).click();
  await page.getByTestId('start-dashboard-time-travel-demo').click();

  const guide = page.getByTestId('dashboard-time-travel-guide');
  await expect(guide).toBeVisible();
  await expect(guide.getByTestId('dashboard-time-travel-reservations')).toContainText('Reservas: 4');
  await expect(guide.getByTestId('dashboard-time-travel-stays')).toContainText('Estadías: 0');

  const cabana = page.getByTestId('tutorial-dashboard-department').filter({ hasText: 'Cabaña Norte' });
  await expect(cabana).toHaveAttribute('data-state', 'FREE');
  await guide.getByRole('button', { name: 'Primer ingreso' }).click();
  await expect(guide.getByTestId('dashboard-time-travel-stays')).toContainText('Estadías: 1 · En curso: 1');
  await expect(cabana).toHaveAttribute('data-state', 'OCCUPIED');

  await guide.getByRole('button', { name: 'Segundo ingreso' }).click();
  await expect(guide.getByTestId('dashboard-time-travel-stays')).toContainText('Estadías: 2 · En curso: 2');
  await guide.getByRole('button', { name: 'Primera salida' }).click();
  await expect(guide.getByTestId('dashboard-time-travel-stays')).toContainText('Finalizadas: 1');
  await expect(cabana).toHaveAttribute('data-state', 'FREE');

  await guide.getByRole('button', { name: 'Última salida' }).click();
  await expect(guide.getByTestId('dashboard-time-travel-stays')).toContainText('Estadías: 3 · En curso: 0 · Finalizadas: 3');
  await guide.getByRole('button', { name: 'Reserva pendiente' }).click();
  await expect(guide.getByTestId('dashboard-time-travel-reservations')).toContainText('Pendientes: 1');
  await expect(cabana).toHaveAttribute('data-state', 'OCCUPIED');
  await expect(guide).toContainText('aunque todavía no haya un check-in');
});

test('mantiene los ejemplos avanzados dentro del viewport móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/tutorial');
  await page.getByRole('button', { name: 'Explorar ejemplos avanzados' }).click();

  const dialog = page.getByRole('dialog');
  for (let step = 0; step < 6; step++) {
    const dimensions = await dialog.evaluate(element => ({
      left: element.getBoundingClientRect().left,
      right: element.getBoundingClientRect().right,
      width: element.clientWidth,
      contentWidth: element.scrollWidth
    }));
    expect(dimensions.left).toBeGreaterThanOrEqual(0);
    expect(dimensions.right).toBeLessThanOrEqual(390);
    expect(dimensions.contentWidth).toBeLessThanOrEqual(dimensions.width);
    if (step < 5) await dialog.getByRole('button', { name: 'Siguiente →' }).click();
  }
});