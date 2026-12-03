import { TestBed } from '@angular/core/testing';
import { DateControllerService } from './date-controller.service';
import { TutorialService } from './tutorial.service';

describe('TutorialService time travel', () => {
  let dateController: DateControllerService;
  let tutorialService: TutorialService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    dateController = TestBed.inject(DateControllerService);
    tutorialService = TestBed.inject(TutorialService);
    dateController.setDateTimeFromString('2026-03-01T10:00');
  });

  it('reconstructs the visible reservation and stay states when moving the tutorial clock', () => {
    const complex = tutorialService.createComplex('Los Arrayanes', 'Bariloche', '');
    const department = tutorialService.createDepartment({
      nombre: 'Cabaña 1',
      numeroHabitaciones: 2,
      precioPorNoche: 80000,
      porcentajeSeniaRequerida: 80,
      baseCalculoSenia: 'NIGHT_PRICE',
      tamanoM2: 65,
      incluyeCochera: false,
      incluyeDesayuno: true,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: complex.id
    });
    const reservation = tutorialService.createReservation({
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      cantidadPersonas: 2,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-04',
      cantidadVehiculos: 0,
      phoneNumber: '1123456789',
      departmentId: department.id,
      precioTotal: 160000,
      montoSenia: 0
    });

    expect(tutorialService.reservations()[0].estado).toBe('PENDING');
    expect(tutorialService.departments()[0].disponible).toBeTrue();

    dateController.setDateTimeFromString('2026-03-02T13:00');
    expect(tutorialService.departments()[0].disponible).toBeFalse();

    const tenant = tutorialService.createOrUpdateTenant({
      documentNumber: '40123456',
      firstName: 'Lucía',
      lastName: 'Fernández',
      email: 'lucia@example.test',
      phoneNumber: '1198765432',
      dateOfBirth: '1990-01-01'
    });
    const stay = tutorialService.checkIn({
      reservationId: reservation.id,
      departmentId: department.id,
      fechaHoraCheckInReal: dateController.simulatedDateTimeStr(),
      fechaCheckOutPlaneada: reservation.fechaCheckOut,
      comentariosCheckIn: '',
      tenants: [tenant]
    });

    expect(tutorialService.reservations()[0].estado).toBe('CHECKED_IN');
    expect(tutorialService.stays()[0].status).toBe('ACTIVE');
    expect(tutorialService.stays()[0].montoPagado).toBe(0);
    expect(tutorialService.registerStayPayment(stay.id, 50000)).toBeTrue();
    expect(tutorialService.reservations()[0].estado).toBe('CHECKED_IN');
    expect(tutorialService.stays()[0].montoPagado).toBe(50000);
    expect(tutorialService.registerStayPayment(stay.id, 110000)).toBeTrue();
    expect(tutorialService.reservations()[0].estado).toBe('COMPLETED');
    expect(tutorialService.registerStayPayment(stay.id, 1)).toBeFalse();

    dateController.setDateTimeFromString('2026-03-01T10:00');
    expect(tutorialService.reservations()[0].estado).toBe('PENDING');
    expect(tutorialService.stays()).toHaveSize(0);
    expect(tutorialService.departments()[0].disponible).toBeTrue();

    dateController.setDateTimeFromString('2026-03-05T10:00');
    tutorialService.checkOut(stay.id, {
      fechaHoraCheckOutReal: dateController.simulatedDateTimeStr(),
      comentariosCheckOut: '',
      estadoDepartamento: 'CLEANING_REQUIRED'
    });

    expect(tutorialService.reservations()[0].estado).toBe('COMPLETED');
    expect(tutorialService.stays()[0].status).toBe('COMPLETED');
    expect(tutorialService.departments()[0].disponible).toBeTrue();

    dateController.setDateTimeFromString('2026-03-05T11:00');
    expect(tutorialService.setDepartmentPaused(department.id, true)).toBeTrue();
    expect(tutorialService.departments()[0].pausado).toBeTrue();
    expect(tutorialService.setDepartmentPaused(department.id, false)).toBeTrue();
    expect(tutorialService.departments()[0].pausado).toBeFalse();

    dateController.setDateTimeFromString('2026-03-05T10:00');
    expect(tutorialService.departments()[0].pausado).toBeFalse();

    dateController.setDateTimeFromString('2026-03-03T10:00');
    expect(tutorialService.reservations()[0].estado).toBe('COMPLETED');
    expect(tutorialService.stays()[0].status).toBe('ACTIVE');
    expect(tutorialService.departments()[0].disponible).toBeFalse();
  });

  it('hides records created after the selected tutorial time', () => {
    const complex = tutorialService.createComplex('Complejo futuro', 'Bariloche', '');
    dateController.setDateTimeFromString('2026-02-28T10:00');

    expect(tutorialService.complexes()).toHaveSize(0);

    dateController.setDateTimeFromString('2026-03-01T10:00');
    expect(tutorialService.complexes().map(item => item.id)).toContain(complex.id);
  });

  it('loads a reusable dashboard agenda whose statuses and availability follow the tutorial clock', () => {
    const baseTime = tutorialService.loadDashboardTimeTravelDemo();

    expect(baseTime).toBe('2026-03-01T10:00');
    expect(tutorialService.complexes()).toHaveSize(1);
    expect(tutorialService.departments()).toHaveSize(3);
    expect(tutorialService.reservations()).toHaveSize(4);
    expect(tutorialService.reservationSummary()).toEqual({
      total: 4, pending: 1, confirmed: 3, checkedIn: 0, completed: 0, cancelled: 0
    });
    expect(tutorialService.staySummary()).toEqual({ total: 0, active: 0, completed: 0 });

    dateController.setDateTimeFromString('2026-03-02T14:00');
    expect(tutorialService.reservationSummary().checkedIn).toBe(1);
    expect(tutorialService.staySummary()).toEqual({ total: 1, active: 1, completed: 0 });
    expect(tutorialService.departments().find(department => department.nombre === 'Cabaña Norte')?.disponible).toBeFalse();

    dateController.setDateTimeFromString('2026-03-03T16:00');
    expect(tutorialService.reservationSummary().checkedIn).toBe(2);
    expect(tutorialService.staySummary()).toEqual({ total: 2, active: 2, completed: 0 });

    dateController.setDateTimeFromString('2026-03-04T11:00');
    expect(tutorialService.reservationSummary().completed).toBe(1);
    expect(tutorialService.reservationSummary().checkedIn).toBe(1);
    expect(tutorialService.staySummary()).toEqual({ total: 2, active: 1, completed: 1 });
    expect(tutorialService.departments().find(department => department.nombre === 'Cabaña Norte')?.disponible).toBeTrue();

    dateController.setDateTimeFromString('2026-03-07T11:00');
    expect(tutorialService.reservationSummary().completed).toBe(3);
    expect(tutorialService.staySummary()).toEqual({ total: 3, active: 0, completed: 3 });
    expect(tutorialService.departments().every(department => department.disponible)).toBeTrue();

    dateController.setDateTimeFromString('2026-03-08T14:00');
    expect(tutorialService.reservationSummary().pending).toBe(1);
    expect(tutorialService.stays()).toHaveSize(3);
    expect(tutorialService.departments().find(department => department.nombre === 'Cabaña Norte')?.disponible).toBeFalse();

    dateController.setDateTimeFromString('2026-03-01T10:00');
    expect(tutorialService.reservationSummary().confirmed).toBe(3);
    expect(tutorialService.stays()).toHaveSize(0);
    expect(tutorialService.departments().every(department => department.disponible)).toBeTrue();
  });

  it('does not duplicate the dashboard time-travel examples when loaded more than once', () => {
    tutorialService.loadDashboardTimeTravelDemo();
    tutorialService.loadDashboardTimeTravelDemo();

    expect(tutorialService.complexes()).toHaveSize(1);
    expect(tutorialService.departments()).toHaveSize(3);
    expect(tutorialService.reservations()).toHaveSize(4);
  });

  it('keeps schedule changes in the tutorial timeline when moving backwards and forwards', () => {
    const reservation = tutorialService.createReservation({
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      cantidadPersonas: 2,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-04',
      cantidadVehiculos: 0,
      phoneNumber: '1123456789',
      departmentId: 1,
      precioTotal: 160000,
      montoSenia: 0
    });

    expect(tutorialService.findReservationDateConflicts(1, '2026-03-04', '2026-03-05')).toHaveSize(1);
    dateController.setDateTimeFromString('2026-03-01T11:00');
    expect(tutorialService.updateReservationSchedule(reservation.id, '13:00', '10:00')).toBeTrue();
    expect(tutorialService.reservations()[0].horaCheckInPlaneada).toBe('13:00');
    expect(tutorialService.reservations()[0].scheduleHistory).toHaveSize(2);

    dateController.setDateTimeFromString('2026-03-01T10:30');
    expect(tutorialService.reservations()[0].horaCheckInPlaneada).toBeNull();

    dateController.setDateTimeFromString('2026-03-01T11:00');
    expect(tutorialService.reservations()[0].horaCheckInPlaneada).toBe('13:00');
    expect(tutorialService.findReservationDateConflicts(1, '2026-03-04', '2026-03-05')[0].horaCheckOutPlaneada).toBe('10:00');
  });

  it('validates same-day reservations and charges one full night when valid times are provided', () => {
    expect(() => tutorialService.createReservation({
      firstName: 'Ana',
      lastName: 'Prueba',
      documentNumber: '40123456',
      cantidadPersonas: 1,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-02',
      cantidadVehiculos: 0,
      phoneNumber: '1198765432',
      departmentId: 1,
      precioTotal: 80000,
      montoSenia: 0
    })).toThrowError(/requiere horarios/);

    const reservation = tutorialService.createReservation({
      firstName: 'Ana',
      lastName: 'Prueba',
      documentNumber: '40123456',
      cantidadPersonas: 1,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-02',
      horaCheckInPlaneada: '08:00',
      horaCheckOutPlaneada: '10:00',
      cantidadVehiculos: 0,
      phoneNumber: '1198765432',
      departmentId: 1,
      precioTotal: 80000,
      montoSenia: 0
    });

    expect(reservation.cantidadNoches).toBe(1);
    expect(reservation.horaCheckInPlaneada).toBe('08:00');
  });

  it('reconstructs department edits and pause state when moving the tutorial clock', () => {
    const complex = tutorialService.createComplex('Los Arrayanes', 'Bariloche', '');
    const department = tutorialService.createDepartment({
      nombre: 'Cabaña 1',
      numeroHabitaciones: 2,
      precioPorNoche: 80000,
      porcentajeSeniaRequerida: 80,
      baseCalculoSenia: 'NIGHT_PRICE',
      tamanoM2: 65,
      incluyeCochera: false,
      incluyeDesayuno: true,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: complex.id
    });

    dateController.setDateTimeFromString('2026-03-01T11:00');
    expect(tutorialService.updateDepartment(department.id, {
      nombre: 'Suite Familiar',
      numeroHabitaciones: 3,
      precioPorNoche: 100000,
      porcentajeSeniaRequerida: 80,
      montoSeniaRequerida: 80000,
      baseCalculoSenia: 'NIGHT_PRICE',
      tamanoM2: 80,
      incluyeCochera: true,
      incluyeDesayuno: true,
      tieneCocina: true,
      tieneWifi: true,
      tienePileta: true,
      complexId: complex.id
    })).toBeTrue();
    expect(tutorialService.setDepartmentPaused(department.id, true)).toBeTrue();
    expect(tutorialService.departments()[0].nombre).toBe('Suite Familiar');
    expect(tutorialService.departments()[0].pausado).toBeTrue();

    dateController.setDateTimeFromString('2026-03-01T10:30');
    expect(tutorialService.departments()[0].nombre).toBe('Cabaña 1');
    expect(tutorialService.departments()[0].precioPorNoche).toBe(80000);
    expect(tutorialService.departments()[0].pausado).toBeFalse();
  });

  it('accumulates reservation deposits and restores the paid amount and status in the past', () => {
    const complex = tutorialService.createComplex('Los Arrayanes', 'Bariloche', '');
    const department = tutorialService.createDepartment({
      nombre: 'Cabaña 1',
      numeroHabitaciones: 2,
      precioPorNoche: 80000,
      porcentajeSeniaRequerida: 80,
      baseCalculoSenia: 'NIGHT_PRICE',
      tamanoM2: 65,
      incluyeCochera: false,
      incluyeDesayuno: true,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: complex.id
    });
    const reservation = tutorialService.createReservation({
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      cantidadPersonas: 2,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-04',
      cantidadVehiculos: 0,
      phoneNumber: '1123456789',
      departmentId: department.id,
      precioTotal: 160000,
      montoSenia: 0
    });

    dateController.setDateTimeFromString('2026-03-01T11:00');
    expect(tutorialService.registerReservationDeposit(reservation.id, 40000)).toBeTrue();
    expect(tutorialService.reservations()[0].montoSenia).toBe(40000);
    expect(tutorialService.reservations()[0].estado).toBe('PENDING');
    expect(tutorialService.registerReservationDeposit(reservation.id, 24000)).toBeTrue();
    expect(tutorialService.reservations()[0].montoSenia).toBe(64000);
    expect(tutorialService.reservations()[0].estado).toBe('CONFIRMED');

    dateController.setDateTimeFromString('2026-03-01T10:30');
    expect(tutorialService.reservations()[0].montoSenia).toBe(0);
    expect(tutorialService.reservations()[0].estado).toBe('PENDING');
  });

  it('uses the selected deposit type to calculate the reservation confirmation threshold', () => {
    const complex = tutorialService.createComplex('Los Arrayanes', 'Bariloche', '');
    const department = tutorialService.createDepartment({
      nombre: 'Cabaña flexible',
      numeroHabitaciones: 2,
      precioPorNoche: 80000,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 64000,
      baseCalculoSenia: 'RESERVATION_TOTAL',
      tamanoM2: 65,
      incluyeCochera: false,
      incluyeDesayuno: true,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: complex.id
    });
    const booking = {
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      cantidadPersonas: 2,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-05',
      cantidadVehiculos: 0,
      phoneNumber: '1123456789',
      departmentId: department.id,
      precioTotal: 240000,
      montoSenia: 55000
    };

    const percentageReservation = tutorialService.createReservation({ ...booking, tipoSenia: 'PERCENTAGE' });
    const fixedAmountReservation = tutorialService.createReservation({ ...booking, tipoSenia: 'FIXED_AMOUNT' });

    expect(percentageReservation.estado).toBe('CONFIRMED');
    expect(percentageReservation.tipoSenia).toBe('PERCENTAGE');
    expect(fixedAmountReservation.estado).toBe('PENDING');
    expect(fixedAmountReservation.tipoSenia).toBe('FIXED_AMOUNT');
  });

  it('does not delete a department associated with a reservation and hides a deleted empty one after its effective date', () => {
    const complex = tutorialService.createComplex('Los Arrayanes', 'Bariloche', '');
    const reservedDepartment = tutorialService.createDepartment({
      nombre: 'Cabaña reservada',
      numeroHabitaciones: 1,
      precioPorNoche: 50000,
      porcentajeSeniaRequerida: 20,
      baseCalculoSenia: 'RESERVATION_TOTAL',
      tamanoM2: 40,
      incluyeCochera: false,
      incluyeDesayuno: false,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: complex.id
    });
    const emptyDepartment = tutorialService.createDepartment({
      nombre: 'Cabaña vacía',
      numeroHabitaciones: 1,
      precioPorNoche: 50000,
      porcentajeSeniaRequerida: 20,
      baseCalculoSenia: 'RESERVATION_TOTAL',
      tamanoM2: 40,
      incluyeCochera: false,
      incluyeDesayuno: false,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: complex.id
    });
    tutorialService.createReservation({
      firstName: 'Carla',
      lastName: 'Méndez',
      documentNumber: '30123456',
      cantidadPersonas: 1,
      fechaCheckIn: '2026-03-02',
      fechaCheckOut: '2026-03-03',
      cantidadVehiculos: 0,
      phoneNumber: '1123456789',
      departmentId: reservedDepartment.id,
      precioTotal: 50000,
      montoSenia: 0
    });

    expect(tutorialService.deleteDepartment(reservedDepartment.id)).toBeFalse();
    expect(tutorialService.setDepartmentPaused(reservedDepartment.id, true)).toBeTrue();
    expect(tutorialService.reservations()[0].estado).toBe('PENDING');
    dateController.setDateTimeFromString('2026-03-01T11:00');
    expect(tutorialService.deleteDepartment(emptyDepartment.id)).toBeTrue();
    expect(tutorialService.departments().map(item => item.id)).not.toContain(emptyDepartment.id);

    dateController.setDateTimeFromString('2026-03-01T10:30');
    expect(tutorialService.departments().map(item => item.id)).toContain(emptyDepartment.id);
  });
});