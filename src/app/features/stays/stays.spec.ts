import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { DepartmentService } from '../../services/department.service';
import { ReservationService } from '../../services/reservation.service';
import { ReservationResponse } from '../../models/reservation.models';
import { addNightsToDate, getCurrentLocalDateString } from '../../shared/pricing.utils';
import { StayService } from '../../services/stay.service';
import { TenantService } from '../../services/tenant.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { DepartmentResponse } from '../../models/department.models';
import { StayResponse } from '../../models/stay.models';
import { StaysComponent } from './stays';

describe('StaysComponent pricing', () => {
  let component: StaysComponent;
  let fixture: ComponentFixture<StaysComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [StaysComponent],
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: { snapshot: { data: { view: 'check-in' } } } },
        {
          provide: StayService,
          useValue: { getMyStays: () => of([]), checkInFromReservation: () => of({}) }
        },
        { provide: ReservationService, useValue: { getMyReservations: () => of([]) } },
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
            autoFillTenant: () => ({})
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

  it('uses the route view to identify the check-in screen', () => {
    expect(component.isCheckInView).toBeTrue();
  });

  it('renders a nights input and a separate express details autofill button', () => {
    expect(fixture.nativeElement.querySelector('input[formcontrolname="cantidadNoches"]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Rellenar datos');
    expect(fixture.nativeElement.textContent).toContain('Rellenar inquilino');
  });

  it('loads only reservations arriving today or later that have not checked in', () => {
    const today = getCurrentLocalDateString();
    const tomorrow = addNightsToDate(today, 1);
    const yesterdayDate = new Date(`${today}T00:00:00.000Z`);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
    const yesterday = yesterdayDate.toISOString().slice(0, 10);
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
      reservation(9, 'PENDING', today, { enEstadia: true })
    ];
    spyOn(TestBed.inject(ReservationService), 'getMyReservations').and.returnValue(of(arrivingReservations));

    component.loadReservations();

    expect(component.reservations.map(item => item.id)).toEqual([1, 2]);
  });

  it('autofills every existing tenant from the top action and only one tenant from its card action', () => {
    const reservation = { id: 1, cantidadPersonas: 2 } as ReservationResponse;
    component.reservations = [reservation];
    component.onReservationSelected(reservation.id);
    const firstTenant = {
      documentNumber: '12345678', firstName: 'Ana', lastName: 'Pérez',
      email: 'ana@example.com', phoneNumber: '11111111', dateOfBirth: '1990-01-01'
    };
    const secondTenant = {
      documentNumber: '87654321', firstName: 'Luis', lastName: 'Gómez',
      email: 'luis@example.com', phoneNumber: '22222222', dateOfBirth: '1991-02-02'
    };
    const autoFillService = TestBed.inject(AutoFillService);
    const autoFillTenant = spyOn(autoFillService, 'autoFillTenant').and.returnValues(firstTenant, secondTenant);

    component.onAutoFillExisting();

    expect(component.existingTenants.at(0).get('documentNumber')?.value).toBe(firstTenant.documentNumber);
    expect(component.existingTenants.at(1).get('documentNumber')?.value).toBe(secondTenant.documentNumber);
    expect(autoFillTenant).toHaveBeenCalledTimes(2);

    component.existingTenants.at(0).get('documentNumber')?.setValue('manual-first');
    component.existingTenants.at(1).get('documentNumber')?.setValue('manual-second');
    autoFillTenant.and.returnValue(firstTenant);
    component.onAutoFillExistingTenant(1);

    expect(component.existingTenants.at(0).get('documentNumber')?.value).toBe('manual-first');
    expect(component.existingTenants.at(1).get('documentNumber')?.value).toBe(firstTenant.documentNumber);
    expect(component.existingTenants.at(1).get('firstName')?.value).toBe(firstTenant.firstName);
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
    const plannedDate = getCurrentLocalDateString();
    const actualDate = addNightsToDate(plannedDate, 1);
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
      fechaHoraCheckInReal: `${actualDate}T15:00`,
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
});