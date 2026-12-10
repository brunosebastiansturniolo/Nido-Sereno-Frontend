import { expect, test } from '@playwright/test';

test('navigates between login and registration', async ({ page }) => {
  await page.goto('/#/login');

  await expect(page.getByRole('heading', { name: /Nido Sereno/ })).toBeVisible();
  await expect(page.getByPlaceholder('tu@email.com')).toBeVisible();
  await page.getByRole('link', { name: 'Registrate' }).click();

  await expect(page).toHaveURL(/#\/register$/);
  await expect(page.getByText('Creá tu cuenta')).toBeVisible();
  await expect(page.getByPlaceholder('Juan')).toBeVisible();
});

test('marks a missing registration name red and explains it is required', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByPlaceholder('Pérez').fill('Owner');
  await page.getByPlaceholder('tu@email.com').fill('owner@example.com');
  await page.getByPlaceholder('Mínimo 8 caracteres').fill('password123');
  await page.getByPlaceholder('Repetí la contraseña').fill('password123');
  const nameInput = page.getByPlaceholder('Juan');
  await nameInput.focus();
  await nameInput.blur();

  await expect.soft(nameInput).toHaveClass(/border-red-/);
  await expect.soft(page.getByText(/nombre.*obligatorio/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrarse' })).toBeDisabled();
});

test('marks a missing registration surname red and explains it is required', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Owner');
  await page.getByPlaceholder('tu@email.com').fill('owner@example.com');
  await page.getByPlaceholder('Mínimo 8 caracteres').fill('password123');
  await page.getByPlaceholder('Repetí la contraseña').fill('password123');
  const surnameInput = page.getByPlaceholder('Pérez');
  await surnameInput.focus();
  await surnameInput.blur();

  await expect.soft(surnameInput).toHaveClass(/border-red-/);
  await expect.soft(page.getByText(/apellido.*obligatorio/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrarse' })).toBeDisabled();
});

test('marks a missing registration email red and explains it is required', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Owner');
  await page.getByPlaceholder('Pérez').fill('Test');
  await page.getByPlaceholder('Mínimo 8 caracteres').fill('password123');
  await page.getByPlaceholder('Repetí la contraseña').fill('password123');
  const emailInput = page.getByPlaceholder('tu@email.com');
  await emailInput.focus();
  await emailInput.blur();

  await expect.soft(emailInput).toHaveClass(/border-red-/);
  await expect.soft(page.getByText(/email.*obligatorio/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrarse' })).toBeDisabled();
});

test('explains an invalid registration email and marks its field red', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Owner');
  await page.getByPlaceholder('Pérez').fill('Test');
  await page.getByPlaceholder('Mínimo 8 caracteres').fill('password123');
  await page.getByPlaceholder('Repetí la contraseña').fill('password123');
  const emailInput = page.getByPlaceholder('tu@email.com');
  await emailInput.fill('not-an-email');
  await emailInput.blur();

  await expect(emailInput).toHaveClass(/border-red-/);
  await expect(page.getByText(/email.*válido/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrarse' })).toBeDisabled();
});

test('explains the minimum registration password length and marks its field red', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Owner');
  await page.getByPlaceholder('Pérez').fill('Test');
  await page.getByPlaceholder('tu@email.com').fill('owner@example.com');
  const passwordInput = page.getByPlaceholder('Mínimo 8 caracteres');
  await passwordInput.fill('1234567');
  await page.getByPlaceholder('Repetí la contraseña').fill('1234567');
  await passwordInput.blur();

  await expect(passwordInput).toHaveClass(/border-red-/);
  await expect(page.getByText(/8 caracteres/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrarse' })).toBeDisabled();
});

test('explains mismatched registration passwords and marks confirmation red', async ({ page }) => {
  await page.goto('/#/register');
  await page.getByPlaceholder('Juan').fill('Owner');
  await page.getByPlaceholder('Pérez').fill('Test');
  await page.getByPlaceholder('tu@email.com').fill('owner@example.com');
  await page.getByPlaceholder('Mínimo 8 caracteres').fill('password123');
  const confirmationInput = page.getByPlaceholder('Repetí la contraseña');
  await confirmationInput.fill('password456');
  await confirmationInput.blur();

  await expect(confirmationInput).toHaveClass(/border-red-/);
  await expect(page.getByText(/contraseñas.*coinciden/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrarse' })).toBeDisabled();
});

test('shows an expired activation code and the automatic resend cooldown', async ({ page }) => {
  await page.route('**/auth/activation-resend-status**', route => route.fulfill({
    status: 200,
    json: { resendCooldownSeconds: 0, verificationCooldownSeconds: 0 }
  }));
  await page.route('**/auth/activate-account', route => route.fulfill({
    status: 410,
    json: {
      errorCode: 'ACTIVATION_CODE_EXPIRED',
      error: 'El código de activación venció. Enviamos uno nuevo; revisá tu correo y spam.',
      retryAfterSeconds: 900
    }
  }));

  await page.goto('/#/activate-account');
  await page.getByLabel('Email de la cuenta').fill('pending@example.com');
  await page.getByPlaceholder('123456').fill('123456');
  await page.getByRole('button', { name: 'Activar cuenta' }).click();

  await expect(page.getByRole('status')).toContainText('venció');
  await expect(page.getByRole('status')).toContainText('Enviamos uno nuevo');
  await expect(page.getByText('Podés solicitar otro código en 15:00.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar código de activación' })).toBeDisabled();
});

test('requests another activation code from the activation screen with a countdown', async ({ page }) => {
  await page.route('**/auth/activation-resend-status**', route => route.fulfill({
    status: 200,
    json: { resendCooldownSeconds: 0, verificationCooldownSeconds: 0 }
  }));
  await page.route('**/auth/resend-activation', route => route.fulfill({
    status: 202,
    json: { message: 'Enviamos un nuevo código. Puede demorar aproximadamente 5 minutos.', retryAfterSeconds: 300 }
  }));

  await page.goto('/#/activate-account');
  const emailInput = page.getByLabel('Email de la cuenta');
  await emailInput.fill('pending@example.com');
  await emailInput.blur();
  const resendButton = page.getByRole('button', { name: 'Reenviar código de activación' });
  await expect(resendButton).toBeEnabled();
  await resendButton.click();

  await expect(page.getByRole('status')).toContainText('Enviamos un nuevo código');
  await expect(page.getByText('Podés solicitar otro código en 05:00.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar código de activación' })).toBeDisabled();
});

test('requests another activation code from login with a countdown', async ({ page }) => {
  await page.route('**/auth/authenticate', route => route.fulfill({
    status: 401,
    json: { businessErrorCode: 303, businessErrorDescription: 'Cuenta desactivada' }
  }));
  await page.route('**/auth/activation-resend-status**', route => route.fulfill({
    status: 200,
    json: { resendCooldownSeconds: 0, verificationCooldownSeconds: 0 }
  }));
  await page.route('**/auth/resend-activation', route => route.fulfill({
    status: 202,
    json: { message: 'Enviamos un nuevo código. Puede demorar aproximadamente 5 minutos.', retryAfterSeconds: 1800 }
  }));

  await page.goto('/#/login');
  await page.getByPlaceholder('tu@email.com').fill('pending@example.com');
  await page.getByPlaceholder('••••••••').fill('password123');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByText(/Tu cuenta aún no está activada/i)).toBeVisible();
  await page.getByRole('button', { name: 'Reenviar código de activación' }).click();

  await expect(page.getByText('Enviamos un nuevo código. Puede demorar aproximadamente 5 minutos.')).toBeVisible();
  await expect(page.getByText('Podés solicitar otro código en 30:00.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar en 30:00' })).toBeDisabled();
});