import type { APIRequestContext, Page } from '@playwright/test';

const clockEndpoint = 'http://127.0.0.1:8081/api/v1/test/clock';

export async function setSimulatedTime(
  page: Page,
  request: APIRequestContext,
  token: string,
  instant: string
): Promise<string> {
  const expectedInstant = new Date(instant);
  if (Number.isNaN(expectedInstant.getTime())) {
    throw new Error(`Instante inválido para el reloj E2E: ${instant}`);
  }

  const response = await request.post(clockEndpoint, {
    headers: { Authorization: `Bearer ${token}` },
    data: { instant: expectedInstant.toISOString() }
  });
  if (!response.ok()) {
    throw new Error(`No se pudo fijar el reloj backend E2E: HTTP ${response.status()} ${await response.text()}`);
  }

  const backendInstant = (await response.json()).instant as string;
  await page.clock.setFixedTime(new Date(backendInstant));
  return new Date(backendInstant).toISOString();
}

export async function resetSimulatedTime(
  page: Page,
  request: APIRequestContext,
  token: string
): Promise<string> {
  const response = await request.post(`${clockEndpoint}/reset`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok()) {
    throw new Error(`No se pudo restablecer el reloj backend E2E: HTTP ${response.status()} ${await response.text()}`);
  }

  const backendInstant = (await response.json()).instant as string;
  await page.clock.setFixedTime(new Date(backendInstant));
  return new Date(backendInstant).toISOString();
}