import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DepartmentService } from '../../services/department.service';
import { ReservationService } from '../../services/reservation.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { DepartmentResponse } from '../../models/department.models';
import { ReservationResponse } from '../../models/reservation.models';
import { ReservationsComponent } from './reservations';
import { addNightsToDate, getCurrentLocalDateString } from '../../shared/pricing.utils';

function offsetDate(dateValue: string, days: number): string {
  const date = new Date(`${dateValue}T00:00:00`);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

describe('ReservationsComponent', () => {
  let component: ReservationsComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ReservationsComponent],
      providers: [
        provideRouter([]),
        FormBuilder,
        { provide: ReservationService, useValue: { getMyReservations: () => of([]) } },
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
        estado: 'PENDING'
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
    expect(component.createForm.get('incluirHorarios')?.value).toBeTrue();
    expect(component.availabilityHasMissingTimes).toBeTrue();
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

  it('warns and blocks new bookings while a guest still has an active stay', () => {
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

    expect(component.checkReservationAvailability()).toBeTrue();
    expect(component.availabilityActiveStay?.firstName).toBe('Lucía');
    expect(component.availabilityIsBlocked).toBeTrue();
  });
});