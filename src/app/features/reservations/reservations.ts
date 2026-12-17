import { Component, ElementRef, inject, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReservationService } from '../../services/reservation.service';
import { DepositType, ReservationRequest, ReservationResponse } from '../../models/reservation.models';
import { StayResponse } from '../../models/stay.models';
import { DepartmentService } from '../../services/department.service';
import { StayService } from '../../services/stay.service';
import { DepartmentCondition, DepartmentResponse } from '../../models/department.models';
import { AutoFillService } from '../../services/auto-fill.service';
import { ErrorModalComponent } from '../../shared/error-modal/error-modal';
import { addNightsToDate, calculateNightCount, getCurrentLocalDateString } from '../../shared/pricing.utils';
import { isConditionWithBookingWarning } from '../../shared/department-condition.utils';

type ReservationFilter = 'ARRIVING' | 'IN_STAY' | 'CANCELLED' | 'LOST';
type ReservationSortKey = 'name' | 'department' | 'people' | 'document' | 'checkIn' | 'checkOut' | 'status' | 'total' | 'paid';
type SortDirection = 'asc' | 'desc';
type EditPriceChoice = 'previous' | 'new' | 'manual';
type EditableReservationStatus = 'PENDING' | 'CONFIRMED';
type ManualConfirmationSource = 'LIST' | 'EDIT';

interface AvailabilityCandidate {
  reservation: ReservationResponse;
  checkInTime: string;
  checkOutTime: string;
}

interface AvailabilityAssessment {
  candidate: AvailabilityCandidate;
  overlaps: boolean;
  gapMinutes: number | null;
}

@Component({
  selector: 'app-reservations',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, ErrorModalComponent, RouterLink],
  templateUrl: './reservations.html',
  styleUrl: './reservations.css'
})
export class ReservationsComponent implements OnInit {
  @ViewChild('reservationForm') private reservationFormElement?: ElementRef<HTMLElement>;
  private resService = inject(ReservationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private deptService = inject(DepartmentService);
  private stayService = inject(StayService);
  private autoFill = inject(AutoFillService);
  private fb = inject(FormBuilder);

  reservations: ReservationResponse[] = [];
  reservationDetails: ReservationResponse | null = null;
  relatedStays: StayResponse[] = [];
  loadingRelatedStays = false;
  relatedStaysLoaded = false;
  relatedStaysLoadFailed = false;
  highlightedReservationId: number | null = null;
  selectedReservationFilters = new Set<ReservationFilter>();
  reservationSortKey: ReservationSortKey | null = 'checkIn';
  reservationSortDirection: SortDirection = 'asc';
  allReservationsSelected = true;
  departments: DepartmentResponse[] = [];
  loading = false;
  error = '';
  success = '';
  showReservationForm = false;
  savingReservation = false;
  showEditSuccessModal = false;
  showErrorModal = false;
  errorMessage = '';
  showDepositModal = false;
  showCancelModal = false;
  reservationToCancel: ReservationResponse | null = null;
  cancellingReservation = false;
  cancelRefundAmount: number | null = null;
  cancelError = '';
  depositReservation: ReservationResponse | null = null;
  depositAmount: number | null = null;
  depositError = '';
  savingDeposit = false;
  showManualConfirmationDialog = false;
  manualConfirmationReservation: ReservationResponse | null = null;
  manualConfirmationSource: ManualConfirmationSource | null = null;
  manualConfirmationMissingAmount = 0;
  manualConfirmationError = '';
  savingManualConfirmation = false;
  showPhoneReplacementDialog = false;
  private approvedPhoneReplacementNumber: string | null = null;
  showEditRefundDialog = false;
  editRefundAmount: number | null = null;
  editRefundMaximum = 0;
  editRefundError = '';
  private approvedEditRefundTotal: number | null = null;
  private approvedEditRefundAmount: number | null = null;
  showAvailabilityModal = false;
  availabilityCandidates: AvailabilityCandidate[] = [];
  availabilityActiveStay: ReservationResponse | null = null;
  savingAvailability = false;
  editingReservationId: number | null = null;
  editingReservation: ReservationResponse | null = null;
  showEditPriceModal = false;
  editPriceChoice: EditPriceChoice = 'new';
  manualEditDepositMinimum: number | null = null;
  editReservationStatus: EditableReservationStatus = 'PENDING';
  manualEditPrice: number | null = null;
  editPriceError = '';
  editPriceFieldError: 'price' | 'deposit' | null = null;
  private editPriceDecisionConfirmed = false;
  private editStatusManuallySelected = false;
  private editManualConfirmationApproved = false;
  showDepartmentConditionConfirmation = false;
  departmentConditionToConfirm: DepartmentCondition | null = null;
  departmentConditionConfirmationDepartmentName = '';
  private approvedAssignmentCondition: { departmentId: number; condition: DepartmentCondition } | null = null;

  get noDepartments(): boolean {
    return this.departments.length === 0;
  }

  toggleReservationForm(): void {
    if (this.editingReservationId !== null || this.savingReservation) return;
    this.showReservationForm = !this.showReservationForm;
    if (this.showReservationForm) this.success = '';
  }

  get filteredReservations(): ReservationResponse[] {
    const filtered = this.selectedReservationFilters.size === 0
      ? this.reservations
      : this.reservations.filter(reservation =>
      (this.selectedReservationFilters.has('ARRIVING') && this.isArriving(reservation))
      || (this.selectedReservationFilters.has('IN_STAY') && reservation.enEstadia)
      || (this.selectedReservationFilters.has('CANCELLED') && this.isCancelled(reservation))
      || (this.selectedReservationFilters.has('LOST') && this.isLostReservation(reservation))
    );
    if (!this.reservationSortKey) return filtered;
    return [...filtered].sort((left, right) => this.compareReservationValues(
      this.getReservationSortValue(left, this.reservationSortKey!),
      this.getReservationSortValue(right, this.reservationSortKey!)
    ));
  }

  toggleReservationSort(key: ReservationSortKey): void {
    if (this.reservationSortKey === key) {
      this.reservationSortDirection = this.reservationSortDirection === 'asc' ? 'desc' : 'asc';
      return;
    }
    this.reservationSortKey = key;
    this.reservationSortDirection = 'asc';
  }

  setReservationSortKey(key: ReservationSortKey | ''): void {
    if (!key) {
      this.reservationSortKey = null;
      return;
    }
    if (this.reservationSortKey !== key) this.reservationSortDirection = 'asc';
    this.reservationSortKey = key;
  }

  toggleReservationSortDirection(): void {
    if (this.reservationSortKey) {
      this.reservationSortDirection = this.reservationSortDirection === 'asc' ? 'desc' : 'asc';
    }
  }

  getReservationSortIndicator(key: ReservationSortKey): string {
    if (this.reservationSortKey !== key) return '';
    return this.reservationSortDirection === 'asc' ? '↑' : '↓';
  }

  private getReservationSortValue(reservation: ReservationResponse, key: ReservationSortKey): string | number | null {
    switch (key) {
      case 'name': return `${reservation.firstName || ''} ${reservation.lastName || ''}`.trim() || null;
      case 'department': return reservation.departmentName || null;
      case 'people': return reservation.cantidadPersonas ?? null;
      case 'document': return reservation.documentNumber || null;
      case 'checkIn': return reservation.fechaCheckIn ? `${reservation.fechaCheckIn}T${reservation.horaCheckInPlaneada || ''}` : null;
      case 'checkOut': return reservation.fechaCheckOut ? `${reservation.fechaCheckOut}T${reservation.horaCheckOutPlaneada || ''}` : null;
      case 'status': return reservation.estado || null;
      case 'total': return reservation.precioTotal ?? null;
      case 'paid': return this.getNetAmountReceived(reservation);
    }
  }

  private compareReservationValues(left: string | number | null, right: string | number | null): number {
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    const comparison = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right), 'es', { sensitivity: 'base', numeric: true });
    return this.reservationSortDirection === 'asc' ? comparison : -comparison;
  }

  createForm!: FormGroup;
  selectedDepartmentPrice: number | null = null;
  selectedDepartmentDepositPercentage: number | null = null;
  selectedDepartmentFixedDeposit: number | null = null;
  calculatedDepositMinimum: number | null = null;
  calculatedNights: number | null = null;
  calculatedTotal: number | null = null;

  get depositMinimumExceedsTotal(): boolean {
    const total = Number(this.createForm?.get('precioTotal')?.value);
    return this.calculatedDepositMinimum !== null
      && Number.isFinite(total)
      && this.calculatedDepositMinimum > total;
  }

  get fullDateConflictMessage(): string {
    const conflictingReservation = this.fullDateConflictReservation;
    if (!conflictingReservation) return '';
    return `El departamento estará ocupado en las fechas seleccionadas por la reserva de ${conflictingReservation.firstName} ${conflictingReservation.lastName}. Cambiá las fechas para continuar.`;
  }

  private get fullDateConflictReservation(): ReservationResponse | null {
    const form = this.createForm?.value;
    if (!form?.departmentId || !form.fechaCheckIn || !form.fechaCheckOut) return null;
    return this.reservations.find(reservation =>
      reservation.departmentId === Number(form.departmentId)
      && reservation.id !== this.editingReservationId
      && !this.isLostReservation(reservation)
      && !this.isCancelled(reservation)
      && reservation.fechaCheckIn < form.fechaCheckOut
      && form.fechaCheckIn < reservation.fechaCheckOut
    ) || null;
  }

  private validateNewReservationCheckInDate = (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) return null;
    return control.value < getCurrentLocalDateString() ? { pastDate: true } : null;
  };

  ngOnInit(): void {
    this.loadReservations();
    this.loadDepartments();
    this.createForm = this.fb.group({
      firstName: ['', [Validators.required, Validators.maxLength(50)]],
      lastName: ['', [Validators.required, Validators.maxLength(50)]],
      documentNumber: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(20)]],
      phoneNumber: ['', [Validators.required]],
      cantidadPersonas: [1, [Validators.required, Validators.min(1)]],
      cantidadVehiculos: [null, [Validators.min(0)]],
      fechaCheckIn: [getCurrentLocalDateString(), [Validators.required, this.validateNewReservationCheckInDate]],
      fechaCheckOut: [addNightsToDate(getCurrentLocalDateString(), 1), [Validators.required]],
      incluirHorarios: [false],
      horaCheckInPlaneada: ['13:00'],
      horaCheckOutPlaneada: ['10:00'],
      cantidadNoches: [null, [Validators.min(1)]],
      departmentId: [null, [Validators.required]],
      tipoSenia: [null as DepositType | null, [Validators.required]],
      precioTotal: [null, [Validators.min(0)]],
      montoSenia: [null, [Validators.min(0)]]
    });

    // Recalcular cuando cambian las fechas o el departamento
    this.createForm.get('departmentId')?.valueChanges.subscribe(departmentId => {
      this.approvedAssignmentCondition = null;
      const selectedDepartment = this.departments.find(item => item.id === Number(departmentId));
      const depositTypes = this.getConfiguredDepositTypes(selectedDepartment);
      const depositTypeControl = this.createForm.get('tipoSenia');
      depositTypeControl?.setValue(this.getDefaultDepositType(selectedDepartment), { emitEvent: false });
      if (depositTypes.length === 1) depositTypeControl?.disable({ emitEvent: false });
      else depositTypeControl?.enable({ emitEvent: false });
      this.calculateSmartPricing();
    });

    const controlsToWatch = [
      this.createForm.get('fechaCheckIn')!,
      this.createForm.get('fechaCheckOut')!,
      this.createForm.get('incluirHorarios')!
    ];

    controlsToWatch.forEach(control => {
      control?.valueChanges.subscribe(() => {
        this.calculateSmartPricing();
      });
    });
    this.createForm.get('tipoSenia')?.valueChanges.subscribe(() => {
      this.calculateDepositMinimum();
      this.updateRecommendedEditStatus();
    });
    this.createForm.get('montoSenia')?.valueChanges.subscribe(() => this.updateRecommendedEditStatus());

    this.createForm.get('precioTotal')!.valueChanges.subscribe(() => {
      const currentTotal = Number(this.createForm.get('precioTotal')?.value);
      if (this.approvedEditRefundTotal !== null && currentTotal !== this.approvedEditRefundTotal) {
        this.approvedEditRefundTotal = null;
        this.approvedEditRefundAmount = null;
      }
      this.calculateDepositMinimum();
    });

    // Cuando el usuario cambia las noches, ajustar el check-out y recalcular
    this.createForm.get('cantidadNoches')!.valueChanges.subscribe((nights: number | null) => {
      this.onNightsChange(nights);
    });

    this.calculateSmartPricing();
  }

  get isAllReservationsSelected(): boolean {
    return this.allReservationsSelected;
  }

  showAllReservations(): void {
    if (this.allReservationsSelected) {
      this.allReservationsSelected = false;
      return;
    }
    this.selectedReservationFilters = new Set<ReservationFilter>();
    this.allReservationsSelected = true;
  }

  toggleReservationFilter(filter: ReservationFilter): void {
    const selected = new Set(this.selectedReservationFilters);
    if (selected.has(filter)) selected.delete(filter);
    else selected.add(filter);
    this.selectedReservationFilters = selected;
    this.allReservationsSelected = false;
  }

  isPausedFutureReservation(reservation: ReservationResponse): boolean {
    const department = this.departments.find(item => item.id === reservation.departmentId);
    return !!department?.pausado
      && reservation.fechaCheckIn >= getCurrentLocalDateString()
      && !this.isCancelled(reservation)
      && !reservation.enEstadia;
  }

  isMajorDamageReservationAttention(reservation: ReservationResponse): boolean {
    const department = this.departments.find(item => item.id === reservation.departmentId);
    if (department?.estadoOperativo !== 'MAJOR_DAMAGE'
      || reservation.checkInRealizado
      || reservation.enEstadia
      || this.isCancelled(reservation)
      || reservation.estado === 'COMPLETED') return false;
    const [year, month, day] = reservation.fechaCheckIn.split('-').map(Number);
    const previousDate = new Date(year, month - 1, day - 1);
    const startDate = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}-${String(previousDate.getDate()).padStart(2, '0')}`;
    return getCurrentLocalDateString() >= startDate;
  }

  private isNewDepartmentAssignment(departmentId: number): boolean {
    return this.editingReservationId === null || this.editingReservation?.departmentId !== departmentId;
  }

  openDepartmentConditionConfirmation(condition: DepartmentCondition): void {
    this.departmentConditionToConfirm = condition;
    const department = this.departments.find(item => item.id === Number(this.createForm.get('departmentId')?.value));
    this.departmentConditionConfirmationDepartmentName = department?.nombre || 'el departamento';
    this.showDepartmentConditionConfirmation = true;
  }

  closeDepartmentConditionConfirmation(): void {
    this.showDepartmentConditionConfirmation = false;
    this.departmentConditionToConfirm = null;
    this.departmentConditionConfirmationDepartmentName = '';
  }

  confirmDepartmentConditionAssignment(): void {
    if (!this.departmentConditionToConfirm) return;
    const departmentId = Number(this.createForm.get('departmentId')?.value);
    const department = this.departments.find(item => item.id === departmentId);
    if (!department) return;
    if (department.estadoOperativo !== this.departmentConditionToConfirm) {
      if (department.estadoOperativo === 'MAJOR_DAMAGE') {
        this.closeDepartmentConditionConfirmation();
        this.errorMessage = 'El departamento tiene daños mayores y no admite nuevas reservas.';
        this.showErrorModal = true;
        return;
      }
      this.departmentConditionToConfirm = department.estadoOperativo;
      this.departmentConditionConfirmationDepartmentName = department.nombre;
      return;
    }
    this.approvedAssignmentCondition = { departmentId, condition: this.departmentConditionToConfirm };
    this.closeDepartmentConditionConfirmation();
    this.onCreate();
  }

  getSelectedDepartmentCondition(): DepartmentCondition | null {
    const departmentId = Number(this.createForm?.get('departmentId')?.value);
    return this.departments.find(item => item.id === departmentId)?.estadoOperativo ?? null;
  }

  isSelectedDepartmentNewAssignment(): boolean {
    return this.isNewDepartmentAssignment(Number(this.createForm?.get('departmentId')?.value));
  }

  isDepartmentDisabledForSelection(department: DepartmentResponse): boolean {
    const sameExistingDepartment = this.editingReservation?.departmentId === department.id;
    return !sameExistingDepartment && (department.pausado || department.estadoOperativo === 'MAJOR_DAMAGE');
  }

  getDepartmentConditionLabel(condition: DepartmentCondition | null): string {
    const labels: Record<DepartmentCondition, string> = {
      GOOD: 'listo',
      MINOR_DAMAGE: 'daños menores',
      MAJOR_DAMAGE: 'daños mayores',
      CLEANING_REQUIRED: 'requiere limpieza'
    };
    return condition ? labels[condition] : '';
  }

  canEditReservation(reservation: ReservationResponse): boolean {
    return !reservation.checkInRealizado
      && !this.isLostReservation(reservation)
      && !this.isCancelled(reservation)
      && !this.isPastPlannedCheckIn(reservation);
  }

  canCancelReservation(reservation: ReservationResponse): boolean {
    return !this.isLostReservation(reservation)
      && !this.isCancelled(reservation)
      && reservation.estado !== 'CHECKED_IN'
      && reservation.estado !== 'COMPLETED'
      && !reservation.checkInRealizado;
  }

  canRegisterRetroactiveStay(reservation: ReservationResponse): boolean {
    return this.isLostReservation(reservation)
      && !reservation.checkInRealizado
      && !reservation.enEstadia;
  }

  canCheckInFromReservation(reservation: ReservationResponse): boolean {
    const earliestCheckInDate = new Date(`${getCurrentLocalDateString()}T00:00:00`);
    earliestCheckInDate.setDate(earliestCheckInDate.getDate() - 1);
    const earliestCheckInDateString = `${earliestCheckInDate.getFullYear()}-${String(earliestCheckInDate.getMonth() + 1).padStart(2, '0')}-${String(earliestCheckInDate.getDate()).padStart(2, '0')}`;
    return (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED')
      && !this.isLostReservation(reservation)
      && !reservation.checkInRealizado
      && !reservation.enEstadia
      && reservation.fechaCheckIn >= earliestCheckInDateString;
  }

  isLostReservation(reservation: ReservationResponse): boolean {
    return reservation.estado === 'UNATTENDED'
      || (reservation.estadoOperativo === 'UNATTENDED' && !reservation.checkInRealizado);
  }

  isPastPlannedCheckIn(reservation: ReservationResponse): boolean {
    return reservation.fechaCheckIn < getCurrentLocalDateString();
  }

  getEditBlockedReason(reservation: ReservationResponse): string | null {
    if (this.isCancelled(reservation) || reservation.checkInRealizado || !this.isPastPlannedCheckIn(reservation)) {
      return null;
    }
    if (reservation.estadoOperativo === 'UNATTENDED') {
      return 'No se puede editar una reserva desatendida.';
    }
    return 'No se puede editar: la fecha de check-in ya pasó.';
  }

  showEditBlockedReason(reservation: ReservationResponse): boolean {
    return this.getEditBlockedReason(reservation) !== null;
  }

  canManuallyConfirm(reservation: ReservationResponse): boolean {
    return reservation.estado === 'PENDING'
      && !reservation.checkInRealizado
      && !reservation.enEstadia
      && reservation.estadoOperativo !== 'UNATTENDED';
  }

  canRegisterDeposit(reservation: ReservationResponse): boolean {
    return (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED')
      && !this.isLostReservation(reservation)
      && !reservation.checkInRealizado
      && !reservation.enEstadia
      && this.getNetAmountReceived(reservation) < reservation.precioTotal;
  }

  getNetAmountReceived(reservation: ReservationResponse): number {
    if (typeof reservation.montoSeniaNeta === 'number') return Math.max(0, reservation.montoSeniaNeta);
    return Math.max(0, (reservation.montoSenia || 0) - (reservation.montoSeniaDevuelta || 0));
  }

  getRefundableBalance(reservation: ReservationResponse): number {
    return Math.max(0, (reservation.montoSenia || 0) - (reservation.montoSeniaDevuelta || 0));
  }

  private isArriving(reservation: ReservationResponse): boolean {
    return (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED')
      && !this.isLostReservation(reservation)
      && reservation.fechaCheckIn >= getCurrentLocalDateString();
  }

  private isCancelled(reservation: ReservationResponse): boolean {
    return reservation.estado === 'CANCELED' || reservation.estado === 'CANCELLED';
  }

  /**
   * Cuando el usuario cambia la cantidad de noches, ajustar la fecha de check-out.
   * Se suma la cantidad de noches a la fecha de check-in.
   */
  onNightsChange(nights: number | null): void {
    const checkIn = this.createForm.get('fechaCheckIn')?.value;
    if (!checkIn || nights === null || !Number.isFinite(nights) || nights < 1) return;

    const checkOut = addNightsToDate(checkIn, nights);
    if (!checkOut) return;
    this.createForm.get('fechaCheckOut')?.setValue(checkOut, { emitEvent: false });
    this.calculateSmartPricing();
  }

  /**
   * Devuelve la fecha mínima local de check-in, tanto para crear como para editar.
   */
  getCheckInMinDate(): string | null {
    return getCurrentLocalDateString();
  }

  getCheckOutMinDate(): string {
    const checkIn = this.createForm.get('fechaCheckIn')?.value;
    if (!checkIn) return '';
    return this.createForm.get('incluirHorarios')?.value ? checkIn : addNightsToDate(checkIn, 1);
  }

  loadDepartments(): void {
    this.deptService.getMyDepartments().subscribe({
      next: (data) => {
        this.departments = data;
        if (this.createForm) this.calculateSmartPricing();
      },
      error: (err) => console.error(err)
    });
  }

  loadReservations(): void {
    this.loading = true;
    this.resService.getMyReservations().subscribe({
      next: (data) => {
        this.reservations = data;
        this.loading = false;
        this.focusReservationFromRoute();
        this.openReservationDetailsFromRoute();
      },
      error: (err) => { console.error(err); this.loading = false; }
    });
  }

  private focusReservationFromRoute(): void {
    const reservationId = Number(this.route.snapshot.queryParamMap.get('reservationId'));
    if (!Number.isSafeInteger(reservationId) || reservationId <= 0
        || !this.reservations.some(reservation => reservation.id === reservationId)) return;
    this.highlightedReservationId = reservationId;
    setTimeout(() => {
      document.querySelectorAll<HTMLElement>(`[data-reservation-id="${reservationId}"]`)
        .forEach(element => element.scrollIntoView?.({ behavior: 'smooth', block: 'center' }));
    });
  }

  private openReservationDetailsFromRoute(): void {
    const reservationId = Number(this.route.snapshot.queryParamMap.get('detailReservationId'));
    if (!Number.isSafeInteger(reservationId) || reservationId <= 0) return;
    const reservation = this.reservations.find(item => item.id === reservationId);
    if (reservation) this.openReservationDetails(reservation);
  }

  openReservationDetails(reservation: ReservationResponse): void {
    this.reservationDetails = reservation;
    this.loadRelatedStaysForDetails();
  }

  closeReservationDetails(): void {
    this.reservationDetails = null;
    if (this.route.snapshot.queryParamMap.has('detailReservationId')) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { detailReservationId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }
  }

  getRelatedStay(reservation: ReservationResponse): StayResponse | null {
    return this.relatedStays.find(stay => stay.reservationId === reservation.id) || null;
  }

  retryRelatedStayLookup(): void {
    this.relatedStaysLoaded = false;
    this.relatedStaysLoadFailed = false;
    this.loadRelatedStaysForDetails();
  }

  onReservationCardKeydown(event: KeyboardEvent, reservation: ReservationResponse): void {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    this.openReservationDetails(reservation);
  }

  getReservationDepositTypeLabel(type?: DepositType): string {
    if (type === 'FIXED_AMOUNT') return 'Monto fijo en pesos';
    if (type === 'PERCENTAGE') return 'Porcentaje';
    return 'No especificado';
  }

  private loadRelatedStaysForDetails(): void {
    if (this.relatedStaysLoaded || this.loadingRelatedStays) return;
    this.loadingRelatedStays = true;
    this.relatedStaysLoadFailed = false;
    this.stayService.getMyStays(undefined, undefined, undefined, Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Montevideo').subscribe({
      next: stays => {
        this.relatedStays = stays;
        this.relatedStaysLoaded = true;
        this.loadingRelatedStays = false;
      },
      error: () => {
        this.relatedStaysLoadFailed = true;
        this.loadingRelatedStays = false;
      }
    });
  }

  onCreate(): void {
    if (this.savingReservation || this.savingAvailability) return;
    const checkInControl = this.createForm.get('fechaCheckIn');
    checkInControl?.updateValueAndValidity({ emitEvent: false });
    if (this.editingReservationId === null && checkInControl?.errors?.['pastDate']) {
      checkInControl.markAsTouched();
    }
    if (this.fullDateConflictMessage) {
      this.errorMessage = this.fullDateConflictMessage;
      this.showErrorModal = true;
      return;
    }
    const scheduleError = this.getScheduleValidationError();
    if (scheduleError) {
      this.errorMessage = scheduleError;
      this.showErrorModal = true;
      return;
    }
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }
    if (this.depositMinimumExceedsTotal) {
      this.createForm.get('tipoSenia')?.markAsTouched();
      return;
    }
    const formValue = this.createForm.value;
    const newPhoneNumber = String(formValue.phoneNumber ?? '').trim();
    const previousPhoneNumber = this.editingReservation?.phoneNumber ?? '';
    if (this.editingReservationId !== null
      && newPhoneNumber !== previousPhoneNumber
      && newPhoneNumber !== this.approvedPhoneReplacementNumber) {
      this.showPhoneReplacementDialog = true;
      return;
    }
    const department = this.departments.find(item => item.id === Number(formValue.departmentId));
    const newDepartmentAssignment = department ? this.isNewDepartmentAssignment(department.id) : true;
    if (department?.pausado && newDepartmentAssignment) {
      this.errorMessage = 'El departamento está pausado y no admite nuevas reservas.';
      this.showErrorModal = true;
      return;
    }
    if (department?.estadoOperativo === 'MAJOR_DAMAGE' && newDepartmentAssignment) {
      this.errorMessage = 'El departamento tiene daños mayores y no admite nuevas reservas.';
      this.showErrorModal = true;
      return;
    }
    if (department && newDepartmentAssignment && isConditionWithBookingWarning(department.estadoOperativo)) {
      const approvalMatches = this.approvedAssignmentCondition?.departmentId === department.id
        && this.approvedAssignmentCondition.condition === department.estadoOperativo;
      if (!approvalMatches) {
        this.openDepartmentConditionConfirmation(department.estadoOperativo);
        return;
      }
    }
    if (this.checkReservationAvailability()) return;
    if (this.editingReservation && this.editingReservation.departmentId !== Number(formValue.departmentId)
      && !this.editPriceDecisionConfirmed) {
      this.openEditPriceModal();
      return;
    }
    if (this.editingReservation) {
      const newTotal = Number(formValue.precioTotal);
      const netReceived = this.getNetAmountReceived(this.editingReservation);
      if (newTotal < netReceived && this.approvedEditRefundTotal !== newTotal) {
        this.openEditRefundDialog(newTotal);
        return;
      }
    }
    this.submitReservation(this.createReservationRequest());
  }

  private createReservationRequest(): ReservationRequest {
    const formValue = this.createForm.getRawValue();
    return {
      firstName: formValue.firstName,
      lastName: formValue.lastName,
      documentNumber: formValue.documentNumber,
      phoneNumber: formValue.phoneNumber,
      cantidadPersonas: formValue.cantidadPersonas,
      cantidadVehiculos: formValue.cantidadVehiculos ?? 0,
      fechaCheckIn: formValue.fechaCheckIn,
      fechaCheckOut: formValue.fechaCheckOut,
      ownerTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      horaCheckInPlaneada: formValue.incluirHorarios ? formValue.horaCheckInPlaneada : null,
      horaCheckOutPlaneada: formValue.incluirHorarios ? formValue.horaCheckOutPlaneada : null,
      departmentId: formValue.departmentId,
      precioTotal: formValue.precioTotal ?? 0,
      ...(this.editingReservationId === null ? { montoSenia: formValue.montoSenia ?? 0 } : {}),
      ...(this.editingReservationId !== null
        && this.editingReservation
        && this.editingReservation.departmentId !== Number(formValue.departmentId)
        && this.manualEditDepositMinimum !== null
        ? { montoSeniaMinimaAcordada: this.manualEditDepositMinimum }
        : {}),
      ...(this.editingReservationId !== null
        && this.approvedEditRefundTotal === Number(formValue.precioTotal)
        && this.approvedEditRefundAmount !== null
        ? { montoSeniaDevueltaAdicional: this.approvedEditRefundAmount }
        : {}),
      ...(this.approvedAssignmentCondition?.departmentId === Number(formValue.departmentId)
        && this.isNewDepartmentAssignment(Number(formValue.departmentId))
        ? {
          estadoDepartamentoAceptado: this.approvedAssignmentCondition.condition,
          confirmacionEstadoDepartamento: true
        }
        : {}),
      tipoSenia: formValue.tipoSenia as DepositType,
      ...(this.editingReservationId !== null ? { estado: this.editReservationStatus } : {}),
      ...(this.editingReservationId !== null && this.editManualConfirmationApproved
        ? { confirmacionManual: true }
        : {})
    };
  }

  private submitReservation(request: ReservationRequest): void {
    if (this.savingReservation) return;
    this.error = '';
    this.success = '';
    const editingId = this.editingReservationId;
    this.savingReservation = true;
    const operation = editingId === null
      ? this.resService.createReservation(request)
      : this.resService.updateReservation(editingId, request);
    operation.subscribe({
      next: () => {
        this.savingReservation = false;
        this.success = editingId === null ? 'Reserva creada exitosamente.' : '';
        this.showEditSuccessModal = editingId !== null;
        this.showReservationForm = false;
        this.createForm.enable({ emitEvent: false });
        this.createForm.reset({
          cantidadPersonas: 1,
          cantidadVehiculos: null,
          incluirHorarios: false,
          horaCheckInPlaneada: '13:00',
          horaCheckOutPlaneada: '10:00',
          cantidadNoches: null,
          tipoSenia: 'PERCENTAGE',
          precioTotal: null,
          montoSenia: null
        });
        this.editingReservationId = null;
        this.editingReservation = null;
        this.approvedAssignmentCondition = null;
        this.closeDepartmentConditionConfirmation();
        this.editPriceDecisionConfirmed = false;
        this.editManualConfirmationApproved = false;
        this.manualEditDepositMinimum = null;
        this.approvedPhoneReplacementNumber = null;
        this.showPhoneReplacementDialog = false;
        this.approvedEditRefundTotal = null;
        this.approvedEditRefundAmount = null;
        this.showEditRefundDialog = false;
        this.showEditPriceModal = false;
        this.selectedDepartmentPrice = null;
        this.selectedDepartmentDepositPercentage = null;
        this.selectedDepartmentFixedDeposit = null;
        this.calculatedDepositMinimum = null;
        this.calculatedNights = null;
        this.calculatedTotal = null;
        this.loadReservations();
      },
      error: (err) => {
        this.savingReservation = false;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  editReservation(reservation: ReservationResponse): void {
    if (!this.canEditReservation(reservation)) return;
    this.editingReservationId = reservation.id;
    this.showReservationForm = true;
    this.editingReservation = reservation;
    this.editManualConfirmationApproved = false;
    this.manualEditDepositMinimum = null;
    this.approvedPhoneReplacementNumber = null;
    this.showPhoneReplacementDialog = false;
    this.approvedEditRefundTotal = null;
    this.approvedEditRefundAmount = null;
    this.createForm.enable({ emitEvent: false });
    this.createForm.patchValue({
      firstName: reservation.firstName,
      lastName: reservation.lastName,
      documentNumber: reservation.documentNumber,
      phoneNumber: reservation.phoneNumber,
      cantidadPersonas: reservation.cantidadPersonas,
      cantidadVehiculos: reservation.cantidadVehiculos ?? 0,
      fechaCheckIn: reservation.fechaCheckIn,
      fechaCheckOut: reservation.fechaCheckOut,
      incluirHorarios: !!reservation.horaCheckInPlaneada || !!reservation.horaCheckOutPlaneada,
      horaCheckInPlaneada: reservation.horaCheckInPlaneada?.slice(0, 5) || '13:00',
      horaCheckOutPlaneada: reservation.horaCheckOutPlaneada?.slice(0, 5) || '10:00',
      cantidadNoches: reservation.cantidadNoches,
      departmentId: reservation.departmentId,
      tipoSenia: reservation.tipoSenia || this.getDefaultDepositType(
        this.departments.find(item => item.id === reservation.departmentId)
      ),
      precioTotal: reservation.precioTotal,
      montoSenia: reservation.montoSenia ?? 0
    }, { emitEvent: false });
    this.createForm.get('firstName')?.disable({ emitEvent: false });
    this.createForm.get('lastName')?.disable({ emitEvent: false });
    this.createForm.markAsPristine();
    this.editPriceChoice = 'new';
    this.editStatusManuallySelected = false;
    this.calculateSmartPricing();
    this.updateRecommendedEditStatus();
    this.reservationFormElement?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.reservationFormElement?.nativeElement
      .querySelector<HTMLInputElement>('input[formcontrolname="documentNumber"]')?.focus({ preventScroll: true });
  }

  cancelEditReservation(): void {
    if (this.editingReservationId === null) return;
    this.editingReservationId = null;
    this.showReservationForm = false;
    this.editingReservation = null;
    this.approvedAssignmentCondition = null;
    this.closeDepartmentConditionConfirmation();
    this.createForm.enable({ emitEvent: false });
    this.createForm.reset({
      cantidadPersonas: 1,
      cantidadVehiculos: null,
      incluirHorarios: false,
      horaCheckInPlaneada: '13:00',
      horaCheckOutPlaneada: '10:00',
      cantidadNoches: null,
      tipoSenia: 'PERCENTAGE',
      precioTotal: null,
      montoSenia: null
    });
    this.selectedDepartmentPrice = null;
    this.selectedDepartmentDepositPercentage = null;
    this.selectedDepartmentFixedDeposit = null;
    this.calculatedDepositMinimum = null;
    this.calculatedNights = null;
    this.calculatedTotal = null;
    this.editPriceDecisionConfirmed = false;
    this.editManualConfirmationApproved = false;
    this.manualEditDepositMinimum = null;
    this.editPriceError = '';
    this.editPriceFieldError = null;
    this.approvedPhoneReplacementNumber = null;
    this.showPhoneReplacementDialog = false;
    this.approvedEditRefundTotal = null;
    this.approvedEditRefundAmount = null;
    this.showEditPriceModal = false;
  }

  cancelPhoneReplacement(): void {
    if (!this.editingReservation) return;
    this.createForm.get('phoneNumber')?.setValue(this.editingReservation.phoneNumber, { emitEvent: false });
    this.approvedPhoneReplacementNumber = null;
    this.showPhoneReplacementDialog = false;
  }

  confirmPhoneReplacement(): void {
    this.approvedPhoneReplacementNumber = String(this.createForm.get('phoneNumber')?.value ?? '').trim();
    this.showPhoneReplacementDialog = false;
    this.onCreate();
  }

  private openEditRefundDialog(newTotal: number): void {
    if (!this.editingReservation) return;
    const netReceived = this.getNetAmountReceived(this.editingReservation);
    this.editRefundMaximum = Math.max(0, Math.min(
      netReceived - newTotal,
      this.getRefundableBalance(this.editingReservation)
    ));
    this.editRefundAmount = null;
    this.editRefundError = '';
    this.showEditRefundDialog = true;
  }

  cancelEditRefund(): void {
    this.showEditRefundDialog = false;
    this.editRefundAmount = null;
    this.editRefundError = '';
    this.approvedEditRefundTotal = null;
    this.approvedEditRefundAmount = null;
    if (this.editingReservation
      && this.editingReservation.departmentId !== Number(this.createForm.get('departmentId')?.value)) {
      this.editPriceDecisionConfirmed = false;
      this.manualEditDepositMinimum = null;
    }
  }

  confirmEditRefund(): void {
    const amount = this.editRefundAmount;
    const newTotal = Number(this.createForm.get('precioTotal')?.value);
    if (amount === null) {
      this.editRefundError = 'Ingresá el importe adicional devuelto; ingresá 0 si no hubo devolución.';
      return;
    }
    if (amount < 0 || amount > this.editRefundMaximum
      || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-8) {
      this.editRefundError = 'La devolución no puede superar el excedente y admite hasta dos decimales.';
      return;
    }
    this.approvedEditRefundTotal = newTotal;
    this.approvedEditRefundAmount = amount;
    this.showEditRefundDialog = false;
    this.editRefundAmount = null;
    this.editRefundError = '';
    this.onCreate();
  }

  openEditPriceModal(): void {
    this.editPriceChoice = 'new';
    this.manualEditPrice = null;
    this.manualEditDepositMinimum = null;
    this.editPriceError = '';
    this.editPriceFieldError = null;
    this.editPriceFieldError = null;
    this.editPriceDecisionConfirmed = false;
    this.editStatusManuallySelected = false;
    this.editManualConfirmationApproved = false;
    this.updateRecommendedEditStatus();
    this.showEditPriceModal = true;
  }

  getEditPriceOldTotal(): number {
    return this.editingReservation?.precioTotal ?? 0;
  }

  getEditPriceNewTotal(): number {
    return Number(this.calculatedTotal ?? this.createForm.get('precioTotal')?.value ?? 0);
  }

  getSelectedEditDepartmentName(): string {
    const departmentId = Number(this.createForm.get('departmentId')?.value);
    return this.departments.find(department => department.id === departmentId)?.nombre ?? '';
  }

  getEditPaidAmount(): number {
    return Number(this.createForm.get('montoSenia')?.value || 0);
  }

  getEditPriceFinalAmount(): number {
    if (this.editPriceChoice === 'previous') return this.getEditPriceOldTotal();
    if (this.editPriceChoice === 'manual') return Number(this.manualEditPrice ?? 0);
    return this.getEditPriceNewTotal();
  }

  getEditPriceMinimumFor(choice: 'previous' | 'new'): number {
    const reservation = this.editingReservation;
    if (!reservation) return 0;
    const departmentId = choice === 'previous'
      ? reservation.departmentId
      : Number(this.createForm.get('departmentId')?.value);
    const total = choice === 'previous' ? this.getEditPriceOldTotal() : this.getEditPriceNewTotal();
    const department = this.departments.find(item => item.id === departmentId);
    if (!department) return 0;
    const type = choice === 'previous'
      ? this.editingReservation?.tipoSenia || this.getDefaultDepositType(department)
      : this.createForm.get('tipoSenia')?.value as DepositType;
    return this.getDepartmentDepositMinimum(department, total, type);
  }

  getEditDepositMinimumRange(): { min: number; max: number } {
    const previousMinimum = this.getEditPriceMinimumFor('previous');
    const newMinimum = this.getEditPriceMinimumFor('new');
    return {
      min: Math.min(previousMinimum, newMinimum),
      max: Math.max(previousMinimum, newMinimum)
    };
  }

  getEditPriceSelectedMinimum(): number {
    return this.manualEditDepositMinimum ?? this.getEditPriceMinimumFor('new');
  }

  setEditPriceChoice(choice: EditPriceChoice): void {
    this.editPriceChoice = choice;
    this.editPriceError = '';
    this.editPriceFieldError = null;
    this.updateRecommendedEditStatus();
  }

  onManualEditPriceChange(value: number | null): void {
    this.manualEditPrice = value;
    this.editPriceError = '';
    this.editPriceFieldError = null;
    this.updateRecommendedEditStatus();
  }

  onManualEditDepositMinimumChange(value: string): void {
    const parsedValue = value === '' ? null : Number(value);
    this.manualEditDepositMinimum = parsedValue !== null && Number.isFinite(parsedValue) ? parsedValue : null;
    this.editPriceError = '';
    this.editPriceFieldError = null;
    this.updateRecommendedEditStatus();
  }

  setEditReservationStatus(status: EditableReservationStatus): void {
    this.editReservationStatus = status;
    this.editStatusManuallySelected = true;
  }

  confirmEditPriceChoice(): void {
    this.editPriceError = '';
    this.editPriceFieldError = null;
    const finalAmount = this.getEditPriceFinalAmount();
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      this.editPriceError = 'Ingresá un precio final mayor a cero.';
      this.editPriceFieldError = 'price';
      return;
    }
    if (Math.abs(finalAmount * 100 - Math.round(finalAmount * 100)) > 1e-8) {
      this.editPriceError = 'El precio manual admite hasta dos decimales.';
      this.editPriceFieldError = 'price';
      return;
    }
    const minimumPrice = Math.min(this.getEditPriceOldTotal(), this.getEditPriceNewTotal());
    const maximumPrice = Math.max(this.getEditPriceOldTotal(), this.getEditPriceNewTotal());
    if (this.editPriceChoice === 'manual' && (finalAmount < minimumPrice || finalAmount > maximumPrice)) {
      this.editPriceError = 'El precio manual debe quedar entre el total anterior y el nuevo cálculo.';
      this.editPriceFieldError = 'price';
      return;
    }
    if (this.manualEditDepositMinimum === null) {
      this.editPriceError = 'Ingresá el mínimo de seña acordado para esta reserva.';
      this.editPriceFieldError = 'deposit';
      return;
    }
    const minimumRange = this.getEditDepositMinimumRange();
    if (this.manualEditDepositMinimum < minimumRange.min || this.manualEditDepositMinimum > minimumRange.max) {
      this.editPriceError = 'El mínimo de seña debe quedar entre el mínimo anterior y el nuevo mínimo calculado.';
      this.editPriceFieldError = 'deposit';
      return;
    }
    if (Math.abs(this.manualEditDepositMinimum * 100 - Math.round(this.manualEditDepositMinimum * 100)) > 1e-8) {
      this.editPriceError = 'El mínimo de seña admite hasta dos decimales.';
      this.editPriceFieldError = 'deposit';
      return;
    }
    const selectedMinimum = this.getEditPriceSelectedMinimum();
    if (selectedMinimum > finalAmount) {
      this.editPriceError = 'La seña mínima no puede superar el precio total de la reserva.';
      this.editPriceFieldError = 'deposit';
      return;
    }
    const depositShortfall = selectedMinimum - this.getEditPaidAmount();
    if (this.editReservationStatus === 'CONFIRMED' && depositShortfall > 0
      && !this.editManualConfirmationApproved) {
      this.openManualConfirmationForEdit(depositShortfall);
      return;
    }
    this.createForm.get('precioTotal')?.setValue(finalAmount);
    this.createForm.get('precioTotal')?.markAsDirty();
    this.editPriceDecisionConfirmed = true;
    this.showEditPriceModal = false;
    this.onCreate();
  }

  private updateRecommendedEditStatus(): void {
    if (this.editStatusManuallySelected) return;
    const paid = Number(this.createForm?.get('montoSenia')?.value || 0);
    this.editReservationStatus = paid >= this.getEditPriceSelectedMinimum()
      ? 'CONFIRMED'
      : 'PENDING';
  }

  getScheduleValidationError(): string {
    const form = this.createForm?.value;
    if (!form?.fechaCheckIn || !form?.fechaCheckOut) return '';
    if (form.fechaCheckOut < form.fechaCheckIn) return 'El check-out debe ser posterior al check-in.';
    if (form.incluirHorarios && !form.horaCheckInPlaneada) {
      return 'Ingresá la hora planeada de llegada, o desactivá la opción de horarios.';
    }
    if (form.fechaCheckOut !== form.fechaCheckIn) return '';
    if (!form.incluirHorarios) return 'Una reserva del mismo día requiere horarios planeados de llegada y salida.';
    if (!form.horaCheckInPlaneada || !form.horaCheckOutPlaneada) return 'Para una reserva del mismo día, ingresá las horas planeadas de llegada y salida.';
    if (form.horaCheckOutPlaneada <= form.horaCheckInPlaneada) return 'Para una reserva del mismo día, la hora de check-out debe ser posterior a la de check-in.';
    return '';
  }

  checkReservationAvailability(): boolean {
    if (this.showAvailabilityModal) return true;
    if (this.loading) return false;
    const checkInControl = this.createForm.get('fechaCheckIn');
    checkInControl?.updateValueAndValidity({ emitEvent: false });
    if (this.editingReservationId === null && checkInControl?.errors?.['pastDate']) return false;
    const form = this.createForm.value;
    if (!form.departmentId || !form.fechaCheckIn || !form.fechaCheckOut) return false;
    const activeStay = this.reservations.find(reservation =>
      reservation.departmentId === Number(form.departmentId)
      && reservation.enEstadia
      && !this.isLostReservation(reservation)
      && !this.isCancelled(reservation)
      && reservation.fechaCheckOut >= form.fechaCheckIn
      && reservation.fechaCheckIn <= form.fechaCheckOut
    );
    const candidates = this.reservations.filter(reservation =>
      reservation.departmentId === Number(form.departmentId)
      && reservation.id !== this.editingReservationId
      && !this.isLostReservation(reservation)
      && !this.isCancelled(reservation)
      && reservation.fechaCheckOut >= form.fechaCheckIn
      && reservation.fechaCheckIn <= form.fechaCheckOut
    );
    if (candidates.length === 0 && !activeStay) return false;
    if (this.fullDateConflictReservation) return false;

    this.availabilityActiveStay = activeStay || null;
    const reservationsToReview = activeStay && !candidates.some(item => item.id === activeStay.id)
      ? [...candidates, activeStay]
      : candidates;
    const previousTimes = new Map(this.availabilityCandidates.map(candidate => [candidate.reservation.id, candidate]));
    this.availabilityCandidates = reservationsToReview.map(reservation => ({
      reservation,
      checkInTime: previousTimes.get(reservation.id)?.checkInTime ?? reservation.horaCheckInPlaneada?.slice(0, 5) ?? '',
      checkOutTime: previousTimes.get(reservation.id)?.checkOutTime ?? reservation.horaCheckOutPlaneada?.slice(0, 5) ?? ''
    }));
    if (!form.incluirHorarios) {
      this.createForm.get('incluirHorarios')?.setValue(true, { emitEvent: false });
    }
    this.showAvailabilityModal = true;
    return true;
  }

  get availabilityHasMissingTimes(): boolean {
    const form = this.createForm?.value;
    return !form?.horaCheckInPlaneada
      || this.availabilityCandidates.some(candidate => !candidate.checkOutTime);
  }

  get availabilityAssessments(): AvailabilityAssessment[] {
    if (this.availabilityHasMissingTimes) return [];
    const form = this.createForm.value;
    const requestedStart = this.dateTimeMinutes(form.fechaCheckIn, form.horaCheckInPlaneada);
    const requestedEnd = this.dateTimeMinutes(form.fechaCheckOut, form.horaCheckOutPlaneada || '10:00');
    return this.availabilityCandidates.map(candidate => {
      const reservation = candidate.reservation;
      const existingStart = this.dateTimeMinutes(reservation.fechaCheckIn, candidate.checkInTime || '00:00');
      const existingEnd = this.dateTimeMinutes(reservation.fechaCheckOut, candidate.checkOutTime);
      const overlaps = requestedStart < existingEnd && requestedEnd > existingStart;
      let gapMinutes: number | null = null;
      if (!overlaps && reservation.fechaCheckOut === form.fechaCheckIn) gapMinutes = requestedStart - existingEnd;
      if (!overlaps && form.fechaCheckOut === reservation.fechaCheckIn) gapMinutes = existingStart - requestedEnd;
      return { candidate, overlaps, gapMinutes };
    });
  }

  get availabilityIsBlocked(): boolean {
    return this.availabilityHasMissingTimes
      || this.availabilityAssessments.some(item => item.overlaps);
  }

  getMarginClass(assessment: AvailabilityAssessment): string {
    if (assessment.overlaps || assessment.gapMinutes === null || assessment.gapMinutes <= 120) {
      return 'border-red-300 bg-red-50 text-red-800';
    }
    if (assessment.gapMinutes < 240) return 'border-amber-300 bg-amber-50 text-amber-900';
    return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }

  formatMargin(minutes: number | null): string {
    if (minutes === null) return 'No se pudo calcular';
    if (minutes < 0) return 'Los horarios se superponen';
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes ? `${hours} h ${remainingMinutes} min` : `${hours} h`;
  }

  closeAvailabilityModal(): void {
    if (this.savingAvailability) return;
    this.showAvailabilityModal = false;
    this.availabilityCandidates = [];
    this.availabilityActiveStay = null;
  }

  confirmAvailabilityAndCreate(): void {
    if (this.availabilityIsBlocked || this.savingAvailability) return;
    const request = this.createReservationRequest();
    if (!request.horaCheckOutPlaneada) {
      request.horaCheckOutPlaneada = '10:00';
      this.createForm.get('horaCheckOutPlaneada')?.setValue('10:00', { emitEvent: false });
    }
    this.savingAvailability = true;
    this.saveCandidateSchedules(0, request);
  }

  private saveCandidateSchedules(index: number, request: ReservationRequest): void {
    if (index >= this.availabilityCandidates.length) {
      this.savingAvailability = false;
      this.closeAvailabilityModal();
      this.submitReservation(request);
      return;
    }
    const candidate = this.availabilityCandidates[index];
    const reservation = candidate.reservation;
    if (candidate.checkOutTime === (reservation.horaCheckOutPlaneada || '').slice(0, 5)) {
      this.saveCandidateSchedules(index + 1, request);
      return;
    }
    if (reservation.checkInRealizado) {
      if (!candidate.checkOutTime) {
        this.savingAvailability = false;
        this.errorMessage = 'Ingresá la hora de check-out de la estadía en curso.';
        this.showErrorModal = true;
        return;
      }
      this.resService.updateActiveReservationCheckoutTime(reservation.id, candidate.checkOutTime).subscribe({
        next: updated => {
          candidate.reservation = updated;
          this.reservations = this.reservations.map(item => item.id === updated.id ? updated : item);
          this.saveCandidateSchedules(index + 1, request);
        },
        error: err => {
          this.savingAvailability = false;
          this.errorMessage = this.extractErrorMessage(err);
          this.showErrorModal = true;
        }
      });
      return;
    }
    const department = this.departments.find(item => item.id === reservation.departmentId);
    const depositType = reservation.tipoSenia || this.getDefaultDepositType(department);
    if (!depositType) {
      this.savingAvailability = false;
      this.errorMessage = 'No se encontró una modalidad de seña configurada para el departamento de esta reserva.';
      this.showErrorModal = true;
      return;
    }
    const updateRequest: ReservationRequest = {
      firstName: reservation.firstName,
      lastName: reservation.lastName,
      documentNumber: reservation.documentNumber,
      phoneNumber: reservation.phoneNumber,
      cantidadPersonas: reservation.cantidadPersonas,
      cantidadVehiculos: reservation.cantidadVehiculos || 0,
      fechaCheckIn: reservation.fechaCheckIn,
      fechaCheckOut: reservation.fechaCheckOut,
      ownerTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      horaCheckInPlaneada: candidate.checkInTime || '13:00',
      horaCheckOutPlaneada: candidate.checkOutTime,
      departmentId: reservation.departmentId,
      precioTotal: reservation.precioTotal,
      tipoSenia: depositType
    };
    this.resService.updateReservation(reservation.id, updateRequest).subscribe({
      next: updated => {
        candidate.reservation = updated;
        this.reservations = this.reservations.map(item => item.id === updated.id ? updated : item);
        this.saveCandidateSchedules(index + 1, request);
      },
      error: err => {
        this.savingAvailability = false;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
      }
    });
  }

  private dateTimeMinutes(date: string, time: string): number {
    const [year, month, day] = date.split('-').map(Number);
    const [hours, minutes] = time.split(':').map(Number);
    return Date.UTC(year, month - 1, day) / 60_000 + hours * 60 + minutes;
  }

  /**
   * Calcula automáticamente la cantidad de noches y el precio total
   * basado en el departamento seleccionado y las fechas.
   */
  calculateSmartPricing(): void {
    const deptId = this.createForm.get('departmentId')?.value;
    const checkIn = this.createForm.get('fechaCheckIn')?.value;
    const checkOut = this.createForm.get('fechaCheckOut')?.value;

    // Buscar el precio por noche del departamento seleccionado
    if (deptId) {
      const dept = this.departments.find(d => d.id === Number(deptId));
      this.selectedDepartmentPrice = dept?.precioPorNoche ?? null;
      this.selectedDepartmentDepositPercentage = dept?.porcentajeSeniaRequerida ?? null;
      this.selectedDepartmentFixedDeposit = dept?.montoSeniaRequerida ?? null;
    } else {
      this.selectedDepartmentPrice = null;
      this.selectedDepartmentDepositPercentage = null;
      this.selectedDepartmentFixedDeposit = null;
    }

    // Calcular cantidad de noches
    this.calculatedNights = checkIn === checkOut && this.createForm.get('incluirHorarios')?.value
      ? 1
      : calculateNightCount(checkIn, checkOut);
    this.createForm.get('cantidadNoches')?.setValue(this.calculatedNights, { emitEvent: false });

    // Calcular precio total = precio por noche × cantidad de noches
    if (this.selectedDepartmentPrice !== null && this.calculatedNights !== null) {
      this.calculatedTotal = this.selectedDepartmentPrice * this.calculatedNights;
      if (this.createForm.get('precioTotal')?.pristine) {
        this.createForm.get('precioTotal')?.setValue(this.calculatedTotal, { emitEvent: false });
      }
    } else {
      this.calculatedTotal = null;
      if (this.createForm.get('precioTotal')?.pristine) {
        this.createForm.get('precioTotal')?.setValue(null, { emitEvent: false });
      }
    }
    this.calculateDepositMinimum();
    this.updateRecommendedEditStatus();
  }

  private calculateDepositMinimum(): void {
    const rawTotal = this.createForm.get('precioTotal')?.value;
    const total = Number(rawTotal);
    const department = this.departments.find(item => item.id === Number(this.createForm.get('departmentId')?.value));
    const depositType = this.createForm.get('tipoSenia')?.value as DepositType;
    if (!department || !depositType || rawTotal === null || rawTotal === '' || !Number.isFinite(total) || total < 0) {
      this.calculatedDepositMinimum = null;
      return;
    }
    this.calculatedDepositMinimum = this.getDepartmentDepositMinimum(department, total, depositType);
  }

  getReservationDepositMinimum(reservation: ReservationResponse): number {
    const department = this.departments.find(item => item.id === reservation.departmentId);
    if (!department) return 0;
    return this.getDepartmentDepositMinimum(
      department,
      reservation.precioTotal,
      reservation.tipoSenia || this.getDefaultDepositType(department)
    );
  }

  private getDepartmentDepositMinimum(department: DepartmentResponse, total: number, type: DepositType | null): number {
    if (type === null) return 0;
    if (type === 'FIXED_AMOUNT') {
      return department.montoSeniaRequerida ?? 0;
    }
    return this.roundUpToCurrencyCent(total * (department.porcentajeSeniaRequerida ?? 0) / 100);
  }

  private roundUpToCurrencyCent(amount: number): number {
    const scaledAmount = amount * 100;
    const floatingPointTolerance = Number.EPSILON * Math.max(1, Math.abs(scaledAmount));
    return Math.ceil(scaledAmount - floatingPointTolerance) / 100;
  }

  private getConfiguredDepositTypes(department?: DepartmentResponse): DepositType[] {
    if (!department) return [];
    const types: DepositType[] = [];
    if (department.porcentajeSeniaRequerida !== null && department.porcentajeSeniaRequerida !== undefined) {
      types.push('PERCENTAGE');
    }
    if (department.montoSeniaRequerida !== null && department.montoSeniaRequerida !== undefined) {
      types.push('FIXED_AMOUNT');
    }
    return types;
  }

  isDepositTypeConfigured(type: DepositType): boolean {
    const departmentId = Number(this.createForm?.get('departmentId')?.value);
    const department = this.departments.find(item => item.id === departmentId);
    return this.getConfiguredDepositTypes(department).includes(type);
  }

  get isDepositTypeSelectorLocked(): boolean {
    const departmentId = Number(this.createForm?.get('departmentId')?.value);
    const department = this.departments.find(item => item.id === departmentId);
    return this.getConfiguredDepositTypes(department).length <= 1;
  }

  private getDefaultDepositType(department?: DepartmentResponse): DepositType | null {
    const types = this.getConfiguredDepositTypes(department);
    if (types.length === 1) return types[0];
    if (types.length === 2) return department?.baseCalculoSenia === 'NIGHT_PRICE' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
    return null;
  }

  getDepositRemainingToConfirm(reservation: ReservationResponse): number {
    return Math.max(0, this.getReservationDepositMinimum(reservation) - this.getNetAmountReceived(reservation));
  }

  openManualConfirmationDialog(reservation: ReservationResponse): void {
    if (!this.canManuallyConfirm(reservation)) return;
    this.manualConfirmationReservation = reservation;
    this.manualConfirmationSource = 'LIST';
    this.manualConfirmationMissingAmount = this.getDepositRemainingToConfirm(reservation);
    this.manualConfirmationError = '';
    this.showManualConfirmationDialog = true;
  }

  private openManualConfirmationForEdit(missingAmount: number): void {
    this.manualConfirmationReservation = this.editingReservation;
    this.manualConfirmationSource = 'EDIT';
    this.manualConfirmationMissingAmount = Math.max(0, missingAmount);
    this.manualConfirmationError = '';
    this.showManualConfirmationDialog = true;
  }

  cancelManualConfirmation(): void {
    if (this.savingManualConfirmation) return;
    const source = this.manualConfirmationSource;
    this.closeManualConfirmationDialog();
    if (source === 'EDIT') {
      this.editManualConfirmationApproved = false;
      this.editReservationStatus = 'PENDING';
      this.editStatusManuallySelected = true;
    }
  }

  confirmManualConfirmation(): void {
    if (this.manualConfirmationSource === 'EDIT') {
      this.editManualConfirmationApproved = true;
      this.closeManualConfirmationDialog();
      this.confirmEditPriceChoice();
      return;
    }
    const reservation = this.manualConfirmationReservation;
    if (!reservation || !this.canManuallyConfirm(reservation) || this.savingManualConfirmation) return;

    this.savingManualConfirmation = true;
    this.manualConfirmationError = '';
    this.resService.confirmReservationManually(reservation.id).subscribe({
      next: updatedReservation => {
        this.savingManualConfirmation = false;
        this.reservations = this.reservations.map(item => item.id === updatedReservation.id ? updatedReservation : item);
        this.closeManualConfirmationDialog();
      },
      error: err => {
        this.savingManualConfirmation = false;
        this.manualConfirmationError = this.extractErrorMessage(err);
      }
    });
  }

  private closeManualConfirmationDialog(): void {
    this.showManualConfirmationDialog = false;
    this.manualConfirmationReservation = null;
    this.manualConfirmationSource = null;
    this.manualConfirmationMissingAmount = 0;
    this.manualConfirmationError = '';
  }

  getDepositRemainingAfterInput(): number {
    if (!this.depositReservation) return 0;
    return Math.max(0, this.getDepositRemainingToConfirm(this.depositReservation) - Number(this.depositAmount || 0));
  }

  formatAmount(amount: number): string {
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(amount);
  }

  getReservationStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      PENDING: 'Pendiente',
      CONFIRMED: 'Confirmada',
      CANCELED: 'Cancelada',
      CANCELLED: 'Cancelada',
      UNATTENDED: 'Perdida',
      CHECKED_IN: 'Con check-in',
      COMPLETED: 'Completada'
    };
    return labels[status] || status;
  }

  openDepositModal(reservation: ReservationResponse): void {
    if (!this.canRegisterDeposit(reservation)) return;
    this.depositReservation = reservation;
    this.depositAmount = null;
    this.depositError = '';
    this.showDepositModal = true;
  }

  closeDepositModal(): void {
    if (this.savingDeposit) return;
    this.showDepositModal = false;
    this.depositReservation = null;
    this.depositAmount = null;
    this.depositError = '';
  }

  confirmDeposit(): void {
    if (!this.depositReservation || this.savingDeposit) return;
    if (!this.canRegisterDeposit(this.depositReservation)) {
      this.depositError = 'No se pueden registrar pagos para una reserva desatendida.';
      return;
    }
    const amount = Number(this.depositAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      this.depositError = 'Ingresá un importe mayor a cero.';
      return;
    }

    const outstanding = Math.max(0, this.depositReservation.precioTotal - this.getNetAmountReceived(this.depositReservation));
    if (amount > outstanding) {
      this.depositError = 'El pago no puede superar el saldo pendiente de la reserva.';
      return;
    }

    this.savingDeposit = true;
    this.resService.registerDeposit(this.depositReservation.id, amount).subscribe({
      next: () => {
        this.savingDeposit = false;
        this.closeDepositModal();
        this.loadReservations();
      },
      error: (err) => {
        this.savingDeposit = false;
        this.depositError = this.extractErrorMessage(err);
      }
    });
  }

  closeErrorModal(): void {
    this.showErrorModal = false;
    this.errorMessage = '';
  }

  closeEditSuccessModal(): void {
    this.showEditSuccessModal = false;
  }

  onAutoFill(): void {
    const data = this.autoFill.autoFillReservation();
    this.createForm.get('precioTotal')?.reset(null, { emitEvent: false });
    this.createForm.get('montoSenia')?.reset(null, { emitEvent: false });
    this.createForm.patchValue(data);

    // Seleccionar un departamento aleatorio si hay departamentos disponibles
    const bookableDepartments = this.departments.filter(department =>
      !department.pausado && department.estadoOperativo !== 'MAJOR_DAMAGE');
    if (bookableDepartments.length > 0) {
      const randomDept = bookableDepartments[Math.floor(Math.random() * bookableDepartments.length)];
      this.createForm.get('departmentId')?.setValue(randomDept.id, { emitEvent: true });
      // emitEvent: true dispara calculateSmartPricing() para calcular noches y precio total
    }
  }

  formatReservationDateTime(date: string | null | undefined, time?: string | null): string {
    if (!date) return '';
    const [year, month, day] = date.split('-');
    const formattedDate = year && month && day ? `${day}/${month}/${year}` : date;
    return time ? `${formattedDate} · ${time.slice(0, 5)}` : formattedDate;
  }

  private extractErrorMessage(err: any): string {
    const body = err.error;
    if (body?.validationErrors && Array.isArray(body.validationErrors) && body.validationErrors.length > 0) {
      return body.validationErrors.join('. ');
    }
    if (body?.businessErrorDescription) {
      return body.businessErrorDescription;
    }
    if (body?.error) {
      return body.error;
    }
    if (body?.message) {
      return body.message;
    }
    return 'Error de servidor. Verificá los datos e intentá de nuevo.';
  }

  onCancel(reservation: ReservationResponse): void {
    if (!this.canCancelReservation(reservation)) return;
    this.reservationToCancel = reservation;
    this.cancelRefundAmount = null;
    this.cancelError = '';
    this.showCancelModal = true;
  }

  closeCancelModal(): void {
    if (this.cancellingReservation) return;
    this.showCancelModal = false;
    this.reservationToCancel = null;
    this.cancelRefundAmount = null;
    this.cancelError = '';
  }

  confirmCancelReservation(): void {
    if (!this.reservationToCancel || this.cancellingReservation) return;
    if (!this.canCancelReservation(this.reservationToCancel)) {
      this.cancelError = 'No se puede cancelar una reserva desatendida.';
      return;
    }
    const totalReceived = this.reservationToCancel.montoSenia || 0;
    const refundableBalance = this.getRefundableBalance(this.reservationToCancel);
    if (totalReceived > 0 && this.cancelRefundAmount === null) {
      this.cancelError = 'Indicá cuánto se devolvió en esta cancelación; ingresá 0 si no hubo devolución.';
      return;
    }
    const refundAmount = this.cancelRefundAmount ?? 0;
    if (refundAmount < 0 || refundAmount > refundableBalance
      || Math.abs(refundAmount * 100 - Math.round(refundAmount * 100)) > 1e-8) {
      this.cancelError = 'La devolución debe tener hasta dos decimales y no puede superar el saldo aún no devuelto.';
      return;
    }
    this.cancellingReservation = true;
    this.resService.cancelReservation(
      this.reservationToCancel.id,
      totalReceived > 0 ? refundAmount : undefined
    ).subscribe({
      next: () => {
        this.cancellingReservation = false;
        this.closeCancelModal();
        this.loadReservations();
      },
      error: (err) => {
        this.cancellingReservation = false;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
      }
    });
  }

}
