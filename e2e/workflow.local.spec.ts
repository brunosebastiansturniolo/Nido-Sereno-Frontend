import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { resetSimulatedTime, setSimulatedTime } from './support/test-clock';

const mailDevApi = 'http://127.0.0.1:1081/api/email';
let baseDate = '';
const pricePerNight = 80_000;
const minimumDeposit = 64_000;
const password = 'E2e-local-Password-123!';

let ownerEmail: string;
let ownerToken: string;
let complexName: string;
let departmentName: string;
let complexId: number;
let departmentId: number;
let documentSequence = 0;

type Booking = {
  label: string;
  firstName: string;
  lastName: string;
  name: string;
  checkInDate: string;
  nights: number;
  people: number;
  deposit: number;
};

type Tenant = {
  firstName: string;
  lastName: string;
};

async function getActivationCode(request: APIRequestContext, email: string): Promise<string> {
  let activationEmail: any;
  await expect.poll(async () => {
    const response = await request.get(mailDevApi);
    if (!response.ok()) return false;
    const emails = await response.json();
    activationEmail = emails.find((message: unknown) =>
      JSON.stringify(message)?.toLowerCase().includes(email.toLowerCase()) ?? false
    );
    return Boolean(activationEmail);
  }, { timeout: 30_000, message: `Debe llegar el correo de activación a ${email}` }).toBe(true);

  const messageId = activationEmail.id ?? activationEmail._id;
  if (messageId) {
    const detail = await request.get(`${mailDevApi}/${encodeURIComponent(messageId)}`);
    if (detail.ok()) activationEmail = await detail.json();
  }

  const body = [activationEmail.text, activationEmail.html]
    .filter((value): value is string => typeof value === 'string')
    .join('\n');
  const code = body.match(/<div class="activation-code">[\s\S]*?<span>(\d{6})<\/span>/i)?.[1];
  expect(code, 'El correo local debe contener el código de activación de seis dígitos').toBeDefined();
  return code!;
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function addMinutesToTime(time: string, minutes: number): string | null {
  const [hours, mins] = time.split(':').map(Number);
  const result = hours * 60 + mins + minutes;
  if (result < 0 || result >= 24 * 60) return null;
  return `${String(Math.floor(result / 60)).padStart(2, '0')}:${String(result % 60).padStart(2, '0')}`;
}

async function currentLocalTime(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
}

function formattedMoney(amount: number): string {
  return `$ ${new Intl.NumberFormat('es-AR').format(amount)}`;
}

function formattedReservationTotal(amount: number): string {
  return `$ ${amount}`;
}

async function localDeviceDate(page: Page): Promise<string> {
  return page.evaluate(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
}

async function setLocalTestDate(page: Page, request: APIRequestContext, date: string): Promise<void> {
  const instant = await page.evaluate(value => {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day, 12).toISOString();
  }, date);
  await setSimulatedTime(page, request, ownerToken, instant);
}

async function createHistoricalReservation(
  page: Page,
  request: APIRequestContext,
  booking: Booking
): Promise<number> {
  await setLocalTestDate(page, request, addDays(booking.checkInDate, -1));
  const reservationId = await createReservation(page, booking);
  await setLocalTestDate(page, request, baseDate);
  await page.goto('/#/dashboard/complexes');
  await page.goto('/#/dashboard/reservations');
  return reservationId;
}

function nextDocumentNumber(): string {
  documentSequence += 1;
  return `${Date.now()}${documentSequence}`;
}


function createBooking(label: string, dayOffset: number, nights = 3, people = 1, deposit = 0): Booking {
  const firstName = 'Reservante';
  const lastName = `${label} ${Date.now()}`;
  return {
    label,
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    checkInDate: addDays(baseDate, dayOffset),
    nights,
    people,
    deposit
  };
}

async function selectDepartment(page: Page, name: string): Promise<void> {
  const departmentSelect = page.locator('select[formcontrolname="departmentId"]');
  const option = departmentSelect.locator('option').filter({ hasText: name });
  await expect(option).toHaveCount(1);
  await expect(option).toContainText(complexName);
  const value = await option.getAttribute('value');
  expect(value).toBeTruthy();
  await departmentSelect.selectOption(value!);
}

async function waitForOptionalDialog(locator: Locator, responsePromise: Promise<unknown>): Promise<boolean> {
  return Promise.race([
    locator.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false),
    responsePromise.then(() => false)
  ]);
}

async function createReservation(
  page: Page,
  booking: Booking,
  selectedDepartmentName = departmentName,
  depositType?: 'PERCENTAGE' | 'FIXED_AMOUNT'
): Promise<number> {
  await page.goto('/#/dashboard/reservations');
  await page.getByTestId('toggle-reservation-form').click();
  await page.locator('input[formcontrolname="firstName"]').fill(booking.firstName);
  await page.locator('input[formcontrolname="lastName"]').fill(booking.lastName);
  await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
  await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
  await page.locator('input[formcontrolname="cantidadPersonas"]').fill(String(booking.people));
  await page.locator('input[formcontrolname="fechaCheckIn"]').fill(booking.checkInDate);
  await page.locator('input[formcontrolname="cantidadNoches"]').fill(String(booking.nights));
  await selectDepartment(page, selectedDepartmentName);
  if (depositType) {
    const typeSelector = page.locator('select[formcontrolname="tipoSenia"]');
    if (await typeSelector.isDisabled()) await expect(typeSelector).toHaveValue(depositType);
    else await typeSelector.selectOption(depositType);
  }
  await page.locator('input[formcontrolname="montoSenia"]').fill(String(booking.deposit));
  const responsePromise = page.waitForResponse(response =>
    response.request().method() === 'POST' && response.url().endsWith('/reservations')
  );
  await page.getByRole('button', { name: 'Crear reserva' }).click();
  const conditionConfirmation = page.getByTestId('reservation-condition-confirmation');
  if (await waitForOptionalDialog(conditionConfirmation, responsePromise)) {
    await expect(conditionConfirmation).toContainText('Confirmá que aceptás esta condición');
    await conditionConfirmation.getByRole('button', { name: 'Aceptar condición y continuar' }).click();
  }
  const response = await responsePromise;
  expect(response.status()).toBe(201);
  const created = await response.json();
  await expect(page.getByText('Reserva creada exitosamente.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: booking.name })).toBeVisible();
  return created.id;
}

async function createDepartmentForScenario(
  request: APIRequestContext,
  token: string,
  name: string,
  nightlyPrice: number,
  depositMode: 'BOTH' | 'PERCENTAGE' | 'FIXED_AMOUNT' = 'BOTH',
  fixedDepositAmount?: number
): Promise<{ id: number; nombre: string }> {
  const percentageDeposit = depositMode === 'FIXED_AMOUNT' ? null : depositMode === 'PERCENTAGE' ? 0 : 80;
  const fixedDeposit = depositMode === 'PERCENTAGE' ? null : depositMode === 'FIXED_AMOUNT'
    ? fixedDepositAmount ?? 0
    : nightlyPrice * 0.8;
  const response = await request.post('http://localhost:8081/api/v1/departments', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      nombre: name,
      numeroHabitaciones: 2,
      precioPorNoche: nightlyPrice,
      porcentajeSeniaRequerida: percentageDeposit,
      montoSeniaRequerida: fixedDeposit,
      baseCalculoSenia: depositMode === 'BOTH' ? 'NIGHT_PRICE' : 'RESERVATION_TOTAL',
      tamañoM2: 75,
      incluyeCochera: false,
      incluyeDesayuno: true,
      tieneCocina: true,
      tieneWifi: true,
      tienePileta: false,
      complexId
    }
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

async function createTimedReservation(
  page: Page,
  request: APIRequestContext,
  token: string,
  name: string,
  checkIn: string,
  checkOut: string,
  checkInTime: string | null,
  checkOutTime: string | null,
  targetDepartmentId = departmentId,
  deposit = 0
): Promise<number> {
  const nightCount = Math.max(1, (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000);
  const response = await request.post('http://localhost:8081/api/v1/reservations', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      firstName: 'Reservante',
      lastName: name,
      documentNumber: nextDocumentNumber(),
      phoneNumber: '1123456789',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: checkIn,
      fechaCheckOut: checkOut,
      ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
      horaCheckInPlaneada: checkInTime,
      horaCheckOutPlaneada: checkOutTime,
      departmentId: targetDepartmentId,
      precioTotal: pricePerNight * nightCount,
      montoSenia: deposit
    }
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).id;
}

async function openAvailabilityReview(page: Page, checkIn: string, arrivalTime: string) {
  await page.goto('/#/dashboard/reservations');
  await page.getByTestId('toggle-reservation-form').click();
  await page.locator('input[formcontrolname="firstName"]').fill('Nuevo');
  await page.locator('input[formcontrolname="lastName"]').fill(`Margen${Date.now()}`);
  await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
  await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
  await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
  await page.locator('input[formcontrolname="fechaCheckIn"]').fill(checkIn);
  await page.locator('input[formcontrolname="fechaCheckOut"]').fill(addDays(checkIn, 1));
  await page.locator('input[formcontrolname="incluirHorarios"]').check();
  await page.locator('input[formcontrolname="horaCheckInPlaneada"]').fill(arrivalTime);
  await page.locator('input[formcontrolname="horaCheckOutPlaneada"]').fill('10:00');
  await page.locator('input[formcontrolname="montoSenia"]').fill('0');
  const departmentSelect = page.locator('select[formcontrolname="departmentId"]');
  await selectDepartment(page, departmentName);
  await departmentSelect.press('Tab');
  return page.getByRole('dialog', { name: 'Revisemos la disponibilidad' });
}

async function fillTenantCard(page: Page, index: number, tenant: Tenant, emailPrefix: string): Promise<void> {
  const card = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg').nth(index);
  await card.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
  await card.locator('input[formcontrolname="firstName"]').fill(tenant.firstName);
  await card.locator('input[formcontrolname="lastName"]').fill(tenant.lastName);
  await card.locator('input[formcontrolname="email"]').fill(`${emailPrefix}-${documentSequence}@nido-sereno.local`);
  await card.locator('input[formcontrolname="phoneNumber"]').fill(`11234567${String(documentSequence).slice(-2).padStart(2, '0')}`);
}

async function selectReservationInCheckIn(page: Page, booking: Booking): Promise<void> {
  const reservationSelect = page.locator('select[formcontrolname="reservationId"]');
  const option = reservationSelect.locator('option').filter({ hasText: booking.name });
  await expect(option).toHaveCount(1);
  const reservationId = await option.getAttribute('value');
  expect(reservationId).toBeTruthy();
  await reservationSelect.selectOption(reservationId!);
}

type CheckInCondition = 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED';

const checkInConditionLabels: Record<CheckInCondition, string> = {
  GOOD: 'Bueno, listo para recibir huéspedes',
  MINOR_DAMAGE: 'Daños menores',
  MAJOR_DAMAGE: 'Daños mayores',
  CLEANING_REQUIRED: 'Requiere limpieza'
};

async function selectCheckInCondition(page: Page, condition: CheckInCondition): Promise<void> {
  const conditionSelect = page.locator('select[formcontrolname="estadoDepartamentoAlIngreso"]');
  await conditionSelect.selectOption({ label: checkInConditionLabels[condition] });
  await expect(conditionSelect.locator('option:checked')).toHaveText(checkInConditionLabels[condition]);
}

async function checkInFromReservation(
  page: Page,
  booking: Booking,
  tenants: Tenant[],
  payment: number,
  actualDate = booking.checkInDate,
  entryCondition: CheckInCondition = 'GOOD',
  expectConditionConfirmation = false
): Promise<any> {
  await page.goto('/#/dashboard/check-in');
  await page.getByRole('button', { name: 'Desde Reserva' }).click();
  await selectReservationInCheckIn(page, booking);
  await selectCheckInCondition(page, entryCondition);
  const cards = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg');
  await expect(cards).toHaveCount(booking.people);
  for (let index = 0; index < tenants.length; index++) {
    const emailPrefix = `tenant-${booking.label.toLowerCase().replace(/[^a-z0-9-]/g, '-')}`;
    await fillTenantCard(page, index, tenants[index], emailPrefix);
  }
  const checkInInput = page.locator('input[formcontrolname="fechaHoraCheckInReal"]');
  const currentValue = await checkInInput.inputValue();
  const [currentDeviceDate] = currentValue.split('T');
  const checkInValue = actualDate === currentDeviceDate
    ? currentValue
    : `${actualDate}T13:00`;
  await checkInInput.fill(checkInValue);
  const isRetroactive = actualDate < addDays(await localDeviceDate(page), -1);
  if (isRetroactive) {
    const retroactiveDialog = page.getByRole('dialog', { name: 'Carga retroactiva' });
    await expect(retroactiveDialog).toBeVisible();
    await retroactiveDialog.getByRole('button', { name: 'Entendido, continuar' }).click();
  }
  await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill(String(payment));
  const responsePromise = page.waitForResponse(response =>
    response.request().method() === 'POST'
    && response.url().endsWith(isRetroactive ? '/stays/checkin/retroactive' : '/stays/checkin')
  );
  await page.getByRole('button', { name: 'Realizar Check-In' }).click();
  if (actualDate !== booking.checkInDate) {
    const dateDialog = page.getByRole('dialog', { name: 'Fecha de check-in no coincide' });
    await expect(dateDialog).toBeVisible();
    await dateDialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill('El huésped llegó en otra fecha, según lo acordado.');
    await dateDialog.getByRole('button', { name: 'Confirmar' }).click();
  }
  const conditionDialog = page.getByTestId('check-in-condition-confirmation');
  if (expectConditionConfirmation) {
    await expect(conditionDialog).toBeVisible();
    await expect(conditionDialog).toContainText('Confirmá explícitamente');
  }
  const conditionDialogVisible = expectConditionConfirmation
    || await waitForOptionalDialog(conditionDialog, responsePromise);
  if (conditionDialogVisible) {
    await conditionDialog.getByRole('button', { name: 'Confirmar y continuar' }).click();
  }
  const earlyArrivalWarning = page.getByRole('dialog', { name: 'Llegada anticipada el mismo día' });
  if (await waitForOptionalDialog(earlyArrivalWarning, responsePromise)) {
    await expect(earlyArrivalWarning).toContainText('Llegada anticipada');
    await earlyArrivalWarning.getByRole('button', { name: 'Continuar con llegada anticipada' }).click();
  }
  const response = await responsePromise;
  expect(response.status(), 'El check-in debe responder correctamente').toBe(201);
  expect(response.request().postDataJSON().ownerTimeZone)
    .toBe(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
  const body = await response.json();
  await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
  return body;
}

async function cancelReservation(
  page: Page,
  row: ReturnType<Page['getByRole']>,
  confirm: boolean,
  paidAmount = 0,
  refundAmount = 0
): Promise<void> {
  await row.getByRole('button', { name: 'Cancelar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cancelar reserva' });
  await expect(dialog).toBeVisible();
  if (paidAmount > 0) {
    await expect(dialog).toContainText(`Recibido: $${new Intl.NumberFormat('es-AR').format(paidAmount)}`);
    if (confirm) await dialog.locator('#cancelRefundAmount').fill(String(refundAmount));
  } else {
    await expect(dialog).toContainText('Esta reserva no tiene señas registradas.');
  }
  if (confirm) await dialog.getByRole('button', { name: 'Confirmar cancelación' }).click();
  else await dialog.getByRole('button', { name: 'Volver sin cancelar' }).click();
}

async function startCheckout(
  page: Page,
  tenantName: string,
  checkoutDate: string,
  time = '10:00',
  condition: 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED' = 'GOOD'
): Promise<ReturnType<Page['getByRole']>> {
  await page.goto('/#/dashboard/stays');
  const row = page.getByRole('row').filter({ hasText: tenantName });
  await row.getByRole('button', { name: 'Check-out' }).click();
  await expect(page.getByTestId('checkout-entry-condition')).toContainText('listo');
  await page.locator('input[formcontrolname="fechaHoraCheckOutReal"]').fill(`${checkoutDate}T${time}`);
  await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption(condition);
  await page.locator('select[formcontrolname="classificationScore"]').selectOption({ label: '5 - Excelente' });
  await page.locator('input[formcontrolname="classificationReviewComment"]').fill('Buena estadía de prueba.');
  await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
  return row;
}

test.describe('Flujos E2E de reservas y estadías', () => {
  test.beforeAll(async ({ browser, request }) => {
    test.setTimeout(180_000);

    const unique = Date.now();
    ownerEmail = `workflow-e2e-${unique}@nido-sereno.local`;
    complexName = `Complejo E2E ${unique}`;

    const context = await browser.newContext({ baseURL: 'http://localhost:4201' });
    const page = await context.newPage();
    await page.goto('/#/register');
    await page.getByPlaceholder('Juan').fill('Propietario');
    await page.getByPlaceholder('Pérez').fill(`Workflow${unique}`);
    await page.getByPlaceholder('tu@email.com').fill(ownerEmail);
    await page.getByPlaceholder('Mínimo 8 caracteres').fill(password);
    await page.getByPlaceholder('Repetí la contraseña').fill(password);
    await page.getByRole('button', { name: 'Registrarse' }).click();
    await expect(page.getByText('¡Registro exitoso! Revisá tu email para activar tu cuenta.')).toBeVisible();

    const activationCode = await getActivationCode(request, ownerEmail);
    await page.goto('/#/activate-account');
    await page.getByPlaceholder('123456').fill(activationCode);
    await page.getByRole('button', { name: 'Activar cuenta' }).click();
    await expect(page.getByText('¡Cuenta activada exitosamente! Podés iniciar sesión.')).toBeVisible();
    await page.goto('/#/login');
    await page.getByPlaceholder('tu@email.com').fill(ownerEmail);
    await page.getByPlaceholder('••••••••').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/#\/dashboard/);

    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    ownerToken = token!;
    const complexResponse = await request.post('http://localhost:8081/api/v1/complexs', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        nombre: complexName,
        ubicacion: 'Bariloche, Río Negro',
        latitud: -41.1335,
        longitud: -71.3103,
        descripcion: 'Complejo base para las pruebas E2E'
      }
    });
    expect(complexResponse.status()).toBe(201);
    const complexesResponse = await request.get('http://localhost:8081/api/v1/complexs/myComplexs', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(complexesResponse.status()).toBe(200);
    const complexes = await complexesResponse.json();
    complexId = complexes.find((complex: { nombre: string }) => complex.nombre === complexName)?.id;
    expect(complexId).toBeTruthy();
    await context.close();
  });

  test.beforeEach(async ({ page, request }) => {
    const resetLoginResponse = await request.post('http://localhost:8081/api/v1/auth/authenticate', {
      data: { email: ownerEmail, password }
    });
    expect(resetLoginResponse.status()).toBe(200);
    const resetLogin = await resetLoginResponse.json();
    await resetSimulatedTime(page, request, resetLogin.token);
    baseDate = await localDeviceDate(page);

    await page.goto('/#/login');
    await page.getByPlaceholder('tu@email.com').fill(ownerEmail);
    await page.getByPlaceholder('••••••••').fill(password);
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/#\/dashboard/);

    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    ownerToken = token!;
    departmentName = `Cabaña escenario ${Date.now()}`;
    const departmentResponse = await request.post('http://localhost:8081/api/v1/departments', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        nombre: departmentName,
        numeroHabitaciones: 2,
        precioPorNoche: pricePerNight,
        porcentajeSeniaRequerida: 80,
        montoSeniaRequerida: minimumDeposit,
        baseCalculoSenia: 'NIGHT_PRICE',
        tamañoM2: 65,
        incluyeCochera: false,
        incluyeDesayuno: true,
        tieneCocina: true,
        tieneWifi: true,
        tienePileta: false,
        complexId
      }
    });
    expect(departmentResponse.status(), await departmentResponse.text()).toBe(201);
    departmentId = (await departmentResponse.json()).id;
  });

  test('sincroniza y restablece el reloj simulado entre navegador y backend', async ({ page, request }) => {
    const simulatedInstant = '2026-12-05T14:30:00.000Z';

    try {
      const backendInstant = await setSimulatedTime(page, request, ownerToken, simulatedInstant);
      const browserInstant = await page.evaluate(() => new Date().toISOString());
      expect(backendInstant).toBe(simulatedInstant);
      expect(browserInstant).toBe(simulatedInstant);

      const advancedInstant = '2026-12-06T14:30:00.000Z';
      const advancedBackendInstant = await setSimulatedTime(page, request, ownerToken, advancedInstant);
      const advancedBrowserInstant = await page.evaluate(() => new Date().toISOString());
      expect(advancedBackendInstant).toBe(advancedInstant);
      expect(advancedBrowserInstant).toBe(advancedInstant);
    } finally {
      await resetSimulatedTime(page, request, ownerToken);
    }
  });

  test('separa Check-in de Estadías y marca la opción activa en el menú lateral', async ({ page }) => {
    await page.goto('/#/dashboard/check-in');
    await expect(page.getByRole('heading', { name: 'Check-in', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mis estadías' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    const checkInLink = page.getByRole('link', { name: 'Check-in', exact: true });
    await expect(checkInLink).toHaveClass(/nav-link-active/);

    const staysLink = page.getByRole('link', { name: 'Estadías', exact: true });
    await staysLink.click();
    await expect(page).toHaveURL(/#\/dashboard\/stays$/);
    await expect(page.getByRole('heading', { name: 'Estadías', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mis estadías' })).toBeVisible();
    await expect(page.locator('select[formcontrolname="departmentId"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await expect(staysLink).toHaveClass(/nav-link-active/);
    await expect(checkInLink).not.toHaveClass(/nav-link-active/);
  });

  test('crea un complejo y muestra sus datos en la lista', async ({ page, request }) => {
    const uiComplexName = `Complejo interfaz ${Date.now()}`;
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        address: {
          road: 'Av. Exequiel Bustillo',
          house_number: '1234',
          city: 'San Carlos de Bariloche',
          state: 'Río Negro',
          country: 'Argentina'
        }
      })
    }));
    await page.goto('/#/dashboard/complexes');
    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    const mapModal = page.getByTestId('location-map-modal');
    await expect(mapModal).toBeVisible();
    await expect(page.getByTestId('map-location-status')).toContainText('Ubicación actual encontrada');
    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByTestId('confirm-map-location').click();
    await expect(mapModal).toBeHidden();
    const selectedCoordinates = page.getByTestId('selected-complex-coordinates');
    await expect(selectedCoordinates).toHaveAttribute('data-latitude', /-?\d/);
    await expect(selectedCoordinates).not.toHaveAttribute('data-latitude', '-41.1335');
    const selectedLatitude = Number(await selectedCoordinates.getAttribute('data-latitude'));
    const selectedLongitude = Number(await selectedCoordinates.getAttribute('data-longitude'));
    const attachedLocation = page.getByTestId('map-location-attached');
    await expect(attachedLocation).toContainText('Punto del mapa adjunto');
    await expect(attachedLocation).toContainText(`Latitud ${selectedLatitude.toFixed(5)}`);
    await expect(attachedLocation).toContainText(`longitud ${selectedLongitude.toFixed(5)}`);
    await page.getByTestId('review-map-location').click();
    await expect(mapModal).toBeVisible();
    await expect(page.getByTestId('map-location-status')).toContainText(`${selectedLatitude.toFixed(5)}, ${selectedLongitude.toFixed(5)}`);
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await page.getByPlaceholder('Nombre').fill(uiComplexName);
    const locationInput = page.getByPlaceholder('Calle y altura, ciudad');
    await expect(locationInput).toHaveValue('Av. Exequiel Bustillo 1234, San Carlos de Bariloche, Río Negro, Argentina');
    await page.getByPlaceholder('Descripción (opcional)').fill('Alojamiento para pruebas E2E');
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/complexs')
    );
    await page.getByRole('button', { name: 'Crear complejo' }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(201);
    const requestBody = response.request().postDataJSON();
    expect(requestBody.ubicacion).toBe('Av. Exequiel Bustillo 1234, San Carlos de Bariloche, Río Negro, Argentina');
    expect(requestBody.latitud).toBe(selectedLatitude);
    expect(requestBody.longitud).toBe(selectedLongitude);
    const createdComplex = await response.json();
    expect(createdComplex.latitud).toBe(selectedLatitude);
    expect(createdComplex.longitud).toBe(selectedLongitude);
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const complexesResponse = await request.get('http://localhost:8081/api/v1/complexs/myComplexs', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(complexesResponse.status()).toBe(200);
    const complexes = await complexesResponse.json();
    const persistedComplex = complexes.find((complex: { nombre: string }) => complex.nombre === uiComplexName);
    expect(persistedComplex.latitud).toBe(selectedLatitude);
    expect(persistedComplex.longitud).toBe(selectedLongitude);
    await expect(page.getByText('Complejo creado exitosamente.')).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: uiComplexName });
    await expect(row).toContainText('Av. Exequiel Bustillo 1234, San Carlos de Bariloche, Río Negro, Argentina');
    await expect(row).toContainText('Alojamiento para pruebas E2E');
  });

  test('rechaza un nombre repetido y muestra una sugerencia sin revelar detalles internos', async ({ page }) => {
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ address: { road: 'Calle Mitre', house_number: '200', city: 'Bariloche' } })
    }));
    await page.goto('/#/dashboard/complexes');
    await page.getByPlaceholder('Nombre').fill(complexName);
    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByTestId('confirm-map-location').click();
    await expect(page.getByTestId('selected-complex-coordinates')).toHaveAttribute('data-latitude', /-?\d/);
    await page.getByPlaceholder('Calle y altura, ciudad').fill('Calle Mitre 200, Bariloche');

    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/complexs')
    );
    await page.getByRole('button', { name: 'Crear complejo' }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(409);
    const conflict = await response.json();
    expect(conflict.suggestedName).toBeTruthy();

    const modal = page.getByTestId('duplicate-complex-name-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Nombre no disponible');
    await expect(modal).toContainText('Ese nombre no está disponible');
    await expect(modal).not.toContainText(/otros propietarios|comparten base de datos/i);
    await expect(page.getByTestId('suggested-complex-name')).toHaveText(conflict.suggestedName);
    await expect(page.getByTestId('report-complex-name-issue')).toHaveCount(0);
    await page.getByTestId('use-suggested-complex-name').click();
    await expect(page.getByTestId('duplicate-complex-name-modal')).toHaveCount(0);
    await expect(page.getByPlaceholder('Nombre')).toHaveValue(conflict.suggestedName);
  });

  test('bloquea la creación si hay dirección pero falta confirmar el punto del mapa', async ({ page }) => {
    let createRequests = 0;
    await page.route('**/api/v1/complexs', async route => {
      if (route.request().method() === 'POST') {
        createRequests++;
        await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'Ubicación incompleta' }) });
        return;
      }
      await route.continue();
    });
    await page.goto('/#/dashboard/complexes');
    await page.getByPlaceholder('Nombre').fill(`Complejo sin punto ${Date.now()}`);
    await page.getByPlaceholder('Calle y altura, ciudad').fill('Calle Mitre 200, Bariloche');

    await page.getByRole('button', { name: 'Crear complejo' }).click();

    expect(createRequests).toBe(0);
    await expect(page.getByTestId('location-required-error')).toBeVisible();
    await expect(page.getByTestId('location-required-error')).toContainText(/dirección.*punto|punto.*dirección/i);
    await expect(page.getByTestId('location-required-error')).toHaveClass(/text-red-/);
    await expect(page.getByTestId('open-location-map')).toHaveClass(/border-red-/);
  });

  test('bloquea la creación si hay punto confirmado pero falta una dirección escrita', async ({ page }) => {
    let createRequests = 0;
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('**/api/v1/complexs', async route => {
      if (route.request().method() === 'POST') {
        createRequests++;
        await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'Ubicación incompleta' }) });
        return;
      }
      await route.continue();
    });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({})
    }));
    await page.goto('/#/dashboard/complexes');
    await page.getByPlaceholder('Nombre').fill(`Complejo sin dirección ${Date.now()}`);
    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByTestId('confirm-map-location').click();
    await expect(page.getByTestId('selected-complex-coordinates')).toHaveAttribute('data-latitude', /-?\d/);
    await page.getByPlaceholder('Calle y altura, ciudad').fill('');

    await page.getByRole('button', { name: 'Crear complejo' }).click();

    expect(createRequests).toBe(0);
    await expect(page.getByTestId('location-required-error')).toBeVisible();
    await expect(page.getByTestId('location-required-error')).toContainText(/dirección.*punto|punto.*dirección/i);
    await expect(page.getByTestId('location-required-error')).toHaveClass(/text-red-/);
    await expect(page.getByPlaceholder('Calle y altura, ciudad')).toHaveClass(/border-red-/);
  });

  test('marca el nombre como obligatorio y bloquea la creación si falta', async ({ page }) => {
    let createRequests = 0;
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('**/api/v1/complexs', async route => {
      if (route.request().method() === 'POST') {
        createRequests++;
        await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'Nombre obligatorio' }) });
        return;
      }
      await route.continue();
    });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({})
    }));
    await page.goto('/#/dashboard/complexes');
    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByTestId('confirm-map-location').click();
    await expect(page.getByTestId('selected-complex-coordinates')).toHaveAttribute('data-latitude', /-?\d/);
    await page.getByPlaceholder('Calle y altura, ciudad').fill('Calle Mitre 200, Bariloche');
    await page.getByRole('button', { name: 'Crear complejo' }).click();

    expect(createRequests).toBe(0);
    await expect(page.getByText('El nombre es obligatorio.')).toBeVisible();
    await expect(page.getByLabel('Nombre')).toHaveClass(/border-red-/);
  });

  test('rechaza por API la creación de un complejo sin coordenadas', async ({ request }) => {
    const response = await request.post('http://localhost:8081/api/v1/complexs', {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: {
        nombre: `Complejo sin coordenadas ${Date.now()}`,
        ubicacion: 'Calle Mitre 200, Bariloche',
        descripcion: '',
        latitud: null,
        longitud: null
      }
    });

    expect(response.status()).toBe(400);
  });

  test('alinea los campos de complejo en escritorio y bloquea otra ubicación mientras carga la dirección', async ({ page }) => {
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', async route => {
      await new Promise(resolve => setTimeout(resolve, 1200));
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
    await page.goto('/#/dashboard/complexes');

    const nameInput = page.getByLabel('Nombre', { exact: true });
    const locationInput = page.getByLabel('Ubicación', { exact: true });
    const descriptionInput = page.getByLabel('Descripción', { exact: true });
    const fieldBounds = await Promise.all([
      nameInput.boundingBox(),
      locationInput.boundingBox(),
      descriptionInput.boundingBox()
    ]);
    expect(fieldBounds.every(Boolean)).toBe(true);
    const inputTopPositions = fieldBounds.map(bounds => bounds!.y);
    expect(Math.max(...inputTopPositions) - Math.min(...inputTopPositions)).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    await expect(page.getByTestId('map-location-status')).toContainText('Ubicación actual encontrada');
    await expect(page.getByTestId('map-tile-status')).toContainText('Algunas partes del mapa no se pudieron cargar', { timeout: 10_000 });
    await page.locator('.leaflet-control-zoom-in').click();
    await expect(page.locator('#complex-location-map')).toBeVisible();
    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByTestId('confirm-map-location').click();

    await expect(page.getByTestId('location-geocoding-loading')).toContainText('Cargando ubicación');
    await expect(page.getByRole('button', { name: 'Ubicar en mapa' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Crear complejo' })).toBeDisabled();
    await expect(locationInput).toHaveValue('Calle San Martín 123, Bariloche', { timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Ubicar en mapa' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Crear complejo' })).toBeEnabled();
  });

  test('el selector de ubicación se adapta a móvil y solo guarda al confirmar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ display_name: 'Bariloche, Río Negro, Argentina' })
    }));
    await page.goto('/#/dashboard/complexes');
    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();

    const mapModal = page.getByTestId('location-map-modal');
    await expect(mapModal).toBeVisible();
    await expect(page.getByTestId('map-location-status')).toContainText('Ubicación actual encontrada');
    const modalBounds = await mapModal.boundingBox();
    const mapBounds = await page.locator('#complex-location-map').boundingBox();
    expect(modalBounds).not.toBeNull();
    expect(mapBounds).not.toBeNull();
    expect(modalBounds!.x).toBeGreaterThanOrEqual(0);
    expect(modalBounds!.y).toBeGreaterThanOrEqual(0);
    expect(modalBounds!.x + modalBounds!.width).toBeLessThanOrEqual(390);
    expect(modalBounds!.y + modalBounds!.height).toBeLessThanOrEqual(844);
    expect(mapBounds!.width).toBeGreaterThan(300);

    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(mapModal).toBeHidden();
    await expect(page.getByTestId('selected-complex-coordinates')).toHaveCount(0);

    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    await expect(page.getByTestId('map-location-status')).toContainText('Punto seleccionado');
    await expect(page.getByTestId('selected-complex-coordinates')).toHaveCount(0);
    await page.getByTestId('confirm-map-location').click();
    await expect(mapModal).toBeHidden();
    await expect(page.getByTestId('selected-complex-coordinates')).toHaveAttribute('data-latitude', '-41.1335');
    await expect(page.getByPlaceholder('Calle y altura, ciudad')).toHaveValue('Bariloche, Río Negro, Argentina');
  });

  test('crea un complejo con dirección manual y punto confirmado si no hay sugerencia', async ({ page }) => {
    const uiComplexName = `Complejo dirección manual ${Date.now()}`;
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: -41.1335, longitude: -71.3103 });
    await page.route('https://*.tile.openstreetmap.org/**', route => route.abort());
    await page.route('https://nominatim.openstreetmap.org/reverse**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({})
    }));
    await page.goto('/#/dashboard/complexes');
    await page.getByPlaceholder('Nombre').fill(uiComplexName);
    await page.getByRole('button', { name: 'Ubicar en mapa' }).click();
    await page.locator('#complex-location-map').click({ position: { x: 120, y: 120 } });
    await page.getByTestId('confirm-map-location').click();
    const locationInput = page.getByPlaceholder('Calle y altura, ciudad');
    await expect(locationInput).toHaveValue('Ubicación seleccionada en el mapa');
    await locationInput.fill('Calle Mitre 200, Bariloche');
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/complexs')
    );

    await page.getByRole('button', { name: 'Crear complejo' }).click();

    const response = await responsePromise;
    expect(response.status()).toBe(201);
    const requestBody = response.request().postDataJSON();
    expect(requestBody.ubicacion).toBe('Calle Mitre 200, Bariloche');
    expect(requestBody.latitud).not.toBeNull();
    expect(requestBody.longitud).not.toBeNull();
    const row = page.getByRole('row').filter({ hasText: uiComplexName });
    await expect(row).toContainText('Calle Mitre 200, Bariloche');
  });

  test('crea y edita departamentos con etiquetas, entrada numérica directa y modo visible', async ({ page }) => {
    const uiDepartmentName = `Cabaña interfaz ${Date.now()}`;
    await page.goto('/#/dashboard/departments');
    await page.getByTestId('toggle-department-form').click();
    await page.getByPlaceholder('Ej: Planta baja').fill(uiDepartmentName);
    await page.locator('input[formcontrolname="numeroHabitaciones"]').fill('2');
    await page.locator('input[formcontrolname="precioPorNoche"]').fill(String(pricePerNight));
    const depositPercentage = page.locator('input[formcontrolname="porcentajeSeniaRequerida"]');
    const fixedDeposit = page.locator('input[formcontrolname="montoSeniaRequerida"]');
    await depositPercentage.focus();
    await page.keyboard.press('Tab');
    await fixedDeposit.focus();
    await page.keyboard.press('Tab');
    await expect(page.getByText('Configurá al menos una modalidad de seña; si el valor es cero, ingresá 0 explícitamente.')).toBeVisible();
    await expect(depositPercentage).toHaveClass(/border-red-500/);
    await expect(fixedDeposit).toHaveClass(/border-red-500/);
    let departmentCreateRequests = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/api/v1/departments')) {
        departmentCreateRequests += 1;
      }
    });
    await page.getByRole('button', { name: 'Crear departamento' }).click();
    expect(departmentCreateRequests).toBe(0);
    await depositPercentage.fill('0');
    await expect(page.getByText('Configurá al menos una modalidad de seña; si el valor es cero, ingresá 0 explícitamente.')).toHaveCount(0);
    await depositPercentage.fill('');
    await expect(page.getByText('Configurá al menos una modalidad de seña; si el valor es cero, ingresá 0 explícitamente.')).toBeVisible();
    await depositPercentage.focus();
    await depositPercentage.pressSequentially('2');
    await expect(depositPercentage).toHaveValue('2');
    await depositPercentage.pressSequentially('0');
    await expect(depositPercentage).toHaveValue('20');
    await expect(page.getByText('Configurá al menos una modalidad de seña; si el valor es cero, ingresá 0 explícitamente.')).toHaveCount(0);
    await fixedDeposit.focus();
    await fixedDeposit.pressSequentially(String(minimumDeposit));
    await expect(fixedDeposit).toHaveValue(String(minimumDeposit));
    await expect(page.getByText('Equivale al 80% del precio de una noche.')).toBeVisible();
    await page.getByPlaceholder('Ej: 65').fill('65');
    await page.locator('select[formcontrolname="complexId"]').selectOption({ label: complexName });
    const kitchenCheckbox = page.locator('input[formcontrolname="tieneCocina"]');
    await page.locator('input[formcontrolname="incluyeCochera"]').check();
    await page.locator('input[formcontrolname="tieneWifi"]').check();
    await page.locator('input[formcontrolname="tienePileta"]').check();
    await expect(kitchenCheckbox).not.toBeChecked();
    await kitchenCheckbox.check();
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/departments')
    );
    await page.getByRole('button', { name: 'Crear departamento' }).click();
    const createdResponse = await responsePromise;
    expect(createdResponse.status()).toBe(201);
    const createdDepartment = await createdResponse.json();
    expect(createdDepartment.tieneCocina).toBe(true);
    expect(createdDepartment.porcentajeSeniaRequerida).toBe(20);
    expect(createdDepartment.montoSeniaRequerida).toBe(minimumDeposit);
    await expect(page.getByText('Departamento creado exitosamente.')).toBeVisible();
    const entry = page.locator('tr:visible, div.border.rounded-lg:visible').filter({ hasText: uiDepartmentName }).first();
    await expect(entry).toContainText(complexName);
    await expect(entry).toContainText(`$ ${pricePerNight}`);
    await expect(entry).toContainText('20% del total');
    await expect(entry).toContainText(`$ ${minimumDeposit} fijo ARS`);
    await expect(entry).toContainText('Sí');
    await expect(entry).toContainText('WiFi');
    await expect(entry).toContainText('Pileta');
    await expect(entry).toContainText('Cochera');

    await entry.getByRole('button', { name: 'Editar' }).click();
    const editPanel = page.getByTestId('department-form-panel');
    await expect(editPanel).toBeInViewport();
    await expect(editPanel).toContainText('Modo de edición activo.');
    await expect(page.locator('#department-name')).toBeFocused();
    await expect(kitchenCheckbox).toBeChecked();
    await kitchenCheckbox.uncheck();
    const updateResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/departments/${createdDepartment.id}`)
    );
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const updatedResponse = await updateResponsePromise;
    expect(updatedResponse.status()).toBe(200);
    expect((await updatedResponse.json()).tieneCocina).toBe(false);
    const updateSuccess = page.getByRole('dialog', { name: 'Departamento actualizado con éxito' });
    await expect(updateSuccess).toBeVisible();
    await updateSuccess.getByRole('button', { name: 'Entendido' }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileEntry = page.locator('div.border.rounded-lg:visible').filter({ hasText: uiDepartmentName }).first();
    await expect(mobileEntry).toContainText('WiFi');
    await expect(mobileEntry).toContainText('Pileta');
    await expect(mobileEntry).toContainText('Cochera');
    await mobileEntry.getByRole('button', { name: 'Editar' }).click();
    await expect(editPanel).toBeInViewport();
    await expect(editPanel).toContainText('Modo de edición activo.');
    await expect(page.locator('#department-name')).toBeFocused();
    await page.getByRole('button', { name: 'Cancelar edición' }).click();

    const depositAmount = page.locator('input[formcontrolname="montoSeniaRequerida"]');
    await expect(depositAmount).toHaveValue('');
    await depositAmount.focus();
    await depositAmount.pressSequentially('15000');
    await expect(depositAmount).toHaveValue('15000');

    await page.setViewportSize({ width: 1280, height: 900 });
    const percentageBooking = createBooking('SeñaPorcentaje', 32, 3, 1, 40_000);
    const percentageResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/reservations')
    );
    await createReservation(page, percentageBooking, uiDepartmentName, 'PERCENTAGE');
    const percentageResponse = await percentageResponsePromise;
    const percentageReservation = await percentageResponse.json();
    expect(percentageReservation.estado).toBe('PENDING');
    expect(percentageResponse.request().postDataJSON().tipoSenia).toBe('PERCENTAGE');
    const percentageRow = page.getByRole('row').filter({ hasText: percentageBooking.name });
    await percentageRow.getByRole('button', { name: 'Señar' }).click();
    await expect(page.getByText(/Falta para confirmar:.*8\.000/)).toBeVisible();
    await page.locator('#depositAmount').fill('8000');
    const percentageDepositPromise = page.waitForResponse(response =>
      response.request().method() === 'POST'
        && response.url().endsWith(`/reservations/${percentageReservation.id}/deposit`)
    );
    await page.getByRole('button', { name: 'Aceptar' }).click();
    const percentageDeposit = await percentageDepositPromise;
    expect(percentageDeposit.status()).toBe(200);
    expect((await percentageDeposit.json()).estado).toBe('CONFIRMED');

    const fixedBooking = createBooking('SeñaMontoFijo', 37, 3, 1, 40_000);
    const fixedResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/reservations')
    );
    await createReservation(page, fixedBooking, uiDepartmentName, 'FIXED_AMOUNT');
    const fixedResponse = await fixedResponsePromise;
    const fixedReservation = await fixedResponse.json();
    expect(fixedReservation.estado).toBe('PENDING');
    expect(fixedResponse.request().postDataJSON().tipoSenia).toBe('FIXED_AMOUNT');
    const fixedRow = page.getByRole('row').filter({ hasText: fixedBooking.name });
    await fixedRow.getByRole('button', { name: 'Señar' }).click();
    await expect(page.getByText(/Falta para confirmar:.*24\.000/)).toBeVisible();
    await page.locator('#depositAmount').fill('24000');
    const fixedDepositPromise = page.waitForResponse(response =>
      response.request().method() === 'POST'
        && response.url().endsWith(`/reservations/${fixedReservation.id}/deposit`)
    );
    await page.getByRole('button', { name: 'Aceptar' }).click();
    const fixedDepositResponse = await fixedDepositPromise;
    expect(fixedDepositResponse.status()).toBe(200);
    expect((await fixedDepositResponse.json()).estado).toBe('CONFIRMED');
  });

  test('confirma manualmente una reserva pendiente con aviso y conserva el estado al registrar un pago parcial', async ({ page }) => {
    const booking = createBooking('ConfirmacionManual', 5, 1, 1, 0);
    const reservationId = await createReservation(page, booking, departmentName, 'FIXED_AMOUNT');
    const row = page.getByRole('row').filter({ hasText: booking.name });
    const confirmButton = row.getByRole('button', { name: 'Confirmar', exact: true });

    await expect(row).toContainText('Pendiente');
    await confirmButton.click();
    let dialog = page.getByRole('dialog', { name: 'Confirmar reserva' });
    await expect(dialog).toContainText('64.000');
    await dialog.getByTestId('cancel-manual-confirmation').click();
    await expect(row).toContainText('Pendiente');

    const confirmResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST'
      && response.url().includes(`/reservations/${reservationId}/confirm`)
    );
    await confirmButton.click();
    dialog = page.getByRole('dialog', { name: 'Confirmar reserva' });
    await dialog.getByTestId('confirm-manual-confirmation').click();
    const confirmResponse = await confirmResponsePromise;
    expect(confirmResponse.status()).toBe(200);
    expect((await confirmResponse.json()).estado).toBe('CONFIRMED');
    await expect(row).toContainText('Confirmada');
    await expect(row.getByRole('button', { name: 'Señar' })).toBeVisible();

    await row.getByRole('button', { name: 'Señar' }).click();
    await page.locator('#depositAmount').fill('1000');
    const depositResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST'
      && response.url().endsWith(`/reservations/${reservationId}/deposit`)
    );
    await page.getByRole('button', { name: 'Aceptar' }).click();
    const depositResponse = await depositResponsePromise;
    expect(depositResponse.status()).toBe(200);
    expect((await depositResponse.json()).estado).toBe('CONFIRMED');
    await expect(row).toContainText('Confirmada');
    await expect(row).toContainText(`Recibido: ${formattedMoney(1_000)}`);
  });

  test('bloquea crear una reserva si la seña mínima fija supera el precio total', async ({ page, request }) => {
    const booking = createBooking('MinimoSobreTotal', 42, 1, 1, 0);
    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    await page.locator('input[formcontrolname="firstName"]').fill(booking.firstName);
    await page.locator('input[formcontrolname="lastName"]').fill(booking.lastName);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await page.locator('input[formcontrolname="fechaCheckIn"]').fill(booking.checkInDate);
    await page.locator('input[formcontrolname="cantidadNoches"]').fill('1');
    await selectDepartment(page, departmentName);
    await page.locator('select[formcontrolname="tipoSenia"]').selectOption('FIXED_AMOUNT');
    await page.locator('input[formcontrolname="precioTotal"]').fill('60000');

    await expect(page.getByText('La seña mínima no puede superar el precio total de la reserva.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Crear reserva' })).toBeDisabled();

    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const apiResponse = await request.post('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        firstName: booking.firstName,
        lastName: booking.lastName,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1123456789',
        cantidadPersonas: 1,
        cantidadVehiculos: 0,
        fechaCheckIn: booking.checkInDate,
        fechaCheckOut: addDays(booking.checkInDate, 1),
        ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        departmentId,
        precioTotal: 60_000,
        montoSenia: 0,
        tipoSenia: 'FIXED_AMOUNT'
      }
    });
    expect(apiResponse.status()).toBe(400);
    expect(await apiResponse.text()).toContain('La seña mínima no puede superar el precio total de la reserva.');
  });

  test('bloquea el selector de seña y aplica la única modalidad configurada', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const modes = [
      { type: 'PERCENTAGE' as const, label: 'SoloPorcentaje' },
      { type: 'FIXED_AMOUNT' as const, label: 'SoloMontoFijo' }
    ];

    for (const mode of modes) {
      const name = `${mode.label} ${Date.now()}`;
      await createDepartmentForScenario(request, token!, name, pricePerNight, mode.type);
      await page.goto('/#/dashboard/reservations');
      await page.reload();
      await page.getByTestId('toggle-reservation-form').click();
      await selectDepartment(page, name);
      const depositTypeSelector = page.locator('select[formcontrolname="tipoSenia"]');
      await expect(depositTypeSelector).toBeDisabled();
      await expect(depositTypeSelector.locator('option')).toHaveCount(1);
      await expect(depositTypeSelector).toHaveValue(mode.type);

      const booking = createBooking(`${mode.label} Reserva`, 45, 1, 1, 0);
      const createResponsePromise = page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url().endsWith('/reservations')
      );
      await createReservation(page, booking, name, mode.type);
      const createResponse = await createResponsePromise;
      expect(createResponse.request().postDataJSON().tipoSenia).toBe(mode.type);
      expect((await createResponse.json()).tipoSenia).toBe(mode.type);
      await expect(page.getByRole('row').filter({ hasText: booking.name })).toContainText('Pendiente');
    }
  });

  test('al editar hacia un departamento de modalidad única adopta y persiste ese tipo', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const percentageDepartment = `Solo porcentaje edición ${Date.now()}`;
    await createDepartmentForScenario(
      request, token!, percentageDepartment, 100_000, 'PERCENTAGE'
    );
    const booking = createBooking('EdicionModalidadUnica', 7, 3, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking, departmentName, 'FIXED_AMOUNT');
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, percentageDepartment);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    const dialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    const typeSelector = page.locator('select[formcontrolname="tipoSenia"]');
    await expect(typeSelector).toHaveValue('PERCENTAGE');
    await expect(typeSelector).toBeDisabled();
    await dialog.getByTestId('custom-deposit-minimum').fill('32000');
    const updatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();
    const response = await updatePromise;
    expect(response.status()).toBe(200);
    const updated = await response.json();
    expect(updated.tipoSenia).toBe('PERCENTAGE');
    expect(updated.montoSeniaMinimaAcordada).toBe(32_000);

    await page.reload();
    const reloadedRow = page.getByRole('row').filter({ hasText: booking.name });
    await reloadedRow.getByRole('button', { name: 'Editar' }).click();
    await expect(page.locator('select[formcontrolname="tipoSenia"]')).toHaveValue('PERCENTAGE');
  });

  test('bloquea editar el check-in a una fecha pasada y la API rechaza el cambio', async ({ page, request }) => {
    const booking = createBooking('EdicionFechaPasada', 2, 1, 1, 0);
    const reservationId = await createReservation(page, booking, departmentName, 'FIXED_AMOUNT');
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await row.getByRole('button', { name: 'Editar' }).click();

    const checkIn = page.locator('input[formcontrolname="fechaCheckIn"]');
    await checkIn.fill(addDays(baseDate, -1));
    await checkIn.blur();
    await expect(checkIn).toHaveClass(/border-red-500/);
    await expect(page.getByText('El check-in debe ser hoy o una fecha posterior según el calendario local de este dispositivo.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();

    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const apiResponse = await request.put(`http://localhost:8081/api/v1/reservations/${reservationId}`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        departmentId,
        fechaCheckIn: addDays(baseDate, -1),
        fechaCheckOut: addDays(baseDate, 1),
        ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        firstName: booking.firstName,
        lastName: booking.lastName,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1123456789',
        cantidadPersonas: booking.people,
        cantidadVehiculos: 0,
        precioTotal: pricePerNight,
        tipoSenia: 'FIXED_AMOUNT',
        estado: 'PENDING'
      }
    });
    expect(apiResponse.status()).toBe(400);
    expect(await apiResponse.text()).toContain('No se editan reservas con una fecha de check-in pasada');
  });

  test('impide quitar un departamento con reservas activas y conserva el historial al archivarlo', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const archivedDepartment = await createDepartmentForScenario(
      request, token!, `Departamento para archivar ${Date.now()}`, pricePerNight
    );
    const bookingName = `Reserva histórica ${Date.now()}`;
    const checkIn = addDays(baseDate, 24);
    const reservationResponse = await request.post('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        firstName: 'Huésped',
        lastName: bookingName,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1123456789',
        cantidadPersonas: 1,
        cantidadVehiculos: 0,
        fechaCheckIn: checkIn,
        fechaCheckOut: addDays(checkIn, 2),
        ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        departmentId: archivedDepartment.id,
        precioTotal: pricePerNight * 2,
        montoSenia: 0
      }
    });
    expect(reservationResponse.status(), await reservationResponse.text()).toBe(201);
    const reservation = await reservationResponse.json();

    await page.goto('/#/dashboard/departments');
    let departmentEntry = page.locator('tr:visible, div.border.rounded-lg:visible')
      .filter({ hasText: archivedDepartment.nombre }).first();
    page.once('dialog', dialog => dialog.accept());
    await departmentEntry.getByRole('button', { name: 'Eliminar' }).click();
    await expect(page.getByText(/No se puede eliminar el departamento/i)).toBeVisible();
    await page.getByRole('button', { name: 'Entendido' }).click();

    const cancelResponse = await request.delete(`http://localhost:8081/api/v1/reservations/${reservation.id}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(cancelResponse.status()).toBe(204);

    await page.reload();
    departmentEntry = page.locator('tr:visible, div.border.rounded-lg:visible')
      .filter({ hasText: archivedDepartment.nombre }).first();
    page.once('dialog', dialog => dialog.accept());
    await departmentEntry.getByRole('button', { name: 'Eliminar' }).click();
    await expect(page.getByText(/Departamento archivado/)).toBeVisible();
    await expect(page.locator('tr:visible, div.border.rounded-lg:visible')
      .filter({ hasText: archivedDepartment.nombre })).toHaveCount(0);

    const departmentsResponse = await request.get('http://localhost:8081/api/v1/departments', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(departmentsResponse.status()).toBe(200);
    expect((await departmentsResponse.json()).some((item: { id: number }) => item.id === archivedDepartment.id)).toBe(false);

    const reservationsResponse = await request.get('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(reservationsResponse.status()).toBe(200);
    expect((await reservationsResponse.json()).some((item: { id: number }) => item.id === reservation.id)).toBe(true);

    const rejectedReservationResponse = await request.post('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        firstName: 'Huésped',
        lastName: `Intento nuevo ${Date.now()}`,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1123456789',
        cantidadPersonas: 1,
        cantidadVehiculos: 0,
        fechaCheckIn: addDays(baseDate, 28),
        fechaCheckOut: addDays(baseDate, 30),
        ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        departmentId: archivedDepartment.id,
        precioTotal: pricePerNight * 2,
        montoSenia: 0
      }
    });
    expect(rejectedReservationResponse.status()).not.toBe(201);

    await page.goto('/#/dashboard/reservations');
    await expect(page.locator('select[formcontrolname="departmentId"] option')
      .filter({ hasText: archivedDepartment.nombre })).toHaveCount(0);
  });

  test('pausa un departamento con reservas futuras, alerta al owner y marca sus reservas', async ({ page, request }) => {
    const pausedDepartmentName = `Departamento pausado ${Date.now()}`;
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const complexesResponse = await request.get('http://localhost:8081/api/v1/complexs/myComplexs', {
      headers: { Authorization: `Bearer ${token}` }
    });
    expect(complexesResponse.status()).toBe(200);
    const complexes = await complexesResponse.json();
    const complex = complexes.find((item: { nombre: string }) => item.nombre === complexName);
    expect(complex?.id).toBeTruthy();

    const departmentResponse = await request.post('http://localhost:8081/api/v1/departments', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        nombre: pausedDepartmentName,
        numeroHabitaciones: 1,
        precioPorNoche: pricePerNight,
        porcentajeSeniaRequerida: 0,
        baseCalculoSenia: 'RESERVATION_TOTAL',
        tamañoM2: 40,
        incluyeCochera: false,
        incluyeDesayuno: false,
        tieneCocina: false,
        tieneWifi: true,
        tienePileta: false,
        complexId: complex.id
      }
    });
    expect(departmentResponse.status(), await departmentResponse.text()).toBe(201);
    const department = await departmentResponse.json();
    const booking = createBooking('Reserva departamento pausado', 15, 2);
    await createReservation(page, booking, pausedDepartmentName);

    await page.goto('/#/dashboard/departments');
    const departmentRow = page.locator('tr:visible, div.border.rounded-lg:visible')
      .filter({ hasText: pausedDepartmentName }).first();
    await departmentRow.getByRole('button', { name: 'Pausar' }).click();
    const confirmationDialog = page.getByRole('dialog', { name: `Pausar ${pausedDepartmentName}` });
    await expect(confirmationDialog).toContainText(booking.name);
    await expect(confirmationDialog).toContainText(booking.checkInDate);
    await expect(confirmationDialog).toContainText('deberás respetar');

    const pauseResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/departments/${department.id}/pause`)
    );
    await confirmationDialog.getByRole('button', { name: 'Confirmar pausa' }).click();
    expect((await pauseResponsePromise).status()).toBe(200);
    await expect(departmentRow).toContainText('Pausado');
    await expect(departmentRow.getByRole('button', { name: 'Reactivar' })).toBeVisible();

    await page.goto('/#/dashboard/reservations');
    const reservationRow = page.getByRole('row').filter({ hasText: booking.name });
    await expect(reservationRow).toHaveClass(/reservation-attention/);
    const pausedReservationOption = page.locator('select[formcontrolname="departmentId"] option')
      .filter({ hasText: pausedDepartmentName });
    await expect(pausedReservationOption).toBeDisabled();

    await page.goto('/#/dashboard/check-in');
    const expressDepartmentOption = page.locator('select[formcontrolname="departmentId"] option')
      .filter({ hasText: pausedDepartmentName });
    await expect(expressDepartmentOption).toBeDisabled();
    await page.getByRole('button', { name: 'Retroactivo' }).click();
    const retroactiveDepartmentOption = page.locator('select[formcontrolname="departmentId"] option')
      .filter({ hasText: pausedDepartmentName });
    await expect(retroactiveDepartmentOption).toBeEnabled();

    await page.goto('/#/dashboard/departments');
    const pausedRow = page.locator('tr:visible, div.border.rounded-lg:visible')
      .filter({ hasText: pausedDepartmentName }).first();
    await pausedRow.getByRole('button', { name: 'Reactivar' }).click();
    await expect(pausedRow.getByRole('button', { name: 'Pausar' })).toBeVisible();
  });

  test('crea y lista una reserva pendiente, y recalcula fechas, noches y total', async ({ page }) => {
    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    const checkIn = page.locator('input[formcontrolname="fechaCheckIn"]');
    const checkOut = page.locator('input[formcontrolname="fechaCheckOut"]');
    const nights = page.locator('input[formcontrolname="cantidadNoches"]');
    const total = page.locator('input[formcontrolname="precioTotal"]');
    await expect(checkIn).toHaveValue(baseDate);
    await expect(checkOut).toHaveValue(addDays(baseDate, 1));
    await expect(nights).toHaveValue('1');
    await selectDepartment(page, departmentName);
    await expect(total).toHaveValue(String(pricePerNight));

    await checkIn.fill(addDays(baseDate, 1));
    await checkOut.fill(addDays(baseDate, 3));
    await expect(checkOut).toHaveValue(addDays(baseDate, 3));
    await expect(nights).toHaveValue('2');
    await expect(total).toHaveValue(String(pricePerNight * 2));
    await checkOut.fill(addDays(baseDate, 4));
    await expect(checkIn).toHaveValue(addDays(baseDate, 1));
    await expect(nights).toHaveValue('3');
    await expect(total).toHaveValue(String(pricePerNight * 3));
    await nights.fill('2');
    await expect(checkOut).toHaveValue(addDays(baseDate, 3));
    await expect(total).toHaveValue(String(pricePerNight * 2));

    const booking = createBooking('Pendiente', 4, 3, 2, 0);
    await createReservation(page, booking);
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await expect(row).toContainText(departmentName);
    await expect(row).toContainText('2 personas');
    await expect(row).toContainText('Pendiente');
    await expect(row).toContainText('$ 0');
    await expect(row.getByRole('button', { name: 'Señar' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Cancelar' })).toBeVisible();
  });

  test('rechaza un check-in anterior al calendario local en frontend y backend', async ({ page, request }) => {
    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    const ownerTimeZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    const deviceToday = await page.evaluate(() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    });
    const yesterday = addDays(deviceToday, -1);
    await page.locator('input[formcontrolname="firstName"]').fill('Huésped');
    await page.locator('input[formcontrolname="lastName"]').fill(`Fecha pasada ${Date.now()}`);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await selectDepartment(page, departmentName);

    const checkIn = page.locator('input[formcontrolname="fechaCheckIn"]');
    await checkIn.fill(yesterday);
    await checkIn.blur();

    await expect(checkIn).toHaveAttribute('min', deviceToday);
    await expect(checkIn).toHaveClass(/border-red-500/);
    await expect(page.getByText(/hoy o una fecha posterior según el calendario local/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Crear reserva' })).toBeDisabled();

    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const response = await request.post('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        firstName: 'Huésped',
        lastName: `Rechazo API ${Date.now()}`,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1123456789',
        cantidadPersonas: 1,
        cantidadVehiculos: 0,
        fechaCheckIn: yesterday,
        fechaCheckOut: deviceToday,
        ownerTimeZone,
        departmentId,
        precioTotal: pricePerNight,
        montoSenia: 0
      }
    });
    expect(response.status()).toBe(400);
    expect(await response.text()).toMatch(/fechas pasadas según la fecha local/i);
  });

  test('una reserva pagada sigue confirmada hasta el check-in y luego queda completada', async ({ page }) => {
    const booking = createBooking('PagoCompletoAntes', 0, 1, 1, pricePerNight);
    await createReservation(page, booking);
    const reservationRow = page.getByRole('row').filter({ hasText: booking.name });
    await expect(reservationRow).toContainText('Confirmada');

    const tenant = { firstName: 'Huésped', lastName: `PagoCompleto${Date.now()}` };
    await checkInFromReservation(page, booking, [tenant], 0);
    await page.goto('/#/dashboard/reservations');
    await expect(reservationRow).toContainText('Completada');
  });

  test('edita la duración de una reserva conservando al reservante y los pagos', async ({ page }) => {
    const booking = createBooking('EdicionDuracion', 40, 3, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking);
    const row = page.getByRole('row').filter({ hasText: booking.name });

    await row.getByRole('button', { name: 'Editar' }).click();
    const editPanel = page.getByTestId('reservation-form-panel');
    await expect(editPanel).toBeInViewport();
    await expect(editPanel).toContainText('Modo de edición activo.');
    const firstName = page.locator('input[formcontrolname="firstName"]');
    const lastName = page.locator('input[formcontrolname="lastName"]');
    const phoneNumber = page.locator('input[formcontrolname="phoneNumber"]');
    await expect(firstName).toHaveValue(booking.firstName);
    await expect(lastName).toHaveValue(booking.lastName);
    await expect(phoneNumber).toHaveValue('1123456789');
    await expect(firstName).toBeDisabled();
    await expect(lastName).toBeDisabled();
    await expect(phoneNumber).toBeEnabled();
    await expect(page.locator('input[formcontrolname="montoSenia"]')).toHaveJSProperty('readOnly', true);

    await page.locator('input[formcontrolname="cantidadNoches"]').fill('4');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('2');
    await page.locator('input[formcontrolname="cantidadVehiculos"]').fill('1');
    await expect(page.locator('input[formcontrolname="fechaCheckOut"]')).toHaveValue(
      addDays(booking.checkInDate, 4)
    );
    await expect(page.locator('input[formcontrolname="precioTotal"]')).toHaveValue('320000');

    let updateRequestCount = 0;
    page.on('request', request => {
      if (request.method() === 'PUT' && request.url().endsWith(`/reservations/${reservationId}`)) updateRequestCount += 1;
    });
    await phoneNumber.fill('1133334444');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    let phoneDialog = page.getByRole('dialog', { name: 'Confirmar cambio de teléfono' });
    await expect(phoneDialog).toContainText('1123456789');
    await expect(phoneDialog).toContainText('1133334444');
    await phoneDialog.getByTestId('cancel-phone-replacement').click();
    await expect(phoneNumber).toHaveValue('1123456789');
    await expect(page.locator('input[formcontrolname="cantidadNoches"]')).toHaveValue('4');
    await expect(page.locator('input[formcontrolname="cantidadPersonas"]')).toHaveValue('2');
    await expect(page.locator('input[formcontrolname="cantidadVehiculos"]')).toHaveValue('1');
    expect(updateRequestCount).toBe(0);

    await phoneNumber.fill('1133334444');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    phoneDialog = page.getByRole('dialog', { name: 'Confirmar cambio de teléfono' });
    await expect(phoneDialog).toBeVisible();
    await page.route(`**/reservations/${reservationId}`, async route => {
      if (route.request().method() === 'PUT') await new Promise(resolve => setTimeout(resolve, 400));
      await route.continue();
    });
    const updatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await phoneDialog.getByTestId('confirm-phone-replacement').click();
    const savingButton = page.getByRole('button', { name: 'Guardando reserva…' });
    await expect(savingButton).toBeVisible();
    await expect(savingButton).toBeDisabled();
    const response = await updatePromise;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).not.toHaveProperty('montoSenia');
    expect(response.request().postDataJSON().phoneNumber).toBe('1133334444');
    const updated = await response.json();
    expect(updated.firstName).toBe(booking.firstName);
    expect(updated.lastName).toBe(booking.lastName);
    expect(updated.phoneNumber).toBe('1133334444');
    expect(updated.precioTotal).toBe(320_000);
    expect(updated.montoSenia).toBe(minimumDeposit);
    expect(updated.cantidadPersonas).toBe(2);
    expect(updated.cantidadVehiculos).toBe(1);
    expect(updated.estado).toBe('CONFIRMED');
    const successDialog = page.getByRole('dialog', { name: 'Reserva editada exitosamente' });
    await expect(successDialog).toBeVisible();
    await successDialog.getByRole('button', { name: 'Entendido' }).click();
    await expect(row).toContainText('Confirmada');
    await expect(row).toContainText(formattedReservationTotal(320_000));
    await expect(row).toContainText(`Recibido: $ ${new Intl.NumberFormat('es-AR').format(minimumDeposit)}`);
    await expect(row).toContainText('Devuelto: $ 0');
    await expect(row).toContainText(`Neto: $ ${new Intl.NumberFormat('es-AR').format(minimumDeposit)}`);
  });

  test('cambiar a Suite Familiar permite aceptar el nuevo total y completar el mínimo de seña', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const suiteName = `Suite Familiar ${Date.now()}`;
    await createDepartmentForScenario(request, token!, suiteName, 100_000);
    const booking = createBooking('CambioSuiteNuevo', 5, 3, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking);
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, suiteName);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    const dialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await expect(dialog).toContainText('240.000');
    await expect(dialog).toContainText('300.000');
    await expect(dialog).toContainText('80.000');
    await expect(page.locator('select[name="editReservationStatus"]')).toHaveValue('PENDING');
    await dialog.getByTestId('custom-deposit-minimum').fill('80000');

    const updatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();
    const updateResponse = await updatePromise;
    expect(updateResponse.status()).toBe(200);
    const updated = await updateResponse.json();
    expect(updated.precioTotal).toBe(300_000);
    expect(updated.montoSenia).toBe(minimumDeposit);
    expect(updated.montoSeniaMinimaAcordada).toBe(80_000);
    expect(updated.estado).toBe('PENDING');
    const successDialog = page.getByRole('dialog', { name: 'Reserva editada exitosamente' });
    await expect(successDialog).toBeVisible();
    await successDialog.getByRole('button', { name: 'Entendido' }).click();
    await expect(row).toContainText('Pendiente');

    await row.getByRole('button', { name: 'Señar' }).click();
    await expect(page.getByText(/Falta para confirmar:.*16\.000/)).toBeVisible();
    await page.locator('#depositAmount').fill('16000');
    const depositPromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/reservations/${reservationId}/deposit`)
    );
    await page.getByRole('button', { name: 'Aceptar' }).click();
    expect((await depositPromise).status()).toBe(200);
    await expect(row).toContainText('Confirmada');
    await expect(row).toContainText(formattedReservationTotal(300_000));
  });

  test('cambiar de departamento permite conservar el precio y mínimo anteriores', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const suiteName = `Suite Familiar anterior ${Date.now()}`;
    await createDepartmentForScenario(request, token!, suiteName, 100_000);
    const booking = createBooking('CambioSuiteAnterior', 5, 3, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking);
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, suiteName);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    const dialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await page.getByRole('radio', { name: /Mantener el total anterior/ }).check();
    await dialog.getByTestId('custom-deposit-minimum').fill('64000');
    await expect(dialog).toContainText('Mínimo aplicable: 64.000');
    await expect(page.locator('select[name="editReservationStatus"]')).toHaveValue('CONFIRMED');
    const updatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();
    const updateResponse = await updatePromise;
    expect(updateResponse.status()).toBe(200);
    const updated = await updateResponse.json();
    expect(updated.precioTotal).toBe(240_000);
    expect(updated.montoSenia).toBe(minimumDeposit);
    expect(updated.montoSeniaMinimaAcordada).toBe(64_000);
    expect(updated.estado).toBe('CONFIRMED');
    await expect(row).toContainText('Confirmada');
  });

  test('un precio manual intermedio permite elegir el mínimo y el estado de la reserva', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const suiteName = `Suite Familiar manual ${Date.now()}`;
    await createDepartmentForScenario(request, token!, suiteName, 100_000);
    const booking = createBooking('CambioSuiteManual', 5, 3, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking);
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, suiteName);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    const dialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await page.getByRole('radio', { name: /Ingresar otro importe acordado/ }).check();
    await page.getByLabel('Precio manual de la edición').fill('270000');
    await dialog.getByTestId('custom-deposit-minimum').fill('72000');
    await expect(page.locator('select[name="editReservationStatus"]')).toHaveValue('PENDING');
    await page.locator('select[name="editReservationStatus"]').selectOption('CONFIRMED');
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();

    const manualConfirmationDialog = page.getByRole('dialog', { name: 'Confirmar reserva' });
    await expect(manualConfirmationDialog).toContainText('8.000');
    const updatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await manualConfirmationDialog.getByTestId('confirm-manual-confirmation').click();
    const updateResponse = await updatePromise;
    expect(updateResponse.status()).toBe(200);
    const updated = await updateResponse.json();
    expect(updated.precioTotal).toBe(270_000);
    expect(updated.montoSenia).toBe(minimumDeposit);
    expect(updated.montoSeniaMinimaAcordada).toBe(72_000);
    expect(updated.estado).toBe('CONFIRMED');
  });

  test('bloquea un precio manual fuera del rango al cambiar departamento', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const newDepartment = await createDepartmentForScenario(
      request,
      token!,
      `Suite Fuera de Rango ${Date.now()}`,
      100_000
    );
    const booking = createBooking('PrecioFueraDeRango', 60, 3, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking);
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, newDepartment.nombre);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();

    const dialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await dialog.getByRole('radio', { name: /Ingresar otro importe acordado/ }).check();
    await page.getByLabel('Precio manual de la edición').fill('200000');
    await dialog.getByTestId('custom-deposit-minimum').fill('70000');
    let updateRequestCount = 0;
    page.on('request', outgoingRequest => {
      if (outgoingRequest.method() === 'PUT' && outgoingRequest.url().endsWith(`/reservations/${reservationId}`)) {
        updateRequestCount += 1;
      }
    });
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();

    await expect(dialog).toContainText('El precio manual debe quedar entre el total anterior y el nuevo cálculo.');
    await expect(page.getByLabel('Precio manual de la edición')).toHaveClass(/border-red-500/);
    expect(updateRequestCount).toBe(0);

    await page.getByLabel('Precio manual de la edición').fill('500000');
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();
    await expect(dialog).toContainText('El precio manual debe quedar entre el total anterior y el nuevo cálculo.');
    await expect(page.getByLabel('Precio manual de la edición')).toHaveClass(/border-red-500/);
    expect(updateRequestCount).toBe(0);

    for (const invalidPrice of [200_000, 500_000]) {
      const apiResponse = await request.put(`http://localhost:8081/api/v1/reservations/${reservationId}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: {
        departmentId: newDepartment.id,
        fechaCheckIn: booking.checkInDate,
        fechaCheckOut: addDays(booking.checkInDate, booking.nights),
        ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        firstName: booking.firstName,
        lastName: booking.lastName,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1123456789',
        cantidadPersonas: booking.people,
        cantidadVehiculos: 0,
        precioTotal: invalidPrice,
        montoSeniaMinimaAcordada: 70_000,
        tipoSenia: 'FIXED_AMOUNT',
        estado: 'PENDING'
        }
      });
      expect(apiResponse.status()).toBe(400);
      expect(await apiResponse.text()).toContain('El precio manual debe quedar entre el total anterior y el nuevo cálculo del departamento.');
    }
  });

  test('registra una devolución parcial al reducir el total de una reserva', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const lowerPriceDepartment = `Departamento $50.000 ${Date.now()}`;
    await createDepartmentForScenario(request, token!, lowerPriceDepartment, 50_000, 'FIXED_AMOUNT', 40_000);
    const booking = createBooking('EdicionConDevolucion', 55, 1, 1, minimumDeposit);
    const reservationId = await createReservation(page, booking, departmentName, 'FIXED_AMOUNT');
    const row = page.getByRole('row').filter({ hasText: booking.name });
    await expect(row).toContainText('Confirmada');

    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, lowerPriceDepartment);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const priceDialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await expect(priceDialog).toContainText('80.000');
    await expect(priceDialog).toContainText('50.000');
    await priceDialog.getByTestId('custom-deposit-minimum').fill('42000');
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();

    const refundDialog = page.getByRole('dialog', { name: 'Registrar devolución por cambio de precio' });
    await expect(refundDialog).toContainText('14.000');
    await refundDialog.getByTestId('edit-refund-amount').fill('5000');
    const updatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await refundDialog.getByTestId('confirm-edit-refund').click();
    const response = await updatePromise;
    expect(response.status()).toBe(200);
    const updateRequest = response.request().postDataJSON();
    expect(updateRequest.montoSenia).toBeUndefined();
    expect(updateRequest.montoSeniaDevueltaAdicional).toBe(5_000);
    const updated = await response.json();
    expect(updated.precioTotal).toBe(50_000);
    expect(updated.montoSenia).toBe(minimumDeposit);
    expect(updated.montoSeniaDevuelta).toBe(5_000);
    expect(updated.montoSeniaNeta).toBe(minimumDeposit - 5_000);
    expect(updated.montoSeniaMinimaAcordada).toBe(42_000);
    expect(updated.estado).toBe('CONFIRMED');
    await expect(row).toContainText('Recibido: $ 64.000');
    await expect(row).toContainText('Devuelto: $ 5.000');
    await expect(row).toContainText('Neto: $ 59.000');
  });

  test('permite completar el saldo neto luego de registrar una devolución parcial', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const lowerPriceDepartment = `Departamento para devolución ${Date.now()}`;
    await createDepartmentForScenario(request, token!, lowerPriceDepartment, 70_000, 'FIXED_AMOUNT', 60_000);
    const booking = createBooking('PagoDespuesDevolucion', 9, 1, 1, pricePerNight);
    const reservationId = await createReservation(page, booking, departmentName, 'FIXED_AMOUNT');
    const row = page.getByRole('row').filter({ hasText: booking.name });

    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, lowerPriceDepartment);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const lowerPriceDialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await lowerPriceDialog.getByTestId('custom-deposit-minimum').fill('60000');
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();
    const refundDialog = page.getByRole('dialog', { name: 'Registrar devolución por cambio de precio' });
    const refundAmount = refundDialog.getByTestId('edit-refund-amount');
    await expect(refundAmount).toHaveAttribute('max', '10000');
    let updateRequestCount = 0;
    page.on('request', outgoingRequest => {
      if (outgoingRequest.method() === 'PUT' && outgoingRequest.url().endsWith(`/reservations/${reservationId}`)) {
        updateRequestCount += 1;
      }
    });
    await refundAmount.fill('10001');
    await refundDialog.getByTestId('confirm-edit-refund').click();
    await expect(refundDialog.getByRole('alert')).toContainText('La devolución no puede superar el excedente');
    expect(updateRequestCount).toBe(0);

    await refundAmount.fill('10000');
    const firstUpdatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await refundDialog.getByTestId('confirm-edit-refund').click();
    const firstUpdate = await firstUpdatePromise;
    expect(firstUpdate.status()).toBe(200);
    expect((await firstUpdate.json()).montoSeniaNeta).toBe(70_000);
    const firstSuccessDialog = page.getByRole('dialog', { name: 'Reserva editada exitosamente' });
    await expect(firstSuccessDialog).toBeVisible();
    await firstSuccessDialog.getByRole('button', { name: 'Entendido' }).click();

    await row.getByRole('button', { name: 'Editar' }).click();
    await selectDepartment(page, departmentName);
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const restorePriceDialog = page.getByRole('dialog', { name: 'Cambio de departamento y precio' });
    await restorePriceDialog.getByTestId('custom-deposit-minimum').fill(String(minimumDeposit));
    const restoreUpdatePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${reservationId}`)
    );
    await page.getByRole('button', { name: 'Confirmar precio y guardar' }).click();
    const restoreUpdate = await restoreUpdatePromise;
    expect(restoreUpdate.status()).toBe(200);
    const restoreSuccessDialog = page.getByRole('dialog', { name: 'Reserva editada exitosamente' });
    await expect(restoreSuccessDialog).toBeVisible();
    await restoreSuccessDialog.getByRole('button', { name: 'Entendido' }).click();

    await row.getByRole('button', { name: 'Señar' }).click();
    const depositDialog = page.getByRole('dialog', { name: 'Registrar seña' });
    await expect(depositDialog).toContainText('Neto recibido: $70.000.');
    const depositAmount = depositDialog.locator('input[name="depositAmount"]');
    await expect(depositAmount).toHaveAttribute('max', '10000');
    await depositAmount.fill('10000');
    const depositPromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/reservations/${reservationId}/deposit`)
    );
    await depositDialog.getByRole('button', { name: 'Aceptar' }).click();
    const depositResponse = await depositPromise;
    expect(depositResponse.status()).toBe(200);
    const updated = await depositResponse.json();
    expect(updated.montoSenia).toBe(90_000);
    expect(updated.montoSeniaDevuelta).toBe(10_000);
    expect(updated.montoSeniaNeta).toBe(80_000);
    expect(updated.estado).toBe('CONFIRMED');

    await expect(row).toContainText('Neto: $ 80.000');
    await cancelReservation(page, row, true, 90_000, 5_000);
    await expect(row).toContainText('Cancelada');
    await expect(row).toContainText('Devuelto: $ 15.000');
    await expect(row).toContainText('Neto: $ 75.000');
  });

  test('cancela reservas con y sin seña, conserva el historial pagado', async ({ page }) => {
    const noDepositBooking = createBooking('CancelarSinSenia', 10, 1, 1, 0);
    await createReservation(page, noDepositBooking);
    const noDepositRow = page.getByRole('row').filter({ hasText: noDepositBooking.name });
    await expect(noDepositRow).toContainText('Pendiente');
    await cancelReservation(page, noDepositRow, false);
    await expect(noDepositRow).toContainText('Pendiente');
    await expect(noDepositRow.getByRole('button', { name: 'Cancelar' })).toBeVisible();
    await cancelReservation(page, noDepositRow, true);
    await expect(noDepositRow).toContainText('Cancelada');
    await expect(noDepositRow).toContainText('$ 0');

    const paidBooking = createBooking('CancelarConSenia', 20, 1, 1, minimumDeposit);
    await createReservation(page, paidBooking);
    const paidRow = page.getByRole('row').filter({ hasText: paidBooking.name });
    await expect(paidRow).toContainText('Confirmada');
    await expect(paidRow).toContainText(`$ ${new Intl.NumberFormat('es-AR').format(minimumDeposit)}`);
    await cancelReservation(page, paidRow, false, minimumDeposit);
    await expect(paidRow).toContainText('Confirmada');
    await expect(paidRow).toContainText('Recibido: $ 64.000');
    await cancelReservation(page, paidRow, true, minimumDeposit, 20_000);
    await expect(paidRow).toContainText('Cancelada');
    await expect(paidRow).toContainText(`Recibido: $ ${new Intl.NumberFormat('es-AR').format(minimumDeposit)}`);
    await expect(paidRow).toContainText('Devuelto: $ 20.000');
    await expect(paidRow).toContainText('Neto: $ 44.000');

    const replacementBooking = createBooking('ReemplazoCanceladaConfirmada', 20, 1, 1, 0);
    await createReservation(page, replacementBooking);
    await expect(page.getByRole('row').filter({ hasText: replacementBooking.name })).toContainText('Pendiente');
  });

  test('libera las fechas y permite una nueva reserva después de cancelar la anterior', async ({ page }) => {
    const original = createBooking('CancelacionLibera', 22, 2, 1, 0);
    await createReservation(page, original);
    const originalRow = page.getByRole('row').filter({ hasText: original.name });
    await cancelReservation(page, originalRow, true);
    await expect(originalRow).toContainText('Cancelada');

    const replacement = createBooking('ReemplazoReserva', 22, 2, 1, 0);
    await createReservation(page, replacement);
    await expect(page.getByRole('row').filter({ hasText: replacement.name })).toContainText('Pendiente');
    await expect(page.getByRole('dialog', { name: 'Revisemos la disponibilidad' })).toBeHidden();
  });

  test('acumula abonos de seña y confirma al alcanzar el mínimo', async ({ page }) => {
    const booking = createBooking('Abonos', 30, 2, 1, 0);
    await createReservation(page, booking, departmentName, 'FIXED_AMOUNT');
    const row = page.getByRole('row').filter({ hasText: booking.name });

    await row.getByRole('button', { name: 'Señar' }).click();
    let dialog = page.getByRole('dialog', { name: 'Registrar seña' });
    await expect(dialog).toContainText('Falta para confirmar: $64.000');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(row).toContainText('$ 0');

    await row.getByRole('button', { name: 'Señar' }).click();
    dialog = page.getByRole('dialog', { name: 'Registrar seña' });
    await dialog.locator('input[name="depositAmount"]').fill('20000');
    await expect(dialog).toContainText('Falta para confirmar: $44.000');
    await dialog.getByRole('button', { name: 'Aceptar' }).click();
    await expect(row).toContainText('Pendiente');
    await expect(row).toContainText(formattedMoney(20_000));

    await row.getByRole('button', { name: 'Señar' }).click();
    dialog = page.getByRole('dialog', { name: 'Registrar seña' });
    await dialog.locator('input[name="depositAmount"]').fill('44000');
    await expect(dialog).toContainText('Falta para confirmar: $0');
    await dialog.getByRole('button', { name: 'Aceptar' }).click();
    await expect(row).toContainText('Confirmada');
    await expect(row).toContainText(formattedMoney(minimumDeposit));
  });

  test('calcula la seña porcentual sobre el precio total de varias noches', async ({ page }) => {
    const booking = createBooking('PorcentajeVariasNoches', 32, 2, 1, 0);
    await createReservation(page, booking, departmentName, 'PERCENTAGE');
    const row = page.getByRole('row').filter({ hasText: booking.name });

    await row.getByRole('button', { name: 'Señar' }).click();
    const dialog = page.getByRole('dialog', { name: 'Registrar seña' });
    await expect(dialog).toContainText('Falta para confirmar: $128.000');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(row).toContainText('Pendiente');
  });

  test('precarga dos inquilinos y confirma cambios en la cantidad antes del check-in', async ({ page }) => {
    const booking = createBooking('DosInquilinos', 0, 3, 2, minimumDeposit);
    await createReservation(page, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    await selectCheckInCondition(page, 'GOOD');
    const cards = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg');
    await expect(cards).toHaveCount(2);
    await fillTenantCard(page, 0, { firstName: 'Lucía', lastName: 'Fernández' }, 'lucia');
    await fillTenantCard(page, 1, { firstName: 'Pablo', lastName: 'Suárez' }, 'pablo');

    await page.getByRole('button', { name: /Agregar inquilino/ }).click();
    let countDialog = page.getByRole('dialog', { name: 'Diferencia en cantidad de inquilinos' });
    await expect(countDialog).toContainText('La reserva propone 2 personas');
    await expect(countDialog).toContainText('check-in quedaría con 3 personas');
    await countDialog.getByRole('button', { name: 'Cancelar acción' }).click();
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0).locator('input[formcontrolname="firstName"]')).toHaveValue('Lucía');
    await expect(cards.nth(1).locator('input[formcontrolname="firstName"]')).toHaveValue('Pablo');

    await page.getByRole('button', { name: /Agregar inquilino/ }).click();
    countDialog = page.getByRole('dialog', { name: 'Diferencia en cantidad de inquilinos' });
    await countDialog.getByRole('button', { name: 'Proceder de todas formas' }).click();
    await expect(cards).toHaveCount(3);
    await fillTenantCard(page, 2, { firstName: 'Prueba', lastName: 'Temporal' }, 'temporal');
    await cards.nth(2).getByRole('button', { name: 'Eliminar' }).click();
    countDialog = page.getByRole('dialog', { name: 'Diferencia en cantidad de inquilinos' });
    await expect(countDialog).toContainText('check-in quedaría con 2 personas');
    await countDialog.getByRole('button', { name: 'Proceder de todas formas' }).click();
    await expect(cards).toHaveCount(2);

    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('176000');
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/stays/checkin')
    );
    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    const request = await requestPromise;
    expect(request.postDataJSON().tenants).toHaveLength(2);
    expect(request.postDataJSON().montoPagadoEnCheckIn).toBe(176_000);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
    await page.goto('/#/dashboard/stays');
    await expect(page.getByRole('row').filter({ hasText: 'Lucía Fernández' })).toContainText('En curso');
  });

  test('registra el pago completo al check-out y guarda la clasificación', async ({ page, request }) => {
    const booking = createBooking('CheckoutCompleto', 0, 3, 1, minimumDeposit);
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `PagoCompleto${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    const stay = await checkInFromReservation(page, booking, [tenant], 100_000);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    await setLocalTestDate(page, request, plannedCheckout);
    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenantName });
    await stayRow.getByRole('button', { name: 'Check-out' }).click();
    const checkOutInput = page.locator('input[formcontrolname="fechaHoraCheckOutReal"]');
    const [checkOutDate] = (await checkOutInput.inputValue()).split('T');
    expect(checkOutDate).toBe(plannedCheckout);
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    await page.locator('textarea[formcontrolname="comentariosCheckOut"]').fill('Pagó el saldo al retirarse.');
    await page.locator('select[formcontrolname="classificationScore"]').selectOption({ label: '5 - Excelente' });
    await page.locator('input[formcontrolname="classificationReviewComment"]').fill('Dejó el departamento en buen estado.');
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();

    const dialog = page.getByRole('dialog', { name: 'Registrar pago del check-out' });
    await expect(dialog).toContainText('Saldo pendiente antes de este pago: $ 76.000');
    await dialog.locator('input[name="checkoutPaymentAmount"]').fill('76000');
    await expect(dialog.locator('p').filter({ hasText: 'Saldo después del pago:' })).toContainText('$ 0');
    await expect(dialog.getByText(/saldo impago/)).toHaveCount(0);
    const preparationRequestPromise = page.waitForRequest(currentRequest =>
      currentRequest.method() === 'POST' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout/preparation`)
    );
    const checkoutResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/stays/${stay.id}/checkout`)
    );
    await dialog.getByRole('button', { name: 'Registrar pago y finalizar check-out' }).click();
    const preparationRequest = await preparationRequestPromise;
    expect(preparationRequest.postDataJSON().montoPagadoEnCheckOut).toBe(76_000);
    expect(preparationRequest.postDataJSON().comentariosCheckOut).toContain('Pagó el saldo al retirarse.');
    const checkoutResponse = await checkoutResponsePromise;
    const checkoutRequest = checkoutResponse.request();
    expect(checkoutRequest.postDataJSON().montoPagadoEnCheckOut).toBe(0);
    expect(checkoutRequest.postDataJSON().comentariosCheckOut).not.toContain('SALDO IMPAGO');
    const successDialog = page.getByRole('dialog', { name: 'Check-out finalizado' });
    await expect(successDialog).toBeVisible();
    await expect(stayRow).toContainText(departmentName);
    await successDialog.getByRole('button', { name: 'Volver a Estadías' }).click();
    await expect(successDialog).toBeHidden();
    await expect(stayRow).toContainText('Completada');
    await page.goto('/#/dashboard/tenants');
    const tenantRow = page.getByRole('row').filter({ hasText: tenantName });
    await tenantRow.getByRole('button', { name: 'Ver clasificaciones' }).click();
    await expect(page.getByText('Dejó el departamento en buen estado.')).toBeVisible();
  });

  test('registra pagos adicionales durante la estadía y la mantiene en curso', async ({ page, request }) => {
    const booking = createBooking('PagoDuranteEstadia', 0, 3, 1, minimumDeposit);
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `PagoEnCurso${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    const stay = await checkInFromReservation(page, booking, [tenant], 100_000);
    const excessivePaymentResponse = await request.post(`http://localhost:8081/api/v1/stays/${stay.id}/payments`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: { monto: 80_000 }
    });
    expect(excessivePaymentResponse.status()).toBe(400);

    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenantName });
    await expect(stayRow).toContainText('En curso');
    let paymentRequestCount = 0;
    page.on('request', currentRequest => {
      if (currentRequest.method() === 'POST' && currentRequest.url().endsWith(`/stays/${stay.id}/payments`)) {
        paymentRequestCount++;
      }
    });

    await stayRow.getByRole('button', { name: 'Registrar pago' }).click();
    let dialog = page.getByRole('dialog', { name: 'Registrar pago durante la estadía' });
    await expect(dialog).toContainText('Recibido hasta ahora: $ 164.000');
    await expect(dialog).toContainText('Saldo pendiente: $ 76.000');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    expect(paymentRequestCount).toBe(0);
    await expect(stayRow).toContainText('En curso');

    await stayRow.getByRole('button', { name: 'Registrar pago' }).click();
    dialog = page.getByRole('dialog', { name: 'Registrar pago durante la estadía' });
    await dialog.getByLabel('Pago recibido ahora ($)').fill('80000');
    await dialog.getByRole('button', { name: 'Confirmar pago' }).click();
    await expect(dialog.getByRole('alert')).toContainText('El pago no puede superar el saldo pendiente.');
    expect(paymentRequestCount).toBe(0);

    await dialog.getByLabel('Pago recibido ahora ($)').fill('50000');
    const firstPaymentResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/stays/${stay.id}/payments`)
    );
    await dialog.getByRole('button', { name: 'Confirmar pago' }).click();
    const firstPaymentResponse = await firstPaymentResponsePromise;
    expect(firstPaymentResponse.status()).toBe(200);
    const firstUpdatedStay = await firstPaymentResponse.json();
    expect(firstUpdatedStay.montoPagadoReserva).toBe(214_000);
    expect(firstUpdatedStay.status).toBe('IN_PROGRESS');
    await expect(stayRow).toContainText('En curso');
    await expect(stayRow).toContainText('Pagado: $ 214.000');
    await expect(dialog).toBeHidden();

    await stayRow.getByRole('button', { name: 'Registrar pago' }).click();
    dialog = page.getByRole('dialog', { name: 'Registrar pago durante la estadía' });
    await expect(dialog).toContainText('Saldo pendiente: $ 26.000');
    await dialog.getByLabel('Pago recibido ahora ($)').fill('26000');
    const finalPaymentResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/stays/${stay.id}/payments`)
    );
    await dialog.getByRole('button', { name: 'Confirmar pago' }).click();
    const finalPaymentResponse = await finalPaymentResponsePromise;
    expect(finalPaymentResponse.status()).toBe(200);
    const finalUpdatedStay = await finalPaymentResponse.json();
    expect(finalUpdatedStay.montoPagadoReserva).toBe(240_000);
    expect(finalUpdatedStay.status).toBe('IN_PROGRESS');
    expect(paymentRequestCount).toBe(2);
    await expect(stayRow).toContainText('En curso');
    await expect(stayRow).toContainText('Pagado: $ 240.000');
    await expect(stayRow.getByRole('button', { name: 'Registrar pago' })).toHaveCount(0);
  });

  test('marca atención desde la referencia de 10 y permite extender conservando la hora', async ({ page, request }) => {
    const booking = createBooking('ExtensionEstadia', 0, 3, 1, minimumDeposit);
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `Extension${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    const stay = await checkInFromReservation(page, booking, [tenant], 100_000);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    await setLocalTestDate(page, request, plannedCheckout);

    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenantName });
    await expect(stayRow).toContainText('Requiere atención');

    await stayRow.getByRole('button', { name: 'Registrar pago' }).click();
    const paymentDialog = page.getByRole('dialog', { name: 'Registrar pago durante la estadía' });
    await expect(paymentDialog).toContainText('Recibido hasta ahora: $ 164.000');
    await paymentDialog.getByLabel('Pago recibido ahora ($)').fill('10000');
    const paymentResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/stays/${stay.id}/payments`)
    );
    await paymentDialog.getByRole('button', { name: 'Confirmar pago' }).click();
    const paymentResponse = await paymentResponsePromise;
    expect(paymentResponse.status()).toBe(200);
    const paidStay = await paymentResponse.json();
    expect(paidStay.montoPagadoReserva).toBe(174_000);
    expect(paidStay.status).toBe('REQUIRES_ATTENTION');
    await expect(stayRow).toContainText('Pagado: $ 174.000');

    await stayRow.getByRole('button', { name: 'Extender' }).click();
    const dialog = page.getByRole('dialog', { name: 'Extender estadía' });
    await expect(dialog).toContainText(plannedCheckout.split('-').reverse().join('/'));
    const extendedCheckout = addDays(plannedCheckout, 2);
    await dialog.locator('#extend-stay-checkout-date').fill(extendedCheckout);
    await expect(dialog).toContainText('400.000');
    const extensionResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/stays/${stay.id}/extension`)
    );
    await dialog.getByRole('button', { name: 'Confirmar extensión' }).click();
    const extensionResponse = await extensionResponsePromise;
    expect(extensionResponse.status(), await extensionResponse.text()).toBe(200);
    const updatedStay = await extensionResponse.json();
    expect(updatedStay.fechaCheckOutPlaneada).toBe(extendedCheckout);
    expect(updatedStay.fechaHoraCheckOutPlaneada).toBeNull();
    expect(updatedStay.precioTotalReserva).toBe(400_000);
    expect(updatedStay.montoPagadoReserva).toBe(174_000);
    expect(updatedStay.status).toBe('IN_PROGRESS');
    await expect(dialog).toBeHidden();
    await expect(stayRow).toContainText('En curso');
  });

  test('bloquea la extensión hasta cancelar una reserva que ocupa las noches nuevas', async ({ page, request }) => {
    const booking = createBooking('ExtensionConConflicto', 0, 3, 1, minimumDeposit);
    await createReservation(page, booking);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    const extendedCheckout = addDays(plannedCheckout, 3);
    await createTimedReservation(
      page,
      request,
      ownerToken,
      `Reserva que bloquea extensión ${Date.now()}`,
      addDays(plannedCheckout, 1),
      addDays(plannedCheckout, 3),
      '13:00',
      '10:00'
    );
    const tenant = { firstName: 'Huésped', lastName: `ExtensionConflicto${Date.now()}` };
    const stay = await checkInFromReservation(page, booking, [tenant], 100_000);
    await setLocalTestDate(page, request, plannedCheckout);
    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenant.lastName });
    await stayRow.getByRole('button', { name: 'Extender' }).click();
    const dialog = page.getByRole('dialog', { name: 'Extender estadía' });
    await dialog.locator('#extend-stay-checkout-date').fill(extendedCheckout);
    const extensionResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith(`/stays/${stay.id}/extension`)
    );
    await dialog.getByRole('button', { name: 'Confirmar extensión' }).click();
    const extensionResponse = await extensionResponsePromise;
    expect(extensionResponse.status()).toBe(409);
    await expect(dialog.getByRole('alert')).toContainText('Cancelá primero las reservas que se superponen');

    const stayResponse = await request.get(`http://localhost:8081/api/v1/stays/${stay.id}`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(stayResponse.status()).toBe(200);
    const unchangedStay = await stayResponse.json();
    expect(unchangedStay.fechaCheckOutPlaneada).toBe(plannedCheckout);
    expect(unchangedStay.precioTotalReserva).toBe(240_000);
  });

  test('cierra como desatendida si el check-out real es anterior al día de gracia', async ({ page, request }) => {
    const booking = createBooking('CheckoutDesatendido', 0, 3, 1, minimumDeposit);
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `CheckoutDesatendido${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    const stay = await checkInFromReservation(page, booking, [tenant], 176_000);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    const actualCheckout = addDays(booking.checkInDate, 1);
    await setLocalTestDate(page, request, plannedCheckout);
    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenantName });
    await stayRow.getByRole('button', { name: 'Check-out' }).click();
    await page.locator('input[formcontrolname="fechaHoraCheckOutReal"]').fill(`${actualCheckout}T10:00`);
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    await page.locator('select[formcontrolname="classificationScore"]').selectOption({ label: '5 - Excelente' });
    await page.locator('input[formcontrolname="classificationReviewComment"]').fill('Cierre de prueba fuera del día de gracia.');
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    const earlyDepartureDialog = page.getByRole('dialog', { name: 'Salida antes de lo planeado' });
    await earlyDepartureDialog.getByRole('button', { name: 'Mantener precio original' }).click();
    const dateDialog = page.getByRole('dialog', { name: 'Fecha de check-out no coincide' });
    await dateDialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill('El owner registró el check-out fuera de la gracia.');
    const checkoutResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/stays/${stay.id}/checkout`)
    );
    await dateDialog.getByRole('button', { name: 'Confirmar' }).click();
    const checkoutResponse = await checkoutResponsePromise;
    expect(checkoutResponse.status()).toBe(200);
    const completedStay = await checkoutResponse.json();
    expect(completedStay.fechaHoraCheckOutReal).toBe(`${actualCheckout}T10:00:00`);
    expect(completedStay.status).toBe('UNATTENDED');
    await page.getByRole('button', { name: 'Volver a Estadías' }).click();
    await expect(stayRow).toContainText('Desatendida');
  });

  test('conserva el pago del check-out si se cancela el recordatorio de clasificación', async ({ page, request }) => {
    const booking = createBooking('PagoAntesClasificacion', 0, 3, 1, minimumDeposit);
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `PagoClasificacion${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    const stay = await checkInFromReservation(page, booking, [tenant], 100_000);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    const actualCheckout = addDays(plannedCheckout, 1);
    await setLocalTestDate(page, request, actualCheckout);

    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenantName });
    await stayRow.getByRole('button', { name: 'Check-out' }).click();
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    let checkoutRequestCount = 0;
    page.on('request', currentRequest => {
      if (currentRequest.method() === 'PATCH' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout`)) {
        checkoutRequestCount++;
      }
    });

    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    const dateDialog = page.getByRole('dialog', { name: 'Fecha de check-out no coincide' });
    await expect(dateDialog).toContainText(plannedCheckout);
    await dateDialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill('El huésped se retiró una noche después.');
    await dateDialog.getByRole('button', { name: 'Confirmar' }).click();

    const paymentDialog = page.getByRole('dialog', { name: 'Registrar pago del check-out' });
    await expect(paymentDialog).toContainText('El total se actualiza de $ 240.000 a $ 320.000');
    await expect(paymentDialog).toContainText('Saldo pendiente antes de este pago: $ 156.000');
    await paymentDialog.locator('input[name="checkoutPaymentAmount"]').fill('50000');
    await paymentDialog.locator('textarea[name="checkoutDebtComment"]').fill('El huésped completará el saldo pendiente.');
    await paymentDialog.getByRole('button', { name: 'Cerrar check-out con saldo impago' }).click();

    const classificationDialog = page.getByRole('dialog', { name: 'Recordatorio de clasificación' });
    await expect(classificationDialog).toBeVisible();
    await classificationDialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(classificationDialog).toBeHidden();
    expect(checkoutRequestCount).toBe(0);
    await expect(stayRow).toContainText('Requiere atención');
    await expect(stayRow).toContainText('Pagado: $ 214.000');
    await expect(stayRow).toContainText('Salida en preparación');

    await stayRow.getByRole('button', { name: 'Check-out' }).click();
    const checkoutInput = page.locator('input[formcontrolname="fechaHoraCheckOutReal"]');
    await expect(checkoutInput).toHaveValue(new RegExp(`^${actualCheckout}T`));
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    const retryDateDialog = page.getByRole('dialog', { name: 'Fecha de check-out no coincide' });
    await retryDateDialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill('Se confirma la salida del huésped.');
    await retryDateDialog.getByRole('button', { name: 'Confirmar' }).click();

    const retryPaymentDialog = page.getByRole('dialog', { name: 'Registrar pago del check-out' });
    await expect(retryPaymentDialog).toContainText('El total se actualiza de $ 240.000 a $ 320.000');
    await expect(retryPaymentDialog).toContainText('Saldo pendiente antes de este pago: $ 106.000');
    await retryPaymentDialog.locator('input[name="checkoutPaymentAmount"]').fill('0');
    await retryPaymentDialog.locator('textarea[name="checkoutDebtComment"]').fill('El huésped completará el saldo pendiente.');
    const repeatedPreparationRequestPromise = page.waitForRequest(currentRequest =>
      currentRequest.method() === 'POST' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout/preparation`)
    );
    await retryPaymentDialog.getByRole('button', { name: 'Cerrar check-out con saldo impago' }).click();
    const repeatedPreparationRequest = await repeatedPreparationRequestPromise;
    expect(repeatedPreparationRequest.postDataJSON().montoPagadoEnCheckOut).toBe(0);
    const retryClassificationDialog = page.getByRole('dialog', { name: 'Recordatorio de clasificación' });
    await expect(retryClassificationDialog).toBeVisible();
    const finalCheckoutResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/stays/${stay.id}/checkout`)
    );
    await retryClassificationDialog.getByRole('button', { name: 'Confirmar de todas formas' }).click();
    const finalCheckoutResponse = await finalCheckoutResponsePromise;
    expect(finalCheckoutResponse.status()).toBe(200);
    const completedStay = await finalCheckoutResponse.json();
    expect(completedStay.precioTotalReserva).toBe(320_000);
    expect(completedStay.montoPagadoReserva).toBe(214_000);
    expect(completedStay.status).toBe('COMPLETED');
    expect(completedStay.checkoutPendingDate).toBeNull();

    await page.goto('/#/dashboard/reservations');
    const reservationRow = page.getByRole('row').filter({ hasText: booking.name });
    await expect(reservationRow).toContainText(formattedReservationTotal(320_000));
    await expect(reservationRow).toContainText(`Recibido: ${formattedMoney(214_000)}`);
  });

  for (const scenario of [
    { label: 'Cuarenta', payment: 40_000, remaining: 36_000, offset: 0 },
    { label: 'Veinte', payment: 20_000, remaining: 56_000, offset: 0 },
    { label: 'Cero', payment: 0, remaining: 76_000, offset: 0 }
  ]) {
    test(`finaliza con deuda después de pagar $${scenario.payment.toLocaleString('es-AR')} al check-out`, async ({ page, request }) => {
      const booking = createBooking(`Deuda${scenario.label}`, scenario.offset, 3, 1, minimumDeposit);
      await createReservation(page, booking);
      const tenant = { firstName: 'Huésped', lastName: `Deuda${scenario.label}${Date.now()}` };
      const tenantName = `${tenant.firstName} ${tenant.lastName}`;
      const stay = await checkInFromReservation(page, booking, [tenant], 100_000);
      const plannedCheckout = addDays(booking.checkInDate, booking.nights);
      await setLocalTestDate(page, request, plannedCheckout);
      const stayRow = await startCheckout(page, tenantName, plannedCheckout, await currentLocalTime(page));
      let dialog = page.getByRole('dialog', { name: 'Registrar pago del check-out' });
      await expect(dialog).toContainText('Saldo pendiente antes de este pago: $ 76.000');
      await dialog.locator('input[name="checkoutPaymentAmount"]').fill(String(scenario.payment));
      const remaining = dialog.locator('p').filter({ hasText: 'Saldo después del pago:' });
      await expect(remaining).toContainText(`$ ${scenario.remaining.toLocaleString('es-AR')}`);
      await expect(remaining).toHaveClass(/text-red-700/);
      await expect(dialog.getByText(/El huésped se retirará con un saldo impago/)).toBeVisible();

      await dialog.getByRole('button', { name: 'Cerrar check-out con saldo impago' }).click();
      await expect(dialog.getByText('Explicá el motivo del saldo impago para cerrar la estadía.')).toBeVisible();
      const reason = `Quedaron $${scenario.remaining} pendientes al retirarse.`;
      await dialog.locator('textarea[name="checkoutDebtComment"]').fill(reason);
      if (scenario.payment === 40_000) {
        await dialog.getByRole('button', { name: 'Cancelar' }).click();
        await expect(dialog).toBeHidden();
        await expect(stayRow).toContainText('Requiere atención');
        await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
        dialog = page.getByRole('dialog', { name: 'Registrar pago del check-out' });
        await dialog.locator('input[name="checkoutPaymentAmount"]').fill(String(scenario.payment));
        await dialog.locator('textarea[name="checkoutDebtComment"]').fill(reason);
      }
      const preparationRequestPromise = page.waitForRequest(currentRequest =>
        currentRequest.method() === 'POST' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout/preparation`)
      );
      const checkoutResponsePromise = page.waitForResponse(response =>
        response.request().method() === 'PATCH' && response.url().endsWith('/checkout')
      );
      await dialog.getByRole('button', { name: 'Cerrar check-out con saldo impago' }).click();
      const preparationRequest = await preparationRequestPromise;
      expect(preparationRequest.postDataJSON().montoPagadoEnCheckOut).toBe(scenario.payment);
      expect(preparationRequest.postDataJSON().comentariosCheckOut).toContain(reason);
      const checkoutResponse = await checkoutResponsePromise;
      expect(checkoutResponse.status()).toBe(200);
      expect(checkoutResponse.request().postDataJSON().montoPagadoEnCheckOut).toBe(0);
      const checkoutSuccess = page.getByRole('dialog', { name: 'Check-out finalizado' });
      await expect(checkoutSuccess).toBeVisible();
      await checkoutSuccess.getByRole('button', { name: 'Volver a Estadías' }).click();
      await expect(stayRow).toContainText('Completada');
      await page.goto('/#/dashboard/reservations');
      const reservationRow = page.getByRole('row').filter({ hasText: booking.name });
      const receivedAmount = 240_000 - scenario.remaining;
      await expect(reservationRow).toContainText(formattedReservationTotal(240_000));
      await expect(reservationRow).toContainText(`Recibido: ${formattedMoney(receivedAmount)}`);
      await expect(reservationRow).toContainText(`Neto: ${formattedMoney(receivedAmount)}`);
    });
  }

  test('requiere justificar la llegada en otra fecha antes de completar el check-in', async ({ page, request: apiRequest }) => {
    const booking = createBooking('FechaDiferente', -1, 3, 2, 0);
    const reservationId = await createHistoricalReservation(page, apiRequest, booking);
    const actualDate = addDays(booking.checkInDate, 1);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    await selectCheckInCondition(page, 'GOOD');
    const cards = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg');
    await expect(cards).toHaveCount(2);
    await cards.nth(1).getByRole('button', { name: 'Eliminar' }).click();
    const countDialog = page.getByRole('dialog', { name: 'Diferencia en cantidad de inquilinos' });
    await expect(countDialog).toContainText('La reserva propone 2 personas');
    await expect(countDialog).toContainText('check-in quedaría con 1 persona');
    await countDialog.getByRole('button', { name: 'Proceder de todas formas' }).click();
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'Diferente' }, 'diferente');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');

    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    let dialog = page.getByRole('dialog', { name: 'Fecha de check-in no coincide' });
    await expect(dialog).toContainText(booking.checkInDate);
    await expect(dialog).toContainText(actualDate);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: 'Huésped Diferente' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    dialog = page.getByRole('dialog', { name: 'Fecha de check-in no coincide' });
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(dialog.getByText('La justificación es obligatoria para continuar con el check-in.')).toBeVisible();
    const reason = 'Llegó un día después por un retraso en el viaje.';
    await dialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill(reason);
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/stays/checkin')
    );
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    const request = await requestPromise;
    expect(request.postDataJSON().fechaHoraCheckInReal).toMatch(new RegExp(`^${actualDate}T`));
    expect(request.postDataJSON().comentariosCheckIn).toContain(`[FECHA JUSTIFICADA] Motivo: ${reason}`);
    expect(request.postDataJSON().tenants).toHaveLength(1);
    expect(request.postDataJSON()).not.toHaveProperty('cantidadPersonas');
    expect(request.postDataJSON()).not.toHaveProperty('precioTotal');
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();

    const reservationsResponse = await apiRequest.get('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(reservationsResponse.status()).toBe(200);
    const savedReservation = (await reservationsResponse.json()).find((item: { id: number }) => item.id === reservationId);
    expect(savedReservation.cantidadPersonas).toBe(booking.people);
    expect(savedReservation.precioTotal).toBe(pricePerNight * booking.nights);
  });

  test('advierte una llegada antes de la hora planeada el mismo día y registra la nota automática', async ({ page, request }) => {
    const booking = createBooking('LlegadaTemprana', 0, 2, 1, 0);
    const reservationLastName = `LlegadaTemprana${Date.now()}`;
    const reservationName = `Reservante ${reservationLastName}`;
    const scenarioDepartment = await createDepartmentForScenario(
      request,
      ownerToken,
      `Unidad libre para llegada temprana ${Date.now()}`,
      pricePerNight
    );
    await setLocalTestDate(page, request, booking.checkInDate);
    await createTimedReservation(
      page,
      request,
      ownerToken,
      reservationLastName,
      booking.checkInDate,
      addDays(booking.checkInDate, booking.nights),
      '15:00',
      '10:00',
      scenarioDepartment.id
    );
    const afternoonInstant = await page.evaluate(date => {
      const [year, month, day] = date.split('-').map(Number);
      return new Date(year, month - 1, day, 16, 0).toISOString();
    }, booking.checkInDate);
    await setSimulatedTime(page, request, ownerToken, afternoonInstant);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await selectReservationInCheckIn(page, { ...booking, name: reservationName });
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: reservationLastName }, 'early-arrival');
    const actualCheckIn = `${booking.checkInDate}T14:00`;
    await page.locator('input[formcontrolname="fechaHoraCheckInReal"]').fill(actualCheckIn);
    await selectCheckInCondition(page, 'GOOD');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');
    let checkInRequestCount = 0;
    page.on('request', currentRequest => {
      if (currentRequest.method() === 'POST' && currentRequest.url().endsWith('/api/v1/stays/checkin')) {
        checkInRequestCount++;
      }
    });

    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    let warning = page.getByRole('dialog', { name: 'Llegada anticipada el mismo día' });
    await expect(warning).toContainText('14:00');
    await expect(warning).toContainText('15:00');
    await warning.getByRole('button', { name: 'Cancelar' }).click();
    await expect(warning).toBeHidden();
    expect(checkInRequestCount).toBe(0);

    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    warning = page.getByRole('dialog', { name: 'Llegada anticipada el mismo día' });
    const checkInResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/api/v1/stays/checkin')
    );
    await warning.getByRole('button', { name: 'Continuar con llegada anticipada' }).click();
    const checkInResponse = await checkInResponsePromise;
    expect(checkInResponse.status()).toBe(201);
    const createdStay = await checkInResponse.json();
    expect(createdStay.comentariosCheckIn).toContain('[LLEGADA ANTICIPADA]');
    expect(createdStay.comentariosCheckIn).toContain('14:00');
    expect(createdStay.comentariosCheckIn).toContain('15:00');
    expect(checkInRequestCount).toBe(1);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
  });

  test('bloquea una llegada anticipada del mismo día si otra estadía sigue activa', async ({ page, request }) => {
    test.setTimeout(60_000);
    const booking = createBooking('LlegadaTempranaOcupada', 0, 1, 1, 0);
    const scenarioDepartment = await createDepartmentForScenario(
      request,
      ownerToken,
      `Unidad ocupada ${Date.now()}`,
      pricePerNight
    );
    let activeStayId: number | null = null;

    try {
      await setLocalTestDate(page, request, booking.checkInDate);
      const activeLastName = `OcupanteLlegadaTemprana${Date.now()}`;
      await createTimedReservation(
        page,
        request,
        ownerToken,
        activeLastName,
        booking.checkInDate,
        booking.checkInDate,
        '10:00',
        '15:00',
        scenarioDepartment.id
      );

      const targetLastName = `LlegadaTempranaOcupada${Date.now()}`;
      const targetBooking = { ...booking, lastName: targetLastName, name: `Reservante ${targetLastName}` };
      await createTimedReservation(
        page,
        request,
        ownerToken,
        targetLastName,
        booking.checkInDate,
        addDays(booking.checkInDate, 1),
        '17:00',
        '10:00',
        scenarioDepartment.id
      );
      const activeStay = await checkInFromReservation(
        page,
        { ...booking, lastName: activeLastName, name: `Reservante ${activeLastName}` },
        [{ firstName: 'Huésped', lastName: activeLastName }],
        0
      );
      activeStayId = activeStay.id;
      await page.getByRole('button', { name: 'Seguir haciendo check-in' }).click();

      const afternoonInstant = await page.evaluate(date => {
        const [year, month, day] = date.split('-').map(Number);
        return new Date(year, month - 1, day, 16, 0).toISOString();
      }, booking.checkInDate);
      await setSimulatedTime(page, request, ownerToken, afternoonInstant);
      await page.goto('/#/dashboard/check-in');
      await page.getByRole('button', { name: 'Desde Reserva' }).click();
      await selectReservationInCheckIn(page, targetBooking);
      await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: targetLastName }, 'occupied-early-arrival');
      await page.locator('input[formcontrolname="fechaHoraCheckInReal"]').fill(`${booking.checkInDate}T14:00`);
      await selectCheckInCondition(page, 'GOOD');
      await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');
      const conflictNotice = page.getByTestId('checkin-schedule-conflict');
      await expect(conflictNotice).toContainText(activeLastName);
      await expect(page.getByRole('button', { name: 'Realizar Check-In' })).toBeDisabled();
      await expect(conflictNotice.getByRole('button', { name: 'Cancelar reserva' })).toHaveCount(0);
    } finally {
      if (activeStayId !== null) {
        const deleteResponse = await request.delete(`http://localhost:8081/api/v1/stays/${activeStayId}`, {
          headers: { Authorization: `Bearer ${ownerToken}` }
        });
        expect(deleteResponse.status()).toBe(204);
      }
    }
  });

  test('notifica una reserva horaria, permite cancelarla y exige confirmar de nuevo el check-in', async ({ page, request }) => {
    test.setTimeout(60_000);
    const booking = createBooking('ConflictoReservaHorario', 0, 1, 1, 0);
    const scenarioDepartment = await createDepartmentForScenario(
      request,
      ownerToken,
      `Unidad con conflicto horario ${Date.now()}`,
      pricePerNight
    );
    await setLocalTestDate(page, request, booking.checkInDate);
    const blockingLastName = `BloqueaHorario${Date.now()}`;
    const blockingReservationId = await createTimedReservation(
      page,
      request,
      ownerToken,
      blockingLastName,
      booking.checkInDate,
      booking.checkInDate,
      '12:00',
      '15:00',
      scenarioDepartment.id,
      20_000
    );
    const targetLastName = `LlegaAnticipado${Date.now()}`;
    const targetBooking = { ...booking, lastName: targetLastName, name: `Reservante ${targetLastName}` };
    const targetReservationId = await createTimedReservation(
      page,
      request,
      ownerToken,
      targetLastName,
      booking.checkInDate,
      addDays(booking.checkInDate, 1),
      '17:00',
      '10:00',
      scenarioDepartment.id
    );

    const afternoonInstant = await page.evaluate(date => {
      const [year, month, day] = date.split('-').map(Number);
      return new Date(year, month - 1, day, 16, 0).toISOString();
    }, booking.checkInDate);
    await setSimulatedTime(page, request, ownerToken, afternoonInstant);
    const directCheckInResponse = await request.post('http://localhost:8081/api/v1/stays/checkin', {
      headers: { Authorization: `Bearer ${ownerToken}` },
      data: {
        reservationId: targetReservationId,
        fechaHoraCheckInReal: `${booking.checkInDate}T14:00:00`,
        ownerTimeZone: 'America/Montevideo',
        montoPagadoEnCheckIn: 0,
        estadoDepartamentoAlIngreso: 'GOOD',
        tenants: [{
          documentNumber: nextDocumentNumber(),
          firstName: 'Huésped',
          lastName: 'Intento directo',
          phoneNumber: '1123456789'
        }]
      }
    });
    expect(directCheckInResponse.status()).toBe(409);
    expect(await directCheckInResponse.text()).toContain(blockingLastName);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await selectReservationInCheckIn(page, targetBooking);
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: targetLastName }, 'scheduled-conflict');
    await page.locator('input[formcontrolname="fechaHoraCheckInReal"]').fill(`${booking.checkInDate}T14:00`);
    await selectCheckInCondition(page, 'GOOD');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');

    const conflictNotice = page.getByTestId('checkin-schedule-conflict');
    await expect(conflictNotice).toContainText(blockingLastName);
    await expect(page.getByRole('button', { name: 'Realizar Check-In' })).toBeDisabled();
    await conflictNotice.getByRole('link', { name: 'Ir a la reserva' }).click();
    await expect(page).toHaveURL(new RegExp(`reservationId=${blockingReservationId}`));
    const highlightedReservation = page.getByRole('row').filter({ hasText: blockingLastName });
    await expect(highlightedReservation).toBeVisible();
    await expect(highlightedReservation).toHaveClass(/ring-2/);

    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await selectReservationInCheckIn(page, targetBooking);
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: targetLastName }, 'scheduled-conflict-retry');
    await page.locator('input[formcontrolname="fechaHoraCheckInReal"]').fill(`${booking.checkInDate}T14:00`);
    await selectCheckInCondition(page, 'GOOD');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');
    const retryNotice = page.getByTestId('checkin-schedule-conflict');
    await expect(retryNotice).toContainText(blockingLastName);
    await retryNotice.getByRole('button', { name: 'Cancelar reserva' }).click();

    const cancelDialog = page.getByRole('dialog', { name: 'Cancelar reserva bloqueante' });
    await cancelDialog.locator('#schedule-conflict-refund').fill('5000');
    const cancelResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'DELETE' && response.url().endsWith(`/api/v1/reservations/${blockingReservationId}`)
    );
    await cancelDialog.getByRole('button', { name: 'Confirmar cancelación' }).click();
    const cancelResponse = await cancelResponsePromise;
    expect(cancelResponse.status()).toBe(204);
    const canceledReservationResponse = await request.get(`http://localhost:8081/api/v1/reservations/${blockingReservationId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(canceledReservationResponse.status()).toBe(200);
    expect((await canceledReservationResponse.json()).montoSeniaDevuelta).toBe(5_000);
    await expect(retryNotice).toBeHidden();

    const checkInButton = page.getByRole('button', { name: 'Realizar Check-In' });
    await expect(checkInButton).toBeEnabled();
    await checkInButton.click();
    const earlyArrivalWarning = page.getByRole('dialog', { name: 'Llegada anticipada el mismo día' });
    await expect(earlyArrivalWarning).toContainText('14:00');
    await expect(earlyArrivalWarning).toContainText('17:00');
    const checkInResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/api/v1/stays/checkin')
    );
    await earlyArrivalWarning.getByRole('button', { name: 'Continuar con llegada anticipada' }).click();
    const checkInResponse = await checkInResponsePromise;
    expect(checkInResponse.status()).toBe(201);
    const createdStay = await checkInResponse.json();
    expect(createdStay.comentariosCheckIn).toContain('[LLEGADA ANTICIPADA]');
  });

  test('advierte pero permite completar una reserva existente en un departamento pausado', async ({ page, request }) => {
    const booking = createBooking('CheckInDepartamentoPausado', 0, 2, 1, 0);
    const pausedDepartment = await createDepartmentForScenario(
      request,
      ownerToken,
      `Departamento pausado ${Date.now()}`,
      pricePerNight
    );
    const reservationLastName = `CheckInPausado${Date.now()}`;
    await createTimedReservation(
      page,
      request,
      ownerToken,
      reservationLastName,
      booking.checkInDate,
      addDays(booking.checkInDate, booking.nights),
      null,
      null,
      pausedDepartment.id
    );
    const pauseResponse = await request.post(`http://localhost:8081/api/v1/departments/${pausedDepartment.id}/pause`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(pauseResponse.status()).toBe(200);

    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await selectReservationInCheckIn(page, {
      ...booking,
      name: `Reservante ${reservationLastName}`
    });
    await expect(page.getByTestId('paused-department-checkin-warning')).toContainText('Esta reserva existente se conserva');
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: reservationLastName }, 'paused-booking');
    await selectCheckInCondition(page, 'GOOD');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');

    let checkInRequestCount = 0;
    page.on('request', currentRequest => {
      if (currentRequest.method() === 'POST' && currentRequest.url().endsWith('/api/v1/stays/checkin')) {
        checkInRequestCount++;
      }
    });
    const checkInResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/api/v1/stays/checkin')
    );
    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    const checkInResponse = await checkInResponsePromise;

    expect(checkInResponse.status()).toBe(201);
    expect(checkInRequestCount).toBe(1);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
  });

  test('muestra el motivo de los campos inválidos al intentar hacer check-in', async ({ page }) => {
    const booking = createBooking('CheckInCamposInvalidos', 2, 1, 1, 0);
    await createReservation(page, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    const documentField = page.locator('input[formcontrolname="documentNumber"]');
    await documentField.fill('');

    const submitButton = page.getByRole('button', { name: 'Realizar Check-In' });
    await expect(submitButton).toBeEnabled();
    await submitButton.click();

    await expect(documentField).toHaveClass(/border-red-500/);
    await expect(page.getByText('El documento es obligatorio.')).toBeVisible();
  });

  test('permite realizar check-in desde una reserva sin email del inquilino', async ({ page }) => {
    const booking = createBooking('CheckInSinEmail', 0, 2, 1, 0);
    await createReservation(page, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'SinEmail' }, 'sin-email');
    await page.locator('input[formcontrolname="email"]').fill('');
    await selectCheckInCondition(page, 'GOOD');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');

    const submitButton = page.getByRole('button', { name: 'Realizar Check-In' });
    await expect(submitButton).toBeEnabled();
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/stays/checkin')
    );
    await submitButton.click();
    const response = await responsePromise;
    expect(response.status(), 'El email es opcional para registrar al inquilino').toBe(201);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
  });

  test('autocompleta los datos generales de entrada y cada inquilino desde su ficha', async ({ page }) => {
    const booking = createBooking('CheckInRellenarInquilinos', 0, 2, 2, 0);
    await createReservation(page, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    const cards = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg');
    await expect(cards).toHaveCount(2);
    await expect(page.getByText('Cantidad de personas')).toBeVisible();
    await expect(page.getByText('2 personas', { exact: true })).toBeVisible();
    const firstDocument = cards.nth(0).locator('input[formcontrolname="documentNumber"]');
    const secondDocument = cards.nth(1).locator('input[formcontrolname="documentNumber"]');
    await firstDocument.fill('manual-first-tenant');
    await secondDocument.fill('manual-second-tenant');
    await page.getByRole('button', { name: 'Rellenar datos de entrada' }).click();
    await expect(page.locator('input[formcontrolname="fechaHoraCheckInReal"]')).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    await expect(page.locator('input[formcontrolname="montoPagadoEnCheckIn"]')).toHaveValue(/\d+/);
    await expect(page.locator('textarea[formcontrolname="comentariosCheckIn"]')).not.toBeEmpty();
    await expect(firstDocument).toHaveValue('manual-first-tenant');
    await expect(secondDocument).toHaveValue('manual-second-tenant');

    await secondDocument.fill('manual-second-tenant-edited');
    await cards.nth(1).getByRole('button', { name: 'Rellenar inquilino' }).click();

    await expect(firstDocument).toHaveValue('manual-first-tenant');
    await expect(secondDocument).toHaveValue(/^\d{8}$/);
  });

  test('muestra solo reservas elegibles y el backend rechaza un segundo check-in', async ({ page, request }) => {
    await page.goto('/#/dashboard/check-in');
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const scenarioDepartment = await createDepartmentForScenario(
      request, token!, `Departamento filtro check-in ${Date.now()}`, pricePerNight
    );

    const checkedInBooking = createBooking('CheckInYaRealizado', 0, 1, 1, 0);
    await createReservation(page, checkedInBooking, scenarioDepartment.nombre);
    const arrivingBooking = createBooking('CheckInLlegadaDisponible', 2, 2, 1, 0);
    await createReservation(page, arrivingBooking, scenarioDepartment.nombre);
    const cancelledBooking = createBooking('CheckInReservaCancelada', 7, 2, 1, 0);
    await createReservation(page, cancelledBooking, scenarioDepartment.nombre);
    await page.goto('/#/dashboard/reservations');
    const cancelledRow = page.getByRole('row').filter({ hasText: cancelledBooking.name });
    await cancelReservation(page, cancelledRow, true);

    await page.goto('/#/dashboard/check-in');
    const checkInRequestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/stays/checkin')
    );
    await checkInFromReservation(page, checkedInBooking, [{ firstName: 'Huésped', lastName: 'YaIngresado' }], 0);
    const originalCheckInRequest = await checkInRequestPromise;
    const duplicateResponse = await request.post(originalCheckInRequest.url(), {
      headers: { Authorization: `Bearer ${token}` },
      data: originalCheckInRequest.postDataJSON()
    });
    expect(duplicateResponse.status()).toBe(409);
    expect(await duplicateResponse.text()).toContain('ya tiene un Check-In asociado');

    await page.getByRole('dialog', { name: 'Check-in realizado' })
      .getByRole('button', { name: 'Seguir haciendo check-in' }).click();
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    const reservationSelect = page.locator('select[formcontrolname="reservationId"]');
    await expect(reservationSelect.locator('option').filter({ hasText: arrivingBooking.name })).toHaveCount(1);
    await expect(reservationSelect.locator('option').filter({ hasText: cancelledBooking.name })).toHaveCount(0);
    await expect(reservationSelect.locator('option').filter({ hasText: checkedInBooking.name })).toHaveCount(0);
  });

  test('confirma el check-in en un modal y permite abrir Estadías', async ({ page, request }) => {
    const continueBooking = createBooking('CheckInSeguir', 0, 2, 1, 0);
    await createReservation(page, continueBooking);
    await checkInFromReservation(page, continueBooking, [{ firstName: 'Huésped', lastName: 'Seguir' }], 0);

    let successDialog = page.getByRole('dialog', { name: 'Check-in realizado' });
    await expect(successDialog).toBeVisible();
    await expect(successDialog).toContainText('Check-in realizado exitosamente.');
    await successDialog.getByRole('button', { name: 'Seguir haciendo check-in' }).click();
    await expect(successDialog).toBeHidden();
    await expect(page).toHaveURL(/#\/dashboard\/check-in$/);

    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const viewDepartment = await createDepartmentForScenario(
      request, token!, `Departamento modal éxito ${Date.now()}`, pricePerNight
    );
    const viewBooking = createBooking('CheckInVerEstadias', 0, 2, 1, 0);
    await createReservation(page, viewBooking, viewDepartment.nombre);
    await checkInFromReservation(page, viewBooking, [{ firstName: 'Huésped', lastName: 'VerEstadias' }], 0);
    successDialog = page.getByRole('dialog', { name: 'Check-in realizado' });
    await expect(successDialog).toBeVisible();
    await expect(successDialog).toContainText('Podés ver la estadía registrada en Estadías');
    await successDialog.getByRole('link', { name: 'Ver estadías' }).click();

    await expect(page).toHaveURL(/#\/dashboard\/stays$/);
    await expect(page.getByRole('row').filter({ hasText: 'Huésped VerEstadias' })).toContainText('En curso');
  });

  test('registra una llegada antigua como retroactiva y conserva el vínculo con la reserva', async ({ page, request }) => {
    const booking = createBooking('CheckInRetroactivoVinculado', -3, 5, 1, 0);
    const reservationId = await createHistoricalReservation(page, request, booking);
    await setLocalTestDate(page, request, addDays(booking.checkInDate, 2));
    await page.goto('/#/dashboard/complexes');
    const reservationsResponse = await request.get('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    const savedReservations = await reservationsResponse.json();
    const savedReservation = savedReservations.find((reservation: { id: number }) => reservation.id === reservationId);
    expect(savedReservation.estadoOperativo).toBe('UNATTENDED');
    await page.goto('/#/dashboard/reservations');
    const reservationRow = page.getByRole('row').filter({ hasText: booking.name });
    await expect(reservationRow).toContainText('Desatendida · No cargada');
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption(String(reservationId));
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'FechaAntigua' }, 'fecha-antigua');
    const checkInDate = page.locator('input[formcontrolname="fechaHoraCheckInReal"]');
    await checkInDate.fill(`${booking.checkInDate}T13:00`);
    const retroactiveDialog = page.getByRole('dialog', { name: 'Carga retroactiva' });
    await expect(retroactiveDialog).toBeVisible();
    await expect(retroactiveDialog).toContainText('Esta estadía debe cargarse como retroactiva.');
    let normalCheckInRequests = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/stays/checkin')) normalCheckInRequests++;
    });
    await retroactiveDialog.getByRole('button', { name: 'Entendido, continuar' }).click();
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/stays/checkin/retroactive')
    );
    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(201);
    const stay = await response.json();
    expect(stay.reservationId).toBe(reservationId);
    expect(stay.status).toBe('IN_PROGRESS');
    expect(normalCheckInRequests).toBe(0);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
    await page.goto('/#/dashboard/reservations');
    await expect(page.getByRole('row').filter({ hasText: booking.name })).toContainText('Desatendida · Cargada');
  });

  test('rechaza una fecha futura y muestra el motivo junto al campo', async ({ page }) => {
    const booking = createBooking('CheckInFechaFutura', 0, 2, 1, 0);
    await createReservation(page, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await selectReservationInCheckIn(page, booking);
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'FechaFutura' }, 'fecha-futura');
    const checkInDate = page.locator('input[formcontrolname="fechaHoraCheckInReal"]');
    await checkInDate.fill(`${addDays(baseDate, 1)}T13:00`);
    let checkInRequests = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().includes('/stays/checkin')) checkInRequests++;
    });

    await page.getByRole('button', { name: 'Realizar Check-In' }).click();

    await expect(checkInDate).toHaveClass(/border-red-500/);
    await expect(page.getByTestId('checkin-date-business-error')).toContainText('no puede estar en el futuro');
    expect(checkInRequests).toBe(0);

    const futureTimeToday = addMinutesToTime(await currentLocalTime(page), 5);
    if (futureTimeToday) {
      await checkInDate.fill(`${baseDate}T${futureTimeToday}`);
      await page.getByRole('button', { name: 'Realizar Check-In' }).click();
      await expect(checkInDate).toHaveClass(/border-red-500/);
      await expect(page.getByTestId('checkin-date-business-error')).toContainText('no puede estar en el futuro');
      expect(checkInRequests).toBe(0);
    }
  });

  test('permite registrar una hora real correspondiente a ayer', async ({ page, request }) => {
    const booking = createBooking('CheckInAyer', -1, 2, 1, 0);
    await createHistoricalReservation(page, request, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await selectReservationInCheckIn(page, booking);
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'FechaAyer' }, 'fecha-ayer');
    const checkInDate = page.locator('input[formcontrolname="fechaHoraCheckInReal"]');
    await checkInDate.fill(`${booking.checkInDate}T23:00`);
    await selectCheckInCondition(page, 'GOOD');
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/stays/checkin')
    );

    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    const response = await responsePromise;

    expect(response.status()).toBe(201);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
  });

  test('suma una noche y exige motivo cuando el check-in ocurre un día antes', async ({ page }) => {
    const booking = createBooking('LlegadaAnticipada', 1, 3, 1, 0);
    await createReservation(page, booking);
    const actualDate = addDays(booking.checkInDate, -1);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'Anticipado' }, 'anticipado');
    await page.locator('input[formcontrolname="montoPagadoEnCheckIn"]').fill('0');
    await selectCheckInCondition(page, 'GOOD');
    await page.getByRole('button', { name: 'Realizar Check-In' }).click();

    const dialog = page.getByRole('dialog', { name: 'Fecha de check-in no coincide' });
    await expect(dialog).toContainText('antes');
    await expect(dialog).toContainText('La llegada anticipada suma 1 noche. Al continuar, el total pasa de $ 240.000 a $ 320.000.');
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(dialog.getByText('La justificación es obligatoria para continuar con el check-in.')).toBeVisible();
    const reason = 'El huésped solicitó ingresar un día antes.';
    await dialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill(reason);
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/stays/checkin')
    );
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    const request = await requestPromise;
    expect(request.postDataJSON().fechaHoraCheckInReal).toMatch(new RegExp(`^${actualDate}T`));
    expect(request.postDataJSON().comentariosCheckIn).toContain(`[FECHA JUSTIFICADA] Motivo: ${reason}`);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
    await page.goto('/#/dashboard/reservations');
    await expect(page.getByRole('row').filter({ hasText: booking.name })).toContainText(formattedReservationTotal(320_000));
  });

  test('registra la hora real del mismo día sin pedir justificación', async ({ page }) => {
    const booking = createBooking('LlegadaMismoDia', 0, 1, 1, 0);
    await createReservation(page, booking);
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Desde Reserva' }).click();
    await page.locator('select[formcontrolname="reservationId"]').selectOption({
      label: `${booking.name} - ${booking.checkInDate}`
    });
    await fillTenantCard(page, 0, { firstName: 'Huésped', lastName: 'MismoDia' }, 'mismo-dia');
    const arrival = page.locator('input[formcontrolname="fechaHoraCheckInReal"]');
    const [arrivalDate] = (await arrival.inputValue()).split('T');
    await selectCheckInCondition(page, 'GOOD');
    const earlierArrivalTime = addMinutesToTime(await currentLocalTime(page), -1);
    test.skip(!earlierArrivalTime, 'El test necesita al menos un minuto transcurrido desde medianoche.');
    await arrival.fill(`${arrivalDate}T${earlierArrivalTime}`);
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/stays/checkin')
    );
    await page.getByRole('button', { name: 'Realizar Check-In' }).click();
    const request = await requestPromise;
    expect(request.postDataJSON().fechaHoraCheckInReal).toBe(`${arrivalDate}T${earlierArrivalTime}`);
    expect(request.postDataJSON().comentariosCheckIn ?? '').not.toContain('[FECHA JUSTIFICADA]');
    await expect(page.getByRole('dialog', { name: 'Fecha de check-in no coincide' })).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' })).toBeVisible();
  });

  test('suma una noche al check-out tardío y exige justificar la diferencia', async ({ page, request: apiRequest }) => {
    const booking = createBooking('SalidaTarde', -3, 2, 1, minimumDeposit);
    await setLocalTestDate(page, apiRequest, addDays(booking.checkInDate, -1));
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `SalidaTarde${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    await setLocalTestDate(page, apiRequest, booking.checkInDate);
    const stay = await checkInFromReservation(page, booking, [tenant], 96_000, booking.checkInDate);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    const actualCheckout = baseDate;
    await setLocalTestDate(page, apiRequest, actualCheckout);
    await page.goto('/#/dashboard/stays');
    const row = page.getByRole('row').filter({ hasText: tenantName });
    await row.getByRole('button', { name: 'Check-out' }).click();
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    await page.locator('select[formcontrolname="classificationScore"]').selectOption({ label: '5 - Excelente' });
    await page.locator('input[formcontrolname="classificationReviewComment"]').fill('Una noche adicional acordada.');
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();

    const justification = page.getByRole('dialog', { name: 'Fecha de check-out no coincide' });
    await expect(justification).toContainText(plannedCheckout);
    await expect(justification).toContainText(actualCheckout);
    const reason = 'El huésped solicitó quedarse una noche más.';
    await justification.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill(reason);
    await justification.getByRole('button', { name: 'Confirmar' }).click();

    const paymentDialog = page.getByRole('dialog', { name: 'Registrar pago del check-out' });
    await expect(paymentDialog).toContainText('El total se actualiza de $ 160.000 a $ 240.000');
    await expect(paymentDialog).toContainText('Saldo pendiente antes de este pago: $ 80.000');
    await paymentDialog.locator('input[name="checkoutPaymentAmount"]').fill('80000');
    const preparationRequestPromise = page.waitForRequest(currentRequest =>
      currentRequest.method() === 'POST' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout/preparation`)
    );
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'PATCH' && request.url().endsWith('/checkout')
    );
    await paymentDialog.getByRole('button', { name: 'Registrar pago y finalizar check-out' }).click();
    const preparationRequest = await preparationRequestPromise;
    expect(preparationRequest.postDataJSON().montoPagadoEnCheckOut).toBe(80_000);
    expect(preparationRequest.postDataJSON().comentariosCheckOut).toContain(`[FECHA JUSTIFICADA] Motivo: ${reason}`);
    const request = await requestPromise;
    expect(request.postDataJSON().montoPagadoEnCheckOut).toBe(0);
    expect(request.postDataJSON().comentariosCheckOut).toContain(`[FECHA JUSTIFICADA] Motivo: ${reason}`);
    const checkoutSuccess = page.getByRole('dialog', { name: 'Check-out finalizado' });
    await expect(checkoutSuccess).toBeVisible();
    await checkoutSuccess.getByRole('button', { name: 'Volver a Estadías' }).click();
    await page.goto('/#/dashboard/reservations');
    await expect(page.getByRole('row').filter({ hasText: booking.name })).toContainText(formattedReservationTotal(240_000));
  });

  test('permite el check-in express el mismo día y advierte si se omite la clasificación', async ({ page, request }) => {
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Check-In Express', exact: true }).click();
    await selectDepartment(page, departmentName);
    const checkIn = page.locator('input[formcontrolname="fechaHoraCheckInReal"]');
    const checkOutDate = page.locator('input[formcontrolname="fechaCheckOutPlaneada"]');
    const [expressDate, checkInTime] = (await checkIn.inputValue()).split('T');
    await checkOutDate.fill(expressDate);
    const checkOutTime = page.locator('input[formcontrolname="horaCheckOutPlaneada"]');
    await expect(checkOutTime).toBeVisible();
    await expect(checkOutTime).toHaveValue('10:00');
    const peopleCount = page.locator('input[formcontrolname="cantidadPersonas"]');
    await expect(peopleCount).toHaveValue('1');
    await peopleCount.fill('2');
    const cards = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg');
    await expect(cards).toHaveCount(2);
    await cards.nth(0).locator('input[formcontrolname="documentNumber"]').fill('manual-first-express');
    await cards.nth(1).getByRole('button', { name: 'Rellenar inquilino' }).click();
    await expect(cards.nth(0).locator('input[formcontrolname="documentNumber"]')).toHaveValue('manual-first-express');
    const firstTenant = { firstName: 'Eva', lastName: `Express${Date.now()}` };
    const secondTenant = { firstName: 'Nora', lastName: `Express${Date.now()}` };
    await fillTenantCard(page, 0, firstTenant, 'express-eva');
    await fillTenantCard(page, 1, secondTenant, 'express-nora');
    await selectCheckInCondition(page, 'GOOD');
    const sharedEmail = `express-shared-${Date.now()}@example.com`;
    await cards.nth(0).locator('input[formcontrolname="email"]').fill(sharedEmail);
    await cards.nth(1).locator('input[formcontrolname="email"]').fill(sharedEmail);
    await page.locator('textarea[formcontrolname="comentariosCheckIn"]').fill('Llegada sin reserva previa.');
    await checkOutTime.fill(checkInTime);
    const submit = page.getByRole('button', { name: 'Realizar Check-In Express' });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByRole('alert').filter({ hasText: 'La hora de check-out debe ser posterior a la hora de check-in.' })).toBeVisible();
    const actualCheckOutTime = addMinutesToTime(checkInTime, 15);
    test.skip(!actualCheckOutTime, 'El test necesita algunos minutos disponibles antes de medianoche para la salida express en el mismo día.');
    await checkOutTime.fill(actualCheckOutTime!);
    await expect(submit).toBeEnabled();

    const expectedCheckout = `${expressDate}T${actualCheckOutTime}:00`;
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/stays')
    );
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/stays')
    );
    await submit.click();
    const expressRequest = await requestPromise;
    const response = await responsePromise;
    const requestBody = expressRequest.postDataJSON();
    expect(requestBody.fechaCheckOutPlaneada).toBe(expressDate);
    expect(requestBody.fechaHoraCheckOutPlaneada).toBe(expectedCheckout);
    expect(requestBody.cantidadPersonas).toBe(2);
    expect(requestBody.precioTotal).toBe(pricePerNight);
    expect(requestBody.tenants).toHaveLength(2);
    expect(response.status()).toBe(201);
    const createdStay = await response.json();
    expect(createdStay.fechaHoraCheckOutPlaneada).toBe(expectedCheckout);
    await expect(page.getByRole('dialog', { name: 'Check-in realizado' }))
      .toContainText('Check-in realizado exitosamente.');

    const checkoutInstant = await page.evaluate(({ date, time }) => {
      const [year, month, day] = date.split('-').map(Number);
      const [hours, minutes] = time.split(':').map(Number);
      return new Date(year, month - 1, day, hours, minutes + 1).toISOString();
    }, { date: expressDate, time: actualCheckOutTime! });
    await setSimulatedTime(page, request, ownerToken, checkoutInstant);

    const tenantName = `${firstTenant.firstName} ${firstTenant.lastName}`;
    await page.goto('/#/dashboard/stays');
    const stayRow = page.getByRole('row').filter({ hasText: tenantName });
    await expect(stayRow).toContainText('Requiere atención');
    await stayRow.getByRole('button', { name: 'Check-out' }).click();
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    await page.locator('input[formcontrolname="fechaHoraCheckOutReal"]').fill(`${expressDate}T${actualCheckOutTime}`);
    const score = page.locator('select[formcontrolname="classificationScore"]');
    await score.selectOption({ label: '5 - Excelente' });
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    let classificationDialog = page.getByRole('dialog', { name: 'Recordatorio de clasificación' });
    await expect(classificationDialog).toBeVisible();
    await classificationDialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(classificationDialog).toBeHidden();
    await expect(stayRow).toContainText('Requiere atención');
    await score.selectOption({ label: 'Seleccioná una puntuación' });
    await page.locator('input[formcontrolname="classificationReviewComment"]').fill('Solo comentario, sin puntuación.');
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    classificationDialog = page.getByRole('dialog', { name: 'Recordatorio de clasificación' });
    const checkoutRequestPromise = page.waitForRequest(request =>
      request.method() === 'PATCH' && request.url().endsWith(`/stays/${createdStay.id}/checkout`)
    );
    await classificationDialog.getByRole('button', { name: 'Confirmar de todas formas' }).click();
    const checkoutRequest = await checkoutRequestPromise;
    expect(checkoutRequest.postDataJSON()).not.toHaveProperty('classificationScore');
    expect(checkoutRequest.postDataJSON()).not.toHaveProperty('classificationReviewComment');
    const checkoutSuccess = page.getByRole('dialog', { name: 'Check-out finalizado' });
    await expect(checkoutSuccess).toBeVisible();
    await checkoutSuccess.getByRole('button', { name: 'Volver a Estadías' }).click();
    await expect(stayRow).toContainText('Completada');
  });

  test('el contador Express conserva datos al cancelar y confirma su eliminación al reducir formularios', async ({ page }) => {
    await page.goto('/#/dashboard/check-in');
    await page.getByRole('button', { name: 'Check-In Express', exact: true }).click();
    const peopleCount = page.locator('input[formcontrolname="cantidadPersonas"]');
    const cards = page.locator('div[formArrayName="tenants"] > div.border.rounded-lg');
    await expect(peopleCount).toHaveValue('1');
    await expect(cards).toHaveCount(1);

    await peopleCount.fill('3');
    await expect(cards).toHaveCount(3);
    const lastTenant = { firstName: 'Último', lastName: `Express${Date.now()}` };
    await fillTenantCard(page, 2, lastTenant, 'express-ultimo');
    await peopleCount.fill('2');
    const dialog = page.getByRole('dialog', { name: 'Confirmar reducción de inquilinos' });
    await expect(dialog).toContainText('1 formulario(s) que contienen datos');
    await expect(peopleCount).toHaveValue('3');
    await dialog.getByRole('button', { name: 'Cancelar y conservar datos' }).click();
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(2).locator('input[formcontrolname="firstName"]')).toHaveValue(lastTenant.firstName);

    await peopleCount.fill('2');
    await page.getByRole('dialog', { name: 'Confirmar reducción de inquilinos' })
      .getByRole('button', { name: 'Quitar formularios' }).click();
    await expect(cards).toHaveCount(2);
    await expect(peopleCount).toHaveValue('2');
  });

  test('mantiene el precio reservado si el owner rechaza el recálculo por salida anticipada', async ({ page, request }) => {
    const booking = createBooking('SalidaAnticipada', -2, 3, 1, minimumDeposit);
    await setLocalTestDate(page, request, addDays(booking.checkInDate, -1));
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `SalidaAnticipada${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    await setLocalTestDate(page, request, booking.checkInDate);
    const stay = await checkInFromReservation(page, booking, [tenant], 176_000, booking.checkInDate);
    await setLocalTestDate(page, request, baseDate);
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    const actualCheckout = baseDate;
    await page.goto('/#/dashboard/stays');
    const row = page.getByRole('row').filter({ hasText: tenantName });
    await row.getByRole('button', { name: 'Check-out' }).click();
    const checkoutDateTime = await page.locator('input[formcontrolname="fechaHoraCheckOutReal"]').inputValue();
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    await page.locator('select[formcontrolname="classificationScore"]').selectOption({ label: '5 - Excelente' });
    await page.locator('input[formcontrolname="classificationReviewComment"]').fill('La estadía terminó antes de lo reservado.');
    let checkoutRequestCount = 0;
    page.on('request', currentRequest => {
      if (currentRequest.method() === 'PATCH' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout`)) {
        checkoutRequestCount++;
      }
    });
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    const earlyDepartureDialog = page.getByRole('dialog', { name: 'Salida antes de lo planeado' });
    await expect(earlyDepartureDialog).toBeVisible();
    await earlyDepartureDialog.getByRole('button', { name: 'Volver al formulario' }).click();
    await expect(earlyDepartureDialog).toHaveCount(0);
    await expect(page.locator('input[formcontrolname="fechaHoraCheckOutReal"]')).toHaveValue(checkoutDateTime);
    expect(checkoutRequestCount).toBe(0);
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();
    await expect(earlyDepartureDialog).toBeVisible();
    await earlyDepartureDialog.getByRole('button', { name: 'Mantener precio original' }).click();
    const dialog = page.getByRole('dialog', { name: 'Fecha de check-out no coincide' });
    await expect(dialog).toContainText(plannedCheckout);
    await expect(dialog).toContainText(actualCheckout);
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    await expect(dialog.getByText('La justificación es obligatoria para continuar con el check-out.')).toBeVisible();
    const reason = 'El huésped debió retirarse una noche antes.';
    await dialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill(reason);
    const requestPromise = page.waitForRequest(request =>
      request.method() === 'PATCH' && request.url().endsWith(`/stays/${stay.id}/checkout`)
    );
    await dialog.getByRole('button', { name: 'Confirmar' }).click();
    const checkoutRequest = await requestPromise;
    expect(checkoutRequestCount).toBe(1);
    expect(checkoutRequest.postDataJSON().fechaHoraCheckOutReal).toBe(checkoutDateTime);
    expect(checkoutRequest.postDataJSON().recalcularPrecioSalidaAnticipada).toBe(false);
    expect(checkoutRequest.postDataJSON().comentariosCheckOut).toContain(`[FECHA JUSTIFICADA] Motivo: ${reason}`);
    const checkoutSuccess = page.getByRole('dialog', { name: 'Check-out finalizado' });
    await expect(checkoutSuccess).toBeVisible();
    await checkoutSuccess.getByRole('button', { name: 'Volver a Estadías' }).click();
    await page.goto('/#/dashboard/reservations');
    await expect(page.getByRole('row').filter({ hasText: booking.name })).toContainText(formattedReservationTotal(240_000));
  });

  test('recalcula el total por salida anticipada y registra la devolución declarada', async ({ page, request }) => {
    const booking = createBooking('SalidaAnticipadaRecalculada', -2, 3, 1, minimumDeposit);
    await setLocalTestDate(page, request, addDays(booking.checkInDate, -1));
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `SalidaRecalculada${Date.now()}` };
    const tenantName = `${tenant.firstName} ${tenant.lastName}`;
    await setLocalTestDate(page, request, booking.checkInDate);
    const stay = await checkInFromReservation(page, booking, [tenant], 176_000, booking.checkInDate);
    await setLocalTestDate(page, request, addDays(booking.checkInDate, 1));
    const plannedCheckout = addDays(booking.checkInDate, booking.nights);
    await page.goto('/#/dashboard/stays');
    const row = page.getByRole('row').filter({ hasText: tenantName });
    await row.getByRole('button', { name: 'Check-out' }).click();
    await page.locator('select[formcontrolname="estadoDepartamento"]').selectOption('GOOD');
    await page.locator('select[formcontrolname="classificationScore"]').selectOption({ label: '5 - Excelente' });
    await page.locator('input[formcontrolname="classificationReviewComment"]').fill('Salida anticipada acordada.');
    await page.getByRole('button', { name: 'Confirmar Check-out' }).click();

    const earlyDialog = page.getByRole('dialog', { name: 'Salida antes de lo planeado' });
    await expect(earlyDialog).toContainText(/total original/i);
    await expect(earlyDialog.getByRole('button', { name: 'Recalcular a $80.000' })).toBeVisible();
    await earlyDialog.getByRole('button', { name: /Recalcular a/ }).click();
    const dateDialog = page.getByRole('dialog', { name: 'Fecha de check-out no coincide' });
    await expect(dateDialog).toContainText(plannedCheckout);
    const reason = 'El huésped se retiró dos noches antes.';
    await dateDialog.getByPlaceholder('Escribí el motivo de la diferencia de fecha...').fill(reason);
    await dateDialog.getByRole('button', { name: 'Confirmar' }).click();

    const refundDialog = page.getByRole('dialog', { name: 'Registrar devolución contable' });
    await expect(refundDialog).toContainText('Máximo: $160.000');
    await refundDialog.locator('input[name="checkoutRefundAmount"]').fill('10000');
    const preparationRequestPromise = page.waitForRequest(currentRequest =>
      currentRequest.method() === 'POST' && currentRequest.url().endsWith(`/stays/${stay.id}/checkout/preparation`)
    );
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/stays/${stay.id}/checkout`)
    );
    await refundDialog.getByRole('button', { name: 'Confirmar importe' }).click();
    const preparationRequest = await preparationRequestPromise;
    expect(preparationRequest.postDataJSON().recalcularPrecioSalidaAnticipada).toBe(true);
    expect(preparationRequest.postDataJSON().montoSeniaDevueltaAdicional).toBe(10_000);
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.precioTotalReserva).toBe(80_000);
    expect(body.montoPagadoReserva).toBe(240_000);
    expect(body.montoSeniaDevueltaReserva).toBe(10_000);
    expect(response.request().postDataJSON().ownerTimeZone)
      .toBe(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone));
    expect(response.request().postDataJSON().recalcularPrecioSalidaAnticipada).toBe(true);
    expect(response.request().postDataJSON().montoSeniaDevueltaAdicional).toBe(0);
    expect(response.request().postDataJSON().montoPagadoEnCheckOut).toBe(0);
  });

  test('ofrece fechas sin horarios por defecto y propone 13:00 y 10:00 al activarlos', async ({ page }) => {
    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    const checkIn = page.locator('input[formcontrolname="fechaCheckIn"]');
    const checkOut = page.locator('input[formcontrolname="fechaCheckOut"]');
    const includeTimes = page.locator('input[formcontrolname="incluirHorarios"]');
    await expect(includeTimes).not.toBeChecked();
    await expect(page.locator('input[formcontrolname="horaCheckInPlaneada"]')).toHaveCount(0);
    await expect(page.locator('input[formcontrolname="horaCheckOutPlaneada"]')).toHaveCount(0);
    await expect(checkOut).toHaveValue(addDays(await checkIn.inputValue(), 1));

    await includeTimes.check();
    await expect(page.locator('input[formcontrolname="horaCheckInPlaneada"]')).toHaveValue('13:00');
    await expect(page.locator('input[formcontrolname="horaCheckOutPlaneada"]')).toHaveValue('10:00');
  });

  test('no persiste los horarios sugeridos si el owner no activa la selección de horas', async ({ page }) => {
    const booking = createBooking('SinHorariosPersistidos', 8, 2, 1, 0);
    const createResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST' && response.url().endsWith('/reservations')
    );
    await createReservation(page, booking);
    const response = await createResponsePromise;
    expect(response.status()).toBe(201);
    const requestBody = response.request().postDataJSON();
    const responseBody = await response.json();
    expect(requestBody.horaCheckInPlaneada ?? null).toBeNull();
    expect(requestBody.horaCheckOutPlaneada ?? null).toBeNull();
    expect(responseBody.horaCheckInPlaneada ?? null).toBeNull();
    expect(responseBody.horaCheckOutPlaneada ?? null).toBeNull();

    const row = page.getByRole('row').filter({ hasText: booking.name });
    await expect(row).not.toContainText('13:00');
    await expect(row).not.toContainText('10:00');
  });

  test('permite ajustar un horario ya guardado al coincidir fechas y crea la reserva con el margen correspondiente', async ({ page, request }) => {
    const previousBooking = createBooking('HorariosPrevios', 3, 2, 1, 0);
    const previousReservationId = await createTimedReservation(
      page,
      request,
      ownerToken,
      previousBooking.lastName,
      previousBooking.checkInDate,
      addDays(previousBooking.checkInDate, previousBooking.nights),
      '13:00',
      '10:00'
    );
    const nextCheckIn = addDays(previousBooking.checkInDate, previousBooking.nights);
    const newBooking = createBooking('HorariosNuevos', 5, 1, 1, 0);

    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    await page.locator('input[formcontrolname="firstName"]').fill(newBooking.firstName);
    await page.locator('input[formcontrolname="lastName"]').fill(newBooking.lastName);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await page.locator('input[formcontrolname="fechaCheckIn"]').fill(nextCheckIn);
    await page.locator('input[formcontrolname="fechaCheckOut"]').fill(addDays(nextCheckIn, 1));
    await page.locator('input[formcontrolname="incluirHorarios"]').check();
    await page.locator('input[formcontrolname="horaCheckInPlaneada"]').fill('14:00');
    await page.locator('input[formcontrolname="horaCheckOutPlaneada"]').fill('10:00');
    await page.locator('input[formcontrolname="montoSenia"]').fill('0');
    const departmentSelect = page.locator('select[formcontrolname="departmentId"]');
    await selectDepartment(page, departmentName);
    await departmentSelect.press('Tab');

    const dialog = page.getByRole('dialog', { name: 'Revisemos la disponibilidad' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(previousBooking.name);
    await expect(dialog).toContainText('Teléfono: 1123456789');
    const dialogTimes = dialog.locator('input[type="time"]');
    await expect(dialogTimes).toHaveCount(4);
    await expect(dialogTimes.nth(2)).toHaveValue('13:00');
    await dialogTimes.nth(2).fill('12:00');
    await dialogTimes.nth(3).fill('10:00');
    await expect(dialog.getByText('Tiempo entre huéspedes:')).toContainText('4 h');
    await expect(dialog.locator('.border-emerald-300')).toBeVisible();

    const updateResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().endsWith(`/reservations/${previousReservationId}`)
    );
    const updateRequestPromise = page.waitForRequest(request =>
      request.method() === 'PUT' && request.url().includes('/reservations/')
    );
    const createRequestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/reservations')
    );
    await dialog.getByRole('button', { name: 'Confirmar y crear reserva' }).click();
    const updateRequest = await updateRequestPromise;
    const updateResponse = await updateResponsePromise;
    const createRequest = await createRequestPromise;
    expect(updateRequest.postDataJSON().horaCheckInPlaneada).toBe('12:00');
    expect(updateRequest.postDataJSON().horaCheckOutPlaneada).toBe('10:00');
    expect(updateResponse.status()).toBe(200);
    const persistedReservationResponse = await request.get(
      `http://localhost:8081/api/v1/reservations/${previousReservationId}`,
      { headers: { Authorization: `Bearer ${ownerToken}` } }
    );
    expect(persistedReservationResponse.status()).toBe(200);
    const persistedReservation = await persistedReservationResponse.json();
    expect(String(persistedReservation.horaCheckInPlaneada).slice(0, 5)).toBe('12:00');
    expect(String(persistedReservation.horaCheckOutPlaneada).slice(0, 5)).toBe('10:00');
    expect(createRequest.postDataJSON().horaCheckInPlaneada).toBe('14:00');
    expect(createRequest.postDataJSON().horaCheckOutPlaneada).toBe('10:00');
    await expect(page.getByText('Reserva creada exitosamente.')).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: previousBooking.name })).toContainText('10:00');
    await expect(page.getByRole('row').filter({ hasText: newBooking.name })).toContainText('14:00');
  });

  test('bloquea horarios incompletos y permite cancelar la revisión sin guardar la reserva', async ({ page }) => {
    const previousBooking = createBooking('HorariosIncompletos', 3, 2, 1, 0);
    await createReservation(page, previousBooking);
    const newBooking = createBooking('ReservaCanceladaEnRevision', 5, 1, 1, 0);

    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    await page.locator('input[formcontrolname="firstName"]').fill(newBooking.firstName);
    await page.locator('input[formcontrolname="lastName"]').fill(newBooking.lastName);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await page.locator('input[formcontrolname="fechaCheckIn"]').fill(newBooking.checkInDate);
    await page.locator('input[formcontrolname="fechaCheckOut"]').fill(addDays(newBooking.checkInDate, 1));
    await page.locator('input[formcontrolname="incluirHorarios"]').check();
    await page.locator('input[formcontrolname="horaCheckInPlaneada"]').fill('14:00');
    await page.locator('input[formcontrolname="horaCheckOutPlaneada"]').fill('10:00');
    await page.locator('input[formcontrolname="montoSenia"]').fill('0');
    const departmentSelect = page.locator('select[formcontrolname="departmentId"]');
    await selectDepartment(page, departmentName);
    await departmentSelect.press('Tab');

    const dialog = page.getByRole('dialog', { name: 'Revisemos la disponibilidad' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('No se puede comprobar que el departamento esté libre sin los horarios de ambas reservas.');
    const dialogTimes = dialog.locator('input[type="time"]');
    await expect(dialogTimes).toHaveCount(4);
    await expect(dialogTimes.nth(2)).toHaveValue('');
    await expect(dialogTimes.nth(3)).toHaveValue('');
    const confirmButton = dialog.getByRole('button', { name: 'Confirmar y crear reserva' });
    await expect(confirmButton).toBeDisabled();
    await dialogTimes.nth(2).fill('13:00');
    await expect(confirmButton).toBeDisabled();

    let reservationCreateRequested = false;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/reservations')) {
        reservationCreateRequested = true;
      }
    });
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: newBooking.name })).toHaveCount(0);
    expect(reservationCreateRequested).toBe(false);
  });


  test('cobra dos noches entre check-in y check-out en fechas distintas', async ({ page }) => {
    const booking = createBooking('DosNoches', 10, 2, 1, 0);
    const createRequestPromise = page.waitForRequest(outgoingRequest =>
      outgoingRequest.method() === 'POST' && outgoingRequest.url().endsWith('/reservations')
    );
    await createReservation(page, booking);
    const createRequest = await createRequestPromise;
    const body = createRequest.postDataJSON();
    expect(body.fechaCheckOut).toBe(addDays(booking.checkInDate, 2));
    expect(body.precioTotal).toBe(pricePerNight * 2);
  });

  test('bloquea una reserva por solapamiento y libera disponibilidad al cancelar la pendiente', async ({ page, request }) => {
    const startDate = addDays(baseDate, 2);
    const endDate = addDays(startDate, 2);
    const existingName = `Reservante Ocupado${Date.now()}`;
    await page.goto('/#/dashboard');
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const existingResponse = await request.post('http://localhost:8081/api/v1/reservations', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        firstName: 'Reservante',
        lastName: existingName,
        documentNumber: nextDocumentNumber(),
        phoneNumber: '1198765432',
        cantidadPersonas: 1,
        cantidadVehiculos: 0,
        fechaCheckIn: startDate,
        fechaCheckOut: endDate,
        ownerTimeZone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
        horaCheckInPlaneada: '13:00',
        horaCheckOutPlaneada: '10:00',
        departmentId,
        precioTotal: pricePerNight * 2,
        montoSenia: 0
      }
    });
    expect(existingResponse.status(), await existingResponse.text()).toBe(201);

    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    await page.locator('input[formcontrolname="firstName"]').fill('Nueva');
    await page.locator('input[formcontrolname="lastName"]').fill(`Reserva${Date.now()}`);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await page.locator('input[formcontrolname="fechaCheckIn"]').fill(startDate);
    await page.locator('input[formcontrolname="fechaCheckOut"]').fill(endDate);
    await page.locator('input[formcontrolname="incluirHorarios"]').check();
    await page.locator('input[formcontrolname="horaCheckInPlaneada"]').fill('14:00');
    await page.locator('input[formcontrolname="horaCheckOutPlaneada"]').fill('10:00');
    await page.locator('input[formcontrolname="montoSenia"]').fill('0');
    await selectDepartment(page, departmentName);
    await page.getByRole('button', { name: 'Crear reserva' }).click();

    const dialog = page.getByRole('dialog', { name: 'Revisemos la disponibilidad' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(existingName);
    await expect(dialog).toContainText('Teléfono: 1198765432');
    await expect(dialog).toContainText('Pendiente');
    await expect(dialog).toContainText('Se recomienda contactar al reservante');
    await expect(dialog).toContainText('Los horarios de esta reserva se superponen');
    await expect(dialog.getByRole('button', { name: 'Confirmar y crear reserva' })).toBeDisabled();

    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
    await page.goto('/#/dashboard/reservations');
    const existingRow = page.getByRole('row').filter({ hasText: existingName });
    await cancelReservation(page, existingRow, true);
    await expect(existingRow).toContainText('Cancelada');

    const replacementBooking = createBooking('ReservaTrasCancelar', 2, 2, 1, 0);
    await createReservation(page, replacementBooking);
  });

  test('bloquea nuevas reservas mientras el departamento tiene una estadía en curso', async ({ page }) => {
    const booking = createBooking('EstadiaActivaBloqueante', 0, 2, 1, minimumDeposit);
    await createReservation(page, booking);
    const tenant = { firstName: 'Huésped', lastName: `Alojado${Date.now()}` };
    await checkInFromReservation(page, booking, [tenant], 0);

    const dialog = await openAvailabilityReview(page, booking.checkInDate, '14:00');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(`${booking.name} todavía está alojado`);
    await expect(dialog.getByRole('button', { name: 'Confirmar y crear reserva' })).toBeDisabled();
  });

  test('muestra en rojo el margen de exactamente dos horas y permite continuar', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const oldCheckIn = addDays(baseDate, 12);
    const oldCheckOut = addDays(oldCheckIn, 2);
    await createTimedReservation(page, request, token!, `Reserva anterior dos horas ${Date.now()}`, oldCheckIn, oldCheckOut, '13:00', '10:00');

    const dialog = await openAvailabilityReview(page, oldCheckOut, '12:00');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Tiempo entre huéspedes:')).toContainText('2 h');
    await expect(dialog.locator('.border-red-300')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Confirmar y crear reserva' })).toBeEnabled();
  });

  test('muestra en rojo un margen menor a dos horas sin bloquear la decisión del usuario', async ({ page, request }) => {
    const token = await page.evaluate(() => localStorage.getItem('token'));
    expect(token).toBeTruthy();
    const oldCheckIn = addDays(baseDate, 16);
    const oldCheckOut = addDays(oldCheckIn, 2);
    await createTimedReservation(page, request, token!, `Reserva anterior menos dos ${Date.now()}`, oldCheckIn, oldCheckOut, '13:00', '10:00');

    const dialog = await openAvailabilityReview(page, oldCheckOut, '11:59');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Tiempo entre huéspedes:')).toContainText('1 h 59 min');
    await expect(dialog.locator('.border-red-300')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Confirmar y crear reserva' })).toBeEnabled();
  });

  test('crea una reserva del mismo día con horarios y cobra una noche completa', async ({ page }) => {
    const sameDay = addDays(baseDate, 4);
    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    await page.locator('input[formcontrolname="firstName"]').fill('Ana');
    await page.locator('input[formcontrolname="lastName"]').fill(`Mismo Día${Date.now()}`);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await page.locator('input[formcontrolname="fechaCheckIn"]').fill(sameDay);
    await page.locator('input[formcontrolname="incluirHorarios"]').check();
    await page.locator('input[formcontrolname="fechaCheckOut"]').fill(sameDay);
    await page.locator('input[formcontrolname="horaCheckInPlaneada"]').fill('08:00');
    await page.locator('input[formcontrolname="horaCheckOutPlaneada"]').fill('10:00');
    await page.locator('input[formcontrolname="montoSenia"]').fill('0');
    await selectDepartment(page, departmentName);

    await expect(page.locator('input[formcontrolname="cantidadNoches"]')).toHaveValue('1');
    await expect(page.locator('input[formcontrolname="precioTotal"]')).toHaveValue(String(pricePerNight));
    const createRequestPromise = page.waitForRequest(request =>
      request.method() === 'POST' && request.url().endsWith('/reservations')
    );
    await page.getByRole('button', { name: 'Crear reserva' }).click();
    const createRequest = await createRequestPromise;
    expect(createRequest.postDataJSON()).toEqual(expect.objectContaining({
      fechaCheckIn: sameDay,
      fechaCheckOut: sameDay,
      horaCheckInPlaneada: '08:00',
      horaCheckOutPlaneada: '10:00',
      precioTotal: pricePerNight
    }));
    await expect(page.getByText('Reserva creada exitosamente.')).toBeVisible();
  });

  test('rechaza reservas del mismo día si el check-out es igual o anterior al check-in', async ({ page }) => {
    const sameDay = addDays(baseDate, 28);
    const checkOutBeforeCheckInMessage = 'Para una reserva del mismo día, la hora de check-out debe ser posterior a la de check-in.';
    await page.goto('/#/dashboard/reservations');
    await page.getByTestId('toggle-reservation-form').click();
    await page.locator('input[formcontrolname="firstName"]').fill('Ana');
    await page.locator('input[formcontrolname="lastName"]').fill(`HorarioInválido ${Date.now()}`);
    await page.locator('input[formcontrolname="documentNumber"]').fill(nextDocumentNumber());
    await page.locator('input[formcontrolname="phoneNumber"]').fill('1123456789');
    await page.locator('input[formcontrolname="cantidadPersonas"]').fill('1');
    await page.locator('input[formcontrolname="fechaCheckIn"]').fill(sameDay);
    await page.locator('input[formcontrolname="fechaCheckOut"]').fill(sameDay);
    await page.locator('input[formcontrolname="incluirHorarios"]').check();
    await page.locator('input[formcontrolname="horaCheckInPlaneada"]').fill('14:00');
    const checkOut = page.locator('input[formcontrolname="horaCheckOutPlaneada"]');
    await checkOut.fill('14:00');
    await page.locator('input[formcontrolname="montoSenia"]').fill('0');
    await selectDepartment(page, departmentName);

    const form = page.locator('form');
    await expect(form.getByText(checkOutBeforeCheckInMessage)).toBeVisible();
    let reservationCreateRequested = false;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/reservations')) {
        reservationCreateRequested = true;
      }
    });

    for (const invalidCheckOut of ['14:00', '13:59']) {
      await checkOut.fill(invalidCheckOut);
      await expect(form.getByText(checkOutBeforeCheckInMessage)).toBeVisible();
      await page.getByRole('button', { name: 'Crear reserva' }).click();
      await expect(page.getByText('Error', { exact: true })).toBeVisible();
      await expect(page.getByText(checkOutBeforeCheckInMessage).last()).toBeVisible();
      await page.getByRole('button', { name: 'Entendido' }).click();
    }

    expect(reservationCreateRequested).toBe(false);
    await expect(page.getByText('Reserva creada exitosamente.')).toHaveCount(0);
  });

  test('busca huéspedes, limpia filtros y muestra las clasificaciones o el estado vacío', async ({ page }) => {
    const tenants = [
      {
        id: 61,
        documentNumber: '123456789',
        firstName: 'Ana',
        lastName: 'Pérez',
        email: 'ana@example.com',
        phoneNumber: '099123456',
        dateOfBirth: '1990-04-15',
        averageScore: 4.5
      },
      {
        id: 62,
        documentNumber: '987654321',
        firstName: 'Bruno',
        lastName: 'Acosta',
        email: 'bruno@example.com',
        phoneNumber: '098654321',
        dateOfBirth: '1988-03-22'
      }
    ];
    const classifications = [{
      id: 71,
      score: 4,
      reviewComment: 'Buena estadía',
      date: '2026-12-01T10:00:00',
      stayId: 81,
      tenantName: 'Ana Pérez'
    }];
    const tenantQueries: URL[] = [];

    await page.route('**/api/v1/tenants**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/classifications')) {
        await route.fulfill({ json: url.pathname.includes('/62/') ? [] : classifications });
        return;
      }

      tenantQueries.push(url);
      const documentQuery = url.searchParams.get('documentNumber')?.toLowerCase() ?? '';
      const nameQuery = url.searchParams.get('name')?.toLowerCase() ?? '';
      const results = tenants.filter(tenant =>
        tenant.documentNumber.toLowerCase().includes(documentQuery)
        && `${tenant.firstName} ${tenant.lastName}`.toLowerCase().includes(nameQuery)
      );
      await route.fulfill({ json: results });
    });

    await page.goto('/#/dashboard/tenants');
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Bruno Acosta' })).toBeVisible();

    await page.getByPlaceholder('Ej: 12345678').fill('345');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Bruno Acosta' })).toHaveCount(0);
    expect(tenantQueries[tenantQueries.length - 1].searchParams.get('documentNumber')).toBe('345');

    await page.getByRole('button', { name: 'Limpiar' }).click();
    await expect(page.getByPlaceholder('Ej: 12345678')).toHaveValue('');
    await expect(page.getByPlaceholder('Ej: Juan Pérez')).toHaveValue('');
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Bruno Acosta' })).toBeVisible();

    await page.getByPlaceholder('Ej: Juan Pérez').fill('Ana Pérez');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByRole('cell', { name: 'Ana Pérez' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Bruno Acosta' })).toHaveCount(0);
    expect(tenantQueries[tenantQueries.length - 1].searchParams.get('name')).toBe('Ana Pérez');

    await page.getByRole('row').filter({ hasText: 'Ana Pérez' })
      .getByRole('button', { name: 'Ver clasificaciones' }).click();
    await expect(page.getByText('(4/5)')).toBeVisible();
    await expect(page.getByText('Buena estadía')).toBeVisible();
    await expect(page.getByText(/01\/12\/2026/)).toBeVisible();

    await page.getByRole('button', { name: 'Limpiar' }).click();
    await page.getByRole('row').filter({ hasText: 'Bruno Acosta' })
      .getByRole('button', { name: 'Ver clasificaciones' }).click();
    await expect(page.getByText('Este inquilino aún no tiene clasificaciones.')).toBeVisible();
  });

  test('marca en rojo la reserva ante daños mayores y permite confirmar el check-in existente', async ({ page, request }) => {
    test.setTimeout(90_000);
    const scenarioDepartment = await createDepartmentForScenario(
      request,
      ownerToken,
      `Unidad con daños mayores ${Date.now()}`,
      pricePerNight
    );
    const firstBooking = createBooking('DanoMayorSalida', 0, 1, 1, 0);
    await createTimedReservation(
      page,
      request,
      ownerToken,
      firstBooking.lastName,
      firstBooking.checkInDate,
      addDays(firstBooking.checkInDate, 1),
      '13:00',
      '10:00',
      scenarioDepartment.id
    );
    const nextBooking = createBooking('ReservaDañoMayor', 2, 1, 1, 0);
    const nextReservationId = await createTimedReservation(
      page,
      request,
      ownerToken,
      nextBooking.lastName,
      nextBooking.checkInDate,
      addDays(nextBooking.checkInDate, 1),
      '13:00',
      '10:00',
      scenarioDepartment.id
    );
    await setLocalTestDate(page, request, firstBooking.checkInDate);
    const firstTenant = { firstName: 'Huésped', lastName: `Primero${Date.now()}` };
    const firstStay = await checkInFromReservation(page, firstBooking, [firstTenant], pricePerNight);
    await page.getByRole('dialog', { name: 'Check-in realizado' }).getByRole('button', { name: 'Seguir haciendo check-in' }).click();

    const firstCheckoutDate = addDays(firstBooking.checkInDate, 1);
    await setLocalTestDate(page, request, firstCheckoutDate);
    const firstCheckoutResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' && response.url().endsWith(`/stays/${firstStay.id}/checkout`)
    );
    await startCheckout(page, `${firstTenant.firstName} ${firstTenant.lastName}`, firstCheckoutDate, '10:00', 'MAJOR_DAMAGE');
    const firstCheckoutResponse = await firstCheckoutResponsePromise;
    expect(firstCheckoutResponse.status()).toBe(200);
    const completedStay = await firstCheckoutResponse.json();
    expect(completedStay.estadoDepartamentoAlIngreso).toBe('GOOD');
    expect(completedStay.estadoDepartamento).toBe('MAJOR_DAMAGE');
    await page.getByRole('dialog', { name: 'Check-out finalizado' }).getByRole('button', { name: 'Volver a Estadías' }).click();

    await page.goto('/#/dashboard/reservations');
    const upcomingReservationRow = page.getByRole('row').filter({ hasText: nextBooking.name });
    await expect(upcomingReservationRow).toHaveClass(/reservation-attention/);
    await expect(upcomingReservationRow).toContainText('Atención · daños mayores');
    const departmentSelect = page.locator('select[formcontrolname="departmentId"]');
    const blockedDepartmentOption = departmentSelect.locator('option').filter({ hasText: scenarioDepartment.nombre });
    await expect(blockedDepartmentOption).toBeDisabled();

    await setLocalTestDate(page, request, nextBooking.checkInDate);
    const nextTenant = { firstName: 'Huésped', lastName: `Siguiente${Date.now()}` };
    const nextStay = await checkInFromReservation(
      page,
      nextBooking,
      [nextTenant],
      pricePerNight,
      nextBooking.checkInDate,
      'MAJOR_DAMAGE',
      true
    );
    expect(nextStay.estadoDepartamentoAlIngreso).toBe('MAJOR_DAMAGE');
    const nextReservationResponse = await request.get(`http://localhost:8081/api/v1/reservations/${nextReservationId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(nextReservationResponse.status()).toBe(200);
    expect((await nextReservationResponse.json()).checkInRealizado).toBe(true);
    await page.goto('/#/dashboard/reservations');
    const checkedInReservationRow = page.getByRole('row').filter({ hasText: nextBooking.name });
    await expect(checkedInReservationRow).not.toHaveClass(/reservation-attention/);
  });

  test('advierte reservas con limpieza, alerta en ambas pantallas y marca listo sin quitar pausa', async ({ page, request }) => {
    test.setTimeout(90_000);
    const scenarioDepartment = await createDepartmentForScenario(
      request,
      ownerToken,
      `Unidad para limpieza y alerta ${Date.now()}`,
      pricePerNight
    );
    const firstBooking = createBooking('LimpiezaCheckout', 0, 1, 1, 0);
    await createTimedReservation(
      page,
      request,
      ownerToken,
      firstBooking.lastName,
      firstBooking.checkInDate,
      addDays(firstBooking.checkInDate, 1),
      '13:00',
      '10:00',
      scenarioDepartment.id
    );
    await setLocalTestDate(page, request, firstBooking.checkInDate);
    const firstTenant = { firstName: 'Huésped', lastName: `Entrega${Date.now()}` };
    await checkInFromReservation(page, firstBooking, [firstTenant], pricePerNight);
    await page.getByRole('dialog', { name: 'Check-in realizado' }).getByRole('button', { name: 'Seguir haciendo check-in' }).click();

    const checkoutDate = addDays(firstBooking.checkInDate, 1);
    await setLocalTestDate(page, request, checkoutDate);
    const checkoutResponsePromise = page.waitForResponse(response =>
      response.request().method() === 'PATCH' && response.url().endsWith('/checkout')
    );
    await startCheckout(page, `${firstTenant.firstName} ${firstTenant.lastName}`, checkoutDate, '10:00', 'CLEANING_REQUIRED');
    const checkoutResponse = await checkoutResponsePromise;
    expect(checkoutResponse.status()).toBe(200);
    const completedStay = await checkoutResponse.json();
    expect(completedStay.estadoDepartamentoAlIngreso).toBe('GOOD');
    expect(completedStay.estadoDepartamento).toBe('CLEANING_REQUIRED');
    await page.getByRole('dialog', { name: 'Check-out finalizado' }).getByRole('button', { name: 'Volver a Estadías' }).click();

    const nextBooking = createBooking('ReservaLimpieza', 4, 1, 1, 0);
    const nextReservationId = await createReservation(page, nextBooking, scenarioDepartment.nombre);
    const reservationResponse = await request.get(`http://localhost:8081/api/v1/reservations/${nextReservationId}`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(reservationResponse.status()).toBe(200);
    expect((await reservationResponse.json()).estadoDepartamentoAceptado).toBe('CLEANING_REQUIRED');

    const alertInstant = await page.evaluate(date => {
      const [year, month, day] = date.split('-').map(Number);
      return new Date(year, month - 1, day, 9, 0).toISOString();
    }, nextBooking.checkInDate);
    await setSimulatedTime(page, request, ownerToken, alertInstant);
    const pauseResponse = await request.post(`http://localhost:8081/api/v1/departments/${scenarioDepartment.id}/pause`, {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(pauseResponse.status()).toBe(200);

    await page.goto('/#/dashboard/departments');
    const departmentTable = page.getByRole('table').filter({
      has: page.getByRole('columnheader', { name: 'Condición operativa' })
    });
    const departmentRow = departmentTable.getByRole('row').filter({ hasText: scenarioDepartment.nombre });
    const departmentAlert = page.locator('[data-testid="department-condition-alert"]:visible');
    await expect(departmentRow).toContainText('Requiere limpieza');
    await expect(departmentAlert).toContainText(nextBooking.name);
    await page.goto('/#/dashboard');
    const dashboardAlert = page.getByTestId('dashboard-condition-alert');
    await expect(dashboardAlert).toContainText(scenarioDepartment.nombre);
    await expect(dashboardAlert).toContainText(nextBooking.name);
    await expect(dashboardAlert).toContainText('13:00');

    await page.goto('/#/dashboard/departments');
    await departmentRow.getByRole('button', { name: 'Marcar listo' }).click();
    await expect(page.getByText(/marcado como listo\. Sigue pausado/)).toBeVisible();
    await expect(page.locator('[data-testid="department-condition-alert"]:visible')).toHaveCount(0);
    const departmentsResponse = await request.get('http://localhost:8081/api/v1/departments', {
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    expect(departmentsResponse.status()).toBe(200);
    const updatedDepartment = (await departmentsResponse.json()).find(
      (department: { id: number }) => department.id === scenarioDepartment.id
    );
    expect(updatedDepartment.estadoOperativo).toBe('GOOD');
    expect(updatedDepartment.pausado).toBe(true);
  });

  test('incluye en el historial del owner huéspedes de estadías retroactivas sin reserva', async ({ page, request }) => {
    const documentNumber = nextDocumentNumber();
    const accessToken = await page.evaluate(() => localStorage.getItem('token'));
    expect(accessToken).toBeTruthy();
    const retroactiveStayResponse = await request.post('http://localhost:8081/api/v1/stays/retroactive', {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: {
        departmentId,
        fechaCheckIn: addDays(baseDate, -60),
        fechaCheckOut: addDays(baseDate, -57),
        cantidadPersonas: 1,
        tenants: [{
          documentNumber,
          firstName: 'Huesped',
          lastName: `Retroactivo${Date.now()}`,
          phoneNumber: '099123456'
        }]
      }
    });
    expect(retroactiveStayResponse.status()).toBe(201);

    await page.goto('/#/dashboard/tenants');
    await page.getByPlaceholder('Ej: 12345678').fill(documentNumber.slice(1, -1));
    await page.getByRole('button', { name: 'Buscar' }).click();

    const tenantRow = page.getByRole('row').filter({ hasText: documentNumber });
    await expect(tenantRow.getByRole('cell').first()).toContainText(/^Huesped Retroactivo/);
    await expect(tenantRow.getByRole('cell', { name: documentNumber })).toBeVisible();
  });
});