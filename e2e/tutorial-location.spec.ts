import { expect, test } from '@playwright/test';

test('explica la ubicación de complejos sin consultar servicios externos desde el tutorial', async ({ page }) => {
  const externalRequests: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.hostname.endsWith('openstreetmap.org')) externalRequests.push(url.href);
  });

  await page.goto('/#/tutorial');
  await page.locator('nav a[title="Complejos"]').evaluate(element => (element as HTMLElement).click());

  const guide = page.getByTestId('tutorial-location-guide');
  await expect(guide).toBeVisible();
  await expect(guide).toContainText('escribir la dirección o abrir “Mapa”');
  await expect(guide).toContainText('El navegador puede pedir permiso');
  await expect(guide).toContainText('tocá “Confirmar ubicación”');
  await expect(guide).toContainText('“Cancelar” descarta el punto provisional');
  await expect(guide).toContainText('OpenStreetMap/Nominatim puede sugerir calle y altura');
  await expect(guide).toContainText('la dirección va en ubicacion');
  await expect(guide).toContainText('latitud y longitud');
  await expect(guide).toContainText('ni generan invocaciones de Cloud Run');
  await expect(guide).toContainText('ni realiza consultas externas');
  expect(externalRequests).toEqual([]);
});