import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TutorialService } from '../../services/tutorial/tutorial.service';
import { DateControllerService } from '../../services/tutorial/date-controller.service';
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
    const department = { id: 4, precioPorNoche: 15000 };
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
            getDateStrOffset: (days: number) => `2025-01-${String(10 + days).padStart(2, '0')}`
          }
        }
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

  it('does not replace a manually edited total on a later recalculation', () => {
    component.setResDeptId(4);
    component.setResCheckIn('2025-01-10');
    component.setResCheckOut('2025-01-13');
    component.setResPrecio(12345);
    component.setResCheckOut('2025-01-14');

    expect(component.reservationForm().precioTotal).toBe(12345);
    expect(component.reservationForm().montoSenia).toBe(0);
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
});