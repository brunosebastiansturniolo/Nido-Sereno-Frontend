import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { TutorialService } from '../../services/tutorial/tutorial.service';
import { DateControllerService } from '../../services/tutorial/date-controller.service';
import { ReverseGeocodingService } from '../../services/reverse-geocoding.service';
import { TutorialComponent } from './tutorial';

describe('TutorialComponent reservation pricing', () => {
  let component: TutorialComponent;
  let stays: any[];
  let reservations: any[];
  let simulatedDate: string;
  let staysSignal: ReturnType<typeof signal<any[]>>;
  let reservationsSignal: ReturnType<typeof signal<any[]>>;
  let simulatedDateSignal: ReturnType<typeof signal<string>>;

  beforeEach(() => {
    stays = [];
    reservations = [];
    simulatedDate = '2025-01-10';
    staysSignal = signal(stays);
    reservationsSignal = signal(reservations);
    simulatedDateSignal = signal(simulatedDate);
    const department = {
      id: 4,
      precioPorNoche: 15000,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 12000,
      baseCalculoSenia: 'RESERVATION_TOTAL'
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
        {
          provide: TutorialService,
          useValue: {
            complexes: () => [],
            departments: () => [department],
            reservations: () => reservationsSignal(),
            tenants: () => [],
            stays: () => staysSignal(),
            classifications: () => [],
            reservationSummary: () => ({}),
            staySummary: () => ({}),
            complexSummaries: () => [],
            findReservationDateConflicts: () => [],
            findActiveReservationForDepartment: () => null,
            hasActiveStay: () => false,
            updateReservationSchedule: () => true,
            autoFillReservation: () => ({}),
            registerReservationDeposit: () => false,
            cancelReservation: () => false,
            registerStayPayment: () => false,
            checkOut: () => ({})
          }
        },
        {
          provide: DateControllerService,
          useValue: {
            simulatedDate: () => new Date(simulatedDateSignal()),
            simulatedDateStr: () => simulatedDateSignal(),
            simulatedDateTimeStr: () => `${simulatedDateSignal()}T12:00`,
            simulatedDateDisplay: () => '10 de enero de 2025',
            simulatedDateTimeDisplay: () => '10/01/2025, 12:00',
            getDateStrOffset: (days: number) => `2025-01-${String(10 + days).padStart(2, '0')}`
          }
        },
        { provide: ReverseGeocodingService, useValue: { reverseGeocode: () => of(null) } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new TutorialComponent());
  });

  it('recalculates the total without pre-filling a deposit when dates or department change', () => {
    component.setResDeptId(4);
    component.setResCheckIn('2025-01-10');
    component.setResCheckOut('2025-01-13');

    expect(component.reservationForm().precioTotal).toBe(45000);
    expect(component.reservationForm().montoSenia).toBe(0);

    component.setResCheckOut('2025-01-14');

    expect(component.reservationForm().precioTotal).toBe(60000);
    expect(component.reservationForm().montoSenia).toBe(0);
  });

  it('switches the reservation minimum between percentage and fixed amount', () => {
    component.setResDeptId(4);
    component.setResCheckIn('2025-01-10');
    component.setResCheckOut('2025-01-13');

    expect(component.reservationForm().tipoSenia).toBe('PERCENTAGE');
    expect(component.getReservationMinimumDeposit()).toBe(9000);

    component.setReservationDepositType('FIXED_AMOUNT');

    expect(component.getReservationMinimumDeposit()).toBe(12000);
    expect(component.getReservationDepositDescription()).toContain('monto fijo ARS');
  });

  it('does not replace a manually edited total on a later recalculation', () => {
    component.setResDeptId(4);
    component.setResCheckIn('2025-01-10');
    component.setResCheckOut('2025-01-13');
    component.setResPrecio(12345);
    component.setResCheckOut('2025-01-14');

    expect(component.reservationForm().precioTotal).toBe(12345);
    expect(component.reservationForm().montoSenia).toBe(0);
  });

  it('opens the separate check-in tutorial section and closes the mobile menu', () => {
    component.mobileSidebarOpen.set(true);

    component.navigateToCheckIn();

    expect(component.currentSection()).toBe('check-in');
    expect(component.mobileSidebarOpen()).toBeFalse();
    expect(component.checkInMode()).toBe('existing');
  });

  it('explains unattended reservation tags separately from the main reservation state', () => {
    const fixture = TestBed.createComponent(TutorialComponent);
    fixture.componentInstance.navigate('reservations');
    fixture.detectChanges();

    const attendanceNote = fixture.nativeElement.querySelector(
      '[aria-label="Estado operativo de las reservas"]'
    ) as HTMLElement;
    expect(attendanceNote.textContent).toContain('estado operativo Desatendida');
    expect(attendanceNote.textContent).toContain('Desatendida · No cargada');
    expect(attendanceNote.textContent).toContain('Desatendida · Cargada');
    expect(attendanceNote.textContent).toContain('check-in retroactivo vinculado');
  });

  it('shows both department deposit settings and a reservation deposit-type selector in the tutorial', () => {
    const fixture = TestBed.createComponent(TutorialComponent);
    fixture.componentInstance.navigate('departments');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Seña mínima por porcentaje del total (%)');
    expect(fixture.nativeElement.textContent).toContain('Monto fijo en pesos ARS ($)');

    fixture.componentInstance.navigate('reservations');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('select[aria-label="Tipo de seña mínima"]')).not.toBeNull();

    fixture.componentInstance.navigate('flow');
    fixture.componentInstance.flowStep.set(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Seña mínima por porcentaje del total (%)');
    expect(fixture.nativeElement.textContent).toContain('Monto fijo en pesos ARS ($)');
  });

  it('maps checkout conditions to their matching SVG icon', () => {
    expect(component.getDepartmentConditionIcon('GOOD')).toBe('icon-check');
    expect(component.getDepartmentConditionIcon('MINOR_DAMAGE')).toBe('icon-alert-triangle');
    expect(component.getDepartmentConditionIcon('MAJOR_DAMAGE')).toBe('icon-x');
    expect(component.getDepartmentConditionIcon('CLEANING_REQUIRED')).toBe('icon-broom');
  });

  it('keeps map coordinates when the tutorial location text is edited and stores both in memory', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    const createComplex = jasmine.createSpy().and.returnValue({ id: 1 });
    tutorialService.createComplex = createComplex;
    component.complexForm.set({
      nombre: 'Complejo demo',
      ubicacion: 'Dirección sugerida',
      descripcion: 'Descripción',
      latitud: -41.1335,
      longitud: -71.3103
    });

    component.setComplexUbicacion('Dirección corregida');
    component.createComplexFromPanel();

    expect(createComplex).toHaveBeenCalledOnceWith('Complejo demo', 'Dirección corregida', 'Descripción', -41.1335, -71.3103);
  });

  it('removes the map point without changing the tutorial address', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    const createComplex = jasmine.createSpy().and.returnValue({ id: 1 });
    tutorialService.createComplex = createComplex;
    component.complexForm.set({
      nombre: 'Complejo demo',
      ubicacion: 'Dirección corregida',
      descripcion: 'Descripción',
      latitud: -41.1335,
      longitud: -71.3103
    });

    component.removeSelectedMapLocation();
    expect(component.locationStatus()).toContain('Solo se guardará la dirección escrita');

    component.createComplexFromPanel();

    expect(createComplex).toHaveBeenCalledOnceWith('Complejo demo', 'Dirección corregida', 'Descripción', null, null);
  });

  it('passes the kitchen selection into the simulated department', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    const createDepartment = jasmine.createSpy().and.returnValue({
      id: 1,
      nombre: 'Departamento demo',
      complejoNombre: 'Complejo demo',
      precioPorNoche: 10000,
      numeroHabitaciones: 1,
      tamanoM2: 50,
      tieneCocina: true
    });
    tutorialService.createDepartment = createDepartment;
    component.departmentForm.set({
      ...component.departmentForm(),
      nombre: 'Departamento demo',
      complexId: 1,
      tieneCocina: true
    });

    component.createDepartment();

    expect(createDepartment).toHaveBeenCalledWith(jasmine.objectContaining({ tieneCocina: true }));
  });

  it('does not register a deposit when its dialog is canceled and records it only after acceptance', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    const registerDeposit = jasmine.createSpy().and.returnValue(true);
    tutorialService.registerReservationDeposit = registerDeposit;
    const reservation = { id: 12, estado: 'PENDING', montoSenia: 0 } as any;

    component.openDepositModal(reservation);
    component.depositAmount.set(30000);
    component.closeDepositModal();
    expect(registerDeposit).not.toHaveBeenCalled();

    component.openDepositModal(reservation);
    component.depositAmount.set(30000);
    component.confirmReservationDeposit();
    expect(registerDeposit).toHaveBeenCalledOnceWith(12, 30000);
    expect(component.showDepositModal()).toBeFalse();
  });

  it('keeps tenant forms unchanged when count adjustment is canceled', () => {
    component.tenantForms.set([{
      documentNumber: '40123456',
      firstName: 'Lucía',
      lastName: 'Fernández',
      email: '',
      phoneNumber: '',
      dateOfBirth: ''
    }]);

    component.requestTenantCountChange(1);
    expect(component.showTenantCountModal()).toBeTrue();
    component.cancelTenantCountChange();

    expect(component.tenantForms()).toHaveSize(1);
    expect(component.tenantForms()[0].firstName).toBe('Lucía');
  });

  it('persists an accepted checkout payment before the optional classification decision', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    const registerStayPayment = jasmine.createSpy().and.returnValue(true);
    tutorialService.registerStayPayment = registerStayPayment;
    stays.push({
      id: 3,
      status: 'ACTIVE',
      precioTotal: 100000,
      montoPagado: 20000,
      reservationId: 7
    });
    component.selectedStayId.set(3);
    component.checkoutPaymentAmount.set(30000);
    component.checkoutDebtComment.set('Se acordó pagar el resto más tarde.');

    component.confirmCheckoutPaymentReminder();

    expect(registerStayPayment).toHaveBeenCalledOnceWith(3, 30000);
    expect(component.showCheckoutClassificationReminder()).toBeTrue();
    component.cancelCheckOutWithoutClassification();
    expect(component.showCheckoutClassificationReminder()).toBeFalse();
  });

  it('shows future reservations as programmed and as an active stay after check-in', () => {
    reservations.push({
      id: 8,
      estado: 'CONFIRMED',
      fechaCheckIn: '2025-01-11',
      fechaCheckOut: '2025-01-13',
      departmentId: 4,
      departamentoNombre: 'Cabaña 1',
      cantidadNoches: 2,
      precioTotal: 30000,
      montoSenia: 10000,
      firstName: 'Carla',
      lastName: 'Méndez'
    });
    reservationsSignal.set([...reservations]);

    expect(component.stayRows()[0].status).toBe('PROGRAMMED');
    component.stayFilters.set(new Set(['PROGRAMMED']));
    expect(component.filteredStays()).toHaveSize(1);

    stays.push({
      id: 9,
      status: 'ACTIVE',
      reservationId: 8,
      fechaHoraCheckInReal: '2025-01-11T13:00',
      fechaHoraCheckOutReal: null,
      fechaCheckOutPlaneada: '2025-01-13',
      departamentoNombre: 'Cabaña 1',
      cantidadNoches: 2,
      precioTotal: 30000,
      montoPagado: 10000,
      tenants: [],
      classificationScore: null
    });
    staysSignal.set([...stays]);
    simulatedDate = '2025-01-11';
    simulatedDateSignal.set(simulatedDate);

    expect(component.stayRows()[0].status).toBe('IN_PROGRESS');
    expect(component.stayRows()).toHaveSize(1);
  });

  it('explains pending and confirmed reservation states using the configured deposit minimum', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    Object.assign(tutorialService.departments()[0], {
      baseCalculoSenia: 'RESERVATION_TOTAL',
      porcentajeSeniaRequerida: 50
    });
    tutorialService.createReservation = jasmine.createSpy().and.callFake((request: any) => ({
      ...request,
      id: 1,
      estado: request.montoSenia >= request.precioTotal * 0.5 ? 'CONFIRMED' : 'PENDING'
    }));
    component.reservationForm.set({
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      phoneNumber: '1123456789',
      cantidadPersonas: 2,
      cantidadVehiculos: 0,
      fechaCheckIn: '2025-01-11',
      fechaCheckOut: '2025-01-12',
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: 1,
      departmentId: 4,
      tipoSenia: 'PERCENTAGE',
      precioTotal: 10000,
      montoSenia: 4000
    });

    component.createReservation();

    expect(component.tutorialModalContent()).toContain('Seña mínima para confirmar: $5.000');
    expect(component.tutorialModalContent()).toContain('Estado actual: Pendiente');
    expect(component.tutorialModalContent()).toContain('por debajo del mínimo');

    component.reservationForm.update(form => ({ ...form, montoSenia: 5000 }));
    component.createReservation();

    expect(component.tutorialModalContent()).toContain('Estado actual: Confirmada');
    expect(component.tutorialModalContent()).toContain('alcanza o supera el mínimo');
  });

  it('lets the user navigate and exit the optional advanced tutorial', () => {
    component.startAdvancedTutorial();

    expect(component.showAdvancedTutorial()).toBeTrue();
    expect(component.advancedTutorialStep()).toBe(0);

    component.nextAdvancedTutorialStep();
    expect(component.advancedTutorialStep()).toBe(1);

    component.previousAdvancedTutorialStep();
    expect(component.advancedTutorialStep()).toBe(0);

    for (let step = 0; step < component.advancedTutorialSlides.length; step++) {
      component.nextAdvancedTutorialStep();
    }
    expect(component.showAdvancedTutorial()).toBeFalse();
  });

  it('demonstrates the advanced availability, deposit, and arrival rules interactively', () => {
    component.startAdvancedTutorial();

    expect(component.getAdvancedAvailabilityGapMinutes()).toBe(240);
    expect(component.getAdvancedAvailabilityTone()).toBe('green');
    component.advancedNewCheckInTime.set('');
    expect(component.getAdvancedAvailabilityGapMinutes()).toBeNull();
    expect(component.getAdvancedAvailabilityTone()).toBe('unknown');
    component.advancedNewCheckInTime.set('12:00');
    expect(component.getAdvancedAvailabilityTone()).toBe('yellow');
    component.advancedNewCheckInTime.set('11:59');
    expect(component.getAdvancedAvailabilityTone()).toBe('red');
    component.advancedNewCheckInTime.set('09:00');
    expect(component.getAdvancedAvailabilityLabel()).toContain('se pisan');

    expect(component.getAdvancedDepositStatus()).toBe('PENDING');
    expect(component.getAdvancedDepositRemaining()).toBe(32000);
    component.advancedDepositAmount.set(64000);
    expect(component.getAdvancedDepositStatus()).toBe('CONFIRMED');
    expect(component.getAdvancedDepositRemaining()).toBe(0);

    component.advancedArrivalScenario.set('early');
    expect(component.getAdvancedArrivalTotal()).toBe(320000);
    component.advancedArrivalScenario.set('late');
    expect(component.getAdvancedArrivalTotal()).toBe(240000);
  });

  it('resets advanced demonstration controls when the walkthrough is reopened', () => {
    component.advancedDepositAmount.set(64000);
    component.advancedNewCheckInTime.set('09:00');
    component.advancedGuestsRevealed.set(true);
    component.advancedStayCompleted.set(true);

    component.startAdvancedTutorial();

    expect(component.advancedDepositAmount()).toBe(32000);
    expect(component.advancedNewCheckInTime()).toBe('14:00');
    expect(component.advancedGuestsRevealed()).toBeFalse();
    expect(component.advancedStayCompleted()).toBeFalse();
  });

  it('opens the tutorial availability review when another reservation shares a department date', () => {
    const tutorialService = TestBed.inject(TutorialService) as any;
    const existingReservation = {
      id: 7,
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      phoneNumber: '1123456789',
      cantidadPersonas: 2,
      cantidadVehiculos: 0,
      fechaCheckIn: '2025-01-10',
      fechaCheckOut: '2025-01-12',
      departmentId: 4,
      estado: 'PENDING',
      precioTotal: 30000,
      montoSenia: 0,
      scheduleHistory: [],
      paymentHistory: [],
      statusHistory: []
    };
    tutorialService.findReservationDateConflicts = jasmine.createSpy().and.returnValue([existingReservation]);
    component.reservationForm.set({
      firstName: 'Ana',
      lastName: 'Prueba',
      documentNumber: '40123456',
      phoneNumber: '1198765432',
      cantidadPersonas: 1,
      cantidadVehiculos: 0,
      fechaCheckIn: '2025-01-12',
      fechaCheckOut: '2025-01-13',
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: 1,
      departmentId: 4,
      tipoSenia: 'PERCENTAGE',
      precioTotal: 15000,
      montoSenia: 0
    });

    component.createReservationFromPanel();

    expect(component.showAvailabilityModal()).toBeTrue();
    expect(component.availabilityCandidates()[0].reservation.firstName).toBe('Carla');
    expect(component.reservationForm().incluirHorarios).toBeTrue();
  });
});