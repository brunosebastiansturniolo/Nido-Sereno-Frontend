import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { DepartmentService } from '../../services/department.service';
import { ReservationService } from '../../services/reservation.service';
import { GuestCheckInService } from '../../services/guest-check-in.service';
import { GuestCheckInAccessResponse } from '../../models/guest-check-in.models';
import { ReservationResponse } from '../../models/reservation.models';
import { addNightsToDate, getCurrentLocalDateString, getCurrentLocalDateTimeString } from '../../shared/pricing.utils';
import { StayService } from '../../services/stay.service';
import { TenantService } from '../../services/tenant.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { DepartmentResponse } from '../../models/department.models';
import { CheckInRequest, StayResponse } from '../../models/stay.models';
import { StaysComponent } from './stays';

describe('StaysComponent pricing', () => {
  let component: StaysComponent;
  let fixture: ComponentFixture<StaysComponent>;
  let guestCheckInService: jasmine.SpyObj<GuestCheckInService>;

  beforeEach(() => {
    guestCheckInService = jasmine.createSpyObj<GuestCheckInService>('GuestCheckInService', [
      'getOwnerAccess', 'activateAccess', 'closeAccess', 'getOwnerExpressAccess', 'activateExpressAccess',
      'closeExpressAccess', 'getPublicCheckInLink', 'getDepartmentQrCheckInLink'
    ]);
    guestCheckInService.getOwnerAccess.and.returnValue(of({ active: false, expiresAt: null, submissions: [] }));
    guestCheckInService.getOwnerExpressAccess.and.returnValue(of({ active: false, expiresAt: null, submissions: [] }));
    guestCheckInService.activateAccess.and.returnValue(of({ active: true, expiresAt: null, submissions: [] }));
    guestCheckInService.activateExpressAccess.and.returnValue(of({ active: true, expiresAt: null, submissions: [] }));
    guestCheckInService.closeAccess.and.returnValue(of(void 0));
    guestCheckInService.closeExpressAccess.and.returnValue(of(void 0));
    guestCheckInService.getPublicCheckInLink.and.callFake((accessId: string) => `http://localhost:4300/?access=${accessId}`);
    guestCheckInService.getDepartmentQrCheckInLink.and.callFake((token: string) => `http://localhost:4300/?department=${token}`);
    TestBed.configureTestingModule({
      imports: [StaysComponent],
      providers: [
        provideRouter([]),
        FormBuilder,
        { provide: ActivatedRoute, useValue: { snapshot: { data: { view: 'check-in' }, queryParamMap: { get: () => null, has: () => false } } } },
        {
          provide: StayService,
          useValue: {
            getMyStays: () => of([]),
            checkInFromReservation: () => of({}),
            retroactiveCheckInFromReservation: () => of({}),
            createRetroactiveStay: jasmine.createSpy('createRetroactiveStay').and.returnValue(of({} as StayResponse)),
            updateRetroactivePayment: jasmine.createSpy('updateRetroactivePayment').and.callFake((_id: number, request: { monto: number }) =>
              of({ id: 3, departmentId: 9, status: 'COMPLETED', montoPagadoRetroactivo: request.monto } as StayResponse)),
            finalizeStay: () => of({}),
            registerPayment: () => of({}),
            extendStay: () => of({}),
            prepareCheckout: () => of({})
          }
        },
        { provide: ReservationService, useValue: { getMyReservations: () => of([]) } },
        { provide: GuestCheckInService, useValue: guestCheckInService },
        { provide: DepartmentService, useValue: { getMyDepartments: () => of([]) } },
        { provide: TenantService, useValue: { searchTenantByDocumentNumber: () => of(null) } },
        {
          provide: AutoFillService,
          useValue: {
            autoFillReservation: () => ({
              firstName: 'Ana',
              lastName: 'García',
              documentNumber: '12345678',
              phoneNumber: '1123456789',
              cantidadPersonas: 2,
              cantidadVehiculos: 1
            }),
            autoFillTenant: () => ({}),
            autoFillCheckIn: () => ({
              fechaHoraCheckInReal: '2025-01-10T15:00',
              montoPagadoEnCheckIn: 100,
              comentariosCheckIn: 'Se entregaron las llaves al llegar.'
            })
          }
        }
      ]
    });
    fixture = TestBed.createComponent(StaysComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.departments = [{ id: 9, precioPorNoche: 12000 } as DepartmentResponse];
  });

  it('calculates express pricing for a select value represented as a string', () => {
    component.expressForm.patchValue({
      fechaHoraCheckInReal: '2025-01-10T15:00',
      fechaCheckOutPlaneada: '2025-01-12',
      departmentId: '9'
    });

    expect(component.calculatedNights).toBe(2);
    expect(component.calculatedTotal).toBe(24000);
    expect(component.expressForm.get('precioTotal')?.value).toBe(24000);
  });

  it('requires delivery condition for live check-ins and leaves it optional for retroactive records', () => {
    expect(component.expressForm.get('estadoDepartamentoAlIngreso')?.hasError('required')).toBeTrue();
    expect(component.existingForm.get('estadoDepartamentoAlIngreso')?.hasError('required')).toBeTrue();

    const today = getCurrentLocalDateString();
    const retroactiveDate = new Date(`${today}T00:00:00`);
    retroactiveDate.setDate(retroactiveDate.getDate() - 2);
    const retroactiveDateString = `${retroactiveDate.getFullYear()}-${String(retroactiveDate.getMonth() + 1).padStart(2, '0')}-${String(retroactiveDate.getDate()).padStart(2, '0')}`;
    component.existingForm.get('fechaHoraCheckInReal')?.setValue(`${retroactiveDateString}T15:00`);
    component.onExistingCheckInDateChange();
    expect(component.existingForm.get('estadoDepartamentoAlIngreso')?.hasError('required')).toBeFalse();

    component.existingForm.get('fechaHoraCheckInReal')?.setValue(`${today}T15:00`);
    component.onExistingCheckInDateChange();
    expect(component.existingForm.get('estadoDepartamentoAlIngreso')?.hasError('required')).toBeTrue();
  });

  it('shows stay details and links back to the associated reservation', () => {
    const stay = {
      id: 21,
      reservationId: 42,
      departmentId: 9,
      departmentName: 'Depto Norte',
      status: 'COMPLETED',
      fechaHoraCheckInReal: '2026-12-10T15:00:00',
      fechaCheckInPlaneada: '2026-12-10',
      fechaCheckOutPlaneada: '2026-12-12',
      fechaHoraCheckOutReal: '2026-12-12T10:00:00',
      cantidadNoches: 2,
      cantidadPersonas: 2,
      cantidadVehiculos: 1,
      estadoDepartamentoAlIngreso: 'GOOD',
      estadoDepartamento: 'MINOR_DAMAGE',
      comentariosCheckIn: 'Se entregaron las llaves.',
      precioTotalReserva: 50000,
      montoPagadoReserva: 20000,
      tenants: [{
        id: 1,
        firstName: 'Ana',
        lastName: 'García',
        documentNumber: '12345678',
        email: 'ana@example.com',
        phoneNumber: '1122334455',
        dateOfBirth: '1990-05-04'
      }]
    } as StayResponse;

    component.isCheckInView = false;
    component.stays = [stay];
    fixture.detectChanges();
    const stayCard = fixture.nativeElement.querySelector('[data-testid="stay-card-21"]') as HTMLElement;
    const stayRow = (fixture.nativeElement.querySelector('[data-testid="stay-details-21"]') as HTMLButtonElement).closest('tr') as HTMLElement;
    expect(stayCard.textContent).toContain('Estadía #21');
    expect(fixture.nativeElement.querySelector('[data-testid="stay-id-21"]').textContent).toContain('#21');
    expect(stayCard.textContent).not.toContain('Ana García');
    expect(stayRow.textContent).not.toContain('Ana García');
    (fixture.nativeElement.querySelector('[data-testid="stay-details-21"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[data-testid="stay-details-dialog"]') as HTMLElement;
    const relatedReservationLink = dialog.querySelector('[data-testid="stay-related-reservation-link"]') as HTMLAnchorElement;
    expect(dialog.textContent).toContain('Depto Norte');
    expect(dialog.textContent).toContain('Ana García');
    expect(dialog.textContent).toContain('Se entregaron las llaves.');
    expect(dialog.textContent).toContain('12345678');
    expect(dialog.textContent).toContain('04/05/1990');
    expect(relatedReservationLink.getAttribute('href')).toContain('detailReservationId=42');

    (dialog.querySelector('[data-testid="close-stay-details"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-testid="stay-card-21"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="stay-details-dialog"]')).not.toBeNull();
  });

  it('activates a temporary guest access for the selected reservation and shows its generated word', () => {
    component.selectedReservation = { id: 21 } as ReservationResponse;
    guestCheckInService.activateAccess.and.returnValue(of({
      accessId: 'public-access',
      active: true,
      expiresAt: '2026-12-10T21:00:00Z',
      word: 'perro',
      submissions: []
    }));

    component.activateGuestCheckInAccess();

    expect(guestCheckInService.activateAccess).toHaveBeenCalledWith(21, { durationMinutes: 5 });
    expect(component.guestAccessWord).toBe('perro');
    expect(component.guestCheckInLink).toContain('public-access');
  });

  it('activates a temporary guest access for the selected Express department', () => {
    component.expressForm.patchValue({ departmentId: 9 });
    guestCheckInService.activateExpressAccess.and.returnValue(of({
      accessId: 'express-access',
      active: true,
      expiresAt: null,
      word: 'perro',
      submissions: []
    }));

    component.openGuestCheckInAccess('express');
    component.activateGuestCheckInAccess();

    expect(guestCheckInService.getOwnerExpressAccess).toHaveBeenCalledWith(9);
    expect(guestCheckInService.activateExpressAccess).toHaveBeenCalledWith(9, { durationMinutes: 5 });
    expect(component.guestAccessWord).toBe('perro');
  });

  it('loads received guest forms into the Express check-in tenant list', () => {
    component.guestAccessMode = 'express';
    component.guestCheckInAccess = {
      active: true,
      expiresAt: null,
      submissions: [{
        id: 1,
        submittedAt: '2026-12-10T20:00:00Z',
        tenants: [
          { documentNumber: '12345678', firstName: 'Ana', lastName: 'Pérez', phoneNumber: '1111111111' },
          { documentNumber: '22345678', firstName: 'Luz', lastName: 'Pérez', phoneNumber: '2222222222', dateOfBirth: '2012-04-03' }
        ]
      }]
    } as GuestCheckInAccessResponse;

    component.loadReceivedGuestsIntoCheckIn();

    expect(component.expressTenants.length).toBe(2);
    expect(component.expressTenants.at(0).get('firstName')?.value).toBe('Ana');
    expect(component.expressTenants.at(1).get('dateOfBirth')?.value).toBe('2012-04-03');
    expect(component.expressForm.get('cantidadPersonas')?.value).toBe(2);
  });

  it('loads received guest forms into the existing reservation check-in form', () => {
    component.selectedReservation = { id: 21 } as ReservationResponse;
    component.guestCheckInAccess = {
      accessId: 'public-access',
      active: true,
      expiresAt: null,
      submissions: [{
        id: 1,
        submittedAt: '2026-12-10T20:00:00Z',
        tenants: [
          { documentNumber: '12345678', firstName: 'Ana', lastName: 'Pérez', phoneNumber: '1111111111' },
          { documentNumber: '22345678', firstName: 'Luz', lastName: 'Pérez', phoneNumber: '2222222222', dateOfBirth: '2012-04-03' }
        ]
      }]
    } as GuestCheckInAccessResponse;

    component.loadReceivedGuestsIntoCheckIn();

    expect(component.existingTenants.length).toBe(2);
    expect(component.existingTenants.at(0).get('firstName')?.value).toBe('Ana');
    expect(component.existingTenants.at(1).get('firstName')?.value).toBe('Luz');
    expect(component.existingTenants.at(1).get('dateOfBirth')?.value).toBe('2012-04-03');
    expect(component.showGuestCheckInAccessModal).toBeFalse();
  });

  it('does not select a major-damage department in the Express autofill', () => {
    component.departments = [
      { id: 8, pausado: false, estadoOperativo: 'MAJOR_DAMAGE' } as DepartmentResponse,
      { id: 9, pausado: false, estadoOperativo: 'MINOR_DAMAGE' } as DepartmentResponse
    ];

    component.onAutoFillExpressDetails();

    expect(component.expressForm.get('departmentId')?.value).toBe(9);
  });

  it('shows the recorded delivery condition beside the checkout condition selector', () => {
    component.stays = [{
      id: 44,
      status: 'IN_PROGRESS',
      estadoDepartamentoAlIngreso: 'MINOR_DAMAGE'
    } as StayResponse];
    component.isCheckInView = false;
    component.checkoutStayId = 44;
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="checkout-entry-condition"]')?.textContent)
      .toContain('daños menores');

    component.stays[0].estadoDepartamentoAlIngreso = null;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="checkout-entry-condition-unknown"]')?.textContent)
      .toContain('No se registró la condición al ingreso');
  });

  it('only offers additional payments for an in-progress reserved stay with an outstanding balance', () => {
    const stay = {
      id: 44,
      status: 'IN_PROGRESS',
      reservationId: 8,
      precioTotalReserva: 100_000,
      montoPagadoReserva: 60_000,
      montoSeniaDevueltaReserva: 10_000
    } as StayResponse;
    component.stays = [stay];

    expect(component.getStayPaymentOutstandingAmount(stay.id)).toBe(50_000);
    expect(component.canRegisterStayPayment(stay)).toBeTrue();
    expect(component.canRegisterStayPayment({ ...stay, status: 'REQUIRES_ATTENTION' })).toBeTrue();
    expect(component.canRegisterStayPayment({ ...stay, status: 'COMPLETED' })).toBeFalse();
    expect(component.canRegisterStayPayment({ ...stay, reservationId: undefined })).toBeFalse();
    expect(component.canRegisterStayPayment({ ...stay, precioTotalReserva: null })).toBeFalse();
    expect(component.canRegisterStayPayment({ ...stay, montoPagadoReserva: 110_000 })).toBeFalse();
  });

  it('rejects excess payments locally and updates the stay after an accepted payment', () => {
    const stay = {
      id: 44,
      status: 'IN_PROGRESS',
      reservationId: 8,
      precioTotalReserva: 100_000,
      montoPagadoReserva: 60_000,
      montoSeniaDevueltaReserva: 10_000
    } as StayResponse;
    const updatedStay = { ...stay, montoPagadoReserva: 110_000 };
    component.stays = [stay];
    const stayService = TestBed.inject(StayService);
    const registerPayment = spyOn(stayService, 'registerPayment').and.returnValue(of(updatedStay));

    component.openStayPaymentModal(stay);
    component.stayPaymentAmount = 50_000.01;
    component.confirmStayPayment();

    expect(registerPayment).not.toHaveBeenCalled();
    expect(component.stayPaymentError).toBe('El pago no puede superar el saldo pendiente.');

    component.stayPaymentAmount = 50_000;
    component.confirmStayPayment();

    expect(registerPayment).toHaveBeenCalledWith(stay.id, jasmine.objectContaining({
      monto: 50_000,
      ownerTimeZone: jasmine.any(String)
    }));
    expect(component.stays[0].montoPagadoReserva).toBe(110_000);
    expect(component.stays[0].status).toBe('IN_PROGRESS');
    expect(component.showStayPaymentModal).toBeFalse();
  });

  it('cancels a same-day early check-in warning without sending the request', () => {
    const request = { reservationId: 7, fechaHoraCheckInReal: '2025-01-10T14:00' } as CheckInRequest;
    const checkIn = spyOn(TestBed.inject(StayService), 'checkInFromReservation').and.returnValue(of({} as StayResponse));
    component.pendingEarlyCheckInRequest = request;
    component.showEarlyCheckInWarningModal = true;

    component.cancelEarlyCheckInWarning();

    expect(component.showEarlyCheckInWarningModal).toBeFalse();
    expect(component.pendingEarlyCheckInRequest).toBeNull();
    expect(checkIn).not.toHaveBeenCalled();
  });

  it('submits a same-day early check-in only after the owner confirms the warning', () => {
    const request = { reservationId: 7, fechaHoraCheckInReal: '2025-01-10T14:00' } as CheckInRequest;
    const checkIn = spyOn(TestBed.inject(StayService), 'checkInFromReservation').and.returnValue(of({} as StayResponse));
    component.pendingEarlyCheckInRequest = request;
    component.showEarlyCheckInWarningModal = true;

    component.confirmEarlyCheckInWarning();

    expect(checkIn).toHaveBeenCalledOnceWith(request);
    expect(component.showEarlyCheckInWarningModal).toBeFalse();
    expect(component.pendingEarlyCheckInRequest).toBeNull();
  });

  it('prevents submitting the same check-in again while the first request is pending', () => {
    const request = { reservationId: 7, fechaHoraCheckInReal: '2025-01-10T15:00' } as CheckInRequest;
    const response = new Subject<StayResponse>();
    const checkIn = spyOn(TestBed.inject(StayService), 'checkInFromReservation').and.returnValue(response);
    component.checkInMode = 'existing';

    component.executeCheckInFromReservation(request);
    fixture.detectChanges();
    component.executeCheckInFromReservation(request);

    expect(checkIn).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Realizando check-in…');
    expect(fixture.nativeElement.querySelector('[data-testid="existing-checkin-submit"]')?.disabled).toBeTrue();

    response.next({} as StayResponse);
    fixture.detectChanges();
    expect(component.showCheckInSuccessModal).toBeTrue();
    expect(fixture.nativeElement.textContent).not.toContain('Realizando check-in…');
  });

  it('shows the nearest overlapping reservation as soon as the early check-in time is entered', () => {
    const checkInDate = getCurrentLocalDateString();
    const nextDate = addNightsToDate(checkInDate, 1);
    const selectedReservation = {
      id: 7,
      departmentId: 9,
      estado: 'CONFIRMED',
      firstName: 'Huésped',
      lastName: 'Nuevo',
      fechaCheckIn: checkInDate,
      fechaCheckOut: nextDate,
      horaCheckInPlaneada: '15:00:00',
      horaCheckOutPlaneada: '10:00:00'
    } as unknown as ReservationResponse;
    const nearestConflict = {
      id: 8,
      departmentId: 9,
      estado: 'PENDING',
      firstName: 'María',
      lastName: 'Anterior',
      fechaCheckIn: checkInDate,
      fechaCheckOut: checkInDate,
      horaCheckInPlaneada: '12:00:00',
      horaCheckOutPlaneada: '15:00:00',
      fechaCreacion: `${checkInDate}T11:00:00`
    } as unknown as ReservationResponse;
    const laterConflict = {
      ...nearestConflict,
      id: 9,
      firstName: 'José',
      lastName: 'Siguiente',
      fechaCheckIn: nextDate,
      fechaCheckOut: nextDate,
      horaCheckInPlaneada: '09:00:00',
      horaCheckOutPlaneada: '11:00:00'
    } as unknown as ReservationResponse;
    component.checkInMode = 'existing';
    component.reservations = [selectedReservation, laterConflict, nearestConflict];
    component.allReservations = component.reservations;
    component.onReservationSelected(selectedReservation.id);
    component.existingForm.get('fechaHoraCheckInReal')?.setValue(`${checkInDate}T14:00`);
    fixture.detectChanges();

    const warning = fixture.nativeElement.querySelector('[data-testid="checkin-schedule-conflict"]') as HTMLElement;
    expect(warning).not.toBeNull();
    expect(warning.textContent).toContain('María Anterior');
    expect(warning.textContent).toContain('y 1 más');

    fixture.nativeElement.querySelector('[data-testid="toggle-checkin-conflicts"]')?.click();
    fixture.detectChanges();
    expect(warning.textContent).toContain('José Siguiente');
  });

  it('requires missing reservation hours instead of assuming suggested times', () => {
    const checkInDate = getCurrentLocalDateString();
    const selectedReservation = {
      id: 7,
      departmentId: 9,
      estado: 'CONFIRMED',
      firstName: 'Huésped',
      lastName: 'Nuevo',
      fechaCheckIn: checkInDate,
      fechaCheckOut: addNightsToDate(checkInDate, 1),
      horaCheckInPlaneada: '15:00:00',
      horaCheckOutPlaneada: '10:00:00'
    } as unknown as ReservationResponse;
    const reservationMissingHours = {
      id: 8,
      departmentId: 9,
      estado: 'PENDING',
      firstName: 'María',
      lastName: 'SinHorario',
      fechaCheckIn: checkInDate,
      fechaCheckOut: checkInDate,
      horaCheckInPlaneada: null,
      horaCheckOutPlaneada: null
    } as unknown as ReservationResponse;
    component.checkInMode = 'existing';
    component.reservations = [selectedReservation, reservationMissingHours];
    component.allReservations = component.reservations;
    component.onReservationSelected(selectedReservation.id);
    component.existingForm.get('fechaHoraCheckInReal')?.setValue(`${checkInDate}T14:00`);
    fixture.detectChanges();

    const warning = fixture.nativeElement.querySelector('[data-testid="checkin-schedule-conflict"]') as HTMLElement;
    expect(warning.textContent).toContain('No se puede confirmar el solapamiento sin las horas planeadas necesarias');
    expect(warning.textContent).toContain('Completar horarios de María SinHorario');
  });

  it('warns when the selected reservation belongs to a paused department', () => {
    component.selectedReservation = { departmentId: 9 } as ReservationResponse;
    component.departments = [{ id: 9, pausado: true } as DepartmentResponse];

    expect(component.isSelectedReservationPaused()).toBeTrue();

    component.departments = [{ id: 9, pausado: false } as DepartmentResponse];
    expect(component.isSelectedReservationPaused()).toBeFalse();
  });

  it('uses the route view to identify the check-in screen', () => {
    expect(component.isCheckInView).toBeTrue();
  });

  it('opens normal check-in with the reservation from the route already selected', () => {
    const today = getCurrentLocalDateString();
    const reservation = {
      id: 42,
      firstName: 'Ana',
      lastName: 'García',
      documentNumber: '12345678',
      phoneNumber: '1122334455',
      fechaCheckIn: today,
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 9,
      departmentName: 'Depto Norte',
      cantidadPersonas: 1,
      estado: 'CONFIRMED',
      checkInRealizado: false,
      enEstadia: false
    } as ReservationResponse;
    const route = TestBed.inject(ActivatedRoute);
    spyOn(route.snapshot.queryParamMap, 'get').and.callFake(key => {
      if (key === 'reservationId') return '42';
      if (key === 'checkInMode') return 'existing';
      return null;
    });
    const reservationService = TestBed.inject(ReservationService);
    spyOn(reservationService, 'getMyReservations').and.returnValue(of([reservation]));

    const checkInFixture = TestBed.createComponent(StaysComponent);
    checkInFixture.detectChanges();

    expect(checkInFixture.componentInstance.checkInMode).toBe('existing');
    expect(checkInFixture.componentInstance.existingForm.get('reservationId')?.value).toBe(42);
    expect(checkInFixture.componentInstance.selectedReservation?.id).toBe(42);
    expect((checkInFixture.nativeElement.querySelector('select[formcontrolname="reservationId"]') as HTMLSelectElement).selectedOptions[0].textContent).toContain('#42');
  });

  it('renders a nights input and a separate express details autofill button', () => {
    expect(fixture.nativeElement.querySelector('input[formcontrolname="cantidadNoches"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Rellenar datos');
    expect(fixture.nativeElement.textContent).toContain('Rellenar inquilino');
  });

  it('does not offer unattended reservations as normal check-in options', () => {
    const today = getCurrentLocalDateString();
    const tomorrow = addNightsToDate(today, 1);
    const yesterdayDate = new Date(`${today}T00:00:00.000Z`);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
    const yesterday = yesterdayDate.toISOString().slice(0, 10);
    const olderDate = new Date(`${today}T00:00:00.000Z`);
    olderDate.setUTCDate(olderDate.getUTCDate() - 3);
    const older = olderDate.toISOString().slice(0, 10);
    const reservation = (
      id: number,
      estado: string,
      fechaCheckIn = today,
      flags: Partial<ReservationResponse> = {}
    ) => ({ id, estado, fechaCheckIn, checkInRealizado: false, enEstadia: false, ...flags } as ReservationResponse);
    const arrivingReservations = [
      reservation(1, 'PENDING'),
      reservation(2, 'CONFIRMED', tomorrow),
      reservation(3, 'CANCELED'),
      reservation(4, 'CANCELLED'),
      reservation(5, 'COMPLETED'),
      reservation(6, 'CHECKED_IN'),
      reservation(7, 'PENDING', yesterday),
      reservation(8, 'PENDING', today, { checkInRealizado: true }),
      reservation(9, 'PENDING', today, { enEstadia: true }),
      reservation(10, 'PENDING', older),
      reservation(11, 'PENDING', older, { estadoOperativo: 'UNATTENDED', estadoCarga: 'NOT_LOADED' })
    ];
    spyOn(TestBed.inject(ReservationService), 'getMyReservations').and.returnValue(of(arrivingReservations));

    component.loadReservations();

    expect(component.reservations.map(item => item.id)).toEqual([1, 2, 7]);
  });

  it('labels an unattended scheduled stay as lost', () => {
    const lostStay = { id: 8, status: 'UNATTENDED' } as StayResponse;

    expect(component.getStayStatusLabel(lostStay)).toBe('Perdida');
    expect(component.getStayFilter(lostStay)).toBe('LOST');
  });

  it('blocks an on-time normal arrival for an unattended reservation', () => {
    const today = getCurrentLocalDateString();
    const reservation = {
      id: 21,
      estado: 'PENDING',
      estadoOperativo: 'UNATTENDED',
      estadoCarga: 'NOT_LOADED',
      fechaCheckIn: today,
      cantidadPersonas: 1,
      precioTotal: 10000,
      montoSenia: 0
    } as ReservationResponse;
    component.reservations = [reservation];
    component.existingForm.get('reservationId')?.setValue(reservation.id);
    component.existingTenants.at(0).patchValue({
      documentNumber: '12345678',
      firstName: 'Ana',
      lastName: 'Pérez',
      phoneNumber: '11111111'
    });
    component.existingForm.patchValue({
      fechaHoraCheckInReal: getCurrentLocalDateTimeString(),
      montoPagadoEnCheckIn: 0,
      estadoDepartamentoAlIngreso: 'GOOD'
    });
    const checkIn = spyOn(TestBed.inject(StayService), 'checkInFromReservation').and.returnValue(of({} as StayResponse));

    component.onCheckInFromReservation();

    expect(component.checkInDateBusinessError).toContain('reserva está desatendida');
    expect(checkIn).not.toHaveBeenCalled();
  });

  it('shows an error modal when check-in is submitted without a delivery condition', () => {
    const today = getCurrentLocalDateString();
    const reservation = {
      id: 21,
      estado: 'PENDING',
      fechaCheckIn: today,
      cantidadPersonas: 1,
      precioTotal: 10000,
      montoSenia: 0
    } as ReservationResponse;
    component.reservations = [reservation];
    component.existingForm.get('reservationId')?.setValue(reservation.id);
    component.existingTenants.at(0).patchValue({
      documentNumber: '12345678',
      firstName: 'Ana',
      lastName: 'Pérez',
      phoneNumber: '11111111'
    });
    component.existingForm.patchValue({
      fechaHoraCheckInReal: getCurrentLocalDateTimeString(),
      montoPagadoEnCheckIn: 0
    });
    expect(component.existingForm.get('estadoDepartamentoAlIngreso')?.hasError('required')).toBeTrue();
    expect(component.hasEarlyCheckInScheduleBlock).toBeFalse();
    const stayService = TestBed.inject(StayService);
    const checkInFromReservation = spyOn(stayService, 'checkInFromReservation').and.returnValue(of({} as StayResponse));
    const retroactiveCheckIn = spyOn(stayService, 'retroactiveCheckInFromReservation').and.returnValue(of({} as StayResponse));

    component.onCheckInFromReservation();
    fixture.detectChanges();

    expect(component.showErrorModal).toBeTrue();
    expect(component.errorMessage).toContain('condición');
    expect(fixture.nativeElement.querySelector('[aria-labelledby="error-modal-title"]')).not.toBeNull();
    expect(checkInFromReservation).not.toHaveBeenCalled();
    expect(retroactiveCheckIn).not.toHaveBeenCalled();
  });

  it('confirms an old arrival as retroactive and links it through the reservation endpoint', () => {
    const oldDate = new Date();
    oldDate.setDate(oldDate.getDate() - 3);
    const oldDateString = `${oldDate.getFullYear()}-${String(oldDate.getMonth() + 1).padStart(2, '0')}-${String(oldDate.getDate()).padStart(2, '0')}`;
    const reservation = {
      id: 22,
      estado: 'PENDING',
      estadoOperativo: 'UNATTENDED',
      estadoCarga: 'NOT_LOADED',
      fechaCheckIn: oldDateString,
      cantidadPersonas: 1,
      precioTotal: 10000,
      montoSenia: 0
    } as ReservationResponse;
    component.reservations = [reservation];
    component.existingForm.get('reservationId')?.setValue(reservation.id);
    component.existingTenants.at(0).patchValue({
      documentNumber: '12345678',
      firstName: 'Ana',
      lastName: 'Pérez',
      phoneNumber: '11111111'
    });
    component.existingForm.patchValue({
      fechaHoraCheckInReal: `${oldDateString}T12:00`,
      montoPagadoEnCheckIn: 0
    });
    component.onExistingCheckInDateChange();
    const retroactiveCheckIn = spyOn(TestBed.inject(StayService), 'retroactiveCheckInFromReservation')
      .and.returnValue(of({} as StayResponse));

    expect(component.showRetroactiveCheckInModal).toBeTrue();
    component.confirmRetroactiveCheckIn();
    component.onCheckInFromReservation();

    expect(retroactiveCheckIn).toHaveBeenCalledWith(jasmine.objectContaining({
      reservationId: reservation.id,
      fechaHoraCheckInReal: `${oldDateString}T12:00`
    }));
    expect(component.showCheckInSuccessModal).toBeTrue();
  });

  it('autofills check-in details from the top action without changing tenant forms', () => {
    const reservation = { id: 1, cantidadPersonas: 2 } as ReservationResponse;
    component.reservations = [reservation];
    component.onReservationSelected(reservation.id);
    const autoFillService = TestBed.inject(AutoFillService);
    const autoFillCheckIn = spyOn(autoFillService, 'autoFillCheckIn').and.returnValue({
      fechaHoraCheckInReal: '2025-01-10T15:00',
      montoPagadoEnCheckIn: 100,
      comentariosCheckIn: 'Se entregaron las llaves al llegar.'
    });
    component.existingTenants.at(0).patchValue({ documentNumber: 'manual-first-tenant' });
    component.existingTenants.at(1).patchValue({ documentNumber: 'manual-second-tenant' });

    component.onAutoFillExisting();

    expect(autoFillCheckIn).toHaveBeenCalledWith(component.getCheckInOutstandingAmount());
    expect(component.existingForm.get('fechaHoraCheckInReal')?.value).toBe('2025-01-10T15:00');
    expect(component.existingForm.get('montoPagadoEnCheckIn')?.value).toBe(100);
    expect(component.existingForm.get('comentariosCheckIn')?.value).toBe('Se entregaron las llaves al llegar.');
    expect(component.existingTenants.at(0).get('documentNumber')?.value).toBe('manual-first-tenant');
    expect(component.existingTenants.at(1).get('documentNumber')?.value).toBe('manual-second-tenant');
  });

  it('shows the people, planned nights, and checkout in the selected reservation summary', () => {
    component.checkInMode = 'existing';
    component.reservations = [{
      id: 1,
      cantidadPersonas: 2,
      cantidadNoches: 3,
      fechaCheckOut: '2025-01-13'
    } as ReservationResponse];
    component.onReservationSelected(1);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Cantidad de personas');
    expect(fixture.nativeElement.textContent).toContain('2 personas');
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-planned-nights"]')?.textContent).toContain('3 noches');
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-planned-checkout"]')?.textContent).toContain('2025-01-13');
  });

  it('autofills only the tenant selected by its card action', () => {
    component.reservations = [{ id: 1, cantidadPersonas: 2 } as ReservationResponse];
    component.onReservationSelected(1);
    const firstTenant = {
      documentNumber: '12345678', firstName: 'Ana', lastName: 'Pérez',
      email: 'ana@example.com', phoneNumber: '11111111', dateOfBirth: '1990-01-01'
    };
    const autoFillService = TestBed.inject(AutoFillService);
    spyOn(autoFillService, 'autoFillTenant').and.returnValue(firstTenant);
    component.existingTenants.at(0).get('documentNumber')?.setValue('manual-first');
    component.existingTenants.at(1).get('documentNumber')?.setValue('manual-second');

    component.onAutoFillExistingTenant(1);

    expect(component.existingTenants.at(0).get('documentNumber')?.value).toBe('manual-first');
    expect(component.existingTenants.at(1).get('documentNumber')?.value).toBe(firstTenant.documentNumber);
    expect(component.existingTenants.at(1).get('firstName')?.value).toBe(firstTenant.firstName);
  });

  it('autofills only the express tenant selected by its card action', () => {
    component.expressForm.get('cantidadPersonas')?.setValue(2);
    const tenant = {
      documentNumber: '87654321', firstName: 'Eva', lastName: 'Gómez',
      email: 'eva@example.com', phoneNumber: '1199999999', dateOfBirth: '1990-01-01'
    };
    spyOn(TestBed.inject(AutoFillService), 'autoFillTenant').and.returnValue(tenant);
    component.expressTenants.at(0).get('documentNumber')?.setValue('manual-first');
    component.expressTenants.at(1).get('documentNumber')?.setValue('manual-second');

    component.onAutoFillExpressTenant(1);

    expect(component.expressTenants.at(0).get('documentNumber')?.value).toBe('manual-first');
    expect(component.expressTenants.at(1).get('documentNumber')?.value).toBe(tenant.documentNumber);
    expect(component.expressTenants.at(1).get('firstName')?.value).toBe(tenant.firstName);
    fixture.detectChanges();
    const expressCard = fixture.nativeElement.querySelector('[formArrayName="tenants"]');
    expect(expressCard.textContent).toContain('Rellenar inquilino');
  });

  it('updates the express checkout date and total when the number of nights changes', () => {
    component.expressForm.patchValue({
      fechaHoraCheckInReal: '2025-01-10T15:00',
      departmentId: '9'
    });
    component.expressForm.get('cantidadNoches')?.setValue(3);

    expect(component.expressForm.get('fechaCheckOutPlaneada')?.value).toBe('2025-01-13');
    expect(component.calculatedNights).toBe(3);
    expect(component.calculatedTotal).toBe(36000);
  });

  it('autofills express booking details without selecting a paused department', () => {
    component.departments = [
      { id: 8, precioPorNoche: 5000, pausado: true } as DepartmentResponse,
      { id: 9, precioPorNoche: 12000, pausado: false } as DepartmentResponse
    ];

    component.onAutoFillExpressDetails();

    const nights = component.expressForm.get('cantidadNoches')?.value;
    const checkInDate = component.expressForm.get('fechaHoraCheckInReal')?.value.slice(0, 10);
    expect(component.expressForm.get('departmentId')?.value).toBe(9);
    expect(component.expressForm.get('fechaCheckOutPlaneada')?.value)
      .toBe(addNightsToDate(checkInDate, nights));
    expect(nights).toBeGreaterThanOrEqual(1);
    expect(nights).toBeLessThanOrEqual(7);
    expect(component.calculatedTotal).toBe(nights * 12000);
    expect(component.expressTenants.length).toBe(2);
    expect(checkInDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('shows the planned checkout and a red warning when actual reservation check-in differs', () => {
    component.checkInMode = 'existing';
    component.selectedReservation = {
      id: 1,
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-13'
    } as ReservationResponse;
    component.existingForm.patchValue({ fechaHoraCheckInReal: '2025-01-11T15:00' });
    fixture.detectChanges();

    const dateInput = fixture.nativeElement.querySelector(
      'input[formcontrolname="fechaHoraCheckInReal"]'
    ) as HTMLInputElement;
    const warning = fixture.nativeElement.querySelector('[data-testid="checkin-date-mismatch"]');
    const plannedCheckout = fixture.nativeElement.querySelector('[data-testid="reservation-planned-checkout"]');

    expect(dateInput.classList).toContain('border-red-500');
    expect(warning?.textContent).toContain('No coincide con el check-in planeado');
    expect(plannedCheckout?.textContent.trim()).toBe('2025-01-13');

    component.existingForm.patchValue({ fechaHoraCheckInReal: '2025-01-10T15:00' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="checkin-date-mismatch"]')).toBeNull();
  });

  it('marks a checkout date that differs from the planned stay checkout in red', () => {
    component.isCheckInView = false;
    component.checkoutStayId = 44;
    component.stays = [{ id: 44, fechaCheckOutPlaneada: '2025-01-13' } as StayResponse];
    component.checkoutForm.patchValue({ fechaHoraCheckOutReal: '2025-01-14T10:00' });
    fixture.detectChanges();

    const dateInput = fixture.nativeElement.querySelector(
      'input[formcontrolname="fechaHoraCheckOutReal"]'
    ) as HTMLInputElement;
    const warning = fixture.nativeElement.querySelector('[data-testid="checkout-date-mismatch"]');

    expect(dateInput.classList).toContain('border-red-500');
    expect(dateInput.classList).toContain('text-red-700');
    expect(warning?.textContent).toContain('No coincide con el check-out planeado de la reserva (2025-01-13)');

    component.checkoutForm.patchValue({ fechaHoraCheckOutReal: '2025-01-13T10:00' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="checkout-date-mismatch"]')).toBeNull();
    expect(dateInput.classList).not.toContain('border-red-500');
  });

  it('uses the entered checkout date when requesting a justification', () => {
    const actualDate = getCurrentLocalDateString();
    const plannedDate = addNightsToDate(actualDate, 1);
    component.checkoutStayId = 44;
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaCheckOutPlaneada: plannedDate,
      precioTotalReserva: 36_000,
      montoPagadoReserva: 36_000,
      status: 'IN_PROGRESS'
    } as StayResponse];
    component.checkoutForm.patchValue({
      fechaHoraCheckOutReal: getCurrentLocalDateTimeString(),
      estadoDepartamento: 'GOOD',
      classificationScore: 5,
      classificationReviewComment: 'Estadía agradable.'
    });

    component.onCheckout(44);
    expect(component.showCheckoutEarlyDepartureModal).toBeTrue();
    component.confirmEarlyCheckoutPrice(false);

    expect(component.showJustificationModal).toBeTrue();
    expect(component.justificationMessage).toContain(`fecha real: <strong>${actualDate}</strong>`);
  });

  it('shows the department column for stays and the checkout success dialog returns to the list', () => {
    component.isCheckInView = false;
    component.departments = [{ id: 9, nombre: 'Departamento B1' } as DepartmentResponse];
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaHoraCheckInReal: '2025-01-10T15:00',
      status: 'IN_PROGRESS'
    } as StayResponse];
    component.checkoutStayId = 44;
    component.executeCheckout(44, {
      fechaHoraCheckOutReal: '2025-01-13T10:00',
      ownerTimeZone: 'America/Montevideo',
      estadoDepartamento: 'GOOD'
    });
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaHoraCheckInReal: '2025-01-10T15:00',
      status: 'IN_PROGRESS'
    } as StayResponse];
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Departamento B1');
    expect(Array.from(fixture.nativeElement.querySelectorAll('th'))
      .some((header: any) => header.textContent.trim() === 'Departamento')).toBeTrue();
    expect(fixture.nativeElement.querySelector('[role="dialog"][aria-labelledby="checkout-success-title"]'))
      .not.toBeNull();
    expect(component.checkoutStayId).toBeNull();

    component.closeCheckoutSuccessModal();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"][aria-labelledby="checkout-success-title"]'))
      .toBeNull();
  });

  it('requires a department condition and rejects a future check-out date', () => {
    expect(component.checkoutForm.get('estadoDepartamento')?.value).toBe('');
    expect(component.checkoutForm.get('estadoDepartamento')?.hasError('required')).toBeTrue();

    const checkoutDate = component.checkoutForm.get('fechaHoraCheckOutReal');
    checkoutDate?.setValue('2999-01-01T10:00');
    expect(checkoutDate?.hasError('futureCheckOut')).toBeTrue();
  });

  it('keeps the original reservation price when the owner declines early-checkout recalculation', () => {
    component.checkoutStayId = 44;
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaCheckOutPlaneada: '2025-01-13',
      precioTotalReserva: 36_000,
      montoPagadoReserva: 36_000,
      status: 'IN_PROGRESS'
    } as StayResponse];
    component.checkoutForm.patchValue({
      fechaHoraCheckOutReal: '2025-01-12T10:00',
      estadoDepartamento: 'GOOD',
      classificationScore: 5,
      classificationReviewComment: 'Estadía agradable.'
    });

    component.onCheckout(44);
    expect(component.showCheckoutEarlyDepartureModal).toBeTrue();
    component.confirmEarlyCheckoutPrice(false);

    expect(component.getCheckoutTotalAmount(44)).toBe(36_000);
    expect(component.showJustificationModal).toBeTrue();
  });

  it('lets the owner return to the checkout form from the early-departure decision', () => {
    const stayService = TestBed.inject(StayService);
    const finalizeStay = spyOn(stayService, 'finalizeStay').and.returnValue(of({} as StayResponse));
    const checkOutDateTime = '2025-01-12T10:00';
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaCheckOutPlaneada: '2025-01-13',
      precioTotalReserva: 36_000,
      montoPagadoReserva: 36_000,
      status: 'IN_PROGRESS'
    } as StayResponse];
    component.checkoutForm.patchValue({
      fechaHoraCheckOutReal: checkOutDateTime,
      estadoDepartamento: 'GOOD',
      classificationScore: 5,
      classificationReviewComment: 'Estadía agradable.'
    });

    component.onCheckout(44);
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[aria-labelledby="checkout-early-departure-title"]') as HTMLElement;
    const returnButton = dialog.querySelector('button') as HTMLButtonElement;
    expect(dialog).not.toBeNull();
    expect(returnButton.textContent).toContain('Volver al formulario');

    returnButton.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[aria-labelledby="checkout-early-departure-title"]')).toBeNull();
    expect(component.checkoutForm.get('fechaHoraCheckOutReal')?.value).toBe(checkOutDateTime);
    expect(component.pendingCheckoutStayId).toBeNull();
    expect(finalizeStay).not.toHaveBeenCalled();
  });

  it('keeps at least the lesser of the original total and one night after early-checkout recalculation', () => {
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaCheckOutPlaneada: '2025-01-13',
      precioTotalReserva: 36_000,
      montoPagadoReserva: 36_000,
      status: 'IN_PROGRESS'
    } as StayResponse];
    component.checkoutForm.patchValue({
      fechaHoraCheckOutReal: '2025-01-10T10:00',
      estadoDepartamento: 'GOOD',
      classificationScore: 5,
      classificationReviewComment: 'Estadía agradable.'
    });

    component.onCheckout(44);
    expect(component.getCheckoutRecalculatedTotalAmount(44)).toBe(12_000);
    component.confirmEarlyCheckoutPrice(true);
    expect(component.getCheckoutTotalAmount(44)).toBe(12_000);

    component.stays[0].precioTotalReserva = 8_000;
    expect(component.getCheckoutRecalculatedTotalAmount(44)).toBe(8_000);
  });

  it('recalculates early checkout only after confirmation and records a partial refund', () => {
    const stayService = TestBed.inject(StayService);
    const finalizeStay = spyOn(stayService, 'finalizeStay').and.returnValue(of({} as StayResponse));
    const prepareCheckout = spyOn(stayService, 'prepareCheckout').and.returnValue(of({
      id: 44,
      status: 'IN_PROGRESS',
      reservationId: 9,
      departmentId: 9,
      fechaCheckOutPlaneada: '2025-01-13',
      precioTotalReserva: 24_000,
      montoPagadoReserva: 36_000,
      montoSeniaDevueltaReserva: 5_000,
      checkoutPendingDate: '2025-01-12',
      checkoutPendingTotal: 24_000,
      checkoutPendingBaseTotal: 36_000
    } as StayResponse));
    component.checkoutStayId = 44;
    component.stays = [{
      id: 44,
      departmentId: 9,
      fechaCheckOutPlaneada: '2025-01-13',
      precioTotalReserva: 36_000,
      montoPagadoReserva: 36_000,
      montoSeniaDevueltaReserva: 0,
      status: 'IN_PROGRESS'
    } as StayResponse];
    component.checkoutForm.patchValue({
      fechaHoraCheckOutReal: '2025-01-12T10:00',
      estadoDepartamento: 'MINOR_DAMAGE',
      classificationScore: 5,
      classificationReviewComment: 'Estadía agradable.'
    });

    component.onCheckout(44);
    component.confirmEarlyCheckoutPrice(true);
    expect(component.getCheckoutTotalAmount(44)).toBe(24_000);
    component.justificationComment = 'El huésped debió retirarse antes.';
    component.confirmJustification();
    expect(component.showCheckoutRefundModal).toBeTrue();
    expect(component.getCheckoutRefundLimit(44)).toBe(12_000);

    component.checkoutRefundAmount = 5_000;
    component.confirmCheckoutRefund();

    expect(prepareCheckout).toHaveBeenCalledWith(44, jasmine.objectContaining({
      recalcularPrecioSalidaAnticipada: true,
      montoPagadoEnCheckOut: 0,
      montoSeniaDevueltaAdicional: 5_000
    }));
    expect(finalizeStay).toHaveBeenCalledWith(44, jasmine.objectContaining({
      ownerTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      recalcularPrecioSalidaAnticipada: true,
      montoSeniaDevueltaAdicional: 0,
      montoPagadoEnCheckOut: 0,
      estadoDepartamento: 'MINOR_DAMAGE'
    }));
    expect(component.showCheckoutSuccessModal).toBeTrue();
  });

  it('includes the complex name in check-in department selectors', () => {
    component.departments = [{
      id: 9,
      nombre: 'B1',
      complexNombre: 'El Mirador',
      precioPorNoche: 12000,
      pausado: false
    } as DepartmentResponse];
    component.isCheckInView = true;
    component.checkInMode = 'express';
    fixture.detectChanges();

    let options = fixture.nativeElement.querySelectorAll(
      'select[formcontrolname="departmentId"] option'
    ) as NodeListOf<HTMLOptionElement>;
    expect(Array.from(options).some(option => option.textContent?.includes('B1, El Mirador'))).toBeTrue();

    component.checkInMode = 'retroactive';
    fixture.detectChanges();
    options = fixture.nativeElement.querySelectorAll('select[formcontrolname="departmentId"] option');
    expect(Array.from(options).some(option => option.textContent?.includes('B1, El Mirador'))).toBeTrue();
  });

  it('uses the check-in date entered in the form when requiring a mismatch justification', () => {
    const plannedDateValue = new Date();
    plannedDateValue.setDate(plannedDateValue.getDate() - 1);
    const plannedDate = `${plannedDateValue.getFullYear()}-${String(plannedDateValue.getMonth() + 1).padStart(2, '0')}-${String(plannedDateValue.getDate()).padStart(2, '0')}`;
    const actualDate = getCurrentLocalDateString();
    const reservation = {
      id: 1,
      fechaCheckIn: plannedDate,
      fechaCheckOut: addNightsToDate(plannedDate, 3),
      departmentId: 9,
      cantidadPersonas: 1,
      precioTotal: 0,
      montoSenia: 0
    } as ReservationResponse;
    component.reservations = [reservation];
    component.selectedReservation = reservation;
    component.existingForm.patchValue({
      reservationId: 1,
      fechaHoraCheckInReal: getCurrentLocalDateTimeString(),
      montoPagadoEnCheckIn: 0,
      tenants: [{
        documentNumber: '12345678',
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        phoneNumber: '1123456789',
        dateOfBirth: ''
      }]
    });

    expect(component.checkInDateMismatch).toBeTrue();
    component.onCheckInFromReservation();

    expect(component.showJustificationModal).toBeTrue();
    expect(component.justificationMessage).toContain(`fecha real: <strong>${actualDate}</strong>`);
  });

  it('maps checkout conditions to their matching SVG icon', () => {
    expect(component.getDepartmentConditionIcon('GOOD')).toBe('icon-check');
    expect(component.getDepartmentConditionIcon('MINOR_DAMAGE')).toBe('icon-alert-triangle');
    expect(component.getDepartmentConditionIcon('MAJOR_DAMAGE')).toBe('icon-x');
    expect(component.getDepartmentConditionIcon('CLEANING_REQUIRED')).toBe('icon-broom');
  });

  it('filters stays by their lifecycle status, combines tags, and deselects them on a second click', () => {
    component.stays = [
      { id: 1, status: 'PENDING' } as StayResponse,
      { id: 2, status: 'IN_PROGRESS' } as StayResponse,
      { id: 3, status: 'COMPLETED' } as StayResponse
    ];

    expect(component.filteredStays.map(stay => stay.id)).toEqual([1, 2, 3]);

    component.toggleStayFilter('PROGRAMMED');
    expect(component.filteredStays.map(stay => stay.id)).toEqual([1]);
    component.toggleStayFilter('COMPLETED');
    expect(component.filteredStays.map(stay => stay.id)).toEqual([1, 3]);

    component.toggleStayFilter('PROGRAMMED');
    expect(component.filteredStays.map(stay => stay.id)).toEqual([3]);
    component.toggleStayFilter('COMPLETED');
    expect(component.selectedStayFilters.size).toBe(0);
    expect(component.filteredStays.map(stay => stay.id)).toEqual([1, 2, 3]);
  });

  it('sorts stays by check-in date when the table heading is selected', () => {
    component.isCheckInView = false;
    component.stays = [
      { id: 1, departmentId: 9, status: 'COMPLETED', fechaHoraCheckInReal: '2025-03-01T10:00', tenants: [] },
      { id: 2, departmentId: 9, status: 'COMPLETED', fechaHoraCheckInReal: '2025-02-01T10:00', tenants: [] }
    ] as StayResponse[];
    fixture.detectChanges();

    const sortButton = fixture.nativeElement.querySelector('[data-testid="sort-stays-check-in"]') as HTMLButtonElement;
    expect(sortButton).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="stay-sort-hint"]')?.textContent).toContain(
      'Hacé clic en los encabezados ordenables para ordenar por ese criterio.'
    );
    sortButton.click();
    fixture.detectChanges();

    expect(component.filteredStays.map(stay => stay.id)).toEqual([2, 1]);
    expect(fixture.nativeElement.querySelector('[data-testid="stay-sort-mobile"]')).not.toBeNull();
  });

  it('sorts by planned check-out and supports mobile criteria without showing tenant sorting', () => {
    component.isCheckInView = false;
    component.stays = [
      {
        id: 1,
        departmentId: 9,
        status: 'COMPLETED',
        fechaCheckOutPlaneada: '2025-03-01',
        tenants: [{ firstName: 'Zoe', lastName: 'Álvarez' }]
      },
      {
        id: 2,
        departmentId: 9,
        status: 'COMPLETED',
        fechaCheckOutPlaneada: '2025-02-01',
        tenants: [{ firstName: 'Ana', lastName: 'Pérez' }]
      }
    ] as StayResponse[];
    fixture.detectChanges();

    const checkOutSort = fixture.nativeElement.querySelector('[data-testid="sort-stays-check-out"]') as HTMLButtonElement;
    checkOutSort.click();
    expect(component.filteredStays.map(stay => stay.id)).toEqual([2, 1]);

    expect(fixture.nativeElement.querySelector('[data-testid="sort-stays-tenant"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('#stay-sort-mobile option[value="tenant"]')).toBeNull();

    const mobileSort = fixture.nativeElement.querySelector('[data-testid="stay-sort-mobile"]') as HTMLSelectElement;
    mobileSort.value = 'checkOut';
    mobileSort.dispatchEvent(new Event('change'));
    expect(component.staySortKey).toBe('checkOut');
    expect(component.staySortDirection).toBe('asc');
  });

  it('shows the planned check-out for in-progress stays on desktop and mobile', () => {
    component.isCheckInView = false;
    component.stays = [{
      id: 8,
      departmentId: 9,
      status: 'IN_PROGRESS',
      fechaHoraCheckInReal: '2025-03-01T10:00',
      fechaCheckOutPlaneada: '2025-03-05',
      tenants: []
    }] as StayResponse[];
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('thead').textContent).toContain('Check-out planeado');
    const plannedCheckoutCells = fixture.nativeElement.querySelectorAll('[data-testid="stay-planned-checkout"]');
    expect(plannedCheckoutCells.length).toBe(2);
    plannedCheckoutCells.forEach((cell: HTMLElement) => {
      expect(cell.textContent).toContain(component.formatDate('2025-03-05'));
    });
  });

  it('sorts stays by net paid amount and keeps unknown historical amounts last', () => {
    component.stays = [
      { id: 1, departmentId: 9, status: 'COMPLETED', reservationId: 1, montoPagadoReserva: 300, montoSeniaDevueltaReserva: 100 },
      { id: 2, departmentId: 9, status: 'COMPLETED', reservationId: 2, montoPagadoReserva: 150, montoSeniaDevueltaReserva: 0 },
      { id: 3, departmentId: 9, status: 'COMPLETED', montoPagadoRetroactivo: null }
    ] as StayResponse[];
    component.isCheckInView = false;
    fixture.detectChanges();

    const sortButton = fixture.nativeElement.querySelector('[data-testid="sort-stays-payment"]') as HTMLButtonElement;
    expect(sortButton).not.toBeNull();
    sortButton.click();
    fixture.detectChanges();

    expect(component.filteredStays.map(stay => stay.id)).toEqual([2, 1, 3]);
  });

  it('shows a success dialog after creating a retroactive stay', () => {
    component.isCheckInView = true;
    component.checkInMode = 'retroactive';
    component.retroactiveForm.patchValue({
      departmentId: 9,
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-11',
      cantidadPersonas: 1
    });
    component.retroactiveTenants.at(0).patchValue({
      documentNumber: '12345678',
      firstName: 'Ana',
      lastName: 'Pérez',
      phoneNumber: '11111111'
    });

    component.onCreateRetroactive();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="retroactive-stay-success-dialog"]')).not.toBeNull();
  });

  it('requires a past retroactive check-in while allowing a check-out today or in the future', () => {
    component.checkInMode = 'retroactive';
    fixture.detectChanges();
    const today = getCurrentLocalDateString();
    const tomorrow = addNightsToDate(today, 1);
    const yesterdayDate = new Date(`${today}T00:00:00`);
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;
    expect((fixture.nativeElement.querySelector('[formcontrolname="fechaCheckIn"]') as HTMLInputElement).max).toBe(yesterday);
    expect((fixture.nativeElement.querySelector('[formcontrolname="fechaCheckOut"]') as HTMLInputElement).max).toBe('');

    component.retroactiveForm.patchValue({ fechaCheckIn: today, fechaCheckOut: tomorrow });
    expect(component.retroactiveForm.get('fechaCheckIn')?.hasError('notPast')).toBeTrue();
    expect(component.retroactiveForm.get('fechaCheckOut')?.hasError('notPast')).toBeFalse();

    component.retroactiveForm.patchValue({ fechaCheckIn: yesterday, fechaCheckOut: tomorrow });
    expect(component.retroactiveForm.get('fechaCheckIn')?.hasError('notPast')).toBeFalse();
    expect(component.retroactiveForm.get('fechaCheckOut')?.hasError('notPast')).toBeFalse();

    component.retroactiveForm.patchValue({ fechaCheckIn: tomorrow, fechaCheckOut: addNightsToDate(tomorrow, 1) });
    expect(component.retroactiveForm.get('fechaCheckIn')?.hasError('notPast')).toBeTrue();
  });

  it('prevents a retroactive checkout from overlapping a currently occupied department', () => {
    const today = getCurrentLocalDateString();
    const occupiedDate = new Date(`${today}T00:00:00`);
    occupiedDate.setDate(occupiedDate.getDate() - 1);
    const occupiedSince = `${occupiedDate.getFullYear()}-${String(occupiedDate.getMonth() + 1).padStart(2, '0')}-${String(occupiedDate.getDate()).padStart(2, '0')}`;
    const retroactiveDate = new Date(`${occupiedSince}T00:00:00`);
    retroactiveDate.setDate(retroactiveDate.getDate() - 2);
    const retroactiveCheckIn = `${retroactiveDate.getFullYear()}-${String(retroactiveDate.getMonth() + 1).padStart(2, '0')}-${String(retroactiveDate.getDate()).padStart(2, '0')}`;
    component.stays = [{
      id: 12,
      departmentId: 9,
      status: 'IN_PROGRESS',
      fechaHoraCheckInReal: `${occupiedSince}T15:00:00`
    } as StayResponse];
    component.checkInMode = 'retroactive';
    component.retroactiveForm.patchValue({
      departmentId: 9,
      fechaCheckIn: retroactiveCheckIn,
      fechaCheckOut: today
    });
    fixture.detectChanges();

    expect(component.retroactiveForm.hasError('checkoutOverlapsActiveStay')).toBeTrue();
    expect((fixture.nativeElement.querySelector('[formcontrolname="fechaCheckOut"]') as HTMLInputElement).max)
      .toBe(occupiedSince);
    expect(fixture.nativeElement.querySelector('[data-testid="retroactive-active-stay-conflict"]')?.textContent)
      .toContain(occupiedSince);

    component.retroactiveForm.get('fechaCheckOut')?.setValue(occupiedSince);
    expect(component.retroactiveForm.hasError('checkoutOverlapsActiveStay')).toBeFalse();

    component.stays = [{
      id: 13,
      departmentId: 9,
      status: 'IN_PROGRESS',
      fechaHoraCheckInReal: `${today}T15:00:00`
    } as StayResponse];
    component.retroactiveForm.updateValueAndValidity();
    component.retroactiveForm.get('fechaCheckOut')?.setValue(today);
    expect(component.retroactiveForm.hasError('checkoutOverlapsActiveStay')).toBeTrue();
    expect(component.getRetroactiveCheckOutMaxDate()).toBe(occupiedSince);
  });

  it('updates the accumulated payment amount for a closed retroactive stay', () => {
    const stay = {
      id: 3,
      departmentId: 9,
      status: 'COMPLETED',
      fechaHoraCheckOutReal: '2025-01-11T00:00:00',
      montoPagadoRetroactivo: null
    } as StayResponse;
    component.stays = [stay];
    component.openRetroactivePaymentEdit(stay);
    component.onRetroactivePaymentAmountChange('125.50');

    component.confirmRetroactivePaymentEdit();

    const stayService = TestBed.inject(StayService);
    expect(stayService.updateRetroactivePayment).toHaveBeenCalledWith(3, { monto: 125.5 });
    expect(component.stays[0].montoPagadoRetroactivo).toBe(125.5);
    expect(component.retroactivePaymentStay).toBeNull();
  });

  it('rejects negative and over-precision retroactive payment corrections locally', () => {
    const stay = {
      id: 3,
      departmentId: 9,
      status: 'COMPLETED',
      fechaHoraCheckOutReal: '2025-01-11T00:00:00'
    } as StayResponse;
    component.openRetroactivePaymentEdit(stay);
    component.onRetroactivePaymentAmountChange('-1');
    component.confirmRetroactivePaymentEdit();
    expect(component.retroactivePaymentError).toContain('no negativo');

    component.onRetroactivePaymentAmountChange('1.234');
    component.confirmRetroactivePaymentEdit();
    expect(component.retroactivePaymentError).toContain('dos decimales');
    expect(TestBed.inject(StayService).updateRetroactivePayment).not.toHaveBeenCalled();
  });

  it('maps legacy active stays to the in-progress category', () => {
    const activeStay = { id: 4, status: 'ACTIVE' } as StayResponse;

    expect(component.getStayFilter(activeStay)).toBe('IN_PROGRESS');
    expect(component.getStayStatusLabel(activeStay)).toBe('En curso');
  });

  it('recalculates retroactive pricing when nights change and preserves a manual total', () => {
    component.retroactiveForm.patchValue({
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-11',
      departmentId: '9'
    });
    component.calculateRetroactivePricing();
    const priceControl = component.retroactiveForm.get('precioTotal')!;
    priceControl.setValue(12345);
    priceControl.markAsDirty();

    component.retroactiveForm.get('cantidadNoches')?.setValue(3);

    expect(component.retroactiveForm.get('fechaCheckOut')?.value).toBe('2025-01-13');
    expect(component.retroactiveCalculatedTotal).toBe(36000);
    expect(priceControl.value).toBe(12345);
  });

  it('distinguishes attention and unattended labels while keeping their lifecycle filters', () => {
    const attention = { id: 21, status: 'REQUIRES_ATTENTION', fechaHoraCheckInReal: '2025-01-10T15:00' } as StayResponse;
    const unattended = { id: 22, status: 'UNATTENDED', fechaHoraCheckInReal: '2025-01-10T15:00' } as StayResponse;

    expect(component.getStayFilter(attention)).toBe('IN_PROGRESS');
    expect(component.getStayStatusLabel(attention)).toBe('Requiere atención');
    expect(component.getStayFilter(unattended)).toBe('LOST');
    expect(component.getStayStatusLabel(unattended)).toBe('Perdida');
  });

  it('renders the extension action for a stay requiring attention', () => {
    component.isCheckInView = false;
    component.stays = [{
      id: 23,
      status: 'REQUIRES_ATTENTION',
      reservationId: 12,
      fechaHoraCheckInReal: '2025-01-10T15:00',
      fechaCheckOutPlaneada: '2025-01-13',
      precioTotalReserva: 36_000,
      montoPagadoReserva: 0
    } as StayResponse];
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Requiere atención');
    expect(fixture.nativeElement.textContent).toContain('Extender');
  });

  it('previews and submits the incremental extension while preserving the planned hour', () => {
    const stay = {
      id: 23,
      status: 'REQUIRES_ATTENTION',
      reservationId: 12,
      departmentId: 9,
      fechaHoraCheckInReal: '2025-01-10T15:00',
      fechaCheckOutPlaneada: '2025-01-13',
      fechaHoraCheckOutPlaneada: '2025-01-13T10:00',
      precioTotalReserva: 36_000,
      montoPagadoReserva: 10_000,
      montoSeniaDevueltaReserva: 0
    } as StayResponse;
    const updatedStay = {
      ...stay,
      status: 'IN_PROGRESS',
      fechaCheckOutPlaneada: '2025-01-15',
      fechaHoraCheckOutPlaneada: '2025-01-15T10:00',
      precioTotalReserva: 60_000
    };
    component.isCheckInView = false;
    component.stays = [stay];
    const extendStay = spyOn(TestBed.inject(StayService), 'extendStay').and.returnValue(of(updatedStay));

    component.openExtendStay(stay);
    expect(component.extendStayForm.get('fechaCheckOut')?.value).toBe('2025-01-14');
    expect(component.getExtensionTotal()).toBe(48_000);
    component.extendStayForm.patchValue({ fechaCheckOut: '2025-01-15' });
    expect(component.getExtensionAdditionalNights()).toBe(2);
    expect(component.getExtensionTotal()).toBe(60_000);

    component.confirmStayExtension();

    expect(extendStay).toHaveBeenCalledWith(stay.id, jasmine.objectContaining({
      fechaCheckOut: '2025-01-15',
      ownerTimeZone: jasmine.any(String)
    }));
    expect(component.stays[0].fechaCheckOutPlaneada).toBe('2025-01-15');
    expect(component.stays[0].fechaHoraCheckOutPlaneada).toBe('2025-01-15T10:00');
    expect(component.showExtendStayModal).toBeFalse();
  });
});