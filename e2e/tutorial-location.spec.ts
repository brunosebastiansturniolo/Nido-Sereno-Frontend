import { expect, test } from '@playwright/test';

test('el tutorial replica el selector de ubicación real sin guardar el complejo en la aplicación', async ({ page }) => {
  const externalRequests: string[] = [];
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
  await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
  await page.route('https://nominatim.openstreetmap.org/reverse**', async route => {
    externalRequests.push(route.request().url());
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        address: {
          road: 'Calle San Martín',
          house_number: '123',
          city: 'Bariloche'
        }
      })
    });
  });

  await page.goto('/#/tutorial');
  await page.locator('nav a[title="Complejos"]').evaluate(element => (element as HTMLElement).click());

  const nameInput = page.getByLabel('Nombre', { exact: true });
  const locationInput = page.getByLabel('Ubicación', { exact: true });
  await expect(page.getByLabel('Descripción', { exact: true })).toBeVisible();
  await expect(page.getByTestId('tutorial-open-location-map')).toBeVisible();
  await nameInput.fill('Complejo de prueba');
  await locationInput.fill('Dirección inicial');

  await page.getByTestId('tutorial-open-location-map').click();
  const mapModal = page.getByTestId('tutorial-location-map-modal');
  await expect(mapModal).toBeVisible();
  await expect(page.getByTestId('tutorial-map-location-status')).toContainText('Punto seleccionado', { timeout: 10_000 });
  await page.locator('#tutorial-complex-location-map').click({ position: { x: 120, y: 120 } });
  await page.getByTestId('tutorial-confirm-map-location').click();

  await expect(page.getByTestId('tutorial-location-geocoding-loading')).toBeVisible();
  await expect(locationInput).toHaveValue('Calle San Martín 123, Bariloche');
  const selectedCoordinates = page.getByTestId('tutorial-selected-complex-coordinates');
  const latitude = await selectedCoordinates.getAttribute('data-latitude');
  const longitude = await selectedCoordinates.getAttribute('data-longitude');
  expect(Number.isFinite(Number(latitude))).toBe(true);
  expect(Number.isFinite(Number(longitude))).toBe(true);
  const attachedLocation = page.getByTestId('tutorial-map-location-attached');
  await expect(attachedLocation).toContainText('Punto del mapa adjunto');
  await expect(attachedLocation).toContainText(`Latitud ${Number(latitude).toFixed(5)}`);
  await expect(attachedLocation).toContainText(`longitud ${Number(longitude).toFixed(5)}`);

  await page.getByTestId('tutorial-review-map-location').click();
  await expect(mapModal).toBeVisible();
  await expect(page.getByTestId('tutorial-map-location-status')).toContainText(`${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`);
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await locationInput.fill('Dirección corregida a mano');
  await expect(attachedLocation).toContainText('Punto del mapa adjunto');
  await page.getByRole('button', { name: 'Crear complejo' }).click();
  const row = page.getByTestId('tutorial-complex-location-row');
  await expect(row).toContainText('Dirección corregida a mano');
  await expect(row).toHaveAttribute('data-latitude', latitude!);
  await expect(row).toHaveAttribute('data-longitude', longitude!);
  expect(externalRequests).toHaveLength(1);
});

test('el tutorial permite quitar el punto del mapa y conservar solo la dirección escrita', async ({ page }) => {
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
  await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
  await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ address: { road: 'Calle San Martín', house_number: '123', city: 'Bariloche' } })
  }));

  await page.goto('/#/tutorial');
  await page.locator('nav a[title="Complejos"]').evaluate(element => (element as HTMLElement).click());
  await page.getByLabel('Nombre', { exact: true }).fill('Complejo solo texto');
  const locationInput = page.getByLabel('Ubicación', { exact: true });
  await locationInput.fill('Dirección escrita por el owner');

  await page.getByTestId('tutorial-open-location-map').click();
  await expect(page.getByTestId('tutorial-map-location-status')).toContainText('Punto seleccionado', { timeout: 10_000 });
  await page.locator('#tutorial-complex-location-map').click({ position: { x: 120, y: 120 } });
  await page.getByTestId('tutorial-confirm-map-location').click();
  await expect(page.getByTestId('tutorial-location-geocoding-loading')).toBeHidden();
  await expect(page.getByTestId('tutorial-map-location-attached')).toBeVisible();
  await locationInput.fill('Dirección escrita por el owner');

  await page.getByTestId('tutorial-remove-map-location').click();

  await expect(page.getByTestId('tutorial-map-location-attached')).toHaveCount(0);
  await expect(page.getByTestId('tutorial-text-location-only')).toContainText('no hay un punto del mapa adjunto');
  await expect(page.getByTestId('tutorial-selected-complex-coordinates')).toHaveCount(0);
  await expect(locationInput).toHaveValue('Dirección escrita por el owner');

  await page.getByRole('button', { name: 'Crear complejo' }).click();
  const row = page.getByTestId('tutorial-complex-location-row').filter({ hasText: 'Complejo solo texto' });
  await expect(row).toContainText('Dirección escrita por el owner');
  await expect(row).not.toHaveAttribute('data-latitude', /-?\d/);
  await expect(row).not.toHaveAttribute('data-longitude', /-?\d/);
});