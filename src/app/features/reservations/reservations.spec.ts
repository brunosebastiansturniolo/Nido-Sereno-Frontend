import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DepartmentService } from '../../services/department.service';
import { ReservationService } from '../../services/reservation.service';
import { StayService } from '../../services/stay.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { DepartmentResponse } from '../../models/department.models';
import { ReservationResponse } from '../../models/reservation.models';
import { StayResponse } from '../../models/stay.models';
import { ReservationsComponent } from './reservations';
import { addNightsToDate, getCurrentLocalDateString } from '../../shared/pricing.utils';

function offsetDate(dateValue: string, days: number): string {
  const date = new Date(`${dateValue}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

describe('ReservationsComponent', () => {
  let component: ReservationsComponent;
  let stayServiceMock: jasmine.SpyObj<StayService>;

  beforeEach(() => {
    stayServiceMock = jasmine.createSpyObj<StayService>('StayService', ['getMyStays']);
    stayServiceMock.getMyStays.and.returnValue(of([]));
    const reservationServiceMock = {
      getMyReservations: () => of([]),
      createReservation: jasmine.createSpy('createReservation').and.returnValue(of({} as ReservationResponse)),
      updateReservation: jasmine.createSpy('updateReservation').and.returnValue(of({} as ReservationResponse)),
      updateActiveReservationCheckoutTime: jasmine.createSpy('updateActiveReservationCheckoutTime').and.returnValue(of({} as ReservationResponse)),
      confirmReservationManually: jasmine.createSpy('confirmReservationManually').and.returnValue(of({
        id: 10,
        departmentId: 5,
        estado: 'CONFIRMED',
        precioTotal: 1_000,
        montoSenia: 200,
        tipoSenia: 'PERCENTAGE'
      } as ReservationResponse))
    };
    TestBed.configureTestingModule({
      imports: [ReservationsComponent],
      providers: [
        provideRouter([]),
        FormBuilder,
        { provide: ReservationService, useValue: reservationServiceMock },
        { provide: StayService, useValue: stayServiceMock },
        { provide: DepartmentService, useValue: { getMyDepartments: () => of([]) } },
        { provide: AutoFillService, useValue: {} }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ReservationsComponent());
    component.ngOnInit();
    component.departments = [{ id: 5, precioPorNoche: 10000 } as DepartmentResponse];
  });

  it('keeps a manually edited total while updating the calculated breakdown', () => {
    component.createForm.patchValue({
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-11',
      departmentId: '5'
    });
    const priceControl = component.createForm.get('precioTotal')!;
    priceControl.setValue(12345);
    priceControl.markAsDirty();

    component.createForm.get('cantidadNoches')?.setValue(2);

    expect(priceControl.value).toBe(12345);
    expect(component.calculatedTotal).toBe(20000);
  });

  it('formats reservation dates as day/month/year and keeps the optional time', () => {
    expect(component.formatReservationDateTime('2026-12-16')).toBe('16/12/2026');
    expect(component.formatReservationDateTime('2026-12-18', '13:00:00')).toBe('18/12/2026 · 13:00');
    expect(component.formatReservationDateTime(undefined)).toBe('');
  });

  it('opens full mobile reservation details and links to the associated stay', () => {
    const reservation = {
      id: 42,
      firstName: 'Ana',
      lastName: 'García',
      documentNumber: '12345678',
      cantidadPersonas: 2,
      fechaCheckIn: '2026-12-20',
      fechaCheckOut: '2026-12-22',
      horaCheckInPlaneada: '15:00:00',
      horaCheckOutPlaneada: '10:00:00',
      cantidadVehiculos: 1,
      phoneNumber: '1122334455',
      estado: 'CONFIRMED',
      precioTotal: 50000,
      montoSenia: 10000,
      montoSeniaDevuelta: 0,
      tipoSenia: 'FIXED_AMOUNT',
      cantidadNoches: 2,
      departmentId: 5,
      departmentName: 'Depto Norte',
      checkInRealizado: true,
      enEstadia: true
    } as ReservationResponse;
    const stay = { id: 77, reservationId: reservation.id } as StayResponse;
    stayServiceMock.getMyStays.and.returnValue(of([stay]));

    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    fixture.componentInstance.reservations = [reservation];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-card-42"]').textContent).toContain('Reserva #42');
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-id-42"]').textContent).toContain('#42');
    (fixture.nativeElement.querySelector('[data-testid="reservation-card-42"]') as HTMLElement).click();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[data-testid="reservation-details-dialog"]') as HTMLElement;
    const relatedStayLink = dialog.querySelector('[data-testid="reservation-related-stay-link"]') as HTMLAnchorElement;
    expect(dialog.textContent).toContain('Ana García');
    expect(dialog.textContent).toContain('12345678');
    expect(dialog.textContent).toContain('Depto Norte');
    expect(dialog.textContent).toContain('20/12/2026 · 15:00');
    expect(relatedStayLink.getAttribute('href')).toContain('detailStayId=77');

    (dialog.querySelector('[data-testid="close-reservation-details"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-testid="reservation-details-42"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-details-dialog"]')).not.toBeNull();
  });

  it('links eligible reservations directly to their preselected normal check-in', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const oldCheckInDate = new Date(`${getCurrentLocalDateString()}T00:00:00`);
    oldCheckInDate.setDate(oldCheckInDate.getDate() - 2);
    const oldCheckIn = `${oldCheckInDate.getFullYear()}-${String(oldCheckInDate.getMonth() + 1).padStart(2, '0')}-${String(oldCheckInDate.getDate()).padStart(2, '0')}`;
    fixture.componentInstance.reservations = [{
      id: 42,
      firstName: 'Ana',
      lastName: 'García',
      fechaCheckIn: getCurrentLocalDateString(),
      fechaCheckOut: addNightsToDate(getCurrentLocalDateString(), 2),
      departmentId: 5,
      departmentName: 'Depto Norte',
      estado: 'CONFIRMED',
      checkInRealizado: false,
      enEstadia: false
    }, {
      id: 43,
      firstName: 'Luis',
      lastName: 'Díaz',
      fechaCheckIn: oldCheckIn,
      fechaCheckOut: getCurrentLocalDateString(),
      departmentId: 5,
      estado: 'PENDING',
      checkInRealizado: false,
      enEstadia: false
    }] as ReservationResponse[];
    fixture.detectChanges();

    const checkInLink = fixture.nativeElement.querySelector('[data-testid="check-in-reservation-42"]') as HTMLAnchorElement;
    expect(checkInLink).not.toBeNull();
    expect(checkInLink.getAttribute('href')).toContain('/dashboard/check-in');
    expect(checkInLink.getAttribute('href')).toContain('reservationId=42');
    expect(checkInLink.getAttribute('href')).toContain('checkInMode=existing');
    expect(fixture.nativeElement.querySelector('[data-testid="check-in-reservation-43"]')).toBeNull();
  });

  it('keeps the reservation form collapsed until requested', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('[data-testid="reservation-form-panel"]') as HTMLElement;
    const toggle = fixture.nativeElement.querySelector('[data-testid="toggle-reservation-form"]') as HTMLButtonElement;
    expect(panel.hidden).toBeTrue();
    expect(toggle.textContent).toContain('Crear reserva');

    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBeFalse();

    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBeTrue();
  });

  it('sorts reservations by check-in date by default and shows the active sort in desktop and mobile', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    fixture.componentInstance.reservations = [
      {
        id: 1,
        firstName: 'Ana',
        lastName: 'García',
        documentNumber: '11111111',
        cantidadPersonas: 1,
        fechaCheckIn: '2026-12-20',
        fechaCheckOut: '2026-12-22',
        cantidadVehiculos: 0,
        phoneNumber: '111',
        estado: 'PENDING',
        precioTotal: 100,
        montoSenia: 0,
        cantidadNoches: 2,
        departmentId: 5,
        departmentName: 'Departamento',
        checkInRealizado: false,
        enEstadia: false
      },
      {
        id: 2,
        firstName: 'Bea',
        lastName: 'López',
        documentNumber: '22222222',
        cantidadPersonas: 1,
        fechaCheckIn: '2026-12-18',
        fechaCheckOut: '2026-12-19',
        cantidadVehiculos: 0,
        phoneNumber: '222',
        estado: 'PENDING',
        precioTotal: 100,
        montoSenia: 0,
        cantidadNoches: 1,
        departmentId: 5,
        departmentName: 'Departamento',
        checkInRealizado: false,
        enEstadia: false
      }
    ];
    fixture.detectChanges();

    expect(fixture.componentInstance.reservationSortKey).toBe('checkIn');
    expect(fixture.componentInstance.reservationSortDirection).toBe('asc');
    expect(fixture.componentInstance.filteredReservations.map(reservation => reservation.id)).toEqual([2, 1]);
    const checkInHeader = fixture.nativeElement.querySelector('[data-testid="sort-reservations-check-in"]') as HTMLButtonElement;
    expect(checkInHeader.textContent).toContain('↑');
    expect(checkInHeader.parentElement?.getAttribute('aria-sort')).toBe('ascending');
    const mobileSort = fixture.nativeElement.querySelector('[data-testid="reservation-sort-mobile"]') as HTMLSelectElement;
    expect(mobileSort.value).toBe('checkIn');
  });

  it('marks a check-in before the owner device date as invalid and explains the rule', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const checkIn = fixture.componentInstance.createForm.get('fechaCheckIn')!;
    checkIn.setValue(offsetDate(getCurrentLocalDateString(), -1));
    checkIn.markAsTouched();
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('[formControlName="fechaCheckIn"]') as HTMLInputElement;
    expect(checkIn.hasError('pastDate')).toBeTrue();
    expect(input.classList.contains('border-red-500')).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain(
      'El check-in debe ser hoy o una fecha posterior según el calendario local de este dispositivo.'
    );
  });

  it('calculates the minimum deposit from the selected percentage or fixed-amount mode', () => {
    component.departments = [{
      id: 5,
      precioPorNoche: 80_000,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 64_000,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    component.createForm.patchValue({
      departmentId: '5',
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-13'
    });
    component.calculateSmartPricing();

    expect(component.createForm.get('tipoSenia')?.value).toBe('PERCENTAGE');
    expect(component.calculatedDepositMinimum).toBe(48_000);

    component.createForm.get('tipoSenia')?.setValue('FIXED_AMOUNT');

    expect(component.calculatedDepositMinimum).toBe(64_000);
  });

  it('rounds a percentage deposit minimum up to the next cent', () => {
    component.departments = [{
      id: 7,
      precioPorNoche: 100.01,
      porcentajeSeniaRequerida: 33.33,
      montoSeniaRequerida: null,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    component.createForm.patchValue({
      departmentId: 7,
      tipoSenia: 'PERCENTAGE',
      fechaCheckIn: addNightsToDate(getCurrentLocalDateString(), 1),
      fechaCheckOut: addNightsToDate(getCurrentLocalDateString(), 2)
    });

    component.calculateSmartPricing();

    expect(component.calculatedDepositMinimum).toBe(33.34);
  });

  it('selects and locks the only deposit mode configured for a department', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.departments = [{
      id: 5,
      precioPorNoche: 1_000,
      porcentajeSeniaRequerida: 0,
      montoSeniaRequerida: null,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as unknown as DepartmentResponse];
    component.createForm.get('departmentId')?.setValue(5);
    fixture.detectChanges();

    let selector = fixture.nativeElement.querySelector('select[formcontrolname="tipoSenia"]') as HTMLSelectElement;
    expect(selector.disabled).toBeTrue();
    expect(Array.from(selector.options).map(option => option.value)).toEqual(['PERCENTAGE']);
    expect(component.createForm.get('tipoSenia')?.value).toBe('PERCENTAGE');

    component.departments = [{
      id: 6,
      precioPorNoche: 1_000,
      porcentajeSeniaRequerida: null,
      montoSeniaRequerida: 0,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as unknown as DepartmentResponse];
    component.createForm.get('departmentId')?.setValue(6);
    fixture.detectChanges();

    selector = fixture.nativeElement.querySelector('select[formcontrolname="tipoSenia"]') as HTMLSelectElement;
    expect(selector.disabled).toBeTrue();
    expect(Array.from(selector.options).map(option => option.value)).toEqual(['FIXED_AMOUNT']);
    expect(component.createForm.get('tipoSenia')?.value).toBe('FIXED_AMOUNT');
  });

  it('marks and blocks creation when the selected deposit minimum exceeds the reservation total', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const today = getCurrentLocalDateString();
    component.departments = [{
      id: 5,
      precioPorNoche: 800,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 600,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    component.createForm.patchValue({
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 5,
      tipoSenia: 'FIXED_AMOUNT',
      montoSenia: 0
    }, { emitEvent: false });
    const total = component.createForm.get('precioTotal')!;
    total.markAsDirty();
    total.setValue(550);
    component.createForm.get('tipoSenia')?.setValue('FIXED_AMOUNT');
    fixture.detectChanges();

    component.onCreate();
    fixture.detectChanges();

    const typeSelector = fixture.nativeElement.querySelector('[formcontrolname="tipoSenia"]') as HTMLSelectElement;
    expect(typeSelector.classList.contains('border-red-500')).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('La seña mínima no puede superar el precio total de la reserva.');
    const service = TestBed.inject(ReservationService) as unknown as { createReservation: jasmine.Spy };
    expect(service.createReservation).not.toHaveBeenCalled();
  });

  it('blocks an edit when the selected minimum exceeds a manual reservation price', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const today = getCurrentLocalDateString();
    component.departments = [
      {
        id: 5,
        precioPorNoche: 800,
        porcentajeSeniaRequerida: 20,
        montoSeniaRequerida: 600,
        baseCalculoSenia: 'RESERVATION_TOTAL'
      } as DepartmentResponse,
      {
        id: 6,
        precioPorNoche: 400,
        porcentajeSeniaRequerida: 20,
        montoSeniaRequerida: 300,
        baseCalculoSenia: 'RESERVATION_TOTAL'
      } as DepartmentResponse
    ];
    component.editingReservationId = 10;
    component.editingReservation = {
      id: 10,
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 5,
      estado: 'PENDING',
      precioTotal: 800,
      montoSenia: 0,
      tipoSenia: 'FIXED_AMOUNT',
      checkInRealizado: false
    } as ReservationResponse;
    component.createForm.patchValue({
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 6,
      tipoSenia: 'FIXED_AMOUNT',
      precioTotal: 500,
      montoSenia: 0
    }, { emitEvent: false });
    component.createForm.get('precioTotal')?.markAsDirty();
    component.calculatedTotal = 400;
    component.editPriceChoice = 'manual';
    component.manualEditPrice = 500;
    component.manualEditDepositMinimum = 600;
    component.editReservationStatus = 'PENDING';
    component.showEditPriceModal = true;

    component.confirmEditPriceChoice();
    fixture.detectChanges();

    expect(component.editPriceError).toContain('no puede superar el precio total');
    expect(component.showEditPriceModal).toBeTrue();
    expect((fixture.nativeElement.querySelector('[data-testid="custom-deposit-minimum"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeTrue();
    expect((fixture.nativeElement.querySelector('input[aria-label="Precio manual de la edición"]') as HTMLInputElement | null)
      ?.classList.contains('border-red-500')).not.toBeTrue();
    const service = TestBed.inject(ReservationService) as unknown as { updateReservation: jasmine.Spy };
    expect(service.updateReservation).not.toHaveBeenCalled();
  });

  it('requires an additional refund amount before saving an edit below the net received balance', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.departments = [{
      id: 5,
      precioPorNoche: 80_000,
      porcentajeSeniaRequerida: null,
      montoSeniaRequerida: 50_000,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    const checkIn = addNightsToDate(getCurrentLocalDateString(), 1);
    component.editingReservationId = 29;
    component.editingReservation = {
      id: 29,
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: checkIn,
      fechaCheckOut: addNightsToDate(checkIn, 2),
      departmentId: 5,
      estado: 'CONFIRMED',
      precioTotal: 80_000,
      montoSenia: 80_000,
      montoSeniaDevuelta: 10_000,
      montoSeniaNeta: 70_000,
      tipoSenia: 'FIXED_AMOUNT',
      checkInRealizado: false
    } as ReservationResponse;
    component.editReservationStatus = 'CONFIRMED';
    component.createForm.patchValue({
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: checkIn,
      fechaCheckOut: addNightsToDate(checkIn, 2),
      departmentId: 5,
      tipoSenia: 'FIXED_AMOUNT',
      precioTotal: 60_000,
      montoSenia: 80_000
    });
    component.createForm.get('precioTotal')?.markAsDirty();
    component.calculatedTotal = 80_000;

    component.onCreate();
    expect(component.showEditRefundDialog).toBeTrue();
    expect(component.editRefundMaximum).toBe(10_000);
    const service = TestBed.inject(ReservationService) as unknown as { updateReservation: jasmine.Spy };
    expect(service.updateReservation).not.toHaveBeenCalled();

    component.editRefundAmount = 7_500;
    component.confirmEditRefund();
    expect(service.updateReservation).toHaveBeenCalled();
    expect(service.updateReservation.calls.mostRecent().args[1].montoSeniaDevueltaAdicional).toBe(7_500);
  });

  it('rejects a manual department-change price outside the old/new totals', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const today = getCurrentLocalDateString();
    component.departments = [
      {
        id: 5,
        precioPorNoche: 800,
        porcentajeSeniaRequerida: null,
        montoSeniaRequerida: 600,
        baseCalculoSenia: 'NIGHT_PRICE'
      } as DepartmentResponse,
      {
        id: 6,
        precioPorNoche: 400,
        porcentajeSeniaRequerida: null,
        montoSeniaRequerida: 300,
        baseCalculoSenia: 'NIGHT_PRICE'
      } as DepartmentResponse
    ];
    component.editingReservationId = 18;
    component.editingReservation = {
      id: 18,
      firstName: 'Ana',
      lastName: 'Pérez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 5,
      estado: 'PENDING',
      precioTotal: 800,
      montoSenia: 0,
      tipoSenia: 'FIXED_AMOUNT',
      checkInRealizado: false
    } as ReservationResponse;
    component.createForm.patchValue({
      departmentId: 6,
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      tipoSenia: 'FIXED_AMOUNT',
      precioTotal: 200,
      montoSenia: 0
    }, { emitEvent: false });
    component.calculatedTotal = 400;
    component.editPriceChoice = 'manual';
    component.manualEditPrice = 200;
    component.manualEditDepositMinimum = 300;
    component.editReservationStatus = 'PENDING';
    component.showEditPriceModal = true;

    component.confirmEditPriceChoice();
    fixture.detectChanges();

    expect(component.editPriceError).toContain('entre el total anterior y el nuevo cálculo');
    expect(component.showEditPriceModal).toBeTrue();
    expect((fixture.nativeElement.querySelector('input[aria-label="Precio manual de la edición"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeTrue();
    expect((fixture.nativeElement.querySelector('[data-testid="custom-deposit-minimum"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeFalse();
    const service = TestBed.inject(ReservationService) as unknown as { updateReservation: jasmine.Spy };
    expect(service.updateReservation).not.toHaveBeenCalled();
  });

  it('asks for a custom deposit minimum when changing department even with the new price selected', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.departments = [
      {
        id: 5,
        precioPorNoche: 120_000,
        porcentajeSeniaRequerida: 0,
        montoSeniaRequerida: 30_000,
        baseCalculoSenia: 'NIGHT_PRICE'
      } as DepartmentResponse,
      {
        id: 6,
        precioPorNoche: 150_000,
        porcentajeSeniaRequerida: 0,
        montoSeniaRequerida: 60_000,
        baseCalculoSenia: 'NIGHT_PRICE'
      } as DepartmentResponse
    ];
    component.editingReservationId = 12;
    component.editingReservation = {
      id: 12,
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(getCurrentLocalDateString(), 10),
      fechaCheckOut: addNightsToDate(getCurrentLocalDateString(), 12),
      departmentId: 5,
      estado: 'PENDING',
      precioTotal: 240_000,
      montoSenia: 0,
      tipoSenia: 'FIXED_AMOUNT',
      checkInRealizado: false
    } as ReservationResponse;
    component.createForm.patchValue({
      departmentId: 6,
      fechaCheckIn: addNightsToDate(getCurrentLocalDateString(), 10),
      fechaCheckOut: addNightsToDate(getCurrentLocalDateString(), 12),
      tipoSenia: 'FIXED_AMOUNT',
      precioTotal: 300_000
    }, { emitEvent: false });
    component.calculatedTotal = 300_000;
    component.editPriceChoice = 'new';
    component.openEditPriceModal();
    fixture.detectChanges();

    const customMinimum = fixture.nativeElement.querySelector(
      '[data-testid="custom-deposit-minimum"]'
    ) as HTMLInputElement | null;
    expect(customMinimum).not.toBeNull();
    expect(customMinimum?.min).toBe('30000');
    expect(customMinimum?.max).toBe('60000');
  });

  it('keeps the already received deposit read-only and omits it from an edit request', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.departments = [{
      id: 5,
      precioPorNoche: 1_000,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 200,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    const reservation = {
      id: 12,
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(getCurrentLocalDateString(), 1),
      fechaCheckOut: addNightsToDate(getCurrentLocalDateString(), 2),
      departmentId: 5,
      estado: 'CONFIRMED',
      precioTotal: 1_000,
      montoSenia: 400,
      tipoSenia: 'PERCENTAGE',
      checkInRealizado: false
    } as ReservationResponse;

    component.editReservation(reservation);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('input[formcontrolname="montoSenia"]') as HTMLInputElement).readOnly).toBeTrue();
    component.onCreate();

    const service = TestBed.inject(ReservationService) as unknown as { updateReservation: jasmine.Spy };
    expect(service.updateReservation).toHaveBeenCalled();
    expect(service.updateReservation.calls.mostRecent().args[1].montoSenia).toBeUndefined();
  });

  it('allows editing the reservation phone while keeping the reservant name read-only', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.departments = [{
      id: 5,
      precioPorNoche: 1_000,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: null,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    const reservation = {
      id: 13,
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(getCurrentLocalDateString(), 1),
      fechaCheckOut: addNightsToDate(getCurrentLocalDateString(), 2),
      departmentId: 5,
      estado: 'PENDING',
      precioTotal: 1_000,
      montoSenia: 0,
      tipoSenia: 'PERCENTAGE',
      checkInRealizado: false
    } as ReservationResponse;

    component.editReservation(reservation);
    fixture.detectChanges();

    expect(component.createForm.get('firstName')?.disabled).toBeTrue();
    expect(component.createForm.get('phoneNumber')?.enabled).toBeTrue();
    component.createForm.get('phoneNumber')?.setValue('099555555');
    component.createForm.get('cantidadPersonas')?.setValue(2);
    component.onCreate();
    fixture.detectChanges();

    const phoneWarning = fixture.nativeElement.querySelector('[data-testid="phone-replacement-dialog"]');
    expect(phoneWarning).toBeTruthy();
    if (!phoneWarning) return;
    (phoneWarning.querySelector('[data-testid="cancel-phone-replacement"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.createForm.get('phoneNumber')?.value).toBe('099123456');
    expect(component.createForm.get('cantidadPersonas')?.value).toBe(2);

    component.createForm.get('phoneNumber')?.setValue('099555555');
    component.onCreate();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-testid="confirm-phone-replacement"]') as HTMLButtonElement).click();
    const service = TestBed.inject(ReservationService) as unknown as { updateReservation: jasmine.Spy };
    const updateRequest = service.updateReservation.calls.mostRecent().args[1];
    expect(updateRequest.phoneNumber).toBe('099555555');
    expect(updateRequest.cantidadPersonas).toBe(2);
  });

  it('shows the associated department in mobile and desktop reservation lists', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    fixture.componentInstance.reservations = [{
      id: 1,
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      cantidadPersonas: 1,
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-11',
      cantidadVehiculos: 0,
      phoneNumber: '11111111',
      estado: 'PENDING',
      precioTotal: 10000,
      montoSenia: 0,
      cantidadNoches: 1,
      departmentId: 5,
      departmentName: 'D2',
      enEstadia: false
    } as ReservationResponse];
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Departamento: D2');
    expect(Array.from(fixture.nativeElement.querySelectorAll('th'))
      .some((header: any) => header.textContent.trim() === 'Departamento')).toBeTrue();
    expect(Array.from(fixture.nativeElement.querySelectorAll('td'))
      .some((cell: any) => cell.textContent.trim() === 'D2')).toBeTrue();
  });

  it('offers manual confirmation for an eligible pending reservation and explains the missing deposit', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const today = getCurrentLocalDateString();
    fixture.componentInstance.departments = [{
      id: 5,
      precioPorNoche: 1_000,
      porcentajeSeniaRequerida: 50,
      montoSeniaRequerida: 0,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    fixture.componentInstance.reservations = [{
      id: 10,
      firstName: 'Ana',
      lastName: 'Pérez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 5,
      estado: 'PENDING',
      estadoOperativo: 'ACTIVE',
      precioTotal: 1_000,
      montoSenia: 200,
      tipoSenia: 'PERCENTAGE',
      checkInRealizado: false
    } as ReservationResponse];
    fixture.detectChanges();

    const confirmButton = fixture.nativeElement.querySelector(
      '[data-testid="manual-confirm-reservation-10"]'
    ) as HTMLButtonElement | null;
    expect(confirmButton).toBeTruthy();
    if (!confirmButton) return;

    confirmButton.click();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[data-testid="manual-confirmation-dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('300');

    const service = TestBed.inject(ReservationService) as unknown as {
      confirmReservationManually: jasmine.Spy;
    };
    const cancelButton = fixture.nativeElement.querySelector('[data-testid="cancel-manual-confirmation"]') as HTMLButtonElement;
    cancelButton.click();
    fixture.detectChanges();
    expect(service.confirmReservationManually).not.toHaveBeenCalled();
    expect(fixture.componentInstance.reservations[0].estado).toBe('PENDING');

    (fixture.nativeElement.querySelector('[data-testid="manual-confirm-reservation-10"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-testid="confirm-manual-confirmation"]') as HTMLButtonElement).click();
    expect(service.confirmReservationManually).toHaveBeenCalledWith(10);
    expect(fixture.componentInstance.reservations[0].estado).toBe('CONFIRMED');
    expect(fixture.nativeElement.querySelector('[data-testid="register-deposit-10"]')).toBeTruthy();
  });

  it('does not offer manual confirmation for an unattended reservation', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    fixture.componentInstance.reservations = [{
      id: 11,
      firstName: 'Luis',
      lastName: 'Díaz',
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-11',
      departmentId: 5,
      estado: 'UNATTENDED',
      estadoOperativo: 'UNATTENDED',
      precioTotal: 1_000,
      montoSenia: 0,
      checkInRealizado: false
    } as ReservationResponse];
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector(
      '[data-testid="manual-confirm-reservation-11"]'
    )).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="register-deposit-11"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="cancel-reservation-11"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="retroactive-reservation-11"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Perdida');
  });

  it('blocks editing any reservation whose planned check-in date is before the owner local date', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const today = getCurrentLocalDateString();
    const pastReservation = {
      id: 19,
      firstName: 'Luis',
      lastName: 'Díaz',
      fechaCheckIn: offsetDate(today, -1),
      fechaCheckOut: today,
      departmentId: 5,
      estado: 'PENDING',
      estadoOperativo: 'ACTIVE',
      precioTotal: 1_000,
      montoSenia: 0,
      checkInRealizado: false
    } as ReservationResponse;

    expect(fixture.componentInstance.canEditReservation(pastReservation)).toBeFalse();
    fixture.componentInstance.reservations = [pastReservation];
    fixture.detectChanges();

    const editButtons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>
    ).filter(button => button.textContent?.trim() === 'Editar');
    expect(editButtons.length).toBeGreaterThan(0);
    editButtons.forEach(button => expect(button.disabled).toBeTrue());
    expect(fixture.nativeElement.textContent).toContain('No se puede editar: la fecha de check-in ya pasó.');
    expect(pastReservation.estado).toBe('PENDING');

    pastReservation.estadoOperativo = 'UNATTENDED';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No se puede editar una reserva desatendida.');
  });

  it('requires the same missing-deposit warning when confirming from the edit dialog', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    const today = getCurrentLocalDateString();
    fixture.componentInstance.departments = [{
      id: 5,
      precioPorNoche: 1_000,
      porcentajeSeniaRequerida: 50,
      montoSeniaRequerida: 0,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    } as DepartmentResponse];
    fixture.componentInstance.editingReservationId = 10;
    fixture.componentInstance.editingReservation = {
      id: 10,
      firstName: 'Ana',
      lastName: 'Pérez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 5,
      estado: 'PENDING',
      precioTotal: 1_000,
      montoSenia: 200,
      tipoSenia: 'PERCENTAGE',
      checkInRealizado: false
    } as ReservationResponse;
    fixture.componentInstance.createForm.patchValue({
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '099123456',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 2),
      departmentId: 5,
      tipoSenia: 'PERCENTAGE',
      precioTotal: 1_000,
      montoSenia: 200
    });
    fixture.componentInstance.calculatedTotal = 1_000;
    fixture.componentInstance.editPriceChoice = 'new';
    fixture.componentInstance.manualEditDepositMinimum = 500;
    fixture.componentInstance.editReservationStatus = 'CONFIRMED';
    fixture.componentInstance.showEditPriceModal = true;
    fixture.detectChanges();

    fixture.componentInstance.confirmEditPriceChoice();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="manual-confirmation-dialog"]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('300');
    const service = TestBed.inject(ReservationService) as unknown as { updateReservation: jasmine.Spy };
    expect(service.updateReservation).not.toHaveBeenCalled();
  });

  it('includes the complex name in the department selector', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    fixture.componentInstance.departments = [{
      id: 5,
      nombre: 'B1',
      complexNombre: 'El Mirador',
      precioPorNoche: 10000,
      pausado: false
    } as DepartmentResponse];
    fixture.detectChanges();

    const options = fixture.nativeElement.querySelectorAll(
      'select[formcontrolname="departmentId"] option'
    ) as NodeListOf<HTMLOptionElement>;
    expect(Array.from(options).some(option => option.textContent?.includes('B1 (10000$/noche), El Mirador'))).toBeTrue();
  });

  it('filters arrivals from today by pending or confirmed status', () => {
    const today = getCurrentLocalDateString();
    const tomorrow = addNightsToDate(today, 1);
    const yesterday = offsetDate(today, -1);
    component.reservations = [
      { id: 1, estado: 'PENDING', fechaCheckIn: today } as ReservationResponse,
      { id: 2, estado: 'CONFIRMED', fechaCheckIn: tomorrow } as ReservationResponse,
      { id: 3, estado: 'PENDING', fechaCheckIn: yesterday } as ReservationResponse,
      { id: 4, estado: 'CANCELED', fechaCheckIn: tomorrow } as ReservationResponse,
      { id: 5, estado: 'COMPLETED', fechaCheckIn: addNightsToDate(today, 2) } as ReservationResponse
    ];

    component.toggleReservationFilter('ARRIVING');

    expect(component.filteredReservations.map(reservation => reservation.id)).toEqual([1, 2]);
  });

  it('unites the selected reservation tags and clears them with Todas', () => {
    const today = getCurrentLocalDateString();
    component.reservations = [
      { id: 1, estado: 'PENDING', fechaCheckIn: today } as ReservationResponse,
      { id: 2, estado: 'CANCELED', fechaCheckIn: addNightsToDate(today, 1) } as ReservationResponse,
      { id: 3, estado: 'COMPLETED', fechaCheckIn: addNightsToDate(today, 2) } as ReservationResponse
    ];
    component.toggleReservationFilter('ARRIVING');
    component.toggleReservationFilter('CANCELLED');

    expect(component.filteredReservations.map(reservation => reservation.id)).toEqual([1, 2]);

    component.showAllReservations();

    expect(component.isAllReservationsSelected).toBeTrue();
    expect(component.filteredReservations.map(reservation => reservation.id)).toEqual([1, 2, 3]);
  });

  it('deselects reservation status tags and Todas when clicked again', () => {
    component.toggleReservationFilter('ARRIVING');
    component.toggleReservationFilter('ARRIVING');
    expect(component.selectedReservationFilters.size).toBe(0);
    expect(component.isAllReservationsSelected).toBeFalse();

    component.toggleReservationFilter('IN_STAY');
    component.toggleReservationFilter('IN_STAY');
    expect(component.selectedReservationFilters.size).toBe(0);
    expect(component.isAllReservationsSelected).toBeFalse();

    component.toggleReservationFilter('CANCELLED');
    component.toggleReservationFilter('CANCELLED');
    expect(component.selectedReservationFilters.size).toBe(0);
    expect(component.isAllReservationsSelected).toBeFalse();

    component.showAllReservations();
    expect(component.isAllReservationsSelected).toBeTrue();
    component.showAllReservations();
    expect(component.isAllReservationsSelected).toBeFalse();
    expect(component.filteredReservations).toEqual(component.reservations);
  });

  it('filters active stays independently from payment status', () => {
    const today = getCurrentLocalDateString();
    component.reservations = [
      { id: 1, estado: 'PENDING', fechaCheckIn: today, enEstadia: true } as ReservationResponse,
      { id: 2, estado: 'COMPLETED', fechaCheckIn: today, enEstadia: false } as ReservationResponse
    ];

    component.toggleReservationFilter('IN_STAY');

    expect(component.filteredReservations.map(reservation => reservation.id)).toEqual([1]);
  });

  it('sorts reservations numerically by total and exposes the mobile sort control', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    fixture.detectChanges();
    fixture.componentInstance.reservations = [
      { id: 1, estado: 'PENDING', precioTotal: 1200 } as ReservationResponse,
      { id: 2, estado: 'PENDING', precioTotal: 250 } as ReservationResponse
    ];
    fixture.detectChanges();

    const sortButton = fixture.nativeElement.querySelector('[data-testid="sort-reservations-total"]') as HTMLButtonElement;
    expect(sortButton).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-sort-hint"]')?.textContent).toContain(
      'Hacé clic en los encabezados ordenables para ordenar por ese criterio.'
    );
    sortButton.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.filteredReservations.map(reservation => reservation.id)).toEqual([2, 1]);
    expect(fixture.nativeElement.querySelector('[data-testid="reservation-sort-mobile"]')).not.toBeNull();

    sortButton.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.filteredReservations.map(reservation => reservation.id)).toEqual([1, 2]);
    [
      'name', 'department', 'people', 'document', 'check-in', 'check-out', 'status', 'paid'
    ].forEach(column => {
      expect(fixture.nativeElement.querySelector(`[data-testid="sort-reservations-${column}"]`)).not.toBeNull();
    });
  });

  it('highlights future non-cancelled reservations of paused departments', () => {
    const today = getCurrentLocalDateString();
    component.departments = [{ id: 5, pausado: true } as DepartmentResponse];
    const futureReservation = {
      id: 1,
      estado: 'COMPLETED',
      fechaCheckIn: addNightsToDate(today, 1),
      departmentId: 5,
      enEstadia: false
    } as ReservationResponse;
    const cancelledReservation = { ...futureReservation, id: 2, estado: 'CANCELED' };
    const activeStay = { ...futureReservation, id: 3, enEstadia: true };
    const pastReservation = { ...futureReservation, id: 4, fechaCheckIn: addNightsToDate(today, -1) };

    expect(component.isPausedFutureReservation(futureReservation)).toBeTrue();
    expect(component.isPausedFutureReservation(cancelledReservation)).toBeFalse();
    expect(component.isPausedFutureReservation(activeStay)).toBeFalse();
    expect(component.isPausedFutureReservation(pastReservation)).toBeFalse();
  });

  it('requires planned hours for a same-day reservation and calculates one full night', () => {
    const today = getCurrentLocalDateString();
    component.createForm.patchValue({
      fechaCheckIn: today,
      fechaCheckOut: today,
      departmentId: 5,
      incluirHorarios: false
    });
    expect(component.getScheduleValidationError()).toContain('requiere horarios');

    component.createForm.patchValue({
      incluirHorarios: true,
      horaCheckInPlaneada: '08:00',
      horaCheckOutPlaneada: '10:00'
    });
    component.calculateSmartPricing();

    expect(component.getScheduleValidationError()).toBe('');
    expect(component.calculatedNights).toBe(1);
    expect(component.calculatedTotal).toBe(10000);
  });

  it('opens the availability prompt when a same-department reservation shares a calendar day', () => {
    const today = getCurrentLocalDateString();
    const departureDate = addNightsToDate(today, 3);
    component.reservations = [
      {
        id: 1,
        firstName: 'Carla',
        lastName: 'Méndez',
        fechaCheckIn: addNightsToDate(today, 1),
        fechaCheckOut: departureDate,
        departmentId: 5,
        estado: 'PENDING',
        horaCheckInPlaneada: '13:00',
        horaCheckOutPlaneada: null
      } as ReservationResponse,
      {
        id: 2,
        fechaCheckIn: addNightsToDate(today, 1),
        fechaCheckOut: departureDate,
        departmentId: 5,
        estado: 'CANCELED'
      } as ReservationResponse
    ];
    component.createForm.patchValue({
      departmentId: 5,
      fechaCheckIn: departureDate,
      fechaCheckOut: addNightsToDate(departureDate, 1),
      incluirHorarios: false
    });

    expect(component.checkReservationAvailability()).toBeTrue();
    expect(component.showAvailabilityModal).toBeTrue();
    expect(component.availabilityCandidates).toHaveSize(1);
    expect(component.availabilityCandidates[0].checkInTime).toBe('13:00');
    expect(component.availabilityCandidates[0].checkOutTime).toBe('');
    expect(component.createForm.get('incluirHorarios')?.value).toBeTrue();
    expect(component.availabilityHasMissingTimes).toBeTrue();
  });

  it('explains which checkout time is missing and keeps the confirmation disabled', () => {
    const fixture = TestBed.createComponent(ReservationsComponent);
    const view = fixture.componentInstance;
    fixture.detectChanges();
    const today = getCurrentLocalDateString();
    const departureDate = addNightsToDate(today, 3);
    view.reservations = [{
      id: 1,
      firstName: 'Carla',
      lastName: 'Méndez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: departureDate,
      departmentId: 5,
      estado: 'PENDING',
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: null
    } as ReservationResponse];
    view.createForm.patchValue({
      departmentId: 5,
      fechaCheckIn: departureDate,
      fechaCheckOut: addNightsToDate(departureDate, 1)
    });

    expect(view.checkReservationAvailability()).toBeTrue();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[aria-labelledby="availability-dialog-title"]') as HTMLElement;
    expect(dialog.querySelector('[data-testid="availability-missing-checkout-time"]')?.textContent)
      .toContain('hora de salida programada');
    const confirmButton = Array.from(dialog.querySelectorAll('button'))
      .find(button => button.textContent?.includes('Confirmar y crear reserva'));
    expect(confirmButton?.disabled).toBeTrue();
  });

  it('does not open the availability review when reservations overlap for full days', () => {
    const today = getCurrentLocalDateString();
    component.reservations = [{
      id: 1,
      firstName: 'Carla',
      lastName: 'Méndez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 4),
      departmentId: 5,
      estado: 'PENDING'
    } as ReservationResponse];
    component.createForm.patchValue({
      departmentId: 5,
      fechaCheckIn: addNightsToDate(today, 2),
      fechaCheckOut: addNightsToDate(today, 5),
      incluirHorarios: false
    });

    expect(component.checkReservationAvailability()).toBeFalse();
    expect(component.showAvailabilityModal).toBeFalse();
  });

  it('blocks submission and explains a full-date conflict instead of creating the reservation', () => {
    const today = getCurrentLocalDateString();
    const reservationService = TestBed.inject(ReservationService);
    component.reservations = [{
      id: 1,
      firstName: 'Carla',
      lastName: 'Méndez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: addNightsToDate(today, 4),
      departmentId: 5,
      estado: 'PENDING'
    } as ReservationResponse];
    component.createForm.patchValue({
      firstName: 'Ana',
      lastName: 'Pérez',
      documentNumber: '12345678',
      phoneNumber: '1123456789',
      cantidadPersonas: 1,
      fechaCheckIn: addNightsToDate(today, 2),
      fechaCheckOut: addNightsToDate(today, 5),
      departmentId: 5,
      tipoSenia: 'PERCENTAGE',
      precioTotal: 30000,
      montoSenia: 0,
      incluirHorarios: true
    });

    component.onCreate();

    expect(component.showAvailabilityModal).toBeFalse();
    expect(component.showErrorModal).toBeTrue();
    expect(component.errorMessage).toContain('ocupado en las fechas');
    expect(reservationService.createReservation).not.toHaveBeenCalled();
  });

  it('allows a new arrival after an active stay checkout on the same day without requiring the old arrival hour', () => {
    const today = getCurrentLocalDateString();
    const checkoutDate = addNightsToDate(today, 2);
    component.reservations = [{
      id: 8,
      firstName: 'Lucía',
      lastName: 'Fernández',
      fechaCheckIn: addNightsToDate(checkoutDate, -2),
      fechaCheckOut: checkoutDate,
      departmentId: 5,
      estado: 'CHECKED_IN',
      checkInRealizado: true,
      enEstadia: true,
      horaCheckInPlaneada: null,
      horaCheckOutPlaneada: '10:00'
    } as ReservationResponse];
    component.createForm.patchValue({
      departmentId: 5,
      fechaCheckIn: checkoutDate,
      fechaCheckOut: addNightsToDate(checkoutDate, 1),
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '',
      incluirHorarios: true
    });

    expect(component.checkReservationAvailability()).toBeTrue();
    expect(component.availabilityCandidates[0].checkInTime).toBe('');
    expect(component.availabilityHasMissingTimes).toBeFalse();
    expect(component.availabilityAssessments[0].overlaps).toBeFalse();
    expect(component.availabilityAssessments[0].gapMinutes).toBe(180);
    expect(component.availabilityIsBlocked).toBeFalse();
  });

  it('updates only the scheduled checkout of an active reservation before creating the next reservation', () => {
    const today = getCurrentLocalDateString();
    const checkoutDate = addNightsToDate(today, 2);
    const activeReservation = {
      id: 8,
      firstName: 'Lucía',
      lastName: 'Fernández',
      fechaCheckIn: addNightsToDate(checkoutDate, -2),
      fechaCheckOut: checkoutDate,
      departmentId: 5,
      estado: 'CHECKED_IN',
      checkInRealizado: true,
      enEstadia: true,
      horaCheckInPlaneada: null,
      horaCheckOutPlaneada: '10:00'
    } as ReservationResponse;
    component.reservations = [activeReservation];
    component.createForm.patchValue({
      firstName: 'Pedro',
      lastName: 'Rodríguez',
      documentNumber: '12345678',
      phoneNumber: '1123456789',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      departmentId: 5,
      fechaCheckIn: checkoutDate,
      fechaCheckOut: addNightsToDate(checkoutDate, 1),
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '',
      incluirHorarios: true,
      tipoSenia: 'PERCENTAGE',
      precioTotal: 10_000,
      montoSenia: 0
    });

    const reservationService = TestBed.inject(ReservationService);
    const updateCheckout = reservationService.updateActiveReservationCheckoutTime as jasmine.Spy;
    updateCheckout.and.returnValue(of({ ...activeReservation, horaCheckOutPlaneada: '11:00' } as ReservationResponse));

    expect(component.checkReservationAvailability()).toBeTrue();
    expect(component.getScheduleValidationError()).toBe('');
    expect(component.availabilityHasMissingTimes).toBeFalse();
    component.availabilityCandidates[0].checkOutTime = '11:00';
    component.confirmAvailabilityAndCreate();

    expect(updateCheckout).toHaveBeenCalledWith(8, '11:00');
    expect(reservationService.createReservation).toHaveBeenCalledWith(jasmine.objectContaining({ horaCheckOutPlaneada: '10:00' }));
    expect(component.showAvailabilityModal).toBeFalse();
  });

  it('marks a future reservation for attention from the local calendar day before when the department has major damage', () => {
    const today = getCurrentLocalDateString();
    const department = { id: 9, estadoOperativo: 'MAJOR_DAMAGE', pausado: false } as DepartmentResponse;
    const reservation = {
      id: 12,
      departmentId: 9,
      fechaCheckIn: addNightsToDate(today, 1),
      estado: 'CONFIRMED',
      checkInRealizado: false,
      enEstadia: false
    } as ReservationResponse;
    component.departments = [department];

    expect(component.isMajorDamageReservationAttention(reservation)).toBeTrue();

    department.estadoOperativo = 'GOOD';
    expect(component.isMajorDamageReservationAttention(reservation)).toBeFalse();
    department.estadoOperativo = 'MAJOR_DAMAGE';
    reservation.checkInRealizado = true;
    expect(component.isMajorDamageReservationAttention(reservation)).toBeFalse();
  });

  it('blocks assigning a new reservation to a department with major damage but permits an existing assignment', () => {
    const majorDamageDepartment = { id: 9, estadoOperativo: 'MAJOR_DAMAGE', pausado: false } as DepartmentResponse;
    component.departments = [majorDamageDepartment];

    expect(component.isDepartmentDisabledForSelection(majorDamageDepartment)).toBeTrue();

    component.editingReservation = { departmentId: 9 } as ReservationResponse;
    component.editingReservationId = 12;

    expect(component.isDepartmentDisabledForSelection(majorDamageDepartment)).toBeFalse();
  });

  it('colors a four-hour margin green, a three-hour margin yellow, and a one-hour margin red without blocking', () => {
    const today = getCurrentLocalDateString();
    const boundary = addNightsToDate(today, 2);
    const reservation = {
      id: 1,
      firstName: 'Carla',
      lastName: 'Méndez',
      fechaCheckIn: addNightsToDate(today, 1),
      fechaCheckOut: boundary,
      departmentId: 5,
      estado: 'PENDING',
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00'
    } as ReservationResponse;
    component.availabilityCandidates = [{ reservation, checkInTime: '13:00', checkOutTime: '10:00' }];

    component.createForm.patchValue({
      fechaCheckIn: boundary,
      fechaCheckOut: addNightsToDate(boundary, 1),
      horaCheckOutPlaneada: '10:00',
      incluirHorarios: true
    });
    component.createForm.get('horaCheckInPlaneada')?.setValue('14:00');
    expect(component.availabilityAssessments[0].gapMinutes).toBe(240);
    expect(component.getMarginClass(component.availabilityAssessments[0])).toContain('emerald');

    component.createForm.get('horaCheckInPlaneada')?.setValue('12:00');
    expect(component.availabilityAssessments[0].gapMinutes).toBe(120);
    expect(component.getMarginClass(component.availabilityAssessments[0])).toContain('red');
    expect(component.availabilityIsBlocked).toBeFalse();

    component.createForm.get('horaCheckInPlaneada')?.setValue('13:00');
    expect(component.availabilityAssessments[0].gapMinutes).toBe(180);
    expect(component.getMarginClass(component.availabilityAssessments[0])).toContain('amber');

    component.createForm.get('horaCheckInPlaneada')?.setValue('11:00');
    expect(component.availabilityAssessments[0].gapMinutes).toBe(60);
    expect(component.getMarginClass(component.availabilityAssessments[0])).toContain('red');
    expect(component.availabilityIsBlocked).toBeFalse();
  });

  it('blocks confirmation when the planned stay intervals actually overlap', () => {
    const today = getCurrentLocalDateString();
    const firstNight = addNightsToDate(today, 1);
    const nextDay = addNightsToDate(firstNight, 1);
    const reservation = {
      id: 1,
      firstName: 'Carla',
      lastName: 'Méndez',
      fechaCheckIn: firstNight,
      fechaCheckOut: nextDay,
      departmentId: 5,
      estado: 'CONFIRMED',
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00'
    } as ReservationResponse;
    component.availabilityCandidates = [{ reservation, checkInTime: '13:00', checkOutTime: '10:00' }];
    component.createForm.patchValue({
      fechaCheckIn: firstNight,
      fechaCheckOut: nextDay,
      horaCheckInPlaneada: '14:00',
      horaCheckOutPlaneada: '10:00',
      incluirHorarios: true
    });

    expect(component.availabilityAssessments[0].overlaps).toBeTrue();
    expect(component.availabilityIsBlocked).toBeTrue();
  });

  it('does not open the availability prompt for an active stay outside the incoming dates', () => {
    const today = getCurrentLocalDateString();
    component.reservations = [{
      id: 8,
      firstName: 'Lucía',
      lastName: 'Fernández',
      fechaCheckIn: addNightsToDate(today, -2),
      fechaCheckOut: addNightsToDate(today, -1),
      departmentId: 5,
      estado: 'COMPLETED',
      enEstadia: true
    } as ReservationResponse];
    component.createForm.patchValue({
      departmentId: 5,
      fechaCheckIn: addNightsToDate(today, 5),
      fechaCheckOut: addNightsToDate(today, 6),
      incluirHorarios: true
    });

    expect(component.checkReservationAvailability()).toBeFalse();
    expect(component.availabilityActiveStay).toBeNull();
    expect(component.availabilityIsBlocked).toBeFalse();
  });
});