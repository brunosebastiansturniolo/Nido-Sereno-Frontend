import { Component, ElementRef, inject, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ReservationService } from '../../services/reservation.service';
import { DepositType, ReservationRequest, ReservationResponse } from '../../models/reservation.models';
import { DepartmentService } from '../../services/department.service';
import { DepartmentResponse } from '../../models/department.models';
import { AutoFillService } from '../../services/auto-fill.service';
import { ErrorModalComponent } from '../../shared/error-modal/error-modal';
import { addNightsToDate, calculateNightCount, getCurrentLocalDateString } from '../../shared/pricing.utils';

type ReservationFilter = 'ARRIVING' | 'IN_STAY' | 'CANCELLED';
type EditPriceChoice = 'previous' | 'new' | 'manual';
type EditableReservationStatus = 'PENDING' | 'CONFIRMED';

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
  private deptService = inject(DepartmentService);
  private autoFill = inject(AutoFillService);
  private fb = inject(FormBuilder);

  reservations: ReservationResponse[] = [];
  selectedReservationFilters = new Set<ReservationFilter>();
  allReservationsSelected = true;
  departments: DepartmentResponse[] = [];
  loading = false;
  error = '';
  success = '';
  savingReservation = false;
  showEditSuccessModal = false;
  showErrorModal = false;
  errorMessage = '';
  showDepositModal = false;
  showCancelModal = false;
  reservationToCancel: ReservationResponse | null = null;
  cancellingReservation = false;
  depositReservation: ReservationResponse | null = null;
  depositAmount: number | null = null;
  depositError = '';
  savingDeposit = false;
  showAvailabilityModal = false;
  availabilityCandidates: AvailabilityCandidate[] = [];
  availabilityActiveStay: ReservationResponse | null = null;
  savingAvailability = false;
  editingReservationId: number | null = null;
  editingReservation: ReservationResponse | null = null;
  showEditPriceModal = false;
  editPriceChoice: EditPriceChoice = 'new';
  editMinimumChoice: 'previous' | 'new' | null = null;
  editReservationStatus: EditableReservationStatus = 'PENDING';
  manualEditPrice: number | null = null;
  editPriceError = '';
  private editPriceDecisionConfirmed = false;
  private editStatusManuallySelected = false;

  get noDepartments(): boolean {
    return this.departments.length === 0;
  }

  get filteredReservations(): ReservationResponse[] {
    if (this.selectedReservationFilters.size === 0) return this.reservations;
    return this.reservations.filter(reservation =>
      (this.selectedReservationFilters.has('ARRIVING') && this.isArriving(reservation))
      || (this.selectedReservationFilters.has('IN_STAY') && reservation.enEstadia)
      || (this.selectedReservationFilters.has('CANCELLED') && this.isCancelled(reservation))
    );
  }

  createForm!: FormGroup;
  selectedDepartmentPrice: number | null = null;
  selectedDepartmentDepositPercentage: number | null = null;
  selectedDepartmentFixedDeposit: number | null = null;
  calculatedDepositMinimum: number | null = null;
  calculatedNights: number | null = null;
  calculatedTotal: number | null = null;

  private validateNewReservationCheckInDate = (control: AbstractControl): ValidationErrors | null => {
    if (this.editingReservationId !== null || !control.value) return null;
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
      tipoSenia: ['PERCENTAGE' as DepositType, [Validators.required]],
      precioTotal: [null, [Validators.min(0)]],
      montoSenia: [null, [Validators.min(0)]]
    });

    // Recalcular cuando cambian las fechas o el departamento
    this.createForm.get('departmentId')?.valueChanges.subscribe(departmentId => {
      const selectedDepartment = this.departments.find(item => item.id === Number(departmentId));
      this.createForm.get('tipoSenia')?.setValue(this.getDefaultDepositType(selectedDepartment), { emitEvent: false });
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

  canEditReservation(reservation: ReservationResponse): boolean {
    return !reservation.checkInRealizado && !this.isCancelled(reservation);
  }

  private isArriving(reservation: ReservationResponse): boolean {
    return (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED')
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
   * Devuelve la fecha mínima de check-in permitida para una reserva nueva.
   */
  getCheckInMinDate(): string | null {
    return this.editingReservationId === null ? getCurrentLocalDateString() : null;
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
      next: (data) => { this.reservations = data; this.loading = false; },
      error: (err) => { console.error(err); this.loading = false; }
    });
  }

  onCreate(): void {
    const checkInControl = this.createForm.get('fechaCheckIn');
    checkInControl?.updateValueAndValidity({ emitEvent: false });
    if (this.editingReservationId === null && checkInControl?.errors?.['pastDate']) {
      checkInControl.markAsTouched();
    }
    const scheduleError = this.getScheduleValidationError();
    if (scheduleError) {
      this.errorMessage = scheduleError;
      this.showErrorModal = true;
      return;
    }
    if (this.createForm.invalid) return;
    const formValue = this.createForm.value;
    const department = this.departments.find(item => item.id === Number(formValue.departmentId));
    if (department?.pausado && this.editingReservation?.departmentId !== department.id) {
      this.errorMessage = 'El departamento está pausado y no admite nuevas reservas.';
      this.showErrorModal = true;
      return;
    }
    if (this.checkReservationAvailability()) return;
    if (this.editingReservation && this.editingReservation.departmentId !== Number(formValue.departmentId)
      && !this.editPriceDecisionConfirmed) {
      this.openEditPriceModal();
      return;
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
      montoSenia: formValue.montoSenia ?? 0,
      tipoSenia: formValue.tipoSenia as DepositType,
      ...(this.editingReservationId !== null ? { estado: this.editReservationStatus } : {})
    };
  }

  private submitReservation(request: ReservationRequest): void {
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
        this.editPriceDecisionConfirmed = false;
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
    this.editingReservation = reservation;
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
    this.createForm.get('phoneNumber')?.disable({ emitEvent: false });
    this.createForm.markAsPristine();
    this.editPriceChoice = 'new';
    this.editMinimumChoice = null;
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
    this.editingReservation = null;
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
    this.showEditPriceModal = false;
  }

  openEditPriceModal(): void {
    this.editPriceChoice = 'new';
    this.editMinimumChoice = null;
    this.manualEditPrice = null;
    this.editPriceError = '';
    this.editPriceDecisionConfirmed = false;
    this.editStatusManuallySelected = false;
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

  getManualPriceNeedsMinimumChoice(): boolean {
    const manual = Number(this.manualEditPrice);
    return this.editPriceChoice === 'manual'
      && this.getEditPriceNewTotal() > this.getEditPriceOldTotal()
      && manual > this.getEditPriceOldTotal()
      && manual < this.getEditPriceNewTotal();
  }

  getEditPriceSelectedMinimum(): number {
    if (this.editPriceChoice === 'previous') return this.getEditPriceMinimumFor('previous');
    if (this.editPriceChoice === 'new') return this.getEditPriceMinimumFor('new');
    if (this.getManualPriceNeedsMinimumChoice()) {
      return this.getEditPriceMinimumFor(this.editMinimumChoice || 'new');
    }
    return this.getEditPriceMinimumFor(Number(this.manualEditPrice) <= this.getEditPriceOldTotal() ? 'previous' : 'new');
  }

  setEditPriceChoice(choice: EditPriceChoice): void {
    this.editPriceChoice = choice;
    this.editMinimumChoice = null;
    this.editPriceError = '';
    this.updateRecommendedEditStatus();
  }

  onManualEditPriceChange(value: number | null): void {
    this.manualEditPrice = value;
    this.updateRecommendedEditStatus();
  }

  setEditMinimumChoice(choice: 'previous' | 'new'): void {
    this.editMinimumChoice = choice;
    this.updateRecommendedEditStatus();
  }

  setEditReservationStatus(status: EditableReservationStatus): void {
    this.editReservationStatus = status;
    this.editStatusManuallySelected = true;
  }

  confirmEditPriceChoice(): void {
    const finalAmount = this.getEditPriceFinalAmount();
    if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
      this.editPriceError = 'Ingresá un precio final mayor a cero.';
      return;
    }
    if (this.getManualPriceNeedsMinimumChoice() && !this.editMinimumChoice) {
      this.editPriceError = 'Elegí qué mínimo de seña se aplicará al precio intermedio.';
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
    if (form.incluirHorarios && (!form.horaCheckInPlaneada || !form.horaCheckOutPlaneada)) {
      return 'Ingresá las horas planeadas de llegada y salida, o desactivá la opción de horarios.';
    }
    if (form.fechaCheckOut !== form.fechaCheckIn) return '';
    if (!form.incluirHorarios) return 'Una reserva del mismo día requiere horarios planeados de llegada y salida.';
    if (!form.horaCheckInPlaneada || !form.horaCheckOutPlaneada) return 'Ingresá las horas planeadas de llegada y salida.';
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
      && !this.isCancelled(reservation)
    );
    const candidates = this.reservations.filter(reservation =>
      reservation.departmentId === Number(form.departmentId)
      && reservation.id !== this.editingReservationId
      && !this.isCancelled(reservation)
      && reservation.fechaCheckOut >= form.fechaCheckIn
      && reservation.fechaCheckIn <= form.fechaCheckOut
    );
    if (candidates.length === 0 && !activeStay) return false;

    this.availabilityActiveStay = activeStay || null;
    const reservationsToReview = activeStay && !candidates.some(item => item.id === activeStay.id)
      ? [...candidates, activeStay]
      : candidates;
    this.availabilityCandidates = reservationsToReview.map(reservation => ({
      reservation,
      checkInTime: reservation.horaCheckInPlaneada?.slice(0, 5) || '',
      checkOutTime: reservation.horaCheckOutPlaneada?.slice(0, 5) || ''
    }));
    if (!form.incluirHorarios) {
      this.createForm.get('incluirHorarios')?.setValue(true, { emitEvent: false });
    }
    this.showAvailabilityModal = true;
    return true;
  }

  get availabilityHasMissingTimes(): boolean {
    const form = this.createForm?.value;
    return !form?.horaCheckInPlaneada || !form?.horaCheckOutPlaneada
      || this.availabilityCandidates.some(candidate => !candidate.checkInTime || !candidate.checkOutTime);
  }

  get availabilityAssessments(): AvailabilityAssessment[] {
    if (this.availabilityHasMissingTimes) return [];
    const form = this.createForm.value;
    const requestedStart = this.dateTimeMinutes(form.fechaCheckIn, form.horaCheckInPlaneada);
    const requestedEnd = this.dateTimeMinutes(form.fechaCheckOut, form.horaCheckOutPlaneada);
    return this.availabilityCandidates.map(candidate => {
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
    return !!this.availabilityActiveStay || this.availabilityHasMissingTimes
      || this.availabilityAssessments.some(item => item.overlaps);
  }

  getMarginClass(assessment: AvailabilityAssessment): string {
    if (assessment.overlaps || assessment.gapMinutes === null || assessment.gapMinutes < 120) {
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
    if (candidate.checkInTime === (reservation.horaCheckInPlaneada || '').slice(0, 5)
      && candidate.checkOutTime === (reservation.horaCheckOutPlaneada || '').slice(0, 5)) {
      this.saveCandidateSchedules(index + 1, request);
      return;
    }
    if (reservation.checkInRealizado) {
      this.savingAvailability = false;
      this.errorMessage = `No se pueden agregar horarios a la reserva de ${reservation.firstName} ${reservation.lastName} porque ya tiene un check-in realizado.`;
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
      horaCheckInPlaneada: candidate.checkInTime,
      horaCheckOutPlaneada: candidate.checkOutTime,
      departmentId: reservation.departmentId,
      precioTotal: reservation.precioTotal,
      montoSenia: reservation.montoSenia || 0,
      tipoSenia: reservation.tipoSenia || this.getDefaultDepositType(
        this.departments.find(item => item.id === reservation.departmentId)
      )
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
      this.selectedDepartmentFixedDeposit = dept?.montoSeniaRequerida
        ?? (dept?.baseCalculoSenia === 'NIGHT_PRICE'
          ? (dept.precioPorNoche * dept.porcentajeSeniaRequerida / 100)
          : null);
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
    const total = Number(this.createForm.get('precioTotal')?.value);
    const department = this.departments.find(item => item.id === Number(this.createForm.get('departmentId')?.value));
    const depositType = this.createForm.get('tipoSenia')?.value as DepositType;
    if (!department || !Number.isFinite(total) || total <= 0) {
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

  private getDepartmentDepositMinimum(department: DepartmentResponse, total: number, type: DepositType): number {
    if (type === 'FIXED_AMOUNT') {
      return department.montoSeniaRequerida
        ?? (department.baseCalculoSenia === 'NIGHT_PRICE'
          ? department.precioPorNoche * department.porcentajeSeniaRequerida / 100
          : 0);
    }
    return total * department.porcentajeSeniaRequerida / 100;
  }

  private getDefaultDepositType(department?: DepartmentResponse): DepositType {
    return department?.baseCalculoSenia === 'NIGHT_PRICE' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
  }

  getDepositRemainingToConfirm(reservation: ReservationResponse): number {
    return Math.max(0, this.getReservationDepositMinimum(reservation) - (reservation.montoSenia || 0));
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
      CHECKED_IN: 'Con check-in',
      COMPLETED: 'Completada'
    };
    return labels[status] || status;
  }

  openDepositModal(reservation: ReservationResponse): void {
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
    if (!this.depositReservation) return;
    const amount = Number(this.depositAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      this.depositError = 'Ingresá un importe mayor a cero.';
      return;
    }

    const outstanding = Math.max(0, this.depositReservation.precioTotal - (this.depositReservation.montoSenia || 0));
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
    const bookableDepartments = this.departments.filter(department => !department.pausado);
    if (bookableDepartments.length > 0) {
      const randomDept = bookableDepartments[Math.floor(Math.random() * bookableDepartments.length)];
      this.createForm.get('departmentId')?.setValue(randomDept.id, { emitEvent: true });
      // emitEvent: true dispara calculateSmartPricing() para calcular noches y precio total
    }
  }

  formatReservationDateTime(date: string, time?: string | null): string {
    return time ? `${date} · ${time.slice(0, 5)}` : date;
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
    this.reservationToCancel = reservation;
    this.showCancelModal = true;
  }

  closeCancelModal(): void {
    if (this.cancellingReservation) return;
    this.showCancelModal = false;
    this.reservationToCancel = null;
  }

  confirmCancelReservation(): void {
    if (!this.reservationToCancel || this.cancellingReservation) return;
    this.cancellingReservation = true;
    this.resService.cancelReservation(this.reservationToCancel.id).subscribe({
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
