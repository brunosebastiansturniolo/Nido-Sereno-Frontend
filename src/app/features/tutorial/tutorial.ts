import { Component, ElementRef, inject, signal, computed, HostListener, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import * as L from 'leaflet';
import { of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { TutorialService } from '../../services/tutorial/tutorial.service';
import { DateControllerService } from '../../services/tutorial/date-controller.service';
import { ReverseGeocodingService } from '../../services/reverse-geocoding.service';
import { ReplaceNewlinesPipe } from '../../shared/replace-newlines-pipe/replace-newlines-pipe';
import {
  TutorialComplex,
  TutorialDepartment,
  TutorialReservation,
  TutorialTenant,
  TutorialStay
} from '../../services/tutorial/tutorial.models';
import { calculateNightCount } from '../../shared/pricing.utils';

export type TutorialSection = 'welcome' | 'hierarchy' | 'flow' | 'dashboard' | 'complexes' | 'departments' | 'reservations' | 'check-in' | 'stays' | 'tenants';
type TutorialDepartmentFilter = 'AVAILABLE' | 'KITCHEN' | 'PAUSED';
type TutorialReservationFilter = 'ARRIVING' | 'IN_STAY' | 'CANCELLED';
type TutorialStayFilter = 'PROGRAMMED' | 'IN_PROGRESS' | 'COMPLETED';
type AdvancedArrivalScenario = 'on-time' | 'early' | 'late';
type AdvancedTutorialDemo = 'dashboard' | 'availability' | 'deposit' | 'guests' | 'dates' | 'checkout';
type DashboardTimeTravelStage = { label: string; dayOffset: number; hour: number | null; description: string };
type TutorialStayRow = {
  id: number;
  actualStayId: number | null;
  reservationId: number | null;
  status: TutorialStayFilter;
  tenants: TutorialTenant[];
  reservanteFirstName: string;
  reservanteLastName: string;
  fechaHoraCheckInReal: string | null;
  fechaCheckInPlaneada: string | null;
  fechaHoraCheckOutReal: string | null;
  fechaCheckOutPlaneada: string;
  departamentoNombre: string;
  cantidadNoches: number;
  precioTotal: number;
  montoPagado: number;
  classificationScore: number | null;
};
type TutorialTenantForm = {
  documentNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth: string;
};
type TutorialAvailabilityCandidate = {
  reservation: TutorialReservation;
  checkInTime: string;
  checkOutTime: string;
};
type TutorialAvailabilityAssessment = {
  candidate: TutorialAvailabilityCandidate;
  overlaps: boolean;
  gapMinutes: number | null;
};

@Component({
  selector: 'app-tutorial',
  standalone: true,
  imports: [CommonModule, FormsModule, ReplaceNewlinesPipe],
  templateUrl: './tutorial.html',
  styleUrl: './tutorial.css'
})
export class TutorialComponent implements OnDestroy {
  private router = inject(Router);
  private tutorialService = inject(TutorialService);
  private dateController = inject(DateControllerService);
  private reverseGeocoding = inject(ReverseGeocodingService);
  private map?: L.Map;
  private draftMarker?: L.CircleMarker;
  private reverseGeocodeSubscription?: Subscription;
  private reverseGeocodeRequestId = 0;
  private addressEditVersion = 0;
  private currentLocationRequestId = 0;
  private readonly fallbackMapCenter: L.LatLngExpression = [-34.6037, -58.3816];

  @ViewChild('tutorialLocationMap')
  set tutorialLocationMap(element: ElementRef<HTMLDivElement> | undefined) {
    if (element && this.isLocationModalOpen()) this.initializeLocationMap(element.nativeElement);
  }

  // Navigation
  currentSection = signal<TutorialSection>('welcome');
  sidebarExpanded = signal(true);
  mobileSidebarOpen = signal(false);
  isMobile = signal(window.innerWidth < 1024);

  // Date controller
  simulatedDate = this.dateController.simulatedDate;
  simulatedDateStr = this.dateController.simulatedDateStr;
  simulatedDateTimeStr = this.dateController.simulatedDateTimeStr;
  simulatedDateDisplay = this.dateController.simulatedDateDisplay;
  simulatedDateTimeDisplay = this.dateController.simulatedDateTimeDisplay;

  // Tutorial data (proxied from service)
  complexes = this.tutorialService.complexes;
  departments = this.tutorialService.departments;
  reservations = this.tutorialService.reservations;
  tenants = this.tutorialService.tenants;
  stays = this.tutorialService.stays;
  classifications = this.tutorialService.classifications;
  tenantDocumentSearch = signal('');
  tenantNameSearch = signal('');
  private tenantDocumentFilter = signal('');
  private tenantNameFilter = signal('');
  filteredTenants = computed(() => {
    const document = this.tenantDocumentFilter().trim().toLowerCase();
    const name = this.tenantNameFilter().trim().toLowerCase();
    return this.tenants().filter(tenant =>
      tenant.documentNumber.toLowerCase().includes(document)
      && `${tenant.firstName} ${tenant.lastName}`.toLowerCase().includes(name)
    );
  });
  selectedTenantId = signal<number | null>(null);
  selectedTenantClassifications = computed(() => this.classifications()
    .filter(classification => classification.tenantId === this.selectedTenantId())
    .sort((first, second) => second.date.localeCompare(first.date)));
  reservationSummary = this.tutorialService.reservationSummary;
  staySummary = this.tutorialService.staySummary;
  complexSummaries = this.tutorialService.complexSummaries;
  complexPanelSuccess = signal('');
  departmentPanelSuccess = signal('');
  departmentPanelError = signal('');
  reservationPanelSuccess = signal('');
  reservationPanelError = signal('');
  showAvailabilityModal = signal(false);
  availabilityCandidates = signal<TutorialAvailabilityCandidate[]>([]);
  availabilityActiveStay = signal<TutorialReservation | null>(null);
  availabilitySource = signal<'flow' | 'panel' | null>(null);

  departmentFilter = signal<'ALL' | TutorialDepartmentFilter>('ALL');
  selectedComplexIds = signal<Set<number>>(new Set());
  filteredDepartments = computed(() => this.departments().filter(department => {
    const filter = this.departmentFilter();
    const matchesStatus = filter === 'ALL'
      || (filter === 'AVAILABLE' && department.disponible && !department.pausado)
      || (filter === 'KITCHEN' && department.tieneCocina)
      || (filter === 'PAUSED' && department.pausado);
    const selectedComplexIds = this.selectedComplexIds();
    return matchesStatus && (selectedComplexIds.size === 0 || selectedComplexIds.has(department.complexId));
  }));
  editingDepartmentId = signal<number | null>(null);
  showPauseConfirmation = signal(false);
  pauseTarget = signal<TutorialDepartment | null>(null);
  upcomingReservations = computed(() => {
    const departmentId = this.pauseTarget()?.id;
    if (!departmentId) return [];
    return this.reservations()
      .filter(reservation => reservation.departmentId === departmentId
        && reservation.fechaCheckIn >= this.simulatedDateStr()
        && (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED'))
      .sort((first, second) => first.fechaCheckIn.localeCompare(second.fechaCheckIn));
  });
  deleteDepartmentTarget = signal<TutorialDepartment | null>(null);

  reservationFilters = signal<Set<TutorialReservationFilter>>(new Set());
  filteredReservations = computed(() => {
    const filters = this.reservationFilters();
    if (filters.size === 0) return this.reservations();
    return this.reservations().filter(reservation =>
      (filters.has('ARRIVING') && this.isReservationArriving(reservation))
      || (filters.has('IN_STAY') && this.isReservationInStay(reservation))
      || (filters.has('CANCELLED') && reservation.estado === 'CANCELLED')
    );
  });
  showDepositModal = signal(false);
  depositReservation = signal<TutorialReservation | null>(null);
  depositAmount = signal<number | null>(null);
  depositError = signal('');
  showCancelReservationModal = signal(false);
  cancelReservationTarget = signal<TutorialReservation | null>(null);

  stayFilters = signal<Set<TutorialStayFilter>>(new Set());
  stayRows = computed<TutorialStayRow[]>(() => {
    const stays = this.stays();
    const actualRows: TutorialStayRow[] = stays.map(stay => ({
      id: stay.id,
      actualStayId: stay.id,
      reservationId: stay.reservationId,
      status: stay.status === 'ACTIVE' ? 'IN_PROGRESS' : 'COMPLETED',
      tenants: stay.tenants,
      reservanteFirstName: '',
      reservanteLastName: '',
      fechaHoraCheckInReal: stay.fechaHoraCheckInReal,
      fechaCheckInPlaneada: null,
      fechaHoraCheckOutReal: stay.fechaHoraCheckOutReal,
      fechaCheckOutPlaneada: stay.fechaCheckOutPlaneada,
      departamentoNombre: stay.departamentoNombre,
      cantidadNoches: stay.cantidadNoches,
      precioTotal: stay.precioTotal,
      montoPagado: stay.montoPagado,
      classificationScore: stay.classificationScore
    }));
    const activeReservationIds = new Set(stays.map(stay => stay.reservationId).filter((id): id is number => id !== null));
    const programmedRows: TutorialStayRow[] = this.reservations()
      .filter(reservation => ['PENDING', 'CONFIRMED', 'COMPLETED'].includes(reservation.estado)
        && reservation.fechaCheckIn >= this.simulatedDateStr()
        && !activeReservationIds.has(reservation.id))
      .map(reservation => ({
        id: -reservation.id,
        actualStayId: null,
        reservationId: reservation.id,
        status: 'PROGRAMMED',
        tenants: [],
        reservanteFirstName: reservation.firstName,
        reservanteLastName: reservation.lastName,
        fechaHoraCheckInReal: null,
        fechaCheckInPlaneada: reservation.fechaCheckIn,
        fechaHoraCheckOutReal: null,
        fechaCheckOutPlaneada: reservation.fechaCheckOut,
        departamentoNombre: reservation.departamentoNombre,
        cantidadNoches: reservation.cantidadNoches,
        precioTotal: reservation.precioTotal,
        montoPagado: reservation.montoSenia,
        classificationScore: null
      }));
    return [...programmedRows, ...actualRows].sort((first, second) => {
      const firstDate = first.fechaHoraCheckInReal || first.fechaCheckInPlaneada || '';
      const secondDate = second.fechaHoraCheckInReal || second.fechaCheckInPlaneada || '';
      return firstDate.localeCompare(secondDate);
    });
  });
  filteredStays = computed(() => {
    const filters = this.stayFilters();
    if (filters.size === 0) return this.stayRows();
    return this.stayRows().filter(stay => filters.has(stay.status));
  });
  showCheckoutClassificationReminder = signal(false);
  showCheckoutPaymentReminder = signal(false);
  checkoutPaymentAmount = signal<number | null>(0);
  checkoutDebtComment = signal('');
  checkoutPaymentError = signal('');

  // Tutorial modal system
  showTutorialModal = signal(false);
  tutorialModalTitle = signal('');
  tutorialModalContent = signal('');
  tutorialModalStep = signal(0);
  tutorialModalTotalSteps = signal(0);
  showAdvancedTutorial = signal(false);
  advancedTutorialStep = signal(0);
  dashboardTimeTravelGuide = signal(false);
  dashboardTimeTravelStep = signal(0);
  private dashboardTimeTravelAnchor = signal<Date | null>(null);
  advancedDashboardAtCheckIn = signal(false);
  advancedDepositAmount = signal(32000);
  advancedExistingCheckOutTime = signal('10:00');
  advancedNewCheckInTime = signal('14:00');
  advancedGuestsRevealed = signal(false);
  advancedArrivalScenario = signal<AdvancedArrivalScenario>('on-time');
  advancedStayCompleted = signal(false);
  advancedDepartmentCondition = signal<'GOOD' | 'CLEANING_REQUIRED'>('GOOD');
  advancedClassificationScore = signal<number | null>(null);
  readonly dashboardTimeTravelStages: DashboardTimeTravelStage[] = [
    { label: 'Hoy', dayOffset: 0, hour: null, description: 'Las reservas ya están cargadas, pero todavía no comenzó ninguna de estas estadías. Revisá los totales y las unidades libres.' },
    { label: 'Primer ingreso', dayOffset: 1, hour: 14, description: 'Carla llegó a Cabaña Norte: aparece una estadía en curso y la unidad pasa a ocupada.' },
    { label: 'Segundo ingreso', dayOffset: 2, hour: 16, description: 'Mateo ya ingresó a Suite Lago. El dashboard refleja dos estadías en curso en unidades distintas.' },
    { label: 'Primera salida', dayOffset: 3, hour: 11, description: 'Carla registró el check-out: su estadía y reserva quedan completadas y Cabaña Norte vuelve a estar libre.' },
    { label: 'Tercer ingreso', dayOffset: 4, hour: 14, description: 'Mateo ya salió y Sofía ingresó a Monoambiente. Observá cómo cambian los estados y la ocupación.' },
    { label: 'Última salida', dayOffset: 6, hour: 11, description: 'Las tres estadías de ejemplo terminaron; las unidades quedan libres para nuevas reservas.' },
    { label: 'Reserva pendiente', dayOffset: 7, hour: 14, description: 'La reserva de Diego sigue pendiente, pero su período bloquea Cabaña Norte aunque todavía no haya un check-in.' }
  ];
  readonly advancedTutorialSlides: Array<{ icon: string; title: string; content: string; note?: string; demo: AdvancedTutorialDemo }> = [
    {
      icon: 'chart',
      title: 'La agenda cambia con lo que ocurre',
      content: 'Cargá varios ejemplos y abrí el dashboard. Después viajá por los hitos para observar cómo cambian los estados de las reservas, las estadías y la disponibilidad de cada unidad.',
      note: 'Los datos son ficticios y viven solo en la memoria del tutorial; no se envían ni guardan en la aplicación real.',
      demo: 'dashboard'
    },
    {
      icon: 'broom',
      title: 'Comprobá el margen para preparar la unidad',
      content: 'Dos reservas pueden coincidir en el día de salida y llegada. Ajustá los horarios y mirá cuánto tiempo queda para preparar el departamento; si las horas se pisan, la nueva reserva no se puede confirmar.',
      note: 'Desde 4 horas el indicador es verde; entre 2 y menos de 4, amarillo; por debajo de 2 o con solapamiento, rojo.',
      demo: 'availability'
    },
    {
      icon: 'calculator',
      title: 'La seña determina el estado',
      content: 'En este ejemplo el departamento cuesta $80.000 por noche y pide una seña mínima de $64.000. Probá un importe inferior y luego cubrí el mínimo para ver cómo cambia el estado.',
      note: 'Los pagos se acumulan al aceptarlos; cancelar un diálogo no registra el importe.',
      demo: 'deposit'
    },
    {
      icon: 'luggage',
      title: 'Quien reserva no siempre se aloja',
      content: 'Carla puede gestionar la reserva y Lucía y Pablo ser quienes se presentan. Mostrá el check-in para ver cómo se registra cada persona sin confundirlas.',
      note: 'Los nombres son ficticios y sirven para explicar la diferencia entre reservante e inquilinos.',
      demo: 'guests'
    },
    {
      icon: 'clock',
      title: 'Las fechas reales explican lo ocurrido',
      content: 'Elegí una llegada a tiempo, un día antes o un día después. Cuando la fecha cambia, se solicita un motivo; llegar antes agrega una noche y llegar tarde conserva el precio pactado.',
      note: 'Una diferencia de hora dentro del mismo día no es lo mismo que cambiar la fecha.',
      demo: 'dates'
    },
    {
      icon: 'check',
      title: 'Cerrá la estadía y dejá el registro completo',
      content: 'Al hacer el check-out, la estadía deja de estar en curso. También podés registrar la condición del departamento y una clasificación opcional para conservar contexto útil.',
      note: 'El ejemplo no gestiona cobros ni sustituye un sistema contable.',
      demo: 'checkout'
    }
  ];

  // Date controller highlight - guides user to manually change the date
  highlightDateController = signal(false);
  dateControllerHint = signal('');

  // Check-In mode tabs
  checkInMode = signal<'express' | 'existing' | 'retroactive'>('existing');

  // Justification modal (same as real app)
  showJustificationModal = signal(false);
  justificationContext = signal<'checkIn' | 'checkout'>('checkIn');
  justificationMessage = signal('');
  justificationComment = signal('');
  justificationError = signal('');
  justificationProceedWithoutComment = signal(false);
  // Pending data for check-in after justification
  pendingCheckInTenants = signal<TutorialTenantForm[]>([]);
  tenantForms = signal<TutorialTenantForm[]>([{
    documentNumber: '',
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    dateOfBirth: ''
  }]);
  foundTenantForms = signal<Record<number, TutorialTenant | null>>({});
  showTenantCountModal = signal(false);
  pendingTenantCount = signal(1);
  pendingTenantRemovalIndex = signal<number | null>(null);
  checkInPaymentAmount = signal<number | null>(0);
  useReservanteAsTenant = signal(false);

  // Form data for interactive flow
  complexForm = signal({ nombre: '', ubicacion: '', descripcion: '', latitud: null as number | null, longitud: null as number | null });
  isLocationModalOpen = signal(false);
  isResolvingLocation = signal(false);
  isLocating = signal(false);
  draftLocation = signal<{ latitud: number; longitud: number } | null>(null);
  locationStatus = signal('Escribí una dirección o elegí un punto en el mapa.');
  mapStatus = signal('');
  mapTileStatus = signal('');
  departmentForm = signal({
    nombre: '',
    numeroHabitaciones: 1,
    precioPorNoche: 10000,
    baseCalculoSenia: 'RESERVATION_TOTAL' as 'RESERVATION_TOTAL' | 'NIGHT_PRICE',
    porcentajeSeniaRequerida: 20,
    montoSeniaRequerida: 0,
    tamanoM2: 50,
    incluyeCochera: true,
    incluyeDesayuno: false,
    tieneCocina: false,
    tieneWifi: true,
    tienePileta: false,
    complexId: 0
  });
  reservationForm = signal({
    firstName: '',
    lastName: '',
    documentNumber: '',
    phoneNumber: '',
    cantidadPersonas: 1,
    cantidadVehiculos: 0,
    fechaCheckIn: '',
    fechaCheckOut: '',
    incluirHorarios: false,
    horaCheckInPlaneada: '13:00',
    horaCheckOutPlaneada: '10:00',
    cantidadNoches: 1,
    departmentId: 0,
    tipoSenia: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED_AMOUNT',
    precioTotal: 0,
    montoSenia: 0
  });
  private reservationPriceManuallyModified = false;
  private reservationDepositManuallyModified = false;

  // Flow step tracking
  flowStep = signal(0); // 0=none, 1=complex created, 2=dept created, 3=reservation created, 4=checkin, 5=checkout
  selectedComplexId = signal(0);
  selectedDepartmentId = signal(0);
  selectedReservationId = signal(0);
  selectedStayId = signal(0);

  // Checkout form
  checkoutForm = signal({
    fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr(),
    comentariosCheckOut: '',
    estadoDepartamento: 'GOOD' as 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED',
    classificationScore: 0,
    classificationReviewComment: ''
  });

  // Available complexes for department selection
  availableComplexes = computed(() => this.tutorialService.complexes());
  availableDepartments = computed(() => this.tutorialService.departments());
  
  // Selected stay's planned check-out date for the banner
  selectedStayCheckoutDate = computed(() => {
    const stay = this.tutorialService.stays().find(s => s.id === this.selectedStayId());
    return stay?.fechaCheckOutPlaneada || '';
  });

  constructor() {
    // Set default dates for reservation form
    this.reservationForm.set({
      ...this.reservationForm(),
      fechaCheckIn: this.dateController.getDateStrOffset(0),
      fechaCheckOut: this.dateController.getDateStrOffset(1),
      cantidadNoches: 1
    });
  }

  ngOnDestroy(): void {
    this.removeLocationMap();
    this.reverseGeocodeSubscription?.unsubscribe();
  }

  // ==========================================
  // NAVIGATION
  // ==========================================

  navigate(section: TutorialSection): void {
    if (section !== 'complexes' && this.isLocationModalOpen()) this.closeLocationMap();
    this.currentSection.set(section);
    this.mobileSidebarOpen.set(false);
  }

  openCheckInFlow(): void {
    this.checkInMode.set('existing');
    this.navigate('flow');
    if (this.flowStep() === 3) this.prepareCheckIn();
  }

  navigateToCheckIn(): void {
    this.checkInMode.set('existing');
    this.navigate('check-in');
    if (this.flowStep() === 3) this.prepareCheckIn();
  }

  toggleSidebar(): void {
    this.sidebarExpanded.update(expanded => !expanded);
  }

  @HostListener('window:resize')
  onResize(): void {
    this.isMobile.set(window.innerWidth < 1024);
  }

  @HostListener('document:keydown.escape')
  onEscapeLocationMap(): void {
    if (this.isLocationModalOpen()) this.closeLocationMap();
  }

  // ==========================================
  // DATE CONTROLLER
  // ==========================================

  setDateFromString(dateStr: string): void {
    this.dateController.setDateTimeFromString(dateStr);
    this.checkoutForm.update(form => ({ ...form, fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr() }));
  }

  addHours(hours: number): void {
    this.dateController.addHours(hours);
    this.checkoutForm.update(form => ({ ...form, fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr() }));
  }

  addDays(days: number): void {
    this.dateController.addDays(days);
    this.checkoutForm.update(form => ({ ...form, fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr() }));
  }

  resetDate(): void {
    this.dateController.resetToReal();
    this.checkoutForm.update(form => ({ ...form, fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr() }));
  }

  // ==========================================
  // TUTORIAL MODALS
  // ==========================================

  showInfoModal(title: string, content: string): void {
    this.tutorialModalTitle.set(title);
    this.tutorialModalContent.set(content);
    this.tutorialModalStep.set(0);
    this.tutorialModalTotalSteps.set(0);
    this.showTutorialModal.set(true);
  }

  closeTutorialModal(): void {
    this.showTutorialModal.set(false);
  }

  startAdvancedTutorial(): void {
    this.dashboardTimeTravelGuide.set(false);
    this.advancedTutorialStep.set(0);
    this.advancedDashboardAtCheckIn.set(false);
    this.advancedDepositAmount.set(32000);
    this.advancedExistingCheckOutTime.set('10:00');
    this.advancedNewCheckInTime.set('14:00');
    this.advancedGuestsRevealed.set(false);
    this.advancedArrivalScenario.set('on-time');
    this.advancedStayCompleted.set(false);
    this.advancedDepartmentCondition.set('GOOD');
    this.advancedClassificationScore.set(null);
    this.showAdvancedTutorial.set(true);
  }

  startDashboardTimeTravelDemo(): void {
    const baseTime = this.tutorialService.loadDashboardTimeTravelDemo();
    this.dashboardTimeTravelAnchor.set(new Date(baseTime));
    this.dashboardTimeTravelGuide.set(true);
    this.showAdvancedTutorial.set(false);
    this.setDashboardTimeTravelStage(0);
    this.navigate('dashboard');
  }

  setDashboardTimeTravelStage(index: number): void {
    const stage = this.dashboardTimeTravelStages[index];
    const anchor = this.dashboardTimeTravelAnchor();
    if (!stage || !anchor) return;

    const date = new Date(anchor);
    date.setDate(date.getDate() + stage.dayOffset);
    if (stage.hour !== null) date.setHours(stage.hour, 0, 0, 0);
    this.dateController.setDate(date);
    this.dashboardTimeTravelStep.set(index);
    this.checkoutForm.update(form => ({ ...form, fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr() }));
  }

  getDashboardTimeTravelStage(): DashboardTimeTravelStage {
    return this.dashboardTimeTravelStages[this.dashboardTimeTravelStep()] || this.dashboardTimeTravelStages[0];
  }

  closeDashboardTimeTravelGuide(): void {
    this.dashboardTimeTravelGuide.set(false);
  }

  getDashboardDepartments(complexId: number): TutorialDepartment[] {
    return this.departments().filter(department => department.complexId === complexId);
  }

  previousAdvancedTutorialStep(): void {
    this.advancedTutorialStep.update(step => Math.max(0, step - 1));
  }

  nextAdvancedTutorialStep(): void {
    if (this.advancedTutorialStep() >= this.advancedTutorialSlides.length - 1) {
      this.closeAdvancedTutorial();
      return;
    }
    this.advancedTutorialStep.update(step => step + 1);
  }

  closeAdvancedTutorial(): void {
    this.showAdvancedTutorial.set(false);
  }

  getAdvancedDepositMinimum(): number {
    return 64000;
  }

  getAdvancedDepositRemaining(): number {
    return Math.max(0, this.getAdvancedDepositMinimum() - this.advancedDepositAmount());
  }

  getAdvancedDepositStatus(): 'PENDING' | 'CONFIRMED' {
    return this.advancedDepositAmount() >= this.getAdvancedDepositMinimum() ? 'CONFIRMED' : 'PENDING';
  }

  getAdvancedAvailabilityGapMinutes(): number | null {
    const oldTime = this.advancedExistingCheckOutTime();
    const newTime = this.advancedNewCheckInTime();
    if (!/^\d{2}:\d{2}$/.test(oldTime) || !/^\d{2}:\d{2}$/.test(newTime)) return null;
    const [oldHours, oldMinutes] = oldTime.split(':').map(Number);
    const [newHours, newMinutes] = newTime.split(':').map(Number);
    return newHours * 60 + newMinutes - (oldHours * 60 + oldMinutes);
  }

  getAdvancedAvailabilityTone(): 'green' | 'yellow' | 'red' | 'unknown' {
    const gap = this.getAdvancedAvailabilityGapMinutes();
    if (gap === null) return 'unknown';
    if (gap < 120) return 'red';
    return gap < 240 ? 'yellow' : 'green';
  }

  getAdvancedAvailabilityLabel(): string {
    const gap = this.getAdvancedAvailabilityGapMinutes();
    if (gap === null) return 'No se puede comprobar la disponibilidad sin ambos horarios.';
    if (gap < 0) return `Los horarios se pisan por ${this.formatAdvancedDuration(Math.abs(gap))}`;
    return `${this.formatAdvancedDuration(gap)} disponibles para preparar el departamento`;
  }

  hasAdvancedAvailabilityOverlap(): boolean {
    const gap = this.getAdvancedAvailabilityGapMinutes();
    return gap !== null && gap < 0;
  }

  hasAdvancedShortCleaningMargin(): boolean {
    const gap = this.getAdvancedAvailabilityGapMinutes();
    return gap !== null && gap >= 0 && gap < 240;
  }

  getAdvancedArrivalTotal(): number {
    return this.advancedArrivalScenario() === 'early' ? 320000 : 240000;
  }

  getAdvancedArrivalDescription(): string {
    switch (this.advancedArrivalScenario()) {
      case 'early': return 'Llegada un día antes: se agrega una noche de $80.000.';
      case 'late': return 'Llegada un día después: se conserva el total pactado.';
      default: return 'Llegada en la fecha reservada: no cambia el precio.';
    }
  }

  private formatAdvancedDuration(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes === 0 ? `${hours} h` : `${hours} h ${remainingMinutes} min`;
  }

  // ==========================================
  // WELCOME SECTION
  // ==========================================

  startInteractiveFlow(): void {
    this.tutorialService.resetAll();
    this.dateController.resetToReal();
    this.closeLocationMap();
    this.complexForm.set({ nombre: '', ubicacion: '', descripcion: '', latitud: null, longitud: null });
    this.departmentForm.set({
      nombre: '', numeroHabitaciones: 1, precioPorNoche: 10000,
      baseCalculoSenia: 'RESERVATION_TOTAL', porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 0, tamanoM2: 50, incluyeCochera: true,
      incluyeDesayuno: false, tieneCocina: false, tieneWifi: true,
      tienePileta: false, complexId: 0
    });
    this.reservationForm.set({
      firstName: '', lastName: '', documentNumber: '', phoneNumber: '',
      cantidadPersonas: 1, cantidadVehiculos: 0,
      fechaCheckIn: this.dateController.getDateStrOffset(0),
      fechaCheckOut: this.dateController.getDateStrOffset(1),
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: 1, departmentId: 0, tipoSenia: 'PERCENTAGE', precioTotal: 0, montoSenia: 0
    });
    this.tenantForms.set([this.emptyTenantForm()]);
    this.foundTenantForms.set({});
    this.useReservanteAsTenant.set(false);
    this.checkoutForm.set({
      fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr(),
      comentariosCheckOut: '', estadoDepartamento: 'GOOD',
      classificationScore: 0, classificationReviewComment: ''
    });
    this.selectedComplexId.set(0);
    this.selectedDepartmentId.set(0);
    this.selectedReservationId.set(0);
    this.selectedStayId.set(0);
    this.reservationFilters.set(new Set());
    this.stayFilters.set(new Set());
    this.tenantDocumentSearch.set('');
    this.tenantNameSearch.set('');
    this.tenantDocumentFilter.set('');
    this.tenantNameFilter.set('');
    this.selectedTenantId.set(null);
    this.complexPanelSuccess.set('');
    this.departmentPanelSuccess.set('');
    this.departmentPanelError.set('');
    this.reservationPanelSuccess.set('');
    this.reservationPanelError.set('');
    this.editingDepartmentId.set(null);
    this.showPauseConfirmation.set(false);
    this.deleteDepartmentTarget.set(null);
    this.showDepositModal.set(false);
    this.showCancelReservationModal.set(false);
    this.showAvailabilityModal.set(false);
    this.availabilityCandidates.set([]);
    this.availabilityActiveStay.set(null);
    this.availabilitySource.set(null);
    this.showCheckoutPaymentReminder.set(false);
    this.showCheckoutClassificationReminder.set(false);
    this.showTenantCountModal.set(false);
    this.checkInPaymentAmount.set(0);
    this.reservationPriceManuallyModified = false;
    this.reservationDepositManuallyModified = false;
    this.calculateReservationPricing();
    this.flowStep.set(0);
    this.navigate('flow');
    this.showInfoModal(
      ' ¡Comencemos!',
      'Vamos a recorrer todo el flujo de Nido Sereno paso a paso.\n\n' +
      '1️⃣ Primero crearemos un COMPLEJO (tu propiedad)\n' +
      '2️⃣ Luego agregaremos DEPARTAMENTOS para alquilar\n' +
      '3️⃣ Crearemos una RESERVA con datos de un reservante\n' +
      '4️⃣ Haremos CHECK-IN cuando lleguen\n' +
      '5️⃣ Finalmente haremos CHECK-OUT y calificaremos al reservante\n\n' +
      'En cada paso, los campos se prellenarán con datos de ejemplo, pero podés editarlos.\n\n' +
      '¡Empecemos!'
    );
  }

  // ==========================================
  // FLOW: CREATE COMPLEX
  // ==========================================

  autoFillComplexForm(): void {
    const filled = this.tutorialService.autoFillComplex();
    this.complexForm.update(form => ({ ...form, ...filled }));
  }

  autoFillComplexPanel(): void {
    if (this.isResolvingLocation()) return;
    this.autoFillComplexForm();
    this.complexPanelSuccess.set('');
  }

  createComplex(): void {
    const form = this.complexForm();
    if (!form.nombre || !form.ubicacion) {
      this.showInfoModal(' Campos requeridos', 'Completá al menos el nombre y la ubicación del complejo.');
      return;
    }
    const complex = this.tutorialService.createComplex(form.nombre, form.ubicacion, form.descripcion, form.latitud, form.longitud);
    this.selectedComplexId.set(complex.id);
    this.flowStep.set(1);

    this.showInfoModal(
      ' ¡Complejo creado!',
      `Se creó el complejo "${complex.nombre}" en ${complex.ubicacion}.\n\n` +
      'Un COMPLEJO es tu propiedad: puede ser un hotel, un conjunto de departamentos, o cualquier lugar que alquilás.\n\n' +
      'Ahora vamos a agregar DEPARTAMENTOS dentro de este complejo.\n\n' +
      ' Hacé clic en "Siguiente: Crear Departamento"'
    );
  }

  createComplexFromPanel(): void {
    const form = this.complexForm();
    if (!form.nombre.trim() || !form.ubicacion.trim()) {
      this.complexPanelSuccess.set('Completá el nombre y la ubicación del complejo.');
      return;
    }
    if (this.isResolvingLocation()) return;
    this.tutorialService.createComplex(form.nombre.trim(), form.ubicacion.trim(), form.descripcion.trim(), form.latitud, form.longitud);
    this.complexForm.set({ nombre: '', ubicacion: '', descripcion: '', latitud: null, longitud: null });
    this.locationStatus.set('Escribí una dirección o elegí un punto en el mapa.');
    this.complexPanelSuccess.set('Complejo creado correctamente.');
  }

  selectDepartmentFilter(filter: 'ALL' | TutorialDepartmentFilter): void {
    this.departmentFilter.set(filter);
    if (filter === 'ALL') this.selectedComplexIds.set(new Set());
  }

  toggleComplexFilter(complexId: number): void {
    const selected = new Set(this.selectedComplexIds());
    if (selected.has(complexId)) selected.delete(complexId);
    else selected.add(complexId);
    this.selectedComplexIds.set(selected);
  }

  autoFillDepartmentPanel(): void {
    const complexId = this.departmentForm().complexId || this.complexes()[0]?.id || 0;
    const filled = this.tutorialService.autoFillDepartment(complexId);
    this.departmentForm.set({
      ...filled,
      complexId
    });
    this.departmentPanelError.set('');
  }

  editDepartment(department: TutorialDepartment): void {
    this.editingDepartmentId.set(department.id);
    this.departmentPanelError.set('');
    this.departmentPanelSuccess.set('');
    this.departmentForm.set({
      nombre: department.nombre,
      numeroHabitaciones: department.numeroHabitaciones,
      precioPorNoche: department.precioPorNoche,
      baseCalculoSenia: department.baseCalculoSenia,
      porcentajeSeniaRequerida: department.porcentajeSeniaRequerida,
      montoSeniaRequerida: department.montoSeniaRequerida,
      tamanoM2: department.tamanoM2,
      incluyeCochera: department.incluyeCochera,
      incluyeDesayuno: department.incluyeDesayuno,
      tieneCocina: department.tieneCocina,
      tieneWifi: department.tieneWifi,
      tienePileta: department.tienePileta,
      complexId: department.complexId
    });
  }

  cancelDepartmentEdit(): void {
    this.editingDepartmentId.set(null);
    this.departmentPanelError.set('');
    this.departmentPanelSuccess.set('');
    this.departmentForm.set({
      nombre: '',
      numeroHabitaciones: 1,
      precioPorNoche: 10000,
      baseCalculoSenia: 'RESERVATION_TOTAL',
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 0,
      tamanoM2: 50,
      incluyeCochera: true,
      incluyeDesayuno: false,
      tieneCocina: false,
      tieneWifi: true,
      tienePileta: false,
      complexId: 0
    });
  }

  createDepartmentFromPanel(): void {
    const form = this.departmentForm();
    if (!form.nombre.trim() || form.complexId === 0 || form.precioPorNoche <= 0
      || form.numeroHabitaciones < 1 || form.tamanoM2 <= 0) {
      this.departmentPanelError.set('Completá los datos requeridos y seleccioná un complejo.');
      return;
    }
    if (form.montoSeniaRequerida < 0 || form.montoSeniaRequerida > form.precioPorNoche) {
      this.departmentPanelError.set('El monto fijo de seña no puede superar el precio de una noche.');
      return;
    }
    if (form.porcentajeSeniaRequerida < 0 || form.porcentajeSeniaRequerida > 100) {
      this.departmentPanelError.set('El porcentaje debe estar entre 0 y 100.');
      return;
    }

    const request = {
      nombre: form.nombre.trim(),
      numeroHabitaciones: form.numeroHabitaciones,
      precioPorNoche: form.precioPorNoche,
      porcentajeSeniaRequerida: form.porcentajeSeniaRequerida,
      montoSeniaRequerida: form.montoSeniaRequerida,
      baseCalculoSenia: form.baseCalculoSenia,
      tamanoM2: form.tamanoM2,
      incluyeCochera: form.incluyeCochera,
      incluyeDesayuno: form.incluyeDesayuno,
      tieneCocina: form.tieneCocina,
      tieneWifi: form.tieneWifi,
      tienePileta: form.tienePileta,
      complexId: form.complexId
    };

    const editingId = this.editingDepartmentId();
    if (editingId !== null) {
      if (!this.tutorialService.updateDepartment(editingId, request)) {
        this.departmentPanelError.set('No se pudo actualizar el departamento.');
        return;
      }
      this.cancelDepartmentEdit();
      this.departmentPanelSuccess.set('Departamento actualizado correctamente.');
      return;
    }
    this.tutorialService.createDepartment(request);
    this.departmentPanelSuccess.set('Departamento creado correctamente.');
    this.departmentPanelError.set('');
  }

  openPauseConfirmation(department: TutorialDepartment): void {
    if (department.pausado) return;
    if (this.tutorialService.hasActiveStay(department.id)) {
      this.departmentPanelError.set('No se puede pausar: hay una estadía ocupando el departamento.');
      return;
    }
    this.pauseTarget.set(department);
    this.showPauseConfirmation.set(true);
  }

  closePauseConfirmation(): void {
    this.showPauseConfirmation.set(false);
    this.pauseTarget.set(null);
  }

  confirmPause(): void {
    const department = this.pauseTarget();
    if (!department) return;
    if (!this.tutorialService.setDepartmentPaused(department.id, true)) {
      this.departmentPanelError.set('No se pudo pausar el departamento.');
      this.closePauseConfirmation();
      return;
    }
    this.departmentPanelSuccess.set(`Departamento "${department.nombre}" pausado.`);
    this.closePauseConfirmation();
  }

  resumeDepartment(department: TutorialDepartment): void {
    if (this.tutorialService.setDepartmentPaused(department.id, false)) {
      this.departmentPanelSuccess.set(`Departamento "${department.nombre}" reactivado.`);
      this.departmentPanelError.set('');
    }
  }


  requestDeleteDepartment(department: TutorialDepartment): void {
    this.deleteDepartmentTarget.set(department);
  }

  closeDeleteDepartmentConfirmation(): void {
    this.deleteDepartmentTarget.set(null);
  }

  confirmDeleteDepartment(): void {
    const department = this.deleteDepartmentTarget();
    if (!department) return;
    if (!this.tutorialService.deleteDepartment(department.id)) {
      this.departmentPanelError.set('No se puede eliminar: el departamento tiene reservas o estadías asociadas.');
      this.closeDeleteDepartmentConfirmation();
      return;
    }
    if (this.editingDepartmentId() === department.id) this.cancelDepartmentEdit();
    this.departmentPanelSuccess.set(`Departamento "${department.nombre}" eliminado.`);
    this.departmentPanelError.set('');
    this.closeDeleteDepartmentConfirmation();
  }

  // ==========================================
  // FLOW: CREATE DEPARTMENT
  // ==========================================

  autoFillDepartmentForm(): void {
    const filled = this.tutorialService.autoFillDepartment(this.selectedComplexId());
    this.departmentForm.set({
      ...filled,
      complexId: this.selectedComplexId()
    });
  }

  createDepartment(): void {
    const form = this.departmentForm();
    if (!form.nombre || form.complexId === 0 || form.precioPorNoche <= 0 || form.numeroHabitaciones < 1 || form.tamanoM2 <= 0) {
      this.showInfoModal(' Campos requeridos', 'Completá el nombre, las habitaciones, el precio, el tamaño y seleccioná un complejo.');
      return;
    }
    if (form.montoSeniaRequerida < 0 || form.montoSeniaRequerida > form.precioPorNoche) {
      this.showInfoModal(' Seña mínima inválida', 'El monto fijo debe ser igual o menor al precio de una noche.');
      return;
    }
    if (form.porcentajeSeniaRequerida < 0 || form.porcentajeSeniaRequerida > 100) {
      this.showInfoModal(' Seña mínima inválida', 'El porcentaje debe estar entre 0 y 100.');
      return;
    }
    const dept = this.tutorialService.createDepartment(form);
    this.selectedDepartmentId.set(dept.id);
    this.flowStep.set(2);

    this.showInfoModal(
      ' ¡Departamento creado!',
      `Se creó el departamento "${dept.nombre}" en el complejo "${dept.complejoNombre}".\n\n` +
      `Precio por noche: $${dept.precioPorNoche.toLocaleString('es-AR')}\n` +
      `Habitaciones: ${dept.numeroHabitaciones} | Tamaño: ${dept.tamanoM2}m²\n\n` +
      `Cocina: ${dept.tieneCocina ? 'Sí' : 'No'}\n\n` +
      'Un DEPARTAMENTO es una unidad alquilable dentro de tu complejo.\n\n' +
      'Ahora vamos a crear una RESERVA para este departamento.\n\n' +
      ' Hacé clic en "Siguiente: Crear Reserva"'
    );
  }

  // ==========================================
  // FLOW: CREATE RESERVATION
  // ==========================================

  autoFillReservationForm(): void {
    const filled = this.tutorialService.autoFillReservation();
    const checkIn = this.dateController.getDateStrOffset(0);
    const checkOut = this.dateController.getDateStrOffset(1);
    this.reservationPriceManuallyModified = false;
    this.reservationDepositManuallyModified = false;

    this.reservationForm.set({
      ...filled,
      fechaCheckIn: checkIn,
      fechaCheckOut: checkOut,
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: 1,
      departmentId: this.selectedDepartmentId(),
      tipoSenia: this.getDefaultDepositType(this.departments().find(item => item.id === this.selectedDepartmentId())),
      precioTotal: 0,
      montoSenia: 0
    });
    this.calculateReservationPricing();
  }

  createReservation(): void {
    const form = this.reservationForm();
    if (!form.firstName || !form.lastName || !form.documentNumber || !form.phoneNumber || !form.fechaCheckIn || !form.fechaCheckOut || form.departmentId === 0 || form.cantidadPersonas < 1 || form.cantidadVehiculos < 0) {
      this.showInfoModal(' Campos requeridos', 'Completá los datos obligatorios del reservante, fechas, personas y departamento.');
      return;
    }
    if (this.departments().find(department => department.id === form.departmentId)?.pausado) {
      this.showInfoModal('Departamento pausado', 'No se pueden crear nuevas reservas mientras el departamento esté pausado. Las reservas existentes siguen vigentes.');
      return;
    }
    const scheduleError = this.getReservationScheduleError(form);
    if (scheduleError) {
      this.showInfoModal(' Revisá las fechas y horarios', scheduleError);
      return;
    }
    if (this.openAvailabilityReview('flow')) return;
    this.persistTutorialReservation('flow');
  }

  private persistTutorialReservation(source: 'flow' | 'panel'): void {
    const form = this.reservationForm();
    const reservation = this.tutorialService.createReservation({
      ...form,
      horaCheckInPlaneada: form.incluirHorarios ? form.horaCheckInPlaneada : null,
      horaCheckOutPlaneada: form.incluirHorarios ? form.horaCheckOutPlaneada : null
    });
    if (source === 'panel') {
      this.reservationPanelSuccess.set('Reserva creada correctamente.');
      this.reservationPanelError.set('');
      this.closeAvailabilityReview();
      return;
    }
    this.selectedReservationId.set(reservation.id);
    this.flowStep.set(3);

    this.showInfoModal(
      ' ¡Reserva creada!',
      `Se creó la reserva para ${form.firstName} ${form.lastName}.\n\n` +
      `Check-in: ${form.fechaCheckIn}\n` +
      `Check-out: ${form.fechaCheckOut}\n` +
      `Precio total: $${form.precioTotal.toLocaleString('es-AR')}\n` +
      `Señal: $${form.montoSenia.toLocaleString('es-AR')}\n\n` +
      `Seña mínima para confirmar: $${(this.getReservationMinimumDeposit() ?? 0).toLocaleString('es-AR')}\n` +
      `Estado actual: ${this.getReservationStatusLabel(reservation.estado)}.\n\n` +
      'Regla: si la seña queda por debajo del mínimo, la reserva queda Pendiente. Cuando alcanza o supera el mínimo, queda Confirmada.\n\n' +
      'Ahora simularemos el CHECK-IN cuando el reservante llega.\n\n' +
      ' Hacé clic en "Siguiente: Check-In"'
    );

    // Prepare the date controller highlight for the next step
    this.prepareCheckIn();
  }

  createReservationFromPanel(): void {
    const form = this.reservationForm();
    if (!form.firstName.trim() || !form.lastName.trim() || !form.documentNumber.trim() || !form.phoneNumber.trim()
      || !form.fechaCheckIn || !form.fechaCheckOut || form.departmentId === 0
      || form.cantidadPersonas < 1 || form.cantidadVehiculos < 0) {
      this.reservationPanelError.set('Revisá los datos obligatorios y las fechas de la reserva.');
      return;
    }
    const scheduleError = this.getReservationScheduleError(form);
    if (scheduleError) {
      this.reservationPanelError.set(scheduleError);
      return;
    }
    if (this.departments().find(department => department.id === form.departmentId)?.pausado) {
      this.reservationPanelError.set('No se pueden crear nuevas reservas mientras el departamento esté pausado.');
      return;
    }
    if (this.openAvailabilityReview('panel')) return;
    this.persistTutorialReservation('panel');
  }

  getReservationScheduleError(form: ReturnType<typeof this.reservationForm>): string {
    if (form.fechaCheckOut < form.fechaCheckIn) return 'El check-out debe ser posterior al check-in.';
    if (form.incluirHorarios && (!form.horaCheckInPlaneada || !form.horaCheckOutPlaneada)) {
      return 'Ingresá las horas planeadas de llegada y salida, o desactivá la opción de horarios.';
    }
    if (form.fechaCheckIn !== form.fechaCheckOut) return '';
    if (!form.incluirHorarios) return 'Una reserva del mismo día requiere horarios planeados de llegada y salida.';
    if (form.horaCheckOutPlaneada <= form.horaCheckInPlaneada) return 'Para una reserva del mismo día, la hora de salida debe ser posterior a la de llegada.';
    return '';
  }

  private openAvailabilityReview(source: 'flow' | 'panel'): boolean {
    const form = this.reservationForm();
    const conflicts = this.tutorialService.findReservationDateConflicts(form.departmentId, form.fechaCheckIn, form.fechaCheckOut);
    const activeStay = this.tutorialService.findActiveReservationForDepartment(form.departmentId);
    if (conflicts.length === 0 && !activeStay) return false;
    const reservationsToReview = activeStay && !conflicts.some(reservation => reservation.id === activeStay.id)
      ? [...conflicts, activeStay]
      : conflicts;
    this.availabilityActiveStay.set(activeStay);
    this.availabilityCandidates.set(reservationsToReview.map(reservation => ({
      reservation,
      checkInTime: reservation.horaCheckInPlaneada || '',
      checkOutTime: reservation.horaCheckOutPlaneada || ''
    })));
    this.availabilitySource.set(source);
    this.reservationForm.update(current => ({ ...current, incluirHorarios: true }));
    this.showAvailabilityModal.set(true);
    return true;
  }

  get availabilityHasMissingTimes(): boolean {
    const form = this.reservationForm();
    return !form.horaCheckInPlaneada || !form.horaCheckOutPlaneada
      || this.availabilityCandidates().some(candidate =>
        (!candidate.checkInTime || !candidate.checkOutTime)
        && candidate.reservation.estado !== 'PENDING'
        && candidate.reservation.estado !== 'CONFIRMED');
  }

  get availabilityAssessments(): TutorialAvailabilityAssessment[] {
    if (this.availabilityHasMissingTimes) return [];
    const form = this.reservationForm();
    const requestedStart = this.dateTimeMinutes(form.fechaCheckIn, form.horaCheckInPlaneada);
    const requestedEnd = this.dateTimeMinutes(form.fechaCheckOut, form.horaCheckOutPlaneada);
    return this.availabilityCandidates().map(candidate => {
      const reservation = candidate.reservation;
      const existingStart = this.dateTimeMinutes(reservation.fechaCheckIn, candidate.checkInTime);
      const existingEnd = this.dateTimeMinutes(reservation.fechaCheckOut, candidate.checkOutTime);
      const overlaps = requestedStart < existingEnd && requestedEnd > existingStart;
      let gapMinutes: number | null = null;
      if (!overlaps && reservation.fechaCheckOut === form.fechaCheckIn) gapMinutes = requestedStart - existingEnd;
      if (!overlaps && form.fechaCheckOut === reservation.fechaCheckIn) gapMinutes = existingStart - requestedEnd;
      return { candidate, overlaps, gapMinutes };
    });
  }

  get availabilityIsBlocked(): boolean {
    return !!this.availabilityActiveStay() || this.availabilityHasMissingTimes
      || this.availabilityAssessments.some(item => item.overlaps);
  }

  getAvailabilityMarginClass(assessment: TutorialAvailabilityAssessment): string {
    if (assessment.overlaps || assessment.gapMinutes === null || assessment.gapMinutes < 120) return 'border-red-300 bg-red-50 text-red-800';
    if (assessment.gapMinutes < 240) return 'border-amber-300 bg-amber-50 text-amber-900';
    return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }

  formatAvailabilityMargin(minutes: number | null): string {
    if (minutes === null) return 'No se pudo calcular';
    if (minutes < 0) return 'Los horarios se superponen';
    const hours = Math.floor(minutes / 60);
    const remaining = minutes % 60;
    return remaining ? `${hours} h ${remaining} min` : `${hours} h`;
  }

  closeAvailabilityReview(): void {
    this.showAvailabilityModal.set(false);
    this.availabilityCandidates.set([]);
    this.availabilityActiveStay.set(null);
    this.availabilitySource.set(null);
  }

  confirmAvailabilityReview(): void {
    if (this.availabilityIsBlocked) return;
    const form = this.reservationForm();
    const scheduleError = this.getReservationScheduleError(form);
    if (scheduleError) {
      if (this.availabilitySource() === 'panel') this.reservationPanelError.set(scheduleError);
      else this.showInfoModal(' Revisá las fechas y horarios', scheduleError);
      return;
    }
    for (const candidate of this.availabilityCandidates()) {
      if (candidate.checkInTime === candidate.reservation.horaCheckInPlaneada
        && candidate.checkOutTime === candidate.reservation.horaCheckOutPlaneada) continue;
      if (candidate.reservation.estado !== 'PENDING' && candidate.reservation.estado !== 'CONFIRMED') {
        this.showInfoModal('No se pueden completar esos horarios', `La reserva de ${candidate.reservation.firstName} ${candidate.reservation.lastName} ya no admite cambios de horario.`);
        return;
      }
      if (!this.tutorialService.updateReservationSchedule(candidate.reservation.id, candidate.checkInTime, candidate.checkOutTime)) {
        this.showInfoModal('No se pudieron guardar los horarios', 'Revisá que ambas horas estén completas y que el horario corresponda a una reserva que todavía no inició.');
        return;
      }
    }
    const source = this.availabilitySource();
    this.closeAvailabilityReview();
    if (source) this.persistTutorialReservation(source);
  }

  private dateTimeMinutes(date: string, time: string): number {
    const [year, month, day] = date.split('-').map(Number);
    const [hours, minutes] = time.split(':').map(Number);
    return Date.UTC(year, month - 1, day) / 60_000 + hours * 60 + minutes;
  }

  autoFillReservationPanel(): void {
    const department = this.departments().find(item => !item.pausado);
    if (!department) {
      this.reservationPanelError.set('No hay departamentos activos para reservar; creá uno o reactivá uno pausado.');
      return;
    }
    const filled = this.tutorialService.autoFillReservation();
    this.reservationPriceManuallyModified = false;
    this.reservationDepositManuallyModified = false;
    this.reservationForm.set({
      ...filled,
      fechaCheckIn: this.dateController.getDateStrOffset(0),
      fechaCheckOut: this.dateController.getDateStrOffset(1),
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: 1,
      departmentId: department.id,
      tipoSenia: this.getDefaultDepositType(department),
      precioTotal: 0,
      montoSenia: 0
    });
    this.calculateReservationPricing();
    this.reservationPanelError.set('');
  }

  isReservationArriving(reservation: TutorialReservation): boolean {
    return (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED')
      && reservation.fechaCheckIn >= this.simulatedDateStr();
  }

  isReservationInStay(reservation: TutorialReservation): boolean {
    return this.stays().some(stay => stay.reservationId === reservation.id && stay.status === 'ACTIVE');
  }

  isDepartmentOccupiedForPause(department: TutorialDepartment): boolean {
    return this.tutorialService.hasActiveStay(department.id);
  }

  isPausedFutureReservation(reservation: TutorialReservation): boolean {
    const department = this.departments().find(item => item.id === reservation.departmentId);
    return !!department?.pausado
      && reservation.fechaCheckIn >= this.simulatedDateStr()
      && reservation.estado !== 'CANCELLED'
      && !this.isReservationInStay(reservation);
  }

  toggleReservationFilter(filter: TutorialReservationFilter): void {
    const selected = new Set(this.reservationFilters());
    if (selected.has(filter)) selected.delete(filter);
    else selected.add(filter);
    this.reservationFilters.set(selected);
  }

  showAllReservations(): void {
    this.reservationFilters.set(new Set());
  }

  getReservationMinimumForRecord(reservation: TutorialReservation): number {
    const department = this.departments().find(item => item.id === reservation.departmentId);
    if (!department) return 0;
    const type = reservation.tipoSenia || this.getDefaultDepositType(department);
    return type === 'FIXED_AMOUNT'
      ? department.montoSeniaRequerida
      : Math.round(reservation.precioTotal * department.porcentajeSeniaRequerida / 100);
  }

  private getDefaultDepositType(department?: TutorialDepartment): 'PERCENTAGE' | 'FIXED_AMOUNT' {
    return department?.baseCalculoSenia === 'NIGHT_PRICE' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
  }

  getFixedDepositPercentage(): number | null {
    const form = this.departmentForm();
    if (!Number.isFinite(form.precioPorNoche) || form.precioPorNoche <= 0) return null;
    return form.montoSeniaRequerida / form.precioPorNoche * 100;
  }

  getReservationDepositRemaining(reservation: TutorialReservation): number {
    return Math.max(this.getReservationMinimumForRecord(reservation) - reservation.montoSenia, 0);
  }

  openDepositModal(reservation: TutorialReservation): void {
    if (reservation.estado !== 'PENDING') return;
    this.depositReservation.set(reservation);
    this.depositAmount.set(null);
    this.depositError.set('');
    this.showDepositModal.set(true);
  }

  closeDepositModal(): void {
    this.showDepositModal.set(false);
    this.depositReservation.set(null);
    this.depositAmount.set(null);
    this.depositError.set('');
  }

  confirmReservationDeposit(): void {
    const reservation = this.depositReservation();
    const amount = Number(this.depositAmount());
    if (!reservation || !Number.isFinite(amount) || amount <= 0) {
      this.depositError.set('Ingresá un importe mayor que cero.');
      return;
    }
    if (!this.tutorialService.registerReservationDeposit(reservation.id, amount)) {
      this.depositError.set('No se pudo registrar el pago. Revisá el estado y el saldo pendiente.');
      return;
    }
    this.reservationPanelSuccess.set('Pago de seña registrado correctamente.');
    this.reservationPanelError.set('');
    this.closeDepositModal();
  }

  openCancelReservationConfirmation(reservation: TutorialReservation): void {
    if (reservation.estado !== 'PENDING' && reservation.estado !== 'CONFIRMED') return;
    this.cancelReservationTarget.set(reservation);
    this.showCancelReservationModal.set(true);
  }

  closeCancelReservationConfirmation(): void {
    this.showCancelReservationModal.set(false);
    this.cancelReservationTarget.set(null);
  }

  confirmCancelReservation(): void {
    const reservation = this.cancelReservationTarget();
    if (!reservation || !this.tutorialService.cancelReservation(reservation.id)) return;
    this.reservationPanelSuccess.set('Reserva cancelada. El monto abonado queda en el historial.');
    this.reservationPanelError.set('');
    this.closeCancelReservationConfirmation();
  }

  toggleStayFilter(filter: TutorialStayFilter): void {
    const selected = new Set(this.stayFilters());
    if (selected.has(filter)) selected.delete(filter);
    else selected.add(filter);
    this.stayFilters.set(selected);
  }

  showAllStays(): void {
    this.stayFilters.set(new Set());
  }

  clearTenantSearch(): void {
    this.tenantDocumentSearch.set('');
    this.tenantNameSearch.set('');
    this.tenantDocumentFilter.set('');
    this.tenantNameFilter.set('');
    this.selectedTenantId.set(null);
  }

  searchTenants(): void {
    this.tenantDocumentFilter.set(this.tenantDocumentSearch());
    this.tenantNameFilter.set(this.tenantNameSearch());
  }

  showTenantClassifications(tenant: TutorialTenant): void {
    this.selectedTenantId.set(tenant.id);
  }

  getSelectedTenantName(): string {
    const tenant = this.tenants().find(item => item.id === this.selectedTenantId());
    return tenant ? `${tenant.firstName} ${tenant.lastName}` : '';
  }

  closeTenantClassifications(): void {
    this.selectedTenantId.set(null);
  }

  openStayCheckOut(stayOrRow: TutorialStay | TutorialStayRow): void {
    const actualStay = 'actualStayId' in stayOrRow
      ? this.stays().find(item => item.id === stayOrRow.actualStayId)
      : stayOrRow;
    if (!actualStay || actualStay.status !== 'ACTIVE') return;
    this.selectedStayId.set(actualStay.id);
    this.checkoutPaymentAmount.set(0);
    this.checkoutDebtComment.set('');
    this.checkoutPaymentError.set('');
    this.checkoutForm.update(form => ({
      ...form,
      fechaHoraCheckOutReal: this.dateController.simulatedDateTimeStr(),
      comentariosCheckOut: '',
      estadoDepartamento: 'GOOD',
      classificationScore: 0,
      classificationReviewComment: ''
    }));
  }

  cancelStayCheckOut(): void {
    this.selectedStayId.set(0);
    this.showCheckoutClassificationReminder.set(false);
    this.showCheckoutPaymentReminder.set(false);
  }

  getSelectedCheckoutStay(): TutorialStay | null {
    return this.stays().find(stay => stay.id === this.selectedStayId()) || null;
  }

  getCheckoutOutstandingAmount(): number {
    const stay = this.getSelectedCheckoutStay();
    return stay ? Math.max(stay.precioTotal - stay.montoPagado, 0) : 0;
  }

  getCheckoutRemainingAfterPayment(): number {
    return Math.max(this.getCheckoutOutstandingAmount() - Number(this.checkoutPaymentAmount() || 0), 0);
  }

  closeCheckoutPaymentReminder(): void {
    this.showCheckoutPaymentReminder.set(false);
    this.checkoutPaymentError.set('');
  }

  confirmCheckoutPaymentReminder(): void {
    const stay = this.getSelectedCheckoutStay();
    const amount = Number(this.checkoutPaymentAmount() || 0);
    const outstanding = this.getCheckoutOutstandingAmount();
    if (!stay || !Number.isFinite(amount) || amount < 0 || amount > outstanding) {
      this.checkoutPaymentError.set('El pago debe estar entre cero y el saldo pendiente.');
      return;
    }
    if (this.getCheckoutRemainingAfterPayment() > 0.01 && !this.checkoutDebtComment().trim()) {
      this.checkoutPaymentError.set('Explicá por qué queda un saldo impago antes de cerrar la estadía.');
      return;
    }
    const remaining = this.getCheckoutRemainingAfterPayment();
    if (amount > 0 && !this.tutorialService.registerStayPayment(stay.id, amount)) {
      this.checkoutPaymentError.set('No se pudo registrar el pago. Revisá el saldo pendiente.');
      return;
    }
    if (remaining > 0.01 && this.checkoutDebtComment().trim()) {
      const debtNote = `Motivo del saldo impago: ${this.checkoutDebtComment().trim()}`;
      this.checkoutForm.update(form => ({
        ...form,
        comentariosCheckOut: form.comentariosCheckOut.trim()
          ? `${form.comentariosCheckOut.trim()}\n${debtNote}`
          : debtNote
      }));
      this.checkoutDebtComment.set('');
    }
    this.closeCheckoutPaymentReminder();
    this.requestCheckOutClassification();
  }


  requestTenantCountChange(change: -1 | 1): void {
    const currentCount = this.tenantForms().length;
    const nextCount = currentCount + change;
    if (nextCount < 1) return;
    this.pendingTenantRemovalIndex.set(change < 0 ? currentCount - 1 : null);
    this.pendingTenantCount.set(nextCount);
    this.showTenantCountModal.set(true);
  }

  requestTenantRemoval(index: number): void {
    if (this.tenantForms().length <= 1) return;
    this.pendingTenantRemovalIndex.set(index);
    this.pendingTenantCount.set(this.tenantForms().length - 1);
    this.showTenantCountModal.set(true);
  }

  confirmTenantCountChange(): void {
    const targetCount = this.pendingTenantCount();
    const current = this.tenantForms();
    if (targetCount > current.length) {
      const additions = Array.from({ length: targetCount - current.length }, () => this.emptyTenantForm());
      this.tenantForms.set([...current, ...additions]);
    } else {
      const removalIndex = this.pendingTenantRemovalIndex();
      this.tenantForms.set(removalIndex === null
        ? current.slice(0, targetCount)
        : current.filter((_, index) => index !== removalIndex));
    }
    this.foundTenantForms.update(found => Object.fromEntries(
      Object.entries(found).filter(([index]) => Number(index) < targetCount)
    ));
    this.pendingTenantRemovalIndex.set(null);
    this.showTenantCountModal.set(false);
  }

  cancelTenantCountChange(): void {
    this.pendingTenantRemovalIndex.set(null);
    this.showTenantCountModal.set(false);
  }

  getReservedPersonCount(): number {
    return this.reservations().find(reservation => reservation.id === this.selectedReservationId())?.cantidadPersonas || 0;
  }

  getSelectedReservation(): TutorialReservation | null {
    return this.reservations().find(reservation => reservation.id === this.selectedReservationId()) || null;
  }

  onUseReservanteAsTenant(): void {
    const reservation = this.getSelectedReservation();
    if (!reservation) return;
    const useReservante = !this.useReservanteAsTenant();
    this.useReservanteAsTenant.set(useReservante);
    const forms = [...this.tenantForms()];
    if (useReservante) {
      forms[0] = {
        documentNumber: reservation.documentNumber || '',
        firstName: reservation.firstName || '',
        lastName: reservation.lastName || '',
        email: '',
        phoneNumber: reservation.phoneNumber || '',
        dateOfBirth: ''
      };
    } else {
      forms[0] = this.emptyTenantForm();
    }
    this.tenantForms.set(forms);
    const foundTenant = this.tenants().find(tenant => tenant.documentNumber === reservation.documentNumber) || null;
    this.foundTenantForms.update(found => ({ ...found, 0: foundTenant }));
  }

  getTenantHostedComplexes(tenantId: number): Array<{ nombre: string; ubicacion: string }> {
    const visitedComplexIds = new Set(this.stays()
      .filter(stay => stay.tenants.some(tenant => tenant.id === tenantId))
      .map(stay => this.departments().find(department => department.id === stay.departmentId)?.complexId)
      .filter((id): id is number => id !== undefined));
    return this.complexes().filter(complex => visitedComplexIds.has(complex.id))
      .map(complex => ({ nombre: complex.nombre, ubicacion: complex.ubicacion }));
  }

  getCheckInPaymentRemaining(): number {
    const reservation = this.reservations().find(item => item.id === this.selectedReservationId());
    return reservation ? Math.max(reservation.precioTotal - reservation.montoSenia, 0) : 0;
  }

  // ==========================================
  // FLOW: CHECK-IN
  // ==========================================

  autoFillTenantForm(index = 0): void {
    const filled = this.tutorialService.autoFillTenant();
    const forms = [...this.tenantForms()];
    forms[index] = filled;
    this.tenantForms.set(forms);
    this.foundTenantForms.update(found => ({ ...found, [index]: null }));
  }

  setTenantFormField(index: number, field: keyof TutorialTenantForm, value: string): void {
    this.tenantForms.update(forms => forms.map((form, formIndex) => formIndex === index
      ? { ...form, [field]: value }
      : form));
    if (field === 'documentNumber') {
      const tenant = this.tenants().find(item => item.documentNumber === value.trim()) || null;
      this.foundTenantForms.update(found => ({ ...found, [index]: tenant }));
    }
  }

  useFoundTenant(index: number): void {
    const tenant = this.foundTenantForms()[index];
    if (!tenant) return;
    const forms = [...this.tenantForms()];
    forms[index] = {
      documentNumber: tenant.documentNumber,
      firstName: tenant.firstName,
      lastName: tenant.lastName,
      email: tenant.email,
      phoneNumber: tenant.phoneNumber,
      dateOfBirth: tenant.dateOfBirth
    };
    this.tenantForms.set(forms);
  }

  dismissFoundTenant(index: number): void {
    this.foundTenantForms.update(found => ({ ...found, [index]: null }));
  }

  hasTenantDataMismatch(index: number): boolean {
    const tenant = this.foundTenantForms()[index];
    const form = this.tenantForms()[index];
    if (!tenant || !form) return false;
    return (form.firstName !== '' && form.firstName !== tenant.firstName)
      || (form.lastName !== '' && form.lastName !== tenant.lastName)
      || (form.email !== '' && form.email !== tenant.email)
      || (form.phoneNumber !== '' && form.phoneNumber !== tenant.phoneNumber)
      || (form.dateOfBirth !== '' && form.dateOfBirth !== tenant.dateOfBirth);
  }

  // Prepare for check-in step - guide user to set the date manually
  prepareCheckIn(): void {
    const res = this.tutorialService.reservations().find(r => r.id === this.selectedReservationId());
    if (res) {
      this.checkInPaymentAmount.set(0);
      this.useReservanteAsTenant.set(false);
      const forms = [...this.tenantForms()];
      const targetCount = Math.max(1, res.cantidadPersonas);
      if (targetCount > forms.length) {
        forms.push(...Array.from({ length: targetCount - forms.length }, () => this.emptyTenantForm()));
      } else if (targetCount < forms.length) {
        forms.length = targetCount;
      }
      this.tenantForms.set(forms);
      this.dateControllerHint.set(
        ` La reserva tiene fecha de check-in: ${res.fechaCheckIn}. \n\n` +
        `Si la llegada ocurre en otra fecha, se puede registrar con una justificación obligatoria.\n\n` +
        ` Mové la fecha simulada a ${res.fechaCheckIn} usando el calendario, los botones +/- o escribiendo la fecha.\n\n` +
        `El aviso permite dejar constancia del motivo antes de confirmar.`
      );
      this.highlightDateController.set(true);
    }
  }

  doCheckIn(): void {
    const tenantForms = this.tenantForms();
    if (tenantForms.some(tenant => !tenant.firstName.trim() || !tenant.documentNumber.trim())) {
      this.showInfoModal(' Campos requeridos', 'Completá al menos el nombre y DNI de cada inquilino.');
      return;
    }
    const paymentAmount = Number(this.checkInPaymentAmount() || 0);
    if (!Number.isFinite(paymentAmount) || paymentAmount < 0 || paymentAmount > this.getCheckInPaymentRemaining()) {
      this.showInfoModal(' Pago inválido', 'El importe ingresado no puede ser negativo ni superar el saldo pendiente de la reserva.');
      return;
    }

    const res = this.tutorialService.reservations().find(r => r.id === this.selectedReservationId());
    if (!res) return;

    const simDate = this.dateController.simulatedDateStr();
    if (simDate !== res.fechaCheckIn) {
      // Show justification modal instead of blocking
      const direction = simDate < res.fechaCheckIn ? 'antes' : 'después';
      this.justificationContext.set('checkIn');
      this.justificationMessage.set(
        ` La reserva tiene fecha de check-in: <strong>${res.fechaCheckIn}</strong>. ` +
        `El reservante llegó <strong>${direction}</strong> del día planeado (fecha simulada: <strong>${simDate}</strong>).`
      );
      this.justificationComment.set('');
      this.justificationError.set('');
      this.justificationProceedWithoutComment.set(false);
      this.pendingCheckInTenants.set(tenantForms.map(tenant => ({ ...tenant })));
      this.showJustificationModal.set(true);
      return;
    }

    // Date matches — proceed normally
    this.executeCheckIn(tenantForms);
  }

  executeCheckIn(tenantForms: TutorialTenantForm[]): void {
    const res = this.tutorialService.reservations().find(r => r.id === this.selectedReservationId());
    // Create or find tenant
    const tenants = tenantForms.map(tenant => this.tutorialService.createOrUpdateTenant(tenant));

    const stay = this.tutorialService.checkIn({
      reservationId: this.selectedReservationId(),
      departmentId: this.selectedDepartmentId(),
      fechaHoraCheckInReal: this.dateController.simulatedDateTimeStr(),
      fechaCheckOutPlaneada: res?.fechaCheckOut || this.dateController.getDateStrOffset(3),
      comentariosCheckIn: this.justificationComment().trim()
        ? `Check-in desde tutorial. [FECHA JUSTIFICADA] Motivo: ${this.justificationComment().trim()}`
        : 'Check-in desde tutorial',
      tenants,
      montoPagadoEnCheckIn: Number(this.checkInPaymentAmount() || 0)
    });

    this.selectedStayId.set(stay.id);
    this.flowStep.set(4);
    this.highlightDateController.set(false);

    this.showInfoModal(
      ' ¡Check-In realizado!',
      `Inquilinos registrados: ${tenants.map(tenant => `${tenant.firstName} ${tenant.lastName}`).join(', ')}.\n\n` +
      `Estadía ID: ${stay.id}\n` +
      `Departamento: ${stay.departamentoNombre}\n` +
      `Noches: ${stay.cantidadNoches}\n` +
      `Estado: ACTIVA\n\n` +
      'Al hacer CHECK-IN:\n' +
      '• La reserva cambia a estado CHECKED_IN\n' +
      '• El departamento se marca como OCUPADO\n' +
      '• Se crea una ESTADÍA activa\n\n' +
      'Ahora mové la fecha simulada al día de check-out y hacé CHECK-OUT.\n\n' +
      ' Hacé clic en "Siguiente: Check-Out"'
    );

    // Prepare the date controller highlight for the next step
    this.prepareCheckOut();
  }

  // Justification modal handlers
  confirmJustification(): void {
    if (!this.justificationComment().trim()) {
      this.justificationError.set('La justificación es obligatoria para continuar.');
      return;
    }
    if (this.justificationContext() === 'checkIn') {
      this.executeCheckIn(this.pendingCheckInTenants());
    } else if (this.justificationContext() === 'checkout') {
      this.requestCheckOutFinalization();
    }
    this.closeJustificationModal();
  }

  private emptyTenantForm(): TutorialTenantForm {
    return { documentNumber: '', firstName: '', lastName: '', email: '', phoneNumber: '', dateOfBirth: '' };
  }

  closeJustificationModal(): void {
    this.showJustificationModal.set(false);
    this.justificationMessage.set('');
    this.justificationComment.set('');
    this.justificationError.set('');
    this.justificationProceedWithoutComment.set(false);
  }

  // ==========================================
  // FLOW: CHECK-OUT
  // ==========================================

  autoFillCheckoutForm(): void {
    const filled = this.tutorialService.autoFillCheckout();
    this.checkoutForm.update(current => ({ ...current, ...filled }));
  }

  // Prepare for check-out step - guide user to set the date manually
  prepareCheckOut(): void {
    const stay = this.tutorialService.stays().find(s => s.id === this.selectedStayId());
    if (stay) {
      const checkOutDate = stay.fechaCheckOutPlaneada;
      this.dateControllerHint.set(
        ` La estadía tiene fecha de check-out planeada: ${checkOutDate}. \n\n` +
        `Si la fecha real difiere de la planeada, se solicita una justificación.\n\n` +
        ` Mové la fecha simulada a ${checkOutDate} o posterior usando el calendario, los botones +/- o escribiendo la fecha.\n\n` +
        `El registro de salida permite aclarar el motivo de esa diferencia.`
      );
      this.highlightDateController.set(true);
    }
  }

  doCheckOut(): void {
    const checkout = this.checkoutForm();
    const stayId = this.selectedStayId();
    const stay = this.tutorialService.stays().find(s => s.id === stayId);
    if (!stay || stay.status !== 'ACTIVE') return;

    if (stay && stay.fechaCheckOutPlaneada) {
      const simDate = this.dateController.simulatedDateStr();
      if (simDate !== stay.fechaCheckOutPlaneada) {
        // Show justification modal instead of blocking
        const direction = simDate < stay.fechaCheckOutPlaneada ? 'antes' : 'después';
        this.justificationContext.set('checkout');
        this.justificationMessage.set(
          ` La estadía tiene fecha de check-out planeada: <strong>${stay.fechaCheckOutPlaneada}</strong>. ` +
          `El reservante se va <strong>${direction}</strong> del día planeado (fecha simulada: <strong>${simDate}</strong>).`
        );
        this.justificationComment.set('');
        this.justificationProceedWithoutComment.set(false);
        this.showJustificationModal.set(true);
        return;
      }
    }

    // Date matches — proceed normally
    this.requestCheckOutFinalization();
  }

  requestCheckOutFinalization(): void {
    if (this.getCheckoutOutstandingAmount() <= 0.01) {
      this.requestCheckOutClassification();
      return;
    }
    this.checkoutPaymentAmount.set(0);
    this.checkoutDebtComment.set('');
    this.checkoutPaymentError.set('');
    this.showCheckoutPaymentReminder.set(true);
  }

  private requestCheckOutClassification(): void {
    const checkout = this.checkoutForm();
    if (!checkout.classificationScore || !checkout.classificationReviewComment.trim()) {
      this.showCheckoutClassificationReminder.set(true);
      return;
    }
    this.executeCheckOut();
  }

  confirmCheckOutWithoutClassification(): void {
    this.showCheckoutClassificationReminder.set(false);
    this.executeCheckOut();
  }

  cancelCheckOutWithoutClassification(): void {
    this.showCheckoutClassificationReminder.set(false);
  }

  executeCheckOut(): void {
    const checkout = this.checkoutForm();
    const stayId = this.selectedStayId();

    // Use the current simulated date (user should have set it manually)
    const updatedStay = this.tutorialService.checkOut(stayId, {
      fechaHoraCheckOutReal: checkout.fechaHoraCheckOutReal || this.dateController.simulatedDateTimeStr(),
      comentariosCheckOut: checkout.comentariosCheckOut || 'Check-out desde tutorial',
      estadoDepartamento: checkout.estadoDepartamento,
      classificationScore: checkout.classificationScore || undefined,
      classificationReviewComment: checkout.classificationReviewComment || undefined
    });

    if (this.currentSection() === 'flow') this.flowStep.set(5);
    this.highlightDateController.set(false);

    const scoreText = checkout.classificationScore
      ? `\n\n Clasificación: ${checkout.classificationScore}/5\nComentario: ${checkout.classificationReviewComment || 'Sin comentario'}`
      : '';

    this.showInfoModal(
      ' ¡Check-Out completado!',
      `La estadía finalizó correctamente.${scoreText}\n\n` +
      `Estado del departamento: ${checkout.estadoDepartamento}\n\n` +
      'Al hacer CHECK-OUT:\n' +
      '• La estadía cambia a COMPLETED\n' +
      '• La reserva cambia a COMPLETED\n' +
      '• El departamento queda DISPONIBLE nuevamente\n' +
      '• Si se dio una clasificación, queda registrada en el historial del inquilino\n\n' +
      ' ¡Felicitaciones! Recorriste todo el flujo básico.\n\n' +
      ' Ahora explorá el DASHBOARD y los otros paneles para ver cómo se reflejan los datos.'
    );
    if (this.currentSection() === 'stays') this.selectedStayId.set(0);
  }

  // ==========================================
  // RESET
  // ==========================================

  goToLogin(): void {
    this.mobileSidebarOpen.set(false);
    this.router.navigate(['/login']);
  }

  resetTutorial(): void {
    this.tutorialService.resetAll();
    this.dashboardTimeTravelGuide.set(false);
    this.dashboardTimeTravelStep.set(0);
    this.dashboardTimeTravelAnchor.set(null);
    this.showAdvancedTutorial.set(false);
    this.reservationPriceManuallyModified = false;
    this.reservationDepositManuallyModified = false;
    this.calculateReservationPricing();
    this.flowStep.set(0);
    this.selectedComplexId.set(0);
    this.selectedDepartmentId.set(0);
    this.selectedReservationId.set(0);
    this.selectedStayId.set(0);
    this.dateController.resetToReal();
    this.reservationForm.update(form => ({
      ...form,
      fechaCheckIn: this.dateController.getDateStrOffset(0),
      fechaCheckOut: this.dateController.getDateStrOffset(1),
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: 1
    }));
    this.navigate('welcome');
  }

  // ==========================================
  // HELPERS
  // ==========================================

  getTotalDepartments(): number {
    return this.tutorialService.complexSummaries().reduce((sum, cs) => sum + cs.totalDepartments, 0);
  }

  getEstadoBadgeClass(estado: string): string {
    switch (estado) {
      case 'PENDING': return 'bg-yellow-100 text-yellow-800';
      case 'CONFIRMED': return 'bg-green-100 text-green-800';
      case 'CHECKED_IN': return 'bg-blue-100 text-blue-800';
      case 'COMPLETED': return 'bg-gray-100 text-gray-800';
      case 'CANCELLED': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  }

  getReservationStatusLabel(estado: string): string {
    switch (estado) {
      case 'PENDING': return 'Pendiente';
      case 'CONFIRMED': return 'Confirmada';
      case 'CHECKED_IN': return 'Alojado';
      case 'COMPLETED': return 'Completada';
      case 'CANCELLED': return 'Cancelada';
      default: return estado;
    }
  }

  getStayStatusLabel(status: string): string {
    return status === 'PROGRAMMED' ? 'Por llegar / Programada'
      : status === 'IN_PROGRESS' || status === 'ACTIVE' ? 'En curso'
        : status === 'COMPLETED' ? 'Completada' : status;
  }

  getEstadoBadgeClassStay(status: string): string {
    switch (status) {
      case 'PROGRAMMED': return 'bg-yellow-100 text-yellow-800';
      case 'IN_PROGRESS':
      case 'ACTIVE': return 'bg-green-100 text-green-800';
      case 'COMPLETED': return 'bg-blue-100 text-blue-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  }

  getEstadoDepartamentoLabel(estado: string | null): string {
    switch (estado) {
      case 'GOOD': return 'Buen estado';
      case 'MINOR_DAMAGE': return 'Daño menor';
      case 'MAJOR_DAMAGE': return 'Daño mayor';
      case 'CLEANING_REQUIRED': return 'Necesita limpieza';
      default: return 'Sin registrar';
    }
  }

  getDepartmentConditionIcon(condition: string | null | undefined): string {
    switch (condition) {
      case 'MINOR_DAMAGE': return 'icon-alert-triangle';
      case 'MAJOR_DAMAGE': return 'icon-x';
      case 'CLEANING_REQUIRED': return 'icon-broom';
      default: return 'icon-check';
    }
  }

  getStars(score: number): string {
    return `(${score}/5)`;
  }

  formatCurrency(value: number): string {
    return `$${value.toLocaleString('es-AR')}`;
  }

  getStarsSafe(score: any): string {
    const num = typeof score === 'number' ? score : parseFloat(score);
    if (isNaN(num)) return 'Sin clasificación';
    return `(${num.toFixed(1)}/5)`;
  }

  // ==========================================
  // FORM SETTER METHODS (for template bindings)
  // ==========================================

  // Complex form
  setComplexNombre(v: string): void { this.complexForm.update(f => ({...f, nombre: v})); }
  setComplexUbicacion(v: string): void {
    this.addressEditVersion++;
    this.complexForm.update(f => ({...f, ubicacion: v}));
  }
  setComplexDescripcion(v: string): void { this.complexForm.update(f => ({...f, descripcion: v})); }

  removeSelectedMapLocation(): void {
    if (this.isResolvingLocation()) return;
    this.complexForm.update(form => ({ ...form, latitud: null, longitud: null }));
    this.locationStatus.set('Punto de mapa quitado. Solo se guardará la dirección escrita.');
  }

  openLocationMap(): void {
    if (this.isResolvingLocation()) return;
    const form = this.complexForm();
    this.draftLocation.set(typeof form.latitud === 'number' && typeof form.longitud === 'number'
      ? { latitud: form.latitud, longitud: form.longitud }
      : null);
    this.isLocationModalOpen.set(true);
    this.mapStatus.set(this.draftLocation()
      ? 'Ajustá el punto si hace falta y confirmá para guardar los cambios.'
      : 'Buscando tu ubicación; también podés mover el mapa manualmente.');
    if (!this.draftLocation()) this.requestCurrentLocation();
  }

  closeLocationMap(): void {
    this.isLocationModalOpen.set(false);
    this.currentLocationRequestId++;
    this.isLocating.set(false);
    this.removeLocationMap();
    this.draftLocation.set(null);
  }

  confirmLocation(): void {
    const location = this.draftLocation();
    if (!location || this.isResolvingLocation()) return;
    const requestId = ++this.reverseGeocodeRequestId;
    const addressEditVersion = this.addressEditVersion;
    this.complexForm.update(form => ({
      ...form,
      latitud: location.latitud,
      longitud: location.longitud,
      ubicacion: 'Ubicación seleccionada en el mapa'
    }));
    this.isResolvingLocation.set(true);
    this.locationStatus.set('Cargando ubicación...');
    this.closeLocationMap();
    this.reverseGeocodeSubscription?.unsubscribe();
    this.reverseGeocodeSubscription = this.reverseGeocoding.reverseGeocode(location.latitud, location.longitud).pipe(
      timeout({ first: 15000 }),
      catchError(() => of(null))
    ).subscribe(address => {
      if (requestId !== this.reverseGeocodeRequestId) return;
      this.isResolvingLocation.set(false);
      if (addressEditVersion !== this.addressEditVersion) {
        this.locationStatus.set('Dirección editada manualmente; se conservará el texto ingresado.');
        return;
      }
      this.complexForm.update(form => ({ ...form, ubicacion: address || 'Ubicación seleccionada en el mapa' }));
      this.locationStatus.set(address
        ? 'Dirección sugerida por OpenStreetMap. Revisala y editála si hace falta.'
        : 'No encontramos una calle para este punto. Se guardará el punto del mapa; también podés escribir una dirección.');
    });
  }

  updateDraftLocation(latitud: number, longitud: number, centerMap = false): void {
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return;
    if (!centerMap && this.isLocating()) {
      this.currentLocationRequestId++;
      this.isLocating.set(false);
    }
    this.draftLocation.set({ latitud, longitud });
    if (!this.map) return;
    if (centerMap) this.map.setView([latitud, longitud], 15);
    if (!this.draftMarker) {
      this.draftMarker = L.circleMarker([latitud, longitud], {
        radius: 9,
        color: '#065f46',
        weight: 3,
        fillColor: '#34d399',
        fillOpacity: 0.8
      }).addTo(this.map);
    } else {
      this.draftMarker.setLatLng([latitud, longitud]);
    }
    this.mapStatus.set(`Punto seleccionado: ${latitud.toFixed(5)}, ${longitud.toFixed(5)}.`);
  }

  onUseCurrentLocation(): void {
    if (this.isLocating()) return;
    this.mapStatus.set('Buscando tu ubicación…');
    this.requestCurrentLocation();
  }

  private initializeLocationMap(mapElement: HTMLDivElement): void {
    this.removeLocationMap();
    const initialLocation = this.draftLocation();
    this.map = L.map(mapElement, { scrollWheelZoom: false }).setView(
      initialLocation ? [initialLocation.latitud, initialLocation.longitud] : this.fallbackMapCenter,
      initialLocation ? 15 : 5
    );
    this.mapTileStatus.set('Cargando mapa...');
    let tileLoadFailed = false;
    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      updateWhenZooming: false,
      updateWhenIdle: true,
      keepBuffer: 3,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    tileLayer.on('loading', () => {
      tileLoadFailed = false;
      this.mapTileStatus.set('Cargando mapa...');
    });
    tileLayer.on('load', () => {
      if (!tileLoadFailed) this.mapTileStatus.set('');
    });
    tileLayer.on('tileerror', () => {
      tileLoadFailed = true;
      this.mapTileStatus.set('Algunas partes del mapa no se pudieron cargar; podés seguir eligiendo el punto.');
    });
    tileLayer.addTo(this.map);
    this.map.on('click', event => this.updateDraftLocation(event.latlng.lat, event.latlng.lng));
    if (initialLocation) this.updateDraftLocation(initialLocation.latitud, initialLocation.longitud);
    setTimeout(() => this.map?.invalidateSize(), 100);
  }

  private requestCurrentLocation(): void {
    if (!window.isSecureContext) {
      this.isLocating.set(false);
      this.mapStatus.set('El navegador solo permite ubicación en HTTPS o localhost. Elegí el punto manualmente en el mapa.');
      return;
    }
    if (!navigator.geolocation) {
      this.isLocating.set(false);
      this.mapStatus.set('No se pudo detectar tu ubicación. Elegí el punto haciendo clic en el mapa.');
      return;
    }
    const requestId = ++this.currentLocationRequestId;
    this.isLocating.set(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        if (requestId !== this.currentLocationRequestId) return;
        this.isLocating.set(false);
        if (!this.isLocationModalOpen()) return;
        this.updateDraftLocation(position.coords.latitude, position.coords.longitude, true);
      },
      error => {
        if (requestId !== this.currentLocationRequestId) return;
        this.isLocating.set(false);
        if (error.code === 1) {
          this.mapStatus.set('El navegador no permitió acceder a tu ubicación. Revisá el permiso del sitio o elegí el punto manualmente.');
        } else if (error.code === 3) {
          this.mapStatus.set('La búsqueda de ubicación tardó demasiado. Podés volver a intentarlo o elegir el punto manualmente.');
        } else {
          this.mapStatus.set('No se pudo obtener tu ubicación. Comprobá el servicio de ubicación o elegí el punto manualmente.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  private removeLocationMap(): void {
    this.map?.remove();
    this.map = undefined;
    this.draftMarker = undefined;
  }

  // Department form
  setDeptNombre(v: string): void { this.departmentForm.update(f => ({...f, nombre: v})); }
  setDeptComplexId(v: number): void { this.departmentForm.update(f => ({...f, complexId: v})); }
  setDeptHabitaciones(v: number): void { this.departmentForm.update(f => ({...f, numeroHabitaciones: v})); }
  setDeptPrecio(v: number): void {
    this.departmentForm.update(form => ({ ...form, precioPorNoche: v }));
  }
  setDeptDepositPercentage(v: number): void {
    this.departmentForm.update(form => ({ ...form, porcentajeSeniaRequerida: v }));
  }
  setDeptDepositAmount(v: number): void {
    this.departmentForm.update(form => ({ ...form, montoSeniaRequerida: v }));
  }
  setReservationDepositType(v: 'PERCENTAGE' | 'FIXED_AMOUNT'): void {
    this.reservationForm.update(form => ({ ...form, tipoSenia: v }));
    this.calculateReservationPricing();
  }
  setDeptTamano(v: number): void { this.departmentForm.update(f => ({...f, tamanoM2: v})); }
  setDeptWifi(v: boolean): void { this.departmentForm.update(f => ({...f, tieneWifi: v})); }
  setDeptCochera(v: boolean): void { this.departmentForm.update(f => ({...f, incluyeCochera: v})); }
  setDeptDesayuno(v: boolean): void { this.departmentForm.update(f => ({...f, incluyeDesayuno: v})); }
  setDeptCocina(v: boolean): void { this.departmentForm.update(f => ({...f, tieneCocina: v})); }
  setDeptPileta(v: boolean): void { this.departmentForm.update(f => ({...f, tienePileta: v})); }

  // Reservation form
  setResFirstName(v: string): void { this.reservationForm.update(f => ({...f, firstName: v})); }
  setResLastName(v: string): void { this.reservationForm.update(f => ({...f, lastName: v})); }
  setResDNI(v: string): void { this.reservationForm.update(f => ({...f, documentNumber: v})); }
  setResPhone(v: string): void { this.reservationForm.update(f => ({...f, phoneNumber: v})); }
  setResCheckIn(v: string): void {
    this.reservationForm.update(f => ({...f, fechaCheckIn: v, cantidadNoches: this.calculateReservationNights({ ...f, fechaCheckIn: v })}));
    this.calculateReservationPricing();
  }
  setResCheckOut(v: string): void {
    this.reservationForm.update(f => ({...f, fechaCheckOut: v, cantidadNoches: this.calculateReservationNights({ ...f, fechaCheckOut: v })}));
    this.calculateReservationPricing();
  }
  setResIncludeSchedule(v: boolean): void {
    this.reservationForm.update(form => ({ ...form, incluirHorarios: v }));
    this.calculateReservationPricing();
  }
  setResCheckInTime(v: string): void {
    this.reservationForm.update(form => ({ ...form, horaCheckInPlaneada: v }));
    this.calculateReservationPricing();
  }
  setResCheckOutTime(v: string): void {
    this.reservationForm.update(form => ({ ...form, horaCheckOutPlaneada: v }));
    this.calculateReservationPricing();
  }
  setResNights(v: number): void {
    const nights = Math.max(1, Math.floor(Number(v) || 1));
    const checkIn = this.reservationForm().fechaCheckIn;
    if (!checkIn) return;
    const checkout = new Date(`${checkIn}T00:00:00`);
    checkout.setDate(checkout.getDate() + nights);
    const fechaCheckOut = `${checkout.getFullYear()}-${String(checkout.getMonth() + 1).padStart(2, '0')}-${String(checkout.getDate()).padStart(2, '0')}`;
    this.reservationForm.update(form => ({...form, cantidadNoches: nights, fechaCheckOut}));
    this.calculateReservationPricing();
  }
  setResDeptId(v: number): void {
    const department = this.departments().find(item => item.id === Number(v));
    this.reservationForm.update(f => ({
      ...f,
      departmentId: Number(v),
      tipoSenia: this.getDefaultDepositType(department)
    }));
    this.calculateReservationPricing();
  }
  setResPersonas(v: number): void { this.reservationForm.update(f => ({...f, cantidadPersonas: v})); }
  setResVehicles(v: number): void { this.reservationForm.update(f => ({...f, cantidadVehiculos: v})); }
  setResPrecio(v: number): void {
    this.reservationPriceManuallyModified = true;
    this.reservationForm.update(f => ({...f, precioTotal: v}));
  }
  setResSenia(v: number): void {
    this.reservationDepositManuallyModified = true;
    this.reservationForm.update(f => ({...f, montoSenia: v}));
  }

  getReservationMinimumDeposit(): number | null {
    const form = this.reservationForm();
    const department = this.departments().find(item => item.id === Number(form.departmentId));
    if (!department) return null;
    return form.tipoSenia === 'FIXED_AMOUNT'
      ? department.montoSeniaRequerida
      : Math.round(form.precioTotal * department.porcentajeSeniaRequerida / 100);
  }

  getDepartmentPrice(departmentId: number): number {
    return this.departments().find(department => department.id === Number(departmentId))?.precioPorNoche || 0;
  }

  getReservationDepositDescription(): string {
    const department = this.departments().find(item => item.id === Number(this.reservationForm().departmentId));
    if (!department) return '';
    const form = this.reservationForm();
    const depositDescription = form.tipoSenia === 'FIXED_AMOUNT'
      ? `monto fijo ARS (${this.formatCurrency(department.montoSeniaRequerida)})`
      : `${department.porcentajeSeniaRequerida}% del total`;
    return `Mínimo para confirmar usando ${depositDescription}: ${this.formatCurrency(this.getReservationMinimumDeposit() || 0)}. Dejalo en 0 para crearla pendiente.`;
  }

  private calculateReservationPricing(): void {
    const form = this.reservationForm();
    const department = this.tutorialService.departments().find(d => d.id === Number(form.departmentId));
    const nights = this.calculateReservationNights(form);
    const total = department && nights > 0 ? department.precioPorNoche * nights : 0;

    this.reservationForm.update(current => ({
      ...current,
      cantidadNoches: nights,
      precioTotal: this.reservationPriceManuallyModified ? current.precioTotal : total,
      montoSenia: current.montoSenia
    }));
  }

  private calculateReservationNights(form: ReturnType<typeof this.reservationForm>): number {
    if (form.fechaCheckIn === form.fechaCheckOut && form.incluirHorarios
      && form.horaCheckInPlaneada && form.horaCheckOutPlaneada
      && form.horaCheckOutPlaneada > form.horaCheckInPlaneada) return 1;
    return calculateNightCount(form.fechaCheckIn, form.fechaCheckOut) || 0;
  }


  // Checkout form
  setCheckoutComentarios(v: string): void { this.checkoutForm.update(f => ({...f, comentariosCheckOut: v})); }
  setCheckoutFechaHora(v: string): void { this.checkoutForm.update(f => ({...f, fechaHoraCheckOutReal: v})); }
  setCheckoutEstado(v: string): void { this.checkoutForm.update(f => ({...f, estadoDepartamento: v as any})); }
  setCheckoutScore(v: number): void { this.checkoutForm.update(f => ({...f, classificationScore: v})); }
  setCheckoutComment(v: string): void { this.checkoutForm.update(f => ({...f, classificationReviewComment: v})); }

  // ==========================================
  // TEMPLATE HELPER METHODS (no arrow functions in templates)
  // ==========================================

  getDeptCountForComplex(complexId: number): number {
    return this.tutorialService.departments().filter(d => d.complexId === complexId).length;
  }

  getReservationCheckInDate(reservationId: number): string | undefined {
    const res = this.tutorialService.reservations().find(r => r.id === reservationId);
    return res?.fechaCheckIn;
  }

}
