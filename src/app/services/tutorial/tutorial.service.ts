import { Injectable, signal, computed, inject } from '@angular/core';
import { DateControllerService } from './date-controller.service';
import {
  TutorialComplex,
  TutorialDepartment,
  TutorialReservation,
  TutorialTenant,
  TutorialStay,
  TutorialClassification,
  TutorialDepartmentSnapshot,
  TutorialReservationScheduleEvent
} from './tutorial.models';
import { calculateNightCount } from '../../shared/pricing.utils';

// Datos aleatorios para el asistente
const nombres = ['María', 'Juan', 'Carlos', 'Ana', 'Luis', 'Laura', 'Pedro', 'Sofía', 'Diego', 'Valentina'];
const apellidos = ['García', 'Rodríguez', 'López', 'Martínez', 'Fernández', 'González', 'Pérez', 'Sánchez', 'Romero', 'Torres'];
const calles = ['Av. San Martín', 'Calle Belgrano', 'Av. Rivadavia', 'Calle Mitre', 'Av. Libertador', 'Calle 9 de Julio'];
const ciudades = ['Bariloche', 'Mar del Plata', 'Buenos Aires', 'Córdoba', 'Rosario', 'Mendoza'];
const nombresComplejo = ['Los Arrayanes', 'El Mirador', 'Villa Serena', 'Las Garzas', 'Sol y Luna', 'El Bosque'];
const nombresDepto = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2'];

function randomFrom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomDNI(): string {
  return String(Math.floor(10000000 + Math.random() * 80000000));
}

function randomPhone(): string {
  return `+54 9 11 ${Math.floor(10000000 + Math.random() * 90000000)}`;
}

function randomEmail(first: string, last: string): string {
  return `${first.toLowerCase()}.${last.toLowerCase()}@email.com`;
}

@Injectable({
  providedIn: 'root'
})
export class TutorialService {
  private dateController = inject(DateControllerService);

  // Auto-increment IDs
  private _complexId = 0;
  private _deptId = 0;
  private _resId = 0;
  private _tenantId = 0;
  private _stayId = 0;
  private _classId = 0;
  private dashboardTimeTravelDemoBaseTime: string | null = null;

  // Data stores (signals)
  private _complexes = signal<TutorialComplex[]>([]);
  private _departments = signal<TutorialDepartment[]>([]);
  private _reservations = signal<TutorialReservation[]>([]);
  private _tenants = signal<TutorialTenant[]>([]);
  private _stays = signal<TutorialStay[]>([]);
  private _classifications = signal<TutorialClassification[]>([]);

  // Readonly signals
  complexes = computed(() => this._complexes().filter(complex => complex.createdAt <= this.currentTime()));
  departments = computed(() => this._departments()
    .filter(department => department.createdAt <= this.currentTime()
      && (!department.deletedAt || department.deletedAt > this.currentTime()))
    .map(department => ({
      ...department,
      ...this.getDepartmentSnapshotAt(department, this.currentTime()),
      disponible: !this.getDepartmentSnapshotAt(department, this.currentTime()).pausado
        && !this.isDepartmentOccupied(department.id)
    })));
  reservations = computed(() => this._reservations()
    .filter(reservation => reservation.createdAt <= this.currentTime())
    .map(reservation => ({
      ...reservation,
      estado: this.getReservationStatusAt(reservation, this.currentTime()),
      montoSenia: this.getReservationPaidAt(reservation, this.currentTime()),
      ...this.getReservationScheduleAt(reservation, this.currentTime())
    })));
  tenants = computed(() => {
    const visibleTenants = this._tenants().filter(tenant => tenant.createdAt <= this.currentTime());
    const classifications = this.classifications();
    return visibleTenants.map(tenant => {
      const tenantClassifications = classifications.filter(classification => classification.tenantId === tenant.id);
      const averageScore = tenantClassifications.length
        ? tenantClassifications.reduce((sum, classification) => sum + classification.score, 0) / tenantClassifications.length
        : null;
      return { ...tenant, averageScore };
    });
  });
  stays = computed(() => this._stays()
    .filter(stay => stay.createdAt <= this.currentTime())
    .map(stay => ({
      ...stay,
      status: this.getStayStatusAt(stay, this.currentTime()),
      montoPagado: this.getStayPaidAt(stay, this.currentTime())
    })));
  classifications = computed(() => this._classifications()
    .filter(classification => classification.date <= this.currentTime()));

  // Computed summaries
  reservationSummary = computed(() => {
    const res = this.reservations();
    return {
      total: res.length,
      pending: res.filter(r => r.estado === 'PENDING').length,
      confirmed: res.filter(r => r.estado === 'CONFIRMED').length,
      checkedIn: res.filter(r => r.estado === 'CHECKED_IN').length,
      completed: res.filter(r => r.estado === 'COMPLETED').length,
      cancelled: res.filter(r => r.estado === 'CANCELLED').length
    };
  });

  staySummary = computed(() => {
    const stays = this.stays();
    return {
      total: stays.length,
      active: stays.filter(s => s.status === 'ACTIVE').length,
      completed: stays.filter(s => s.status === 'COMPLETED').length
    };
  });

  complexSummaries = computed(() => {
    const complexes = this.complexes();
    const departments = this.departments();

    return complexes.map(c => {
      const cDepts = departments.filter(d => d.complexId === c.id);
      const occupied = cDepts.filter(d => !d.disponible).length;
      return {
        complex: c,
        totalDepartments: cDepts.length,
        occupiedDepartments: occupied,
        freeDepartments: cDepts.length - occupied
      };
    });
  });

  // ==========================================
  // COMPLEXES
  // ==========================================

  createComplex(
    nombre: string,
    ubicacion: string,
    descripcion: string = '',
    latitud: number | null = null,
    longitud: number | null = null
  ): TutorialComplex {
    const complex: TutorialComplex = {
      id: ++this._complexId,
      nombre,
      ubicacion,
      descripcion,
      latitud,
      longitud,
      createdAt: this.currentTime()
    };
    this._complexes.set([...this._complexes(), complex]);
    return complex;
  }

  autoFillComplex(): { nombre: string; ubicacion: string; descripcion: string } {
    return {
      nombre: randomFrom(nombresComplejo),
      ubicacion: `${randomFrom(calles)}, ${randomFrom(ciudades)}`,
      descripcion: 'Complejo turístico con amenities de primera clase'
    };
  }

  // ==========================================
  // DEPARTMENTS
  // ==========================================

  createDepartment(req: {
    nombre: string;
    numeroHabitaciones: number;
    precioPorNoche: number;
    porcentajeSeniaRequerida: number;
    montoSeniaRequerida?: number;
    baseCalculoSenia: 'RESERVATION_TOTAL' | 'NIGHT_PRICE';
    tamanoM2: number;
    incluyeCochera: boolean;
    incluyeDesayuno: boolean;
    tieneCocina: boolean;
    tieneWifi: boolean;
    tienePileta: boolean;
    complexId: number;
  }): TutorialDepartment {
    const complex = this._complexes().find(c => c.id === req.complexId);
    const effectiveAt = this.currentTime();
    const snapshot: TutorialDepartmentSnapshot = {
      ...req,
      montoSeniaRequerida: req.montoSeniaRequerida
        ?? (req.baseCalculoSenia === 'NIGHT_PRICE'
          ? req.precioPorNoche * req.porcentajeSeniaRequerida / 100
          : 0),
      pausado: false,
      complejoNombre: complex?.nombre || '',
      effectiveAt
    };
    const dept: TutorialDepartment = {
      ...snapshot,
      id: ++this._deptId,
      disponible: true,
      createdAt: effectiveAt,
      deletedAt: null,
      history: [snapshot]
    };
    this._departments.set([...this._departments(), dept]);
    return dept;
  }

  updateDepartment(id: number, req: Omit<TutorialDepartmentSnapshot, 'effectiveAt' | 'complejoNombre' | 'pausado'>): boolean {
    const department = this._departments().find(item => item.id === id);
    const current = this.departments().find(item => item.id === id);
    if (!department || !current) return false;
    const complex = this._complexes().find(item => item.id === req.complexId);
    const snapshot: TutorialDepartmentSnapshot = {
      ...req,
      pausado: current.pausado,
      complejoNombre: complex?.nombre || '',
      effectiveAt: this.currentTime()
    };
    this.replaceDepartmentSnapshot(id, snapshot);
    return true;
  }

  setDepartmentPaused(id: number, paused: boolean): boolean {
    const department = this.departments().find(item => item.id === id);
    if (!department || (paused && this.hasActiveStay(id))) return false;
    this.replaceDepartmentSnapshot(id, this.createDepartmentSnapshot(department, this.currentTime(), { pausado: paused }));
    return true;
  }

  deleteDepartment(id: number): boolean {
    const department = this._departments().find(item => item.id === id);
    if (!department || this._reservations().some(reservation => reservation.departmentId === id)
      || this._stays().some(stay => stay.departmentId === id)) return false;
    this._departments.set(this._departments().map(item => item.id === id
      ? { ...item, deletedAt: this.currentTime() }
      : item));
    return true;
  }

  autoFillDepartment(complexId: number): {
    nombre: string;
    numeroHabitaciones: number;
    precioPorNoche: number;
    porcentajeSeniaRequerida: number;
    montoSeniaRequerida: number;
    baseCalculoSenia: 'RESERVATION_TOTAL' | 'NIGHT_PRICE';
    tamanoM2: number;
    incluyeCochera: boolean;
    incluyeDesayuno: boolean;
    tieneCocina: boolean;
    tieneWifi: boolean;
    tienePileta: boolean;
  } {
    const precioPorNoche = Math.floor(5000 + Math.random() * 15000);
    return {
      nombre: randomFrom(nombresDepto),
      numeroHabitaciones: Math.floor(1 + Math.random() * 3),
      precioPorNoche,
      porcentajeSeniaRequerida: 30,
      montoSeniaRequerida: Math.round(precioPorNoche * 0.3),
      baseCalculoSenia: 'RESERVATION_TOTAL',
      tamanoM2: Math.floor(30 + Math.random() * 70),
      incluyeCochera: Math.random() > 0.3,
      incluyeDesayuno: Math.random() > 0.4,
      tieneCocina: Math.random() > 0.5,
      tieneWifi: true,
      tienePileta: Math.random() > 0.5
    };
  }

  // ==========================================
  // RESERVATIONS
  // ==========================================

  createReservation(req: {
    firstName: string;
    lastName: string;
    documentNumber: string;
    cantidadPersonas: number;
    fechaCheckIn: string;
    fechaCheckOut: string;
    horaCheckInPlaneada?: string | null;
    horaCheckOutPlaneada?: string | null;
    cantidadVehiculos: number;
    phoneNumber: string;
    departmentId: number;
    precioTotal: number;
    montoSenia: number;
    tipoSenia?: 'PERCENTAGE' | 'FIXED_AMOUNT';
  }): TutorialReservation {
    if (req.fechaCheckOut < req.fechaCheckIn) throw new Error('El check-out debe ser posterior al check-in.');
    if (!!req.horaCheckInPlaneada !== !!req.horaCheckOutPlaneada) {
      throw new Error('Ingresá las horas planeadas de llegada y salida.');
    }
    if (req.fechaCheckIn === req.fechaCheckOut
      && (!req.horaCheckInPlaneada || !req.horaCheckOutPlaneada || req.horaCheckOutPlaneada <= req.horaCheckInPlaneada)) {
      throw new Error('Una reserva del mismo día requiere horarios y el check-out debe ser posterior al check-in.');
    }
    const dept = this.departments().find(d => d.id === req.departmentId);
    const sameDayStay = req.fechaCheckIn === req.fechaCheckOut
      && !!req.horaCheckInPlaneada
      && !!req.horaCheckOutPlaneada
      && req.horaCheckOutPlaneada > req.horaCheckInPlaneada;
    const nights = sameDayStay ? 1 : calculateNightCount(req.fechaCheckIn, req.fechaCheckOut) || 0;
    const createdAt = this.currentTime();
    const initialStatus = this.initialReservationStatus(req, dept);
    const tipoSenia = req.tipoSenia ?? (dept?.baseCalculoSenia === 'NIGHT_PRICE' ? 'FIXED_AMOUNT' : 'PERCENTAGE');
    const initialSchedule: TutorialReservationScheduleEvent = {
      effectiveAt: createdAt,
      horaCheckInPlaneada: req.horaCheckInPlaneada || null,
      horaCheckOutPlaneada: req.horaCheckOutPlaneada || null
    };

    const reservation: TutorialReservation = {
      ...req,
      tipoSenia,
      id: ++this._resId,
      estado: initialStatus,
      statusHistory: [{ estado: initialStatus, effectiveAt: createdAt }],
      horaCheckInPlaneada: initialSchedule.horaCheckInPlaneada,
      horaCheckOutPlaneada: initialSchedule.horaCheckOutPlaneada,
      scheduleHistory: [initialSchedule],
      paymentHistory: req.montoSenia > 0 ? [{ amount: req.montoSenia, effectiveAt: createdAt }] : [],
      cantidadNoches: nights,
      departamentoNombre: dept?.nombre || '',
      createdAt
    };
    this._reservations.set([...this._reservations(), reservation]);
    return reservation;
  }

  findReservationDateConflicts(departmentId: number, checkIn: string, checkOut: string): TutorialReservation[] {
    const activeReservationIds = new Set(this.stays()
      .filter(stay => stay.departmentId === departmentId && stay.status === 'ACTIVE' && stay.reservationId !== null)
      .map(stay => stay.reservationId));
    return this.reservations().filter(reservation => reservation.departmentId === departmentId
      && reservation.estado !== 'CANCELLED'
      && (activeReservationIds.has(reservation.id)
        || (reservation.fechaCheckOut >= checkIn && reservation.fechaCheckIn <= checkOut)));
  }

  findActiveReservationForDepartment(departmentId: number): TutorialReservation | null {
    const activeStay = this.stays().find(stay => stay.departmentId === departmentId
      && stay.status === 'ACTIVE' && stay.reservationId !== null);
    if (!activeStay?.reservationId) return null;
    return this.reservations().find(reservation => reservation.id === activeStay.reservationId) || null;
  }

  updateReservationSchedule(id: number, horaCheckInPlaneada: string, horaCheckOutPlaneada: string): boolean {
    const reservation = this.reservations().find(item => item.id === id);
    if (!reservation || (reservation.estado !== 'PENDING' && reservation.estado !== 'CONFIRMED')) return false;
    if (!horaCheckInPlaneada || !horaCheckOutPlaneada) return false;
    if (reservation.fechaCheckIn === reservation.fechaCheckOut && horaCheckOutPlaneada <= horaCheckInPlaneada) return false;

    const schedule: TutorialReservationScheduleEvent = {
      effectiveAt: this.currentTime(),
      horaCheckInPlaneada,
      horaCheckOutPlaneada
    };
    this._reservations.set(this._reservations().map(item => item.id === id
      ? { ...item, horaCheckInPlaneada, horaCheckOutPlaneada, scheduleHistory: [...item.scheduleHistory, schedule] }
      : item));
    return true;
  }

  cancelReservation(id: number): boolean {
    const reservations = this._reservations();
    const idx = reservations.findIndex(r => r.id === id);
    if (idx === -1) return false;
    const updated = [...reservations];
    updated[idx] = {
      ...updated[idx],
      estado: 'CANCELLED',
      statusHistory: [...updated[idx].statusHistory, { estado: 'CANCELLED', effectiveAt: this.currentTime() }]
    };
    this._reservations.set(updated);
    return true;
  }

  registerReservationDeposit(id: number, amount: number): boolean {
    const reservations = this._reservations();
    const index = reservations.findIndex(reservation => reservation.id === id);
    if (index === -1) return false;
    const reservation = reservations[index];
    const status = this.getReservationStatusAt(reservation, this.currentTime());
    const paid = this.getReservationPaidAt(reservation, this.currentTime());
    if (status !== 'PENDING' || !Number.isFinite(amount) || amount <= 0 || amount > reservation.precioTotal - paid) return false;

    const updated = [...reservations];
    const effectiveAt = this.currentTime();
    const updatedReservation = {
      ...reservation,
      paymentHistory: [...reservation.paymentHistory, { amount, effectiveAt }]
    };
    const department = this.departments().find(item => item.id === reservation.departmentId);
    const updatedPaid = paid + amount;
    const nextStatus = this.initialReservationStatus({ ...reservation, montoSenia: updatedPaid }, department);
    updatedReservation.statusHistory = nextStatus === status
      ? reservation.statusHistory
      : [...reservation.statusHistory, { estado: nextStatus, effectiveAt }];
    updated[index] = updatedReservation;
    this._reservations.set(updated);
    return true;
  }

  autoFillReservation(): {
    firstName: string;
    lastName: string;
    documentNumber: string;
    phoneNumber: string;
    cantidadPersonas: number;
    cantidadVehiculos: number;
  } {
    const firstName = randomFrom(nombres);
    const lastName = randomFrom(apellidos);
    return {
      firstName,
      lastName,
      documentNumber: randomDNI(),
      phoneNumber: randomPhone(),
      cantidadPersonas: Math.floor(1 + Math.random() * 4),
      cantidadVehiculos: Math.floor(Math.random() * 2)
    };
  }

  // ==========================================
  // TENANTS
  // ==========================================

  createOrUpdateTenant(req: {
    documentNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    phoneNumber: string;
    dateOfBirth: string;
  }): TutorialTenant {
    const existing = this._tenants().find(t => t.documentNumber === req.documentNumber);
    if (existing) {
      return existing;
    }
    const tenant: TutorialTenant = {
      ...req,
      id: ++this._tenantId,
      averageScore: null,
      createdAt: this.currentTime()
    };
    this._tenants.set([...this._tenants(), tenant]);
    return tenant;
  }

  searchTenantByDocument(documentNumber: string): TutorialTenant | null {
    return this._tenants().find(t => t.documentNumber === documentNumber) || null;
  }

  autoFillTenant(): {
    documentNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    phoneNumber: string;
    dateOfBirth: string;
  } {
    const firstName = randomFrom(nombres);
    const lastName = randomFrom(apellidos);
    return {
      documentNumber: randomDNI(),
      firstName,
      lastName,
      email: randomEmail(firstName, lastName),
      phoneNumber: randomPhone(),
      dateOfBirth: '19' + (80 + Math.floor(Math.random() * 30)) + '-' +
                   String(1 + Math.floor(Math.random() * 12)).padStart(2, '0') + '-' +
                   String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')
    };
  }

  autoFillCheckout(): {
    comentariosCheckOut: string;
    estadoDepartamento: 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED';
    classificationScore: number;
    classificationReviewComment: string;
  } {
    const comentarios = [
      'Se fueron de repente en la mañana, no se despidieron',
      'Se despidieron amablemente y dejaron las llaves en la mesa',
      'Pagó una extensión de estadía de último momento',
      'Le surgió una emergencia y se fue antes de lo planeado'
    ];
    const estados: Array<'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED'> = ['GOOD', 'MINOR_DAMAGE', 'CLEANING_REQUIRED'];
    const clasificaciones = [
      'Excelente huésped, muy respetuoso y limpio',
      'Dejó el departamento impecable',
      'Buen huésped en general, dejó las luces encendidas',
      'Rompió una silla pero ofreció reponerla'
    ];
    return {
      comentariosCheckOut: randomFrom(comentarios),
      estadoDepartamento: randomFrom(estados),
      classificationScore: 3 + Math.floor(Math.random() * 3),
      classificationReviewComment: randomFrom(clasificaciones)
    };
  }

  // ==========================================
  // STAYS
  // ==========================================

  checkIn(req: {
    reservationId: number | null;
    departmentId: number;
    fechaHoraCheckInReal: string;
    fechaCheckOutPlaneada: string;
    comentariosCheckIn: string;
    tenants: TutorialTenant[];
    montoPagadoEnCheckIn?: number;
  }): TutorialStay {
    const dept = this.departments().find(d => d.id === req.departmentId);
    const reservation = req.reservationId
      ? this._reservations().find(item => item.id === req.reservationId)
      : undefined;
    const checkInDate = new Date(req.fechaHoraCheckInReal);
    const checkOutDate = new Date(req.fechaCheckOutPlaneada);
    const nights = Math.ceil((checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24));
    const price = reservation?.precioTotal || (dept?.precioPorNoche || 0) * nights;
    const initialPayments = reservation?.paymentHistory
      .filter(payment => payment.effectiveAt <= req.fechaHoraCheckInReal) || [];
    const checkInPayment = req.montoPagadoEnCheckIn || 0;
    const paymentHistory = checkInPayment > 0
      ? [...initialPayments, { amount: checkInPayment, effectiveAt: req.fechaHoraCheckInReal }]
      : initialPayments;
    const totalPaid = paymentHistory.reduce((total, payment) => total + payment.amount, 0);

    const stay: TutorialStay = {
      id: ++this._stayId,
      fechaHoraCheckInReal: req.fechaHoraCheckInReal,
      fechaHoraCheckOutReal: null,
      fechaCheckOutPlaneada: req.fechaCheckOutPlaneada,
      comentariosCheckIn: req.comentariosCheckIn,
      comentariosCheckOut: '',
      estadoDepartamento: null,
      status: 'ACTIVE',
      reservationId: req.reservationId,
      departmentId: req.departmentId,
      departamentoNombre: dept?.nombre || '',
      cantidadNoches: nights,
      precioTotal: price,
      montoPagado: totalPaid,
      paymentHistory,
      tenants: req.tenants,
      classificationScore: null,
      classificationReviewComment: null,
      statusHistory: [{ status: 'ACTIVE', effectiveAt: req.fechaHoraCheckInReal }],
      createdAt: req.fechaHoraCheckInReal
    };

    // Update reservation status if exists
    if (req.reservationId) {
      const reservations = this._reservations();
      const updated = reservations.map(r => {
        if (r.id !== req.reservationId) return r;
        const status = totalPaid >= price ? 'COMPLETED' as const : 'CHECKED_IN' as const;
        const reservationPayments = checkInPayment > 0
          ? [...r.paymentHistory, { amount: checkInPayment, effectiveAt: req.fechaHoraCheckInReal }]
          : r.paymentHistory;
        return {
          ...r,
          paymentHistory: reservationPayments,
          estado: status,
          statusHistory: [...r.statusHistory, { estado: status, effectiveAt: req.fechaHoraCheckInReal }]
        };
      });
      this._reservations.set(updated);
    }

    this._stays.set([...this._stays(), stay]);
    return stay;
  }

  checkOut(stayId: number, req: {
    fechaHoraCheckOutReal: string;
    comentariosCheckOut: string;
    estadoDepartamento: 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED';
    classificationScore?: number;
    classificationReviewComment?: string;
  }): TutorialStay {
    const stays = this._stays();
    const idx = stays.findIndex(s => s.id === stayId);
    if (idx === -1) throw new Error('Estadía no encontrada');

    const updatedStay = {
      ...stays[idx],
      fechaHoraCheckOutReal: req.fechaHoraCheckOutReal,
      comentariosCheckOut: req.comentariosCheckOut,
      estadoDepartamento: req.estadoDepartamento,
      status: 'COMPLETED' as const,
      statusHistory: [...stays[idx].statusHistory, { status: 'COMPLETED' as const, effectiveAt: req.fechaHoraCheckOutReal }],
      classificationScore: req.classificationScore || null,
      classificationReviewComment: req.classificationReviewComment || null
    };

    const updatedStays = [...stays];
    updatedStays[idx] = updatedStay;
    this._stays.set(updatedStays);


    // Update reservation status
    if (updatedStay.reservationId) {
      const reservations = this._reservations();
      const updated = reservations.map(r => r.id === updatedStay.reservationId
        ? {
          ...r,
          estado: 'COMPLETED' as const,
          statusHistory: [...r.statusHistory, { estado: 'COMPLETED' as const, effectiveAt: req.fechaHoraCheckOutReal }]
        }
        : r);
      this._reservations.set(updated);
    }

    // Create a classification for each registered tenant
    if (req.classificationScore && updatedStay.tenants.length > 0) {
      const classifications = updatedStay.tenants.map(tenant => ({
        id: ++this._classId,
        tenantId: tenant.id,
        score: req.classificationScore!,
        reviewComment: req.classificationReviewComment || '',
        date: req.fechaHoraCheckOutReal,
        stayId,
        tenantName: `${tenant.firstName} ${tenant.lastName}`
      } satisfies TutorialClassification));
      this._classifications.set([...this._classifications(), ...classifications]);
    }

    return updatedStay;
  }

  registerStayPayment(stayId: number, amount: number): boolean {
    const stays = this._stays();
    const index = stays.findIndex(stay => stay.id === stayId);
    if (index === -1 || stays[index].status !== 'ACTIVE' || !Number.isFinite(amount) || amount <= 0) return false;
    const stay = stays[index];
    const paid = this.getStayPaidAt(stay, this.currentTime());
    if (amount > stay.precioTotal - paid) return false;
    const effectiveAt = this.currentTime();
    const updatedStay = {
      ...stay,
      paymentHistory: [...stay.paymentHistory, { amount, effectiveAt }]
    };
    const updatedStays = [...stays];
    updatedStays[index] = updatedStay;
    this._stays.set(updatedStays);

    if (stay.reservationId) {
      const reservations = this._reservations();
      const updatedReservations = reservations.map(reservation => {
        if (reservation.id !== stay.reservationId) return reservation;
        const paymentHistory = [...reservation.paymentHistory, { amount, effectiveAt }];
        const totalPaid = this.getReservationPaidAt({ ...reservation, paymentHistory }, effectiveAt);
        const status = totalPaid >= stay.precioTotal ? 'COMPLETED' as const : reservation.estado;
        return {
          ...reservation,
          paymentHistory,
          estado: status,
          statusHistory: status === reservation.estado
            ? reservation.statusHistory
            : [...reservation.statusHistory, { estado: status, effectiveAt }]
        };
      });
      this._reservations.set(updatedReservations);
    }
    return true;
  }

  // ==========================================
  // DASHBOARD DATA
  // ==========================================

  loadDashboardTimeTravelDemo(): string {
    if (this.dashboardTimeTravelDemoBaseTime) return this.dashboardTimeTravelDemoBaseTime;

    const baseTime = this.currentTime();
    this.dashboardTimeTravelDemoBaseTime = baseTime;
    const dateOffset = (days: number) => this.dateController.getDateStrOffset(days);
    const complex = this.createComplex('Los Arrayanes · demo temporal', 'Bariloche, Río Negro', 'Datos ficticios para recorrer el dashboard con el reloj del tutorial.');
    const createDemoDepartment = (nombre: string, precioPorNoche: number) => this.createDepartment({
      nombre,
      numeroHabitaciones: 2,
      precioPorNoche,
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
    const cabana = createDemoDepartment('Cabaña Norte', 80000);
    const suite = createDemoDepartment('Suite Lago', 100000);
    const monoambiente = createDemoDepartment('Monoambiente', 60000);
    const createDemoReservation = (details: {
      firstName: string;
      lastName: string;
      documentNumber: string;
      phoneNumber: string;
      departmentId: number;
      pricePerNight: number;
      checkInOffset: number;
      checkOutOffset: number;
      paid: number;
    }) => {
      const nights = details.checkOutOffset - details.checkInOffset;
      return this.createReservation({
        firstName: details.firstName,
        lastName: details.lastName,
        documentNumber: details.documentNumber,
        cantidadPersonas: 2,
        fechaCheckIn: dateOffset(details.checkInOffset),
        fechaCheckOut: dateOffset(details.checkOutOffset),
        horaCheckInPlaneada: '13:00',
        horaCheckOutPlaneada: '10:00',
        cantidadVehiculos: 0,
        phoneNumber: details.phoneNumber,
        departmentId: details.departmentId,
        precioTotal: details.pricePerNight * nights,
        montoSenia: details.paid
      });
    };

    const createCompletedDemoStay = (reservation: TutorialReservation, tenantDetails: {
      firstName: string;
      lastName: string;
      documentNumber: string;
    }) => {
      const tenant = this.createOrUpdateTenant({
        ...tenantDetails,
        email: `${tenantDetails.firstName.toLowerCase()}@tutorial.example`,
        phoneNumber: '1199990000',
        dateOfBirth: '1990-01-01'
      });
      const stay = this.checkIn({
        reservationId: reservation.id,
        departmentId: reservation.departmentId,
        fechaHoraCheckInReal: `${reservation.fechaCheckIn}T13:00`,
        fechaCheckOutPlaneada: reservation.fechaCheckOut,
        comentariosCheckIn: 'Estadía de ejemplo para el recorrido temporal.',
        tenants: [tenant]
      });
      this.checkOut(stay.id, {
        fechaHoraCheckOutReal: `${reservation.fechaCheckOut}T10:00`,
        comentariosCheckOut: 'Salida de ejemplo para el recorrido temporal.',
        estadoDepartamento: 'GOOD'
      });
    };

    const carla = createDemoReservation({
      firstName: 'Carla', lastName: 'Méndez', documentNumber: '30123456', phoneNumber: '1111110001',
      departmentId: cabana.id, pricePerNight: 80000, checkInOffset: 1, checkOutOffset: 3, paid: 64000
    });
    const mateo = createDemoReservation({
      firstName: 'Mateo', lastName: 'Ríos', documentNumber: '30123457', phoneNumber: '1111110002',
      departmentId: suite.id, pricePerNight: 100000, checkInOffset: 2, checkOutOffset: 4, paid: 80000
    });
    const lucia = createDemoReservation({
      firstName: 'Lucía', lastName: 'Fernández', documentNumber: '30123458', phoneNumber: '1111110003',
      departmentId: monoambiente.id, pricePerNight: 60000, checkInOffset: 4, checkOutOffset: 6, paid: 48000
    });
    createDemoReservation({
      firstName: 'Diego', lastName: 'López', documentNumber: '30123459', phoneNumber: '1111110004',
      departmentId: cabana.id, pricePerNight: 80000, checkInOffset: 7, checkOutOffset: 9, paid: 0
    });

    createCompletedDemoStay(carla, { firstName: 'Valentina', lastName: 'Paz', documentNumber: '40123456' });
    createCompletedDemoStay(mateo, { firstName: 'Tomás', lastName: 'Vega', documentNumber: '40123457' });
    createCompletedDemoStay(lucia, { firstName: 'Sofía', lastName: 'Luna', documentNumber: '40123458' });

    return baseTime;
  }

  getDashboardData() {
    return {
      complexes: this.complexes(),
      complexSummaries: this.complexSummaries(),
      reservationSummary: this.reservationSummary(),
      staySummary: this.staySummary(),
      totalDepartments: this.complexSummaries().reduce((sum, cs) => sum + cs.totalDepartments, 0)
    };
  }

  private currentTime(): string {
    return this.dateController.simulatedDateTimeStr();
  }

  private getDepartmentSnapshotAt(department: TutorialDepartment, at: string): TutorialDepartmentSnapshot {
    return department.history
      .filter(snapshot => snapshot.effectiveAt <= at)
      .sort((first, second) => first.effectiveAt.localeCompare(second.effectiveAt))
      .at(-1) || department.history[0];
  }

  private replaceDepartmentSnapshot(id: number, snapshot: TutorialDepartmentSnapshot): void {
    this._departments.set(this._departments().map(department => department.id === id
      ? { ...department, ...snapshot, history: [...department.history, snapshot] }
      : department));
  }

  private createDepartmentSnapshot(
    department: TutorialDepartment,
    effectiveAt: string,
    overrides: Partial<TutorialDepartmentSnapshot> = {}
  ): TutorialDepartmentSnapshot {
    return {
      effectiveAt,
      nombre: overrides.nombre ?? department.nombre,
      numeroHabitaciones: overrides.numeroHabitaciones ?? department.numeroHabitaciones,
      precioPorNoche: overrides.precioPorNoche ?? department.precioPorNoche,
      porcentajeSeniaRequerida: overrides.porcentajeSeniaRequerida ?? department.porcentajeSeniaRequerida,
      montoSeniaRequerida: overrides.montoSeniaRequerida ?? department.montoSeniaRequerida,
      baseCalculoSenia: overrides.baseCalculoSenia ?? department.baseCalculoSenia,
      tamanoM2: overrides.tamanoM2 ?? department.tamanoM2,
      incluyeCochera: overrides.incluyeCochera ?? department.incluyeCochera,
      incluyeDesayuno: overrides.incluyeDesayuno ?? department.incluyeDesayuno,
      tieneCocina: overrides.tieneCocina ?? department.tieneCocina,
      tieneWifi: overrides.tieneWifi ?? department.tieneWifi,
      tienePileta: overrides.tienePileta ?? department.tienePileta,
      pausado: overrides.pausado ?? department.pausado,
      complexId: overrides.complexId ?? department.complexId,
      complejoNombre: overrides.complejoNombre ?? department.complejoNombre
    };
  }

  private getReservationPaidAt(reservation: TutorialReservation, at: string): number {
    return reservation.paymentHistory
      .filter(payment => payment.effectiveAt <= at)
      .reduce((total, payment) => total + payment.amount, 0);
  }

  private getReservationScheduleAt(reservation: TutorialReservation, at: string): Pick<TutorialReservation, 'horaCheckInPlaneada' | 'horaCheckOutPlaneada'> {
    const event = (reservation.scheduleHistory || [])
      .filter(schedule => schedule.effectiveAt <= at)
      .sort((first, second) => first.effectiveAt.localeCompare(second.effectiveAt))
      .at(-1);
    return event
      ? { horaCheckInPlaneada: event.horaCheckInPlaneada, horaCheckOutPlaneada: event.horaCheckOutPlaneada }
      : { horaCheckInPlaneada: reservation.horaCheckInPlaneada || null, horaCheckOutPlaneada: reservation.horaCheckOutPlaneada || null };
  }

  private getStayPaidAt(stay: TutorialStay, at: string): number {
    return stay.paymentHistory
      .filter(payment => payment.effectiveAt <= at)
      .reduce((total, payment) => total + payment.amount, 0);
  }

  private initialReservationStatus(
    request: { montoSenia: number; precioTotal: number; tipoSenia?: 'PERCENTAGE' | 'FIXED_AMOUNT' },
    department: TutorialDepartment | undefined
  ): TutorialReservation['estado'] {
    if (!department || request.montoSenia <= 0) return 'PENDING';
    const tipoSenia = request.tipoSenia ?? (department.baseCalculoSenia === 'NIGHT_PRICE' ? 'FIXED_AMOUNT' : 'PERCENTAGE');
    const minimum = tipoSenia === 'FIXED_AMOUNT'
      ? department.montoSeniaRequerida
      : request.precioTotal * department.porcentajeSeniaRequerida / 100;
    return request.montoSenia >= minimum ? 'CONFIRMED' : 'PENDING';
  }

  private getReservationStatusAt(
    reservation: TutorialReservation,
    at: string
  ): TutorialReservation['estado'] {
    return reservation.statusHistory
      .filter(event => event.effectiveAt <= at)
      .sort((first, second) => first.effectiveAt.localeCompare(second.effectiveAt))
      .at(-1)?.estado ?? 'PENDING';
  }

  private getStayStatusAt(stay: TutorialStay, at: string): TutorialStay['status'] {
    return stay.statusHistory
      .filter(event => event.effectiveAt <= at)
      .sort((first, second) => first.effectiveAt.localeCompare(second.effectiveAt))
      .at(-1)?.status ?? 'ACTIVE';
  }

  private isDepartmentOccupied(departmentId: number): boolean {
    const at = this.currentTime();
    const date = this.dateController.simulatedDateStr();
    const activeStay = this._stays().some(stay => stay.departmentId === departmentId
      && stay.createdAt <= at
      && this.getStayStatusAt(stay, at) === 'ACTIVE');
    if (activeStay) return true;

    return this._reservations().some(reservation => {
      if (reservation.departmentId !== departmentId || reservation.createdAt > at) return false;
      const status = this.getReservationStatusAt(reservation, at);
      return (status === 'PENDING' || status === 'CONFIRMED')
        && reservation.fechaCheckIn <= date
        && date < reservation.fechaCheckOut;
    });
  }

  hasActiveStay(departmentId: number): boolean {
    const at = this.currentTime();
    return this._stays().some(stay => stay.departmentId === departmentId
      && stay.createdAt <= at
      && this.getStayStatusAt(stay, at) === 'ACTIVE');
  }

  // ==========================================
  // RESET
  // ==========================================

  resetAll(): void {
    this._complexId = 0;
    this._deptId = 0;
    this._resId = 0;
    this._tenantId = 0;
    this._stayId = 0;
    this._classId = 0;
    this._complexes.set([]);
    this._departments.set([]);
    this._reservations.set([]);
    this._tenants.set([]);
    this._stays.set([]);
    this._classifications.set([]);
    this.dashboardTimeTravelDemoBaseTime = null;
  }
}
