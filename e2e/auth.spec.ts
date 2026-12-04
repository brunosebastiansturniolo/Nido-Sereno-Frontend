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