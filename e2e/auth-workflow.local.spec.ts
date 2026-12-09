import { expect, test, type APIRequestContext } from '@playwright/test';

const mailDevApi = 'http://127.0.0.1:1081/api/email';

async function getEmail(
  request: APIRequestContext,
  email: string,
  excludeMessageId?: string
): Promise<any> {
  let message: any;
  await expect.poll(async () => {
    const response = await request.get(mailDevApi);
    if (!response.ok()) return false;
    const emails = await response.json();
    message = emails.find((item: any) => {
      const itemId = item.id ?? item._id;
      return (JSON.stringify(item)?.toLowerCase().includes(email.toLowerCase()) ?? false)
        && (!excludeMessageId || String(itemId) !== excludeMessageId);
    });
    return Boolean(message);
  }, { timeout: 30_000, message: `Debe llegar un correo a ${email} en MailDev` }).toBe(true);

  const messageId = message.id ?? message._id;
  if (messageId) {
    const detail = await request.get(`${mailDevApi}/${encodeURIComponent(messageId)}`);
    if (detail.ok()) message = await detail.json();
  }
  return message;
}

function getEmailBody(message: any): string {
  return [message.text, message.html]
    .filter((value): value is string => typeof value === 'string')
    .join('\n');
}

test('registra, activa y recupera la contraseña de una cuenta', async ({ page, request }) => {
  test.setTimeout(120_000);

  const unique = Date.now();
  const email = `auth-e2e-${unique}@nido-sereno.local`;
  const originalPassword = 'E2e-local-Password-123!';
  const newPassword = 'E2e-local-Password-456!';

  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Auth');
  await page.getByPlaceholder('Pérez').fill(`E2E${unique}`);
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('Mínimo 8 caracteres').fill(originalPassword);
  await page.getByPlaceholder('Repetí la contraseña').fill(originalPassword);
  await page.getByRole('button', { name: 'Registrarse' }).click();
  await expect(page.getByText('¡Registro exitoso! Revisá tu email para activar tu cuenta.')).toBeVisible();

  const activationEmail = await getEmail(request, email);
  const activationMessageId = activationEmail.id ?? activationEmail._id;
  expect(activationMessageId, 'MailDev debe identificar el correo de activación').toBeTruthy();
  const activationBody = getEmailBody(activationEmail);
  expect(activationBody).toContain('Activación de Cuenta');
  const activationCode = activationBody.match(
    /<div class="activation-code">[\s\S]*?<span>(\d{6})<\/span>/i
  )?.[1];
  expect(activationCode, 'El correo debe incluir el código de activación de seis dígitos').toBeDefined();

  await expect(page).toHaveURL(/#\/activate-account$/, { timeout: 10_000 });
  await page.getByPlaceholder('123456').fill(activationCode!);
  await page.getByRole('button', { name: 'Activar cuenta' }).click();
  await expect(page.getByText('¡Cuenta activada exitosamente! Podés iniciar sesión.')).toBeVisible();
  await expect(page).toHaveURL(/#\/login$/, { timeout: 10_000 });

  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(originalPassword);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/#\/dashboard/);
  const originalSession = await page.evaluate(() => ({
    accessToken: localStorage.getItem('token'),
    refreshToken: localStorage.getItem('refreshToken')
  }));
  expect(originalSession.accessToken).toBeTruthy();
  expect(originalSession.refreshToken).toBeTruthy();

  const openMenuButton = page.getByRole('button', { name: 'Abrir menú' });
  if (await openMenuButton.isVisible()) await openMenuButton.click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/#\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('refreshToken'))).toBeNull();
  const refreshAfterLogoutResponse = await request.post('http://localhost:8081/api/v1/auth/refresh-token', {
    headers: { Authorization: `Bearer ${originalSession.refreshToken}` }
  });
  expect.soft(refreshAfterLogoutResponse.status()).toBe(401);

  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Cuenta');
  await page.getByPlaceholder('Pérez').fill('Duplicada');
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('Mínimo 8 caracteres').fill(originalPassword);
  await page.getByPlaceholder('Repetí la contraseña').fill(originalPassword);
  const duplicateRegistrationResponsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/register') && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Registrarse' }).click();
  expect((await duplicateRegistrationResponsePromise).status()).toBe(409);
  const duplicateEmailAlert = page.getByRole('alert');
  await expect.soft(duplicateEmailAlert).toContainText(/email.*ya está registrado/i);
  await expect.soft(duplicateEmailAlert.getByRole('link', { name: 'Iniciá sesión' })).toBeVisible();
  await expect.soft(duplicateEmailAlert.getByRole('link', { name: /recuperá tu contraseña/i })).toBeVisible();

  await page.goto('/#/forgot-password');
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect.soft(page.getByText(/recibirás instrucciones para recuperar tu contraseña/i)).toBeVisible();
  await expect.soft(page.getByText(/5 minutos/i)).toBeVisible();

  const resetEmail = await getEmail(request, email, String(activationMessageId));
  const resetBody = getEmailBody(resetEmail);
  expect(resetBody).toContain('Recuperar contraseña');
  const resetToken = resetBody.match(/token=([A-Za-z0-9_-]+)/)?.[1];
  expect(resetToken, 'El correo de recuperación debe incluir un enlace con token').toBeDefined();

  await page.goto(`/#/reset-password?token=${encodeURIComponent(resetToken!)}`);
  await expect.soft(page.getByText(/una hora/i)).toBeVisible();
  const newPasswordInput = page.getByLabel('Nueva contraseña');
  const confirmationInput = page.getByLabel('Confirmar contraseña');
  await newPasswordInput.fill('1234567');
  await newPasswordInput.blur();
  await expect.soft(newPasswordInput).toHaveClass(/border-red-/);
  await expect.soft(page.getByText(/8 caracteres/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled();

  await newPasswordInput.fill(newPassword);
  await confirmationInput.fill(`${newPassword}x`);
  await confirmationInput.blur();
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect.soft(confirmationInput).toHaveClass(/border-red-/);
  await expect(page.getByText(/contraseñas.*no coinciden/i)).toBeVisible();

  await confirmationInput.fill(newPassword);
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByText('Tu contraseña fue actualizada correctamente.')).toBeVisible();
  await expect(page).toHaveURL(/#\/login$/, { timeout: 10_000 });

  const oldAccessResponse = await request.get('http://localhost:8081/api/v1/complexs/myComplexs', {
    headers: { Authorization: `Bearer ${originalSession.accessToken}` }
  });
  expect.soft(oldAccessResponse.status()).toBe(401);
  const oldRefreshResponse = await request.post('http://localhost:8081/api/v1/auth/refresh-token', {
    headers: { Authorization: `Bearer ${originalSession.refreshToken}` }
  });
  expect.soft(oldRefreshResponse.status()).toBe(401);

  await page.goto(`/#/reset-password?token=${encodeURIComponent(resetToken!)}`);
  await page.getByLabel('Nueva contraseña').fill(newPassword);
  await page.getByLabel('Confirmar contraseña').fill(newPassword);
  const reusedLinkResponsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/reset-password') && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await reusedLinkResponsePromise;
  await expect(page.getByText(/enlace.*(inválido|expiró|no sirve)/i)).toBeVisible();

  await page.goto('/#/login');
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(originalPassword);
  const oldPasswordResponsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/authenticate') && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  expect((await oldPasswordResponsePromise).status()).toBe(401);
  await expect.soft(page.getByText(/la contraseña ingresada es incorrecta/i)).toBeVisible();

  await page.getByPlaceholder('••••••••').fill(newPassword);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/#\/dashboard/);
});

test('indica cuando un email no está registrado en login', async ({ page }) => {
  await page.goto('/#/login');
  await page.getByPlaceholder('tu@email.com').fill(`no-existe-${Date.now()}@nido-sereno.local`);
  await page.getByPlaceholder('••••••••').fill('E2e-local-Password-123!');
  const responsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/authenticate') && response.request().method() === 'POST'
  );

  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  expect((await responsePromise).status()).toBe(404);
  await expect(page.getByText(/no encontramos una cuenta registrada/i)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crear una cuenta' })).toBeVisible();
});

test('avisa que la cuenta está pendiente sin reenviar ni redirigir', async ({ page }) => {
  const unique = Date.now();
  const email = `pending-e2e-${unique}@nido-sereno.local`;
  const password = 'E2e-local-Password-123!';

  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Pending');
  await page.getByPlaceholder('Pérez').fill(`E2E${unique}`);
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('Mínimo 8 caracteres').fill(password);
  await page.getByPlaceholder('Repetí la contraseña').fill(password);
  await page.getByRole('button', { name: 'Registrarse' }).click();
  await expect(page.getByText('¡Registro exitoso! Revisá tu email para activar tu cuenta.')).toBeVisible();

  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Pending');
  await page.getByPlaceholder('Pérez').fill(`E2E${unique}`);
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('Mínimo 8 caracteres').fill(password);
  await page.getByPlaceholder('Repetí la contraseña').fill(password);
  const pendingRegistrationResponsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/register') && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Registrarse' }).click();
  expect((await pendingRegistrationResponsePromise).status()).toBe(409);
  const pendingRegistrationAlert = page.getByRole('alert');
  await expect(pendingRegistrationAlert).toContainText(/pendiente de activación/i);
  await expect(pendingRegistrationAlert).toContainText(/spam/i);
  await expect(pendingRegistrationAlert.getByRole('link', { name: 'Ingresar el código de activación' })).toBeVisible();

  await page.goto('/#/login');
  await page.getByPlaceholder('tu@email.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  const responsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/authenticate') && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  expect((await responsePromise).status()).toBe(401);

  await expect(page.getByText(/cuenta aún no está activada/i)).toBeVisible();
  await expect(page).toHaveURL(/#\/login$/);
  await expect(page.getByRole('link', { name: 'Activar cuenta' })).toBeVisible();
  await expect(page.getByRole('button', { name: /reenviar|nuevo código/i })).toHaveCount(0);
});

test('informa cuando el email no existe al pedir recuperación', async ({ page }) => {
  await page.goto('/#/forgot-password');
  await page.getByPlaceholder('tu@email.com').fill(`no-reset-${Date.now()}@nido-sereno.local`);
  const responsePromise = page.waitForResponse(response =>
    response.url().endsWith('/auth/forgot-password') && response.request().method() === 'POST'
  );

  await page.getByRole('button', { name: 'Enviar enlace' }).click();

  expect((await responsePromise).status()).toBe(404);
  await expect(page.getByText(/no encontramos una cuenta registrada/i)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crear una cuenta' })).toBeVisible();
  await expect(page.getByText(/5 minutos/i)).toHaveCount(0);
});
