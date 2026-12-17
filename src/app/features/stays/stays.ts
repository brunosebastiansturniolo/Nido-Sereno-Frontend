import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormArray, ReactiveFormsModule, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { StayService } from '../../services/stay.service';
import { StayResponse, StayRequest, StayFinalizationRequest, StayCheckoutPreparationRequest, StayExtensionRequest, CheckInRequest, RetroactiveCheckInRequest, RetroactiveStayRequest } from '../../models/stay.models';
import { TenantRequest, TenantSearchResponse } from '../../models/tenant.models';
import { GuestCheckInAccessResponse } from '../../models/guest-check-in.models';
import { ReservationService } from '../../services/reservation.service';
import { ReservationResponse } from '../../models/reservation.models';
import { DepartmentService } from '../../services/department.service';
import { DepartmentCondition, DepartmentResponse } from '../../models/department.models';
import { TenantService } from '../../services/tenant.service';
import { GuestCheckInService } from '../../services/guest-check-in.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { ErrorModalComponent } from '../../shared/error-modal/error-modal';
import { addNightsToDate, calculateNightCount, getCurrentLocalDateString, getCurrentLocalDateTimeString } from '../../shared/pricing.utils';
import { debounceTime, distinctUntilChanged, switchMap, tap, catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { requiresCheckInConditionConfirmation } from '../../shared/department-condition.utils';
import * as QRCode from 'qrcode';

type StayFilter = 'PROGRAMMED' | 'IN_PROGRESS' | 'COMPLETED' | 'LOST';
type StaySortKey = 'checkIn' | 'checkOut' | 'tenant' | 'netPaid';
type SortDirection = 'asc' | 'desc';

@Component({
  selector: 'app-stays',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, ErrorModalComponent, RouterLink],
  templateUrl: './stays.html',
  styleUrl: './stays.css'
})
export class StaysComponent implements OnInit {
  private stayService = inject(StayService);
  private resService = inject(ReservationService);
  private deptService = inject(DepartmentService);
  private tenantService = inject(TenantService);
  private guestCheckInService = inject(GuestCheckInService);
  private autoFill = inject(AutoFillService);
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  isCheckInView = this.route.snapshot.data['view'] === 'check-in';

  stays: StayResponse[] = [];
  stayDetails: StayResponse | null = null;
  selectedStayFilters = new Set<StayFilter>();
  staySortKey: StaySortKey | null = null;
  staySortDirection: SortDirection = 'asc';
  reservations: ReservationResponse[] = [];
  allReservations: ReservationResponse[] = [];
  earlyCheckInScheduleConflicts: ReservationResponse[] = [];
  earlyCheckInScheduleMissingTimes: ReservationResponse[] = [];
  showAllEarlyCheckInConflicts = false;
  earlyCheckInScheduleServerMessage = '';
  scheduleConflictCancellationReservation: ReservationResponse | null = null;
  scheduleConflictCancelRefundAmount: number | null = null;
  scheduleConflictCancelError = '';
  cancellingScheduleConflict = false;
  departments: DepartmentResponse[] = [];
  departmentConditionOptions: { value: DepartmentCondition; label: string }[] = [
    { value: 'GOOD', label: 'Bueno, listo para recibir huéspedes' },
    { value: 'MINOR_DAMAGE', label: 'Daños menores' },
    { value: 'MAJOR_DAMAGE', label: 'Daños mayores' },
    { value: 'CLEANING_REQUIRED', label: 'Requiere limpieza' }
  ];
  loading = false;
  error = '';
  success = '';
  checkoutStayId: number | null = null;
  showExtendStayModal = false;
  extendStayId: number | null = null;
  extendingStay: StayResponse | null = null;
  extendStayError = '';
  isSubmittingStayExtension = false;
  showErrorModal = false;
  errorMessage = '';
  checkInDateBusinessError = '';
  checkoutDateBusinessError = '';
  showCheckInSuccessModal = false;
  showCheckoutSuccessModal = false;
  showRetroactiveStaySuccessModal = false;
  isSubmittingCheckIn = false;
  isSubmittingRetroactiveStay = false;
  isSubmittingCheckout = false;
  retroactivePaymentStay: StayResponse | null = null;
  retroactivePaymentAmount: number | null = null;
  retroactivePaymentError = '';
  savingRetroactivePayment = false;
  showRetroactiveCheckInModal = false;
  retroactiveCheckInAcknowledged = false;
  showDepartmentConditionConfirmation = false;
  departmentConditionConfirmationMessage = '';
  private pendingConditionCheckIn: {
    type: 'express' | 'existing';
    request: StayRequest | CheckInRequest;
    retroactive: boolean;
  } | null = null;

  get noDepartments(): boolean {
    return this.departments.length === 0;
  }

  get noAvailableDepartments(): boolean {
    return !this.departments.some(department => !department.pausado && department.estadoOperativo !== 'MAJOR_DAMAGE');
  }

  get noReservations(): boolean {
    return this.reservations.length === 0;
  }

  get hasEarlyCheckInScheduleBlock(): boolean {
    return this.earlyCheckInScheduleConflicts.length > 0
      || this.earlyCheckInScheduleMissingTimes.length > 0
      || Boolean(this.earlyCheckInScheduleServerMessage);
  }

  get visibleEarlyCheckInScheduleConflicts(): ReservationResponse[] {
    return this.showAllEarlyCheckInConflicts
      ? this.earlyCheckInScheduleConflicts
      : this.earlyCheckInScheduleConflicts.slice(0, 1);
  }

  get additionalEarlyCheckInConflictCount(): number {
    return Math.max(0, this.earlyCheckInScheduleConflicts.length - 1);
  }

  getCheckInMinimumDateTime(): string {
    const yesterday = new Date();
    yesterday.setHours(0, 0, 0, 0);
    yesterday.setDate(yesterday.getDate() - 1);
    const date = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    return `${date}T00:00`;
  }

  getCheckInMaximumDateTime(): string {
    return getCurrentLocalDateTimeString();
  }

  getCheckOutMaximumDateTime(): string {
    return getCurrentLocalDateTimeString();
  }

  getRetroactiveMaxDate(daysAgo = 1): string {
    const date = new Date(`${getCurrentLocalDateString()}T00:00:00`);
    date.setDate(date.getDate() - daysAgo);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  onExistingCheckInDateChange(): void {
    this.checkInDateBusinessError = '';
    this.retroactiveCheckInAcknowledged = false;
    const value = this.existingForm.get('fechaHoraCheckInReal')?.value;
    const retroactive = this.isBeforeYesterday(value);
    this.updateEntryConditionValidator(retroactive);
    this.updateCheckInPaymentValidator();
    this.updateEarlyCheckInScheduleConflicts();

    if (retroactive) {
      this.showRetroactiveCheckInModal = true;
    } else {
      this.showRetroactiveCheckInModal = false;
    }
  }

  confirmRetroactiveCheckIn(): void {
    this.retroactiveCheckInAcknowledged = true;
    this.showRetroactiveCheckInModal = false;
  }

  closeRetroactiveCheckInModal(): void {
    this.showRetroactiveCheckInModal = false;
  }

  get checkInDateMismatch(): boolean {
    const actualCheckInDate = this.existingForm?.get('fechaHoraCheckInReal')?.value?.slice(0, 10);
    return Boolean(this.selectedReservation && actualCheckInDate
      && actualCheckInDate !== this.selectedReservation.fechaCheckIn);
  }

  get checkoutPlannedDate(): string | null {
    return this.stays.find(stay => stay.id === this.checkoutStayId)?.fechaCheckOutPlaneada ?? null;
  }

  getCheckoutStay(stayId: number | null): StayResponse | undefined {
    return this.stays.find(stay => stay.id === stayId);
  }

  get checkoutDateMismatch(): boolean {
    const actualCheckOutDate = this.checkoutForm?.get('fechaHoraCheckOutReal')?.value?.slice(0, 10);
    return Boolean(this.checkoutPlannedDate && actualCheckOutDate
      && actualCheckOutDate !== this.checkoutPlannedDate);
  }

  get filteredStays(): StayResponse[] {
    const filtered = this.selectedStayFilters.size === 0
      ? this.stays
      : this.stays.filter(stay => this.selectedStayFilters.has(this.getStayFilter(stay)));
    if (!this.staySortKey) return filtered;
    return [...filtered].sort((left, right) => this.compareStayValues(
      this.getStaySortValue(left, this.staySortKey!),
      this.getStaySortValue(right, this.staySortKey!)
    ));
  }

  toggleStaySort(key: StaySortKey): void {
    if (this.staySortKey === key) {
      this.staySortDirection = this.staySortDirection === 'asc' ? 'desc' : 'asc';
      return;
    }
    this.staySortKey = key;
    this.staySortDirection = 'asc';
  }

  setStaySortKey(key: StaySortKey | ''): void {
    if (!key) {
      this.staySortKey = null;
      return;
    }
    if (this.staySortKey !== key) this.staySortDirection = 'asc';
    this.staySortKey = key;
  }

  toggleStaySortDirection(): void {
    if (this.staySortKey) this.staySortDirection = this.staySortDirection === 'asc' ? 'desc' : 'asc';
  }

  getStaySortIndicator(key: StaySortKey): string {
    if (this.staySortKey !== key) return '';
    return this.staySortDirection === 'asc' ? '↑' : '↓';
  }

  private getStaySortValue(stay: StayResponse, key: StaySortKey): string | number | null {
    switch (key) {
      case 'checkIn':
        return stay.fechaHoraCheckInReal || stay.fechaCheckInPlaneada || null;
      case 'checkOut':
        return stay.fechaHoraCheckOutReal || stay.fechaCheckOutPlaneada || null;
      case 'tenant': {
        const tenant = stay.tenants?.[0];
        const name = tenant ? `${tenant.firstName || ''} ${tenant.lastName || ''}`.trim()
          : `${stay.reservanteFirstName || ''} ${stay.reservanteLastName || ''}`.trim();
        return name || null;
      }
      case 'netPaid':
        if (stay.reservationId != null) {
          return stay.montoPagadoReserva == null ? null : this.getStayPaymentNetAmount(stay);
        }
        return stay.montoPagadoRetroactivo ?? null;
    }
  }

  private compareStayValues(left: string | number | null, right: string | number | null): number {
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    const comparison = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right), 'es', { sensitivity: 'base', numeric: true });
    return this.staySortDirection === 'asc' ? comparison : -comparison;
  }

  toggleStayFilter(filter: StayFilter): void {
    const selected = new Set(this.selectedStayFilters);
    if (selected.has(filter)) selected.delete(filter);
    else selected.add(filter);
    this.selectedStayFilters = selected;
  }

  isStayFilterSelected(filter: StayFilter): boolean {
    return this.selectedStayFilters.has(filter);
  }

  getStayFilter(stay: StayResponse): StayFilter {
    if (stay.status === 'UNATTENDED') return 'LOST';
    if (stay.status === 'COMPLETED') return 'COMPLETED';
    if (stay.status === 'IN_PROGRESS' || stay.status === 'REQUIRES_ATTENTION' || stay.status === 'ACTIVE') return 'IN_PROGRESS';
    if (stay.status === 'PENDING') return 'PROGRAMMED';
    return stay.fechaHoraCheckInReal ? 'IN_PROGRESS' : 'PROGRAMMED';
  }

  isControlInvalid(control: AbstractControl | null | undefined): boolean {
    return Boolean(control?.invalid && control.touched);
  }

  closeCheckInSuccessModal(): void {
    this.showCheckInSuccessModal = false;
  }

  closeCheckoutSuccessModal(): void {
    this.showCheckoutSuccessModal = false;
  }

  closeRetroactiveStaySuccessModal(): void {
    this.showRetroactiveStaySuccessModal = false;
  }

  canEditRetroactivePayment(stay: StayResponse): boolean {
    return stay.reservationId == null
      && Boolean(stay.fechaHoraCheckOutReal)
      && (stay.status === 'COMPLETED' || stay.status === 'UNATTENDED');
  }

  openRetroactivePaymentEdit(stay: StayResponse): void {
    if (!this.canEditRetroactivePayment(stay)) return;
    this.retroactivePaymentStay = stay;
    this.retroactivePaymentAmount = stay.montoPagadoRetroactivo ?? null;
    this.retroactivePaymentError = '';
    this.savingRetroactivePayment = false;
  }

  closeRetroactivePaymentEdit(): void {
    if (this.savingRetroactivePayment) return;
    this.retroactivePaymentStay = null;
    this.retroactivePaymentAmount = null;
    this.retroactivePaymentError = '';
  }

  onRetroactivePaymentAmountChange(value: string): void {
    this.retroactivePaymentAmount = value === '' ? null : Number(value);
  }

  confirmRetroactivePaymentEdit(): void {
    if (!this.retroactivePaymentStay || this.savingRetroactivePayment) return;
    const amount = Number(this.retroactivePaymentAmount);
    const amountInCents = Math.round(amount * 100);
    if (this.retroactivePaymentAmount === null || !Number.isFinite(amount) || amount < 0
      || Math.abs(amountInCents - amount * 100) > 0.001) {
      this.retroactivePaymentError = 'Ingresá un importe no negativo con hasta dos decimales.';
      return;
    }

    this.retroactivePaymentError = '';
    this.savingRetroactivePayment = true;
    this.stayService.updateRetroactivePayment(this.retroactivePaymentStay.id, { monto: amountInCents / 100 }).subscribe({
      next: updatedStay => {
        this.stays = this.stays.map(stay => stay.id === updatedStay.id ? updatedStay : stay);
        this.success = 'Importe histórico del pago actualizado.';
        this.savingRetroactivePayment = false;
        this.closeRetroactivePaymentEdit();
      },
      error: err => {
        this.retroactivePaymentError = err?.error?.message || 'No se pudo actualizar el importe histórico.';
        this.savingRetroactivePayment = false;
      }
    });
  }

  getStayStatusLabel(stay: StayResponse): string {
    if (stay.status === 'REQUIRES_ATTENTION') return 'Requiere atención';
    if (stay.status === 'UNATTENDED') return 'Perdida';
    const status = this.getStayFilter(stay);
    if (status === 'COMPLETED') return 'Completada';
    if (status === 'IN_PROGRESS') return 'En curso';
    return 'Programada';
  }

  getStayStatusBadgeClass(stay: StayResponse): string {
    if (stay.status === 'REQUIRES_ATTENTION') return 'bg-amber-100 text-amber-900';
    if (stay.status === 'UNATTENDED') return 'bg-amber-100 text-amber-900';
    const status = this.getStayFilter(stay);
    if (status === 'COMPLETED') return 'bg-blue-100 text-blue-800';
    if (status === 'IN_PROGRESS') return 'bg-green-100 text-green-800';
    return 'bg-yellow-100 text-yellow-800';
  }

  canCheckoutStay(stay: StayResponse): boolean {
    return Boolean(stay.fechaHoraCheckInReal && !stay.fechaHoraCheckOutReal
      && ['IN_PROGRESS', 'REQUIRES_ATTENTION', 'ACTIVE'].includes(stay.status));
  }

  canExtendStay(stay: StayResponse): boolean {
    const checkoutFlowInProgress = this.checkoutStayId === stay.id || this.pendingCheckoutStayId === stay.id;
    return Boolean(stay.reservationId && stay.fechaCheckOutPlaneada && (stay.precioTotalReserva ?? 0) > 0
      && !stay.fechaHoraCheckOutReal
      && ['IN_PROGRESS', 'REQUIRES_ATTENTION'].includes(stay.status)
      && (!checkoutFlowInProgress || stay.checkoutPendingDate));
  }

  openExtendStay(stay: StayResponse): void {
    if (!this.canExtendStay(stay)) return;
    this.extendingStay = stay;
    this.extendStayId = stay.id;
    this.extendStayError = '';
    this.isSubmittingStayExtension = false;
    this.extendStayForm.reset({ fechaCheckOut: addNightsToDate(stay.fechaCheckOutPlaneada!, 1) });
    this.showExtendStayModal = true;
  }

  openStayDetails(stay: StayResponse): void {
    this.stayDetails = stay;
  }

  closeStayDetails(): void {
    this.stayDetails = null;
    if (this.route.snapshot.queryParamMap?.has('detailStayId')) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { detailStayId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }
  }

  onStayCardKeydown(event: KeyboardEvent, stay: StayResponse): void {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    this.openStayDetails(stay);
  }

  formatStayDetailsDate(value?: string | null): string {
    if (!value) return '—';
    return value.includes('T') ? this.formatDate(value) : this.formatCalendarDate(value);
  }

  closeExtendStayModal(): void {
    if (this.isSubmittingStayExtension) return;
    this.showExtendStayModal = false;
    this.extendStayId = null;
    this.extendingStay = null;
    this.extendStayError = '';
    this.extendStayForm?.reset({ fechaCheckOut: '' });
  }

  getExtensionMinimumDate(): string {
    return this.extendingStay?.fechaCheckOutPlaneada
      ? addNightsToDate(this.extendingStay.fechaCheckOutPlaneada, 1)
      : '';
  }

  isExtensionDateValid(): boolean {
    const currentDate = this.extendingStay?.fechaCheckOutPlaneada;
    const requestedDate = this.extendStayForm?.get('fechaCheckOut')?.value;
    return Boolean(currentDate && requestedDate && requestedDate > currentDate);
  }

  getExtensionAdditionalNights(): number {
    if (!this.extendingStay?.fechaCheckOutPlaneada) return 0;
    const requestedDate = this.extendStayForm?.get('fechaCheckOut')?.value;
    if (!requestedDate) return 0;
    const current = Date.parse(`${this.extendingStay.fechaCheckOutPlaneada}T00:00:00Z`);
    const requested = Date.parse(`${requestedDate}T00:00:00Z`);
    return Math.max(0, Math.round((requested - current) / 86_400_000));
  }

  getExtensionTotal(): number {
    if (!this.extendingStay) return 0;
    const baseTotal = this.extendingStay.checkoutPendingBaseTotal
      ?? this.extendingStay.precioTotalReserva
      ?? 0;
    const departmentPrice = this.departments.find(department => department.id === this.extendingStay?.departmentId)?.precioPorNoche ?? 0;
    return Math.round((baseTotal + departmentPrice * this.getExtensionAdditionalNights()) * 100) / 100;
  }

  confirmStayExtension(): void {
    if (this.extendStayId === null || !this.extendingStay || this.isSubmittingStayExtension) return;
    const dateControl = this.extendStayForm.get('fechaCheckOut');
    dateControl?.markAsTouched();
    if (this.extendStayForm.invalid || !this.isExtensionDateValid()) {
      this.extendStayError = 'La nueva fecha de check-out debe ser posterior a la fecha planeada actual.';
      return;
    }

    this.extendStayError = '';
    this.isSubmittingStayExtension = true;
    this.stayService.extendStay(this.extendStayId, {
      fechaCheckOut: dateControl?.value,
      ownerTimeZone: this.getOwnerTimeZone()
    }).subscribe({
      next: updatedStay => {
        this.stays = this.stays.map(stay => stay.id === updatedStay.id ? updatedStay : stay);
        this.clearCheckoutWorkflowAfterExtension(updatedStay.id);
        this.success = `Estadía extendida. Nueva salida planeada: ${this.formatCalendarDate(updatedStay.fechaCheckOutPlaneada || '')}.`;
        this.loadReservations();
        this.isSubmittingStayExtension = false;
        this.showExtendStayModal = false;
        this.extendStayId = null;
        this.extendingStay = null;
        this.extendStayForm.reset({ fechaCheckOut: '' });
      },
      error: err => {
        this.extendStayError = this.extractErrorMessage(err);
        this.isSubmittingStayExtension = false;
      }
    });
  }

  private clearCheckoutWorkflowAfterExtension(stayId: number): void {
    if (this.checkoutStayId === stayId) {
      this.checkoutStayId = null;
      this.checkoutForm.reset({
        fechaHoraCheckOutReal: getCurrentLocalDateTimeString(),
        estadoDepartamento: ''
      });
    }
    if (this.pendingCheckoutStayId === stayId) {
      this.pendingCheckoutStayId = null;
      this.pendingCheckoutRequest = null;
      this.pendingCheckoutPrepared = false;
      this.isPreparingCheckout = false;
      this.showCheckoutPaymentReminder = false;
      this.showCheckoutClassificationReminder = false;
      this.showCheckoutEarlyDepartureModal = false;
      this.showCheckoutRefundModal = false;
      if (this.justificationContext === 'checkout') this.closeJustificationModal();
    }
  }

  getStayDepartmentName(stay: StayResponse): string {
    return stay.departmentName
      || stay.departamentoNombre
      || this.departments.find(department => department.id === stay.departmentId)?.nombre
      || 'No disponible';
  }

  getStayPaymentReceivedAmount(stay: StayResponse): number {
    return stay.montoPagadoReserva || 0;
  }

  getStayPaymentNetAmount(stay: StayResponse): number {
    return Math.max(0, this.getStayPaymentReceivedAmount(stay) - (stay.montoSeniaDevueltaReserva || 0));
  }

  getStayPaymentOutstandingAmount(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    if (!stay || stay.precioTotalReserva === null || stay.precioTotalReserva === undefined) return 0;
    return Math.max(0, stay.precioTotalReserva - this.getStayPaymentNetAmount(stay));
  }

  getStayPaymentRemainingAfterInput(): number {
    if (this.stayPaymentStayId === null) return 0;
    const amount = Number(this.stayPaymentAmount || 0);
    return Math.max(0, this.getStayPaymentOutstandingAmount(this.stayPaymentStayId) - amount);
  }

  canRegisterStayPayment(stay: StayResponse): boolean {
    const outstanding = stay.precioTotalReserva === null || stay.precioTotalReserva === undefined
      ? 0
      : Math.max(0, stay.precioTotalReserva - this.getStayPaymentNetAmount(stay));
    return (stay.status === 'IN_PROGRESS' || stay.status === 'REQUIRES_ATTENTION')
      && !stay.fechaHoraCheckOutReal
      && stay.reservationId != null
      && stay.precioTotalReserva !== null
      && stay.precioTotalReserva !== undefined
      && stay.precioTotalReserva > 0
      && outstanding > 0;
  }

  openStayPaymentModal(stay: StayResponse): void {
    if (!this.canRegisterStayPayment(stay)) return;
    this.stayPaymentStayId = stay.id;
    this.stayPaymentReceivedBefore = this.getStayPaymentReceivedAmount(stay);
    this.stayPaymentAmount = 0;
    this.stayPaymentError = '';
    this.isSubmittingStayPayment = false;
    this.showStayPaymentModal = true;
  }

  cancelStayPayment(): void {
    this.showStayPaymentModal = false;
    this.stayPaymentStayId = null;
    this.stayPaymentReceivedBefore = 0;
    this.stayPaymentAmount = 0;
    this.stayPaymentError = '';
    this.isSubmittingStayPayment = false;
  }

  confirmStayPayment(): void {
    if (this.stayPaymentStayId === null || this.isSubmittingStayPayment) return;
    const amount = Number(this.stayPaymentAmount);
    const amountInCents = Math.round(amount * 100);
    if (!Number.isFinite(amount) || amount <= 0 || Math.abs(amountInCents - amount * 100) > 0.001) {
      this.stayPaymentError = 'Ingresá un importe mayor que cero con hasta dos decimales.';
      return;
    }

    const outstandingInCents = Math.round(this.getStayPaymentOutstandingAmount(this.stayPaymentStayId) * 100);
    if (amountInCents > outstandingInCents) {
      this.stayPaymentError = 'El pago no puede superar el saldo pendiente.';
      return;
    }

    this.stayPaymentError = '';
    this.isSubmittingStayPayment = true;
    this.stayService.registerPayment(this.stayPaymentStayId, {
      monto: amountInCents / 100,
      ownerTimeZone: this.getOwnerTimeZone()
    }).subscribe({
      next: updatedStay => {
        this.stays = this.stays.map(stay => stay.id === updatedStay.id ? updatedStay : stay);
        this.success = `Pago registrado. Recibido hasta ahora: $ ${this.formatCheckoutAmount(updatedStay.montoPagadoReserva || 0)}.`;
        this.cancelStayPayment();
      },
      error: err => {
        this.stayPaymentError = err?.error?.message || 'No se pudo registrar el pago. Intentá nuevamente.';
        this.isSubmittingStayPayment = false;
      }
    });
  }

  // Modal de justificación de fecha
  showJustificationModal = false;
  justificationContext = ''; // 'checkIn' | 'checkout'
  justificationMessage = '';
  justificationComment = '';
  justificationError = '';
  // Datos temporales para procesar después del modal
  pendingCheckInRequest: CheckInRequest | null = null;
  pendingCheckInIsRetroactive = false;
  showEarlyCheckInWarningModal = false;
  pendingEarlyCheckInRequest: CheckInRequest | null = null;
  showCheckoutPaymentReminder = false;
  showCheckoutClassificationReminder = false;
  showCheckoutEarlyDepartureModal = false;
  showCheckoutRefundModal = false;
  checkoutRefundAmount = 0;
  checkoutRefundError = '';
  pendingCheckoutStayId: number | null = null;
  pendingCheckoutRequest: StayFinalizationRequest | null = null;
  checkoutPaymentAmount: number | null = 0;
  checkoutDebtComment = '';
  checkoutPaymentError = '';
  pendingCheckoutPrepared = false;
  isPreparingCheckout = false;
  showStayPaymentModal = false;
  stayPaymentStayId: number | null = null;
  stayPaymentReceivedBefore = 0;
  stayPaymentAmount: number | null = 0;
  stayPaymentError = '';
  isSubmittingStayPayment = false;

  // Mapa de inquilinos encontrados por DNI, claveado por índice de tenant
  // Ej: { 0: TenantSearchResponse, 2: TenantSearchResponse }
  foundTenants: { [key: number]: TenantSearchResponse } = {};
  searchingTenants: { [key: number]: boolean } = {};

  // Mode: 'express' = check-in express, 'existing' = check-in desde reserva, 'retroactive' = cargar historial
  checkInMode = 'express';
  linkedRetroactiveReservation: ReservationResponse | null = null;
  private retroactiveReservationId: number | null = null;
  private checkInReservationId: number | null = null;

  expressForm!: FormGroup;
  existingForm!: FormGroup;
  retroactiveForm!: FormGroup;
  checkoutForm!: FormGroup;
  extendStayForm!: FormGroup;

  // Reserva seleccionada para check-in desde reserva existente
  selectedReservation: ReservationResponse | null = null;

  showGuestCheckInAccessModal = false;
  guestCheckInAccess: GuestCheckInAccessResponse | null = null;
  guestAccessMode: 'reservation' | 'express' = 'reservation';
  guestAccessDepartmentId: number | null = null;
  guestAccessWord = '';
  guestCheckInQrCodeDataUrl = '';
  guestAccessDurationMinutes: number | null = 5;
  guestAccessNoExpiry = false;
  guestAccessLoading = false;
  guestAccessError = '';
  guestAccessCopied = false;
  
  // Checkbox para usar el reservante como inquilino
  useReservanteAsTenant = false;
  showTenantCountConfirmation = false;
  showExpressTenantRemovalConfirmation = false;
  pendingExpressTenantCount: number | null = null;
  expressTenantRemovalCount = 0;
  tenantCountDialogReservationCount = 0;
  tenantCountDialogProposedCount = 0;
  pendingTenantCountAction: { type: 'add' } | { type: 'remove'; index: number } | null = null;

  // Variables para cálculo de precio en express
  selectedDepartmentPrice: number | null = null;
  calculatedNights: number | null = null;
  calculatedTotal: number | null = null;
  
  // Variables para cálculo de precio en retroactivo
  retroactiveSelectedDepartmentPrice: number | null = null;
  retroactiveCalculatedTotal: number | null = null;

  ngOnInit(): void {
    const reservationIdParam = this.route.snapshot.queryParamMap?.get('reservationId');
    const reservationId = Number(reservationIdParam);
    if (reservationIdParam && Number.isInteger(reservationId) && reservationId > 0) {
      if (this.route.snapshot.queryParamMap?.get('checkInMode') === 'existing') {
        this.checkInReservationId = reservationId;
        this.checkInMode = 'existing';
      } else {
        this.retroactiveReservationId = reservationId;
        this.checkInMode = 'retroactive';
      }
    }

    this.expressForm = this.fb.group({
      departmentId: [null, [Validators.required]],
      fechaHoraCheckInReal: [getCurrentLocalDateTimeString()],
      fechaCheckOutPlaneada: ['', [Validators.required]],
      cantidadNoches: [null, [Validators.required, Validators.min(1)]],
      horaCheckOutPlaneada: [''],
      cantidadPersonas: [1, [Validators.required, Validators.min(1)]],
      cantidadVehiculos: [0, [Validators.min(0)]],
      precioTotal: [null, [Validators.required, Validators.min(0.01)]],
      comentariosCheckIn: [''],
      estadoDepartamentoAlIngreso: ['', [Validators.required]],
      tenants: this.fb.array([this.createTenant()])
    }, { validators: this.expressSameDayCheckOutValidator() });

    this.expressForm.get('cantidadPersonas')?.valueChanges.subscribe((count: number | null) => {
      this.syncExpressTenantCount(count);
    });

    // Calcular precio total automáticamente cuando cambian departamento o fechas
    this.expressForm.get('departmentId')?.valueChanges.subscribe(() => this.calculateExpressPricing());
    this.expressForm.get('fechaCheckOutPlaneada')?.valueChanges.subscribe(() => {
      this.updateExpressCheckOutTimeDefault();
      this.calculateExpressNights();
      this.calculateExpressPricing();
    });
    this.expressForm.get('cantidadNoches')?.valueChanges.subscribe((nights: number | null) => {
      this.onExpressNightsChange(nights);
      this.calculateExpressPricing();
    });
    this.calculateExpressPricing();

    this.existingForm = this.fb.group({
      reservationId: [null, [Validators.required]],
      fechaHoraCheckInReal: [getCurrentLocalDateTimeString(), [Validators.required]],
      comentariosCheckIn: [''],
      estadoDepartamentoAlIngreso: ['', [Validators.required]],
      montoPagadoEnCheckIn: [0, [Validators.min(0)]],
      tenants: this.fb.array([this.createTenant()])
    });
    this.existingForm.get('fechaHoraCheckInReal')?.valueChanges.subscribe(() => {
      this.checkInDateBusinessError = '';
      this.retroactiveCheckInAcknowledged = false;
      this.updateEarlyCheckInScheduleConflicts();
    });
    // Cuando se selecciona una reserva, prellenar datos
    this.existingForm.get('reservationId')?.valueChanges.subscribe((resId: any) => {
      this.onReservationSelected(resId);
    });

    this.retroactiveForm = this.fb.group({
      departmentId: [null, [Validators.required]],
      fechaCheckIn: ['', [Validators.required, (control: AbstractControl) => this.retroactiveCheckInDateNotPast(control)]],
      fechaCheckOut: ['', [Validators.required]],
      cantidadNoches: [null, [Validators.min(1)]],
      cantidadPersonas: [1, [Validators.required, Validators.min(1)]],
      cantidadVehiculos: [0, [Validators.min(0)]],
      precioTotal: [null],
      montoSenia: [null],
      comentariosCheckIn: [''],
      estadoDepartamentoAlIngreso: [''],
      classificationScore: [null, [Validators.min(1), Validators.max(5)]],
      classificationReviewComment: [''],
      tenants: this.fb.array([this.createTenant()])
    }, { validators: this.checkoutAfterCheckInValidator() });

    // Cuando cambian las fechas del retroactivo, calcular las noches y el precio
    this.retroactiveForm.get('fechaCheckIn')!.valueChanges.subscribe(() => {
      this.calculateRetroactiveNights();
      this.calculateRetroactivePricing();
    });
    this.retroactiveForm.get('fechaCheckOut')!.valueChanges.subscribe(() => {
      this.calculateRetroactiveNights();
      this.calculateRetroactivePricing();
    });
    // Cuando cambia la cantidad de noches, ajustar el check-out y el precio
    this.retroactiveForm.get('cantidadNoches')!.valueChanges.subscribe((nights: number | null) => {
      this.onRetroactiveNightsChange(nights);
      this.calculateRetroactivePricing();
    });
    // Cuando cambia el departamento, recalcular el precio
    this.retroactiveForm.get('departmentId')!.valueChanges.subscribe(() => {
      this.calculateRetroactivePricing();
    });
    this.calculateRetroactivePricing();

    this.checkoutForm = this.fb.group({
      fechaHoraCheckOutReal: [getCurrentLocalDateTimeString(), [Validators.required, (control: AbstractControl) => {
        const value = control.value;
        return value && value > getCurrentLocalDateTimeString() ? { futureCheckOut: true } : null;
      }]],
      comentariosCheckOut: [''],
      estadoDepartamento: ['', [Validators.required]],
      classificationScore: [null, [Validators.min(1), Validators.max(5)]],
      classificationReviewComment: ['']
    });
    this.extendStayForm = this.fb.group({ fechaCheckOut: ['', [Validators.required]] });

    // Suscribir a la búsqueda por DNI para los tenants iniciales (una sola vez)
    this.subscribeToDocumentSearch(this.expressTenants, 0);
    this.subscribeToDocumentSearch(this.existingTenants, 0);
    this.subscribeToDocumentSearch(this.retroactiveTenants, 0);
    this.loadStays();
    this.loadReservations();
    this.loadDepartments();
  }

  createTenant(): FormGroup {
    return this.fb.group({
      documentNumber: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(20)]],
      firstName: ['', [Validators.required, Validators.maxLength(50)]],
      lastName: ['', [Validators.required, Validators.maxLength(50)]],
      email: ['', [Validators.email, Validators.maxLength(100)]],
      phoneNumber: ['', [Validators.required, Validators.maxLength(30)]],
      dateOfBirth: ['', { validators: [Validators.maxLength(10)], asyncValidators: [this.dateNotInFuture()] }]
    });
  }

  /**
   * Validador: la fecha de nacimiento no puede ser posterior a la fecha actual.
   */
  dateNotInFuture(): (control: AbstractControl) => Promise<ValidationErrors | null> {
    return (control: AbstractControl): Promise<ValidationErrors | null> => {
      return Promise.resolve(
        (() => {
          const value = control.value;
          if (!value) return null;
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const birthDate = new Date(value);
          if (birthDate > today) {
            return { dateInFuture: true };
          }
          return null;
        })()
      );
    };
  }

  get expressTenants(): FormArray {
    return this.expressForm.get('tenants') as FormArray;
  }

  get existingTenants(): FormArray {
    return this.existingForm.get('tenants') as FormArray;
  }

  get retroactiveTenants(): FormArray {
    return this.retroactiveForm.get('tenants') as FormArray;
  }

  addTenantRetroactive(): void {
    const newIndex = this.retroactiveTenants.length;
    this.retroactiveTenants.push(this.createTenant());
    this.subscribeToDocumentSearch(this.retroactiveTenants, newIndex);
  }

  removeTenantRetroactive(index: number): void {
    if (this.retroactiveTenants.length > 1) {
      delete this.foundTenants[index];
      delete this.searchingTenants[index];
      this.retroactiveTenants.removeAt(index);
    }
  }

  addTenantExpress(): void {
    this.expressForm.get('cantidadPersonas')?.setValue(this.expressTenants.length + 1);
  }

  removeTenantExpress(index: number): void {
    if (index !== this.expressTenants.length - 1 || this.expressTenants.length <= 1) return;
    this.expressForm.get('cantidadPersonas')?.setValue(this.expressTenants.length - 1);
  }

  private syncExpressTenantCount(count: number | null): void {
    const requestedCount = Math.max(1, Math.floor(Number(count) || 1));
    if (count !== requestedCount) {
      this.expressForm.get('cantidadPersonas')?.setValue(requestedCount, { emitEvent: false });
    }
    const currentCount = this.expressTenants.length;
    if (requestedCount > currentCount) {
      while (this.expressTenants.length < requestedCount) {
        const index = this.expressTenants.length;
        this.expressTenants.push(this.createTenant());
        this.subscribeToDocumentSearch(this.expressTenants, index);
      }
      return;
    }
    if (requestedCount === currentCount) return;

    const removedFormsWithData = Array.from({ length: currentCount - requestedCount }, (_, index) => currentCount - index - 1)
      .filter(index => this.tenantFormHasData(this.expressTenants.at(index) as FormGroup));
    if (removedFormsWithData.length > 0) {
      this.pendingExpressTenantCount = requestedCount;
      this.expressTenantRemovalCount = removedFormsWithData.length;
      this.expressForm.get('cantidadPersonas')?.setValue(currentCount, { emitEvent: false });
      this.showExpressTenantRemovalConfirmation = true;
      return;
    }
    this.removeExpressTenantsToCount(requestedCount);
  }

  confirmExpressTenantRemoval(): void {
    if (this.pendingExpressTenantCount === null) return;
    this.removeExpressTenantsToCount(this.pendingExpressTenantCount);
    this.expressForm.get('cantidadPersonas')?.setValue(this.expressTenants.length, { emitEvent: false });
    this.closeExpressTenantRemovalConfirmation();
  }

  closeExpressTenantRemovalConfirmation(): void {
    this.showExpressTenantRemovalConfirmation = false;
    this.pendingExpressTenantCount = null;
    this.expressTenantRemovalCount = 0;
  }

  private removeExpressTenantsToCount(count: number): void {
    while (this.expressTenants.length > count) {
      const lastIndex = this.expressTenants.length - 1;
      delete this.foundTenants[lastIndex];
      delete this.searchingTenants[lastIndex];
      this.expressTenants.removeAt(lastIndex);
    }
  }

  private tenantFormHasData(tenant: FormGroup): boolean {
    return Object.values(tenant.value).some(value => String(value ?? '').trim().length > 0);
  }

  addTenantExisting(): void {
    if (!this.selectedReservation) {
      this.addTenantExistingForm();
      return;
    }
    this.requestTenantCountChange({ type: 'add' });
  }

  removeTenantExisting(index: number): void {
    if (this.existingTenants.length <= 1) return;
    if (!this.selectedReservation) {
      this.removeTenantExistingForm(index);
      return;
    }
    this.requestTenantCountChange({ type: 'remove', index });
  }

  private addTenantExistingForm(): void {
    const newIndex = this.existingTenants.length;
    this.existingTenants.push(this.createTenant());
    this.subscribeToDocumentSearch(this.existingTenants, newIndex);
  }

  private removeTenantExistingForm(index: number): void {
    delete this.foundTenants[index];
    delete this.searchingTenants[index];
    this.existingTenants.removeAt(index);
  }

  private requestTenantCountChange(action: { type: 'add' } | { type: 'remove'; index: number }): void {
    this.pendingTenantCountAction = action;
    this.tenantCountDialogReservationCount = this.selectedReservation?.cantidadPersonas || 1;
    this.tenantCountDialogProposedCount = this.existingTenants.length + (action.type === 'add' ? 1 : -1);
    this.showTenantCountConfirmation = true;
  }

  confirmTenantCountChange(): void {
    const action = this.pendingTenantCountAction;
    if (!action) return;
    if (action.type === 'add') {
      this.addTenantExistingForm();
    } else {
      this.removeTenantExistingForm(action.index);
    }
    this.closeTenantCountConfirmation();
  }

  closeTenantCountConfirmation(): void {
    this.showTenantCountConfirmation = false;
    this.pendingTenantCountAction = null;
  }

  private setExistingTenantCount(count: number): void {
    const tenantCount = Math.max(1, Math.floor(count || 1));
    this.existingTenants.clear({ emitEvent: false });
    this.foundTenants = {};
    this.searchingTenants = {};
    for (let index = 0; index < tenantCount; index++) {
      this.existingTenants.push(this.createTenant(), { emitEvent: false });
      this.subscribeToDocumentSearch(this.existingTenants, index);
    }
  }

  loadStays(): void {
    this.loading = true;
    this.stayService.getMyStays(undefined, undefined, undefined, this.getOwnerTimeZone()).subscribe({
      next: (data) => {
        this.stays = data;
        this.loading = false;
        this.retroactiveForm?.updateValueAndValidity({ emitEvent: false });
        this.openStayDetailsFromRoute();
      },
      error: (err) => { console.error(err); this.loading = false; }
    });
  }

  private openStayDetailsFromRoute(): void {
    const stayId = Number(this.route.snapshot.queryParamMap?.get('detailStayId'));
    if (!Number.isSafeInteger(stayId) || stayId <= 0) return;
    const stay = this.stays.find(item => item.id === stayId);
    if (stay) this.openStayDetails(stay);
  }

  private getOwnerTimeZone(): string {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Montevideo';
  }

  loadReservations(): void {
    this.resService.getMyReservations().subscribe({
      next: (data) => {
        this.allReservations = data;
        const earliestNormalCheckInDate = this.getCheckInMinimumDateTime().slice(0, 10);
        this.reservations = data.filter(reservation =>
          (reservation.estado === 'PENDING' || reservation.estado === 'CONFIRMED')
          && !this.isUnattendedReservation(reservation)
          && reservation.fechaCheckIn >= earliestNormalCheckInDate
          && !reservation.checkInRealizado
          && !reservation.enEstadia
        );
        this.updateEarlyCheckInScheduleConflicts(false);
        this.applyLinkedRetroactiveReservation();
        this.applyCheckInReservationFromRoute();
      },
      error: (err) => console.error(err)
    });
  }

  private applyCheckInReservationFromRoute(): void {
    if (!this.checkInReservationId || !this.existingForm
      || !this.reservations.some(reservation => reservation.id === this.checkInReservationId)) return;
    this.existingForm.get('reservationId')?.setValue(this.checkInReservationId);
  }

  private applyLinkedRetroactiveReservation(): void {
    if (!this.retroactiveReservationId || !this.retroactiveForm) return;
    const reservation = this.allReservations.find(item => item.id === this.retroactiveReservationId);
    if (!reservation || !this.isUnattendedReservation(reservation) || reservation.checkInRealizado) return;

    this.linkedRetroactiveReservation = reservation;
    this.checkInMode = 'retroactive';
    this.retroactiveForm.patchValue({
      departmentId: reservation.departmentId,
      fechaCheckIn: reservation.fechaCheckIn,
      fechaCheckOut: reservation.fechaCheckOut,
      cantidadPersonas: reservation.cantidadPersonas,
      cantidadVehiculos: reservation.cantidadVehiculos ?? 0,
      montoSenia: reservation.montoSenia ?? null
    }, { emitEvent: false });
    this.calculateRetroactiveNights();
    const priceControl = this.retroactiveForm.get('precioTotal');
    if (reservation.precioTotal != null) {
      priceControl?.setValue(reservation.precioTotal, { emitEvent: false });
      priceControl?.markAsDirty();
    }
    this.calculateRetroactivePricing();
    (this.retroactiveTenants.at(0) as FormGroup).patchValue({
      documentNumber: reservation.documentNumber || '',
      firstName: reservation.firstName || '',
      lastName: reservation.lastName || '',
      phoneNumber: reservation.phoneNumber || ''
    }, { emitEvent: false });
  }

  private isUnattendedReservation(reservation: ReservationResponse): boolean {
    return reservation.estado === 'UNATTENDED'
      || (reservation.estadoOperativo === 'UNATTENDED' && !reservation.checkInRealizado);
  }

  private updateEarlyCheckInScheduleConflicts(clearServerMessage = true): void {
    if (clearServerMessage) this.earlyCheckInScheduleServerMessage = '';
    this.earlyCheckInScheduleConflicts = [];
    this.earlyCheckInScheduleMissingTimes = [];
    this.showAllEarlyCheckInConflicts = false;

    const reservation = this.selectedReservation;
    const actualCheckIn = this.existingForm?.get('fechaHoraCheckInReal')?.value as string | undefined;
    const plannedCheckInTime = reservation?.horaCheckInPlaneada?.slice(0, 5);
    if (!reservation || !actualCheckIn || !plannedCheckInTime) return;

    const actualDate = actualCheckIn.slice(0, 10);
    const actualTime = actualCheckIn.slice(11, 16);
    if (actualDate !== reservation.fechaCheckIn || actualTime >= plannedCheckInTime) return;

    const allReservations = this.allReservations.length > 0 ? this.allReservations : this.reservations;
    const candidates = allReservations.filter(candidate =>
      candidate.id !== reservation.id
      && candidate.departmentId === reservation.departmentId
      && candidate.estado !== 'CANCELED'
      && candidate.estado !== 'CANCELLED'
      && !this.isUnattendedReservation(candidate)
      && candidate.fechaCheckOut >= actualDate
      && candidate.fechaCheckIn <= reservation.fechaCheckOut
      && !(candidate.checkInRealizado && !candidate.enEstadia)
    );

    this.earlyCheckInScheduleConflicts = candidates.filter(candidate => candidate.enEstadia);
    const scheduledReservations = candidates.filter(candidate => !candidate.enEstadia);
    const missingTimes = new Set<number>();
    if (scheduledReservations.length > 0 && !reservation.horaCheckOutPlaneada) {
      missingTimes.add(reservation.id);
    }

    const actualCheckInMinutes = this.localDateTimeMinutes(actualDate, actualTime);
    const plannedCheckOutTime = reservation.horaCheckOutPlaneada?.slice(0, 5);
    const plannedCheckOutMinutes = plannedCheckOutTime
      ? this.localDateTimeMinutes(reservation.fechaCheckOut, plannedCheckOutTime)
      : null;

    scheduledReservations.forEach(candidate => {
      if (!candidate.horaCheckInPlaneada || !candidate.horaCheckOutPlaneada) {
        missingTimes.add(candidate.id);
        return;
      }
      if (plannedCheckOutMinutes === null) return;

      const candidateStart = this.localDateTimeMinutes(
        candidate.fechaCheckIn,
        candidate.horaCheckInPlaneada.slice(0, 5)
      );
      const candidateEnd = this.localDateTimeMinutes(
        candidate.fechaCheckOut,
        candidate.horaCheckOutPlaneada.slice(0, 5)
      );
      if (actualCheckInMinutes < candidateEnd && plannedCheckOutMinutes > candidateStart) {
        this.earlyCheckInScheduleConflicts.push(candidate);
      }
    });

    this.earlyCheckInScheduleConflicts = this.sortReservationsByPlannedArrival(this.earlyCheckInScheduleConflicts);
    this.earlyCheckInScheduleMissingTimes = this.sortReservationsByPlannedArrival(
      allReservations.filter(candidate => missingTimes.has(candidate.id))
    );
  }

  private localDateTimeMinutes(date: string, time: string): number {
    const [year, month, day] = date.split('-').map(Number);
    const [hours, minutes] = time.split(':').map(Number);
    return Date.UTC(year, month - 1, day) / 60_000 + hours * 60 + minutes;
  }

  private sortReservationsByPlannedArrival(reservations: ReservationResponse[]): ReservationResponse[] {
    return [...reservations].sort((first, second) => {
      const firstArrival = `${first.fechaCheckIn}T${first.horaCheckInPlaneada?.slice(0, 5) || '00:00'}`;
      const secondArrival = `${second.fechaCheckIn}T${second.horaCheckInPlaneada?.slice(0, 5) || '00:00'}`;
      return firstArrival.localeCompare(secondArrival);
    });
  }

  canCancelScheduleConflict(reservation: ReservationResponse): boolean {
    return !reservation.checkInRealizado
      && !reservation.enEstadia
      && !this.isUnattendedReservation(reservation)
      && reservation.estado !== 'CANCELED'
      && reservation.estado !== 'CANCELLED'
      && reservation.estado !== 'CHECKED_IN'
      && reservation.estado !== 'COMPLETED';
  }

  openScheduleConflictCancellation(reservation: ReservationResponse): void {
    if (!this.canCancelScheduleConflict(reservation)) return;
    this.scheduleConflictCancellationReservation = reservation;
    this.scheduleConflictCancelRefundAmount = null;
    this.scheduleConflictCancelError = '';
  }

  closeScheduleConflictCancellation(): void {
    if (this.cancellingScheduleConflict) return;
    this.scheduleConflictCancellationReservation = null;
    this.scheduleConflictCancelRefundAmount = null;
    this.scheduleConflictCancelError = '';
  }

  confirmScheduleConflictCancellation(): void {
    const reservation = this.scheduleConflictCancellationReservation;
    if (!reservation || this.cancellingScheduleConflict) return;
    if (!this.canCancelScheduleConflict(reservation)) {
      this.scheduleConflictCancelError = 'No se puede cancelar una reserva desatendida.';
      return;
    }

    const received = Number(reservation.montoSenia || 0);
    const refunded = Number(reservation.montoSeniaDevuelta || 0);
    let additionalRefund: number | undefined;
    if (received > 0) {
      const enteredAmount = this.scheduleConflictCancelRefundAmount;
      if (enteredAmount === null || !Number.isFinite(enteredAmount) || enteredAmount < 0
          || Math.abs(enteredAmount * 100 - Math.round(enteredAmount * 100)) > 1e-8
          || refunded + enteredAmount > received) {
        this.scheduleConflictCancelError = 'La devolución adicional debe ser válida y no puede superar el importe recibido aún no devuelto.';
        return;
      }
      additionalRefund = enteredAmount;
    }

    this.cancellingScheduleConflict = true;
    this.scheduleConflictCancelError = '';
    this.resService.cancelReservation(reservation.id, additionalRefund).subscribe({
      next: () => {
        this.cancellingScheduleConflict = false;
        this.scheduleConflictCancellationReservation = null;
        this.scheduleConflictCancelRefundAmount = null;
        this.earlyCheckInScheduleServerMessage = '';
        this.success = `Se canceló la reserva de ${reservation.firstName} ${reservation.lastName}. Revisá nuevamente el check-in antes de continuar.`;
        this.loadReservations();
      },
      error: err => {
        this.cancellingScheduleConflict = false;
        this.scheduleConflictCancelError = this.extractErrorMessage(err);
      }
    });
  }

  getScheduleConflictRefundMaximum(): number {
    const reservation = this.scheduleConflictCancellationReservation;
    if (!reservation) return 0;
    return Math.max(0, Number(reservation.montoSenia || 0) - Number(reservation.montoSeniaDevuelta || 0));
  }

  getScheduleConflictNetReceived(): number {
    const reservation = this.scheduleConflictCancellationReservation;
    if (!reservation) return 0;
    return Math.max(0, Number(reservation.montoSenia || 0) - Number(reservation.montoSeniaDevuelta || 0));
  }

  loadDepartments(): void {
    this.deptService.getMyDepartments().subscribe({
      next: (data) => {
        this.departments = data;
        if (this.expressForm) this.calculateExpressPricing();
        if (this.retroactiveForm) this.calculateRetroactivePricing();
      },
      error: (err) => console.error(err)
    });
  }

  /**
   * Devuelve la fecha mínima para el check-out express; admite la salida el mismo día.
   */
  getExpressCheckOutMinDate(): string {
    const checkIn = this.expressForm.get('fechaHoraCheckInReal')?.value;
    if (!checkIn) return '';
    return checkIn.slice(0, 10);
  }

  calculateExpressNights(): void {
    const checkInDate = this.expressForm.get('fechaHoraCheckInReal')?.value?.slice(0, 10);
    const checkOutDate = this.expressForm.get('fechaCheckOutPlaneada')?.value;
    const nights = checkInDate && checkInDate === checkOutDate
      ? 1
      : calculateNightCount(checkInDate, checkOutDate);
    this.expressForm.get('cantidadNoches')?.setValue(nights, { emitEvent: false });
  }

  onExpressNightsChange(nights: number | null): void {
    const checkInDate = this.expressForm.get('fechaHoraCheckInReal')?.value?.slice(0, 10);
    const count = Number(nights);
    if (!checkInDate || !Number.isInteger(count) || count < 1) return;

    const checkOutDate = addNightsToDate(checkInDate, count);
    if (!checkOutDate) return;
    this.expressForm.get('fechaCheckOutPlaneada')?.setValue(checkOutDate, { emitEvent: false });
    this.updateExpressCheckOutTimeDefault();
  }

  isExpressSameDayCheckOut(): boolean {
    const checkIn = this.expressForm.get('fechaHoraCheckInReal')?.value;
    const checkOut = this.expressForm.get('fechaCheckOutPlaneada')?.value;
    return Boolean(checkIn && checkOut && checkIn.slice(0, 10) === checkOut);
  }

  private updateExpressCheckOutTimeDefault(): void {
    const timeControl = this.expressForm.get('horaCheckOutPlaneada');
    if (this.isExpressSameDayCheckOut()) {
      timeControl?.setValue('10:00', { emitEvent: false });
    } else {
      timeControl?.setValue('', { emitEvent: false });
    }
  }

  private expressSameDayCheckOutValidator(): (control: AbstractControl) => ValidationErrors | null {
    return (control: AbstractControl): ValidationErrors | null => {
      const checkIn = control.get('fechaHoraCheckInReal')?.value;
      const checkOut = control.get('fechaCheckOutPlaneada')?.value;
      if (!checkIn || !checkOut || checkIn.slice(0, 10) !== checkOut) return null;

      const checkOutTime = control.get('horaCheckOutPlaneada')?.value;
      if (!checkOutTime) return { sameDayCheckOutTimeRequired: true };
      if (`${checkOut}T${checkOutTime}` <= checkIn) return { sameDayCheckOutTimeInvalid: true };
      return null;
    };
  }

  /**
   * Calcula el precio total automáticamente para el check-in express.
   * Usa el precioPorNoche del departamento seleccionado y la cantidad de noches.
   */
  calculateExpressPricing(): void {
    const deptId = this.expressForm.get('departmentId')?.value;
    const nights = Number(this.expressForm.get('cantidadNoches')?.value);
    const dept = this.departments.find(d => d.id === Number(deptId));
    this.selectedDepartmentPrice = dept?.precioPorNoche ?? null;
    this.calculatedNights = Number.isInteger(nights) && nights >= 1 ? nights : null;
    this.calculatedTotal = this.selectedDepartmentPrice !== null && this.calculatedNights !== null
      ? this.calculatedNights * this.selectedDepartmentPrice
      : null;

    const priceControl = this.expressForm.get('precioTotal');
    if (priceControl?.pristine) {
      priceControl.setValue(this.calculatedTotal, { emitEvent: false });
    }
  }

  onCheckInExpress(): void {
    if (this.isSubmittingCheckIn) return;
    if (this.expressForm.invalid) {
      this.expressForm.markAllAsTouched();
      return;
    }
    const formValue = this.expressForm.value;
    const department = this.departments.find(item => item.id === Number(formValue.departmentId));
    if (department?.pausado) {
      this.errorMessage = 'El departamento está pausado y no admite nuevos check-in express.';
      this.showErrorModal = true;
      return;
    }
    if (department?.estadoOperativo === 'MAJOR_DAMAGE') {
      this.errorMessage = 'El departamento tiene daños mayores y no admite nuevas reservas ni check-in Express.';
      this.showErrorModal = true;
      return;
    }

    const request: StayRequest = {
      departmentId: formValue.departmentId,
      fechaHoraCheckInReal: formValue.fechaHoraCheckInReal,
      ownerTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      fechaCheckOutPlaneada: formValue.fechaCheckOutPlaneada,
      fechaHoraCheckOutPlaneada: this.isExpressSameDayCheckOut()
        ? `${formValue.fechaCheckOutPlaneada}T${formValue.horaCheckOutPlaneada}:00`
        : undefined,
      cantidadPersonas: formValue.cantidadPersonas,
      cantidadVehiculos: formValue.cantidadVehiculos,
      precioTotal: formValue.precioTotal,
      montoSenia: formValue.precioTotal,
      comentariosCheckIn: formValue.comentariosCheckIn,
      estadoDepartamentoAlIngreso: formValue.estadoDepartamentoAlIngreso,
      tenants: formValue.tenants as TenantRequest[]
    };
    this.submitExpressCheckIn(request);
  }

  private submitExpressCheckIn(request: StayRequest): void {
    const department = this.departments.find(item => item.id === Number(request.departmentId));
    if (!department) return;
    const currentCondition = this.getDepartmentCondition(department.id);
    if (currentCondition === 'MAJOR_DAMAGE') {
      this.errorMessage = 'El departamento tiene daños mayores y no admite nuevas reservas ni check-in Express.';
      this.showErrorModal = true;
      return;
    }
    const acceptedCondition = currentCondition === 'MINOR_DAMAGE' || currentCondition === 'CLEANING_REQUIRED'
      ? currentCondition
      : undefined;
    request.estadoDepartamentoAceptado = acceptedCondition;
    const deliveredCondition = request.estadoDepartamentoAlIngreso;
    const requiresConfirmation = currentCondition === 'MINOR_DAMAGE'
      || currentCondition === 'CLEANING_REQUIRED'
      || requiresCheckInConditionConfirmation(currentCondition, acceptedCondition, deliveredCondition);
    if (requiresConfirmation && !request.confirmacionEstadoDepartamento) {
      this.openDepartmentConditionConfirmation(
        'express',
        request,
        currentCondition,
        deliveredCondition || currentCondition
      );
      return;
    }
    this.persistExpressCheckIn(request);
  }

  private persistExpressCheckIn(request: StayRequest): void {
    if (this.isSubmittingCheckIn) return;
    this.error = '';
    this.success = '';
    this.isSubmittingCheckIn = true;
    this.stayService.createStay(request).subscribe({
      next: () => {
        this.isSubmittingCheckIn = false;
        const expressDepartmentId = Number(request.departmentId);
        if (this.guestAccessMode === 'express' && this.guestAccessDepartmentId === expressDepartmentId) {
          this.guestCheckInService.closeExpressAccess(expressDepartmentId).subscribe({
            error: error => console.error(error)
          });
          this.showGuestCheckInAccessModal = false;
          this.guestCheckInAccess = null;
          this.guestAccessWord = '';
          this.guestCheckInQrCodeDataUrl = '';
        }
        this.success = '';
        this.showCheckInSuccessModal = true;
        this.expressForm.reset({
          fechaHoraCheckInReal: getCurrentLocalDateTimeString(),
          horaCheckOutPlaneada: '',
          cantidadPersonas: 1,
          cantidadVehiculos: 0
        });
        this.calculateExpressPricing();
        while (this.expressTenants.length > 1) this.expressTenants.removeAt(1);
        this.loadStays();
      },
      error: (err) => {
        this.isSubmittingCheckIn = false;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  /**
   * Handler para el evento change del select de reservas.
   * Lee el valor del formControl y lo pasa a onReservationSelected.
   */
  onReservationChange(): void {
    const reservationId = this.existingForm.get('reservationId')?.value;
    this.onReservationSelected(reservationId);
  }

  /**
   * Cuando se selecciona una reserva existente, prellenar los datos del formulario:
   * - Fecha de check-in (usando la fecha de la reserva)
   * - Datos del inquilino (nombre, apellido, DNI, teléfono)
   */
  onReservationSelected(reservationId: any): void {
    this.checkInDateBusinessError = '';
    this.retroactiveCheckInAcknowledged = false;
    this.showRetroactiveCheckInModal = false;
    if (!reservationId) {
      this.selectedReservation = null;
      this.useReservanteAsTenant = false;
      this.existingForm.get('estadoDepartamentoAlIngreso')?.setValue('', { emitEvent: false });
      this.setExistingTenantCount(1);
      this.existingForm.get('montoPagadoEnCheckIn')?.setValue(0, { emitEvent: false });
      this.existingForm.get('montoPagadoEnCheckIn')?.setValidators([Validators.min(0), Validators.max(0)]);
      this.existingForm.get('montoPagadoEnCheckIn')?.updateValueAndValidity({ emitEvent: false });
      this.updateEarlyCheckInScheduleConflicts();
      return;
    }

    // El <select> devuelve el value como string, pero ReservationResponse.id es number.
    // Convertimos para que la comparación estricta funcione.
    const id = typeof reservationId === 'string' ? parseInt(reservationId, 10) : reservationId;

    const reservation = this.reservations.find(r => r.id === id);

    if (!reservation) {
      this.selectedReservation = null;
      this.useReservanteAsTenant = false;
      this.existingForm.get('estadoDepartamentoAlIngreso')?.setValue('', { emitEvent: false });
      this.setExistingTenantCount(1);
      this.existingForm.get('montoPagadoEnCheckIn')?.setValue(0, { emitEvent: false });
      this.updateEarlyCheckInScheduleConflicts();
      return;
    }

    this.selectedReservation = reservation;
    this.guestCheckInAccess = null;
    this.guestAccessWord = '';
    this.useReservanteAsTenant = false;
    this.existingForm.get('estadoDepartamentoAlIngreso')?.setValue('', { emitEvent: false });
    this.setExistingTenantCount(reservation.cantidadPersonas);
    const paymentControl = this.existingForm.get('montoPagadoEnCheckIn');
    paymentControl?.setValue(0, { emitEvent: false });
    paymentControl?.setValidators([Validators.min(0), Validators.max(this.getCheckInOutstandingAmount())]);
    paymentControl?.updateValueAndValidity({ emitEvent: false });

    // Prellenar la fecha de check-in con la fecha simulada actual (no la fecha de la reserva).
    // Así, si la fecha simulada no coincide con la fecha de la reserva, la validación
    // en onCheckInFromReservation() detectará la diferencia y mostrará el modal de justificación.
    this.existingForm.get('fechaHoraCheckInReal')?.setValue(
      getCurrentLocalDateTimeString(),
      { emitEvent: false }
    );
    this.updateEarlyCheckInScheduleConflicts();
  }

  openGuestCheckInAccess(mode: 'reservation' | 'express' = 'reservation'): void {
    this.guestAccessMode = mode;
    if (mode === 'express') {
      const departmentId = Number(this.expressForm.get('departmentId')?.value);
      if (!departmentId) {
        this.guestAccessError = 'Seleccioná primero el departamento para habilitar el acceso de Check-in Express.';
        this.showErrorModal = true;
        this.errorMessage = this.guestAccessError;
        return;
      }
      this.guestAccessDepartmentId = departmentId;
    } else if (!this.selectedReservation) {
      return;
    }
    this.showGuestCheckInAccessModal = true;
    this.guestAccessError = '';
    this.guestAccessWord = '';
    this.guestCheckInAccess = null;
    this.guestCheckInQrCodeDataUrl = '';
    this.loadGuestCheckInAccess();
  }

  loadGuestCheckInAccess(): void {
    const expressDepartmentId = this.guestAccessMode === 'express'
      ? this.guestAccessDepartmentId
      : null;
    const reservationId = this.guestAccessMode === 'reservation'
      ? this.selectedReservation?.id
      : null;
    if (!expressDepartmentId && !reservationId) return;
    this.guestAccessLoading = true;
    const request = expressDepartmentId
      ? this.guestCheckInService.getOwnerExpressAccess(expressDepartmentId)
      : this.guestCheckInService.getOwnerAccess(reservationId!);
    request.subscribe({
      next: access => {
        this.guestCheckInAccess = access;
        this.guestAccessLoading = false;
        this.updateGuestCheckInQrCode();
      },
      error: error => {
        this.guestAccessLoading = false;
        this.guestAccessError = this.extractErrorMessage(error);
      }
    });
  }

  activateGuestCheckInAccess(): void {
    const expressDepartmentId = this.guestAccessMode === 'express'
      ? this.guestAccessDepartmentId
      : null;
    const reservationId = this.guestAccessMode === 'reservation'
      ? this.selectedReservation?.id
      : null;
    if ((!expressDepartmentId && !reservationId) || this.guestAccessLoading) return;
    const durationMinutes = this.guestAccessNoExpiry ? null : Number(this.guestAccessDurationMinutes);
    if (durationMinutes !== null && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440)) {
      this.guestAccessError = 'Elegí una duración entre 1 y 1440 minutos, o dejá el acceso abierto hasta cerrarlo.';
      return;
    }

    this.guestAccessError = '';
    this.guestAccessLoading = true;
    const request = expressDepartmentId
      ? this.guestCheckInService.activateExpressAccess(expressDepartmentId, { durationMinutes })
      : this.guestCheckInService.activateAccess(reservationId!, { durationMinutes });
    request.subscribe({
      next: access => {
        this.guestCheckInAccess = access;
        this.guestAccessWord = access.word || '';
        this.guestAccessLoading = false;
        this.updateGuestCheckInQrCode();
      },
      error: error => {
        this.guestAccessLoading = false;
        this.guestAccessError = this.extractErrorMessage(error);
      }
    });
  }

  closeGuestCheckInAccess(): void {
    const expressDepartmentId = this.guestAccessMode === 'express'
      ? this.guestAccessDepartmentId
      : null;
    const reservationId = this.guestAccessMode === 'reservation'
      ? this.selectedReservation?.id
      : null;
    if ((!expressDepartmentId && !reservationId) || this.guestAccessLoading) return;
    this.guestAccessLoading = true;
    const request = expressDepartmentId
      ? this.guestCheckInService.closeExpressAccess(expressDepartmentId)
      : this.guestCheckInService.closeAccess(reservationId!);
    request.subscribe({
      next: () => this.loadGuestCheckInAccess(),
      error: error => {
        this.guestAccessLoading = false;
        this.guestAccessError = this.extractErrorMessage(error);
      }
    });
  }

  get guestCheckInLink(): string {
    return this.guestCheckInAccess?.accessId
      ? this.guestCheckInService.getPublicCheckInLink(this.guestCheckInAccess.accessId)
      : '';
  }

  get guestCheckInQrLink(): string {
    return this.guestCheckInAccess?.departmentQrToken
      ? this.guestCheckInService.getDepartmentQrCheckInLink(this.guestCheckInAccess.departmentQrToken)
      : '';
  }

  get guestSubmissionCount(): number {
    return this.guestCheckInAccess?.submissions?.reduce((total, submission) => total + submission.tenants.length, 0) || 0;
  }

  copyGuestCheckInValue(value: string): void {
    if (!value || !navigator.clipboard) return;
    navigator.clipboard.writeText(value).then(() => {
      this.guestAccessCopied = true;
      window.setTimeout(() => this.guestAccessCopied = false, 1800);
    }).catch(() => {
      this.guestAccessError = 'No se pudo copiar. Seleccioná el texto y copialo manualmente.';
    });
  }

  private updateGuestCheckInQrCode(): void {
    const link = this.guestCheckInQrLink;
    this.guestCheckInQrCodeDataUrl = '';
    if (!link) return;

    void QRCode.toDataURL(link, { width: 256, margin: 1 }).then(dataUrl => {
      if (this.guestCheckInQrLink === link) this.guestCheckInQrCodeDataUrl = dataUrl;
    }).catch(error => {
      console.error(error);
      this.guestAccessError = 'No se pudo generar el QR del departamento.';
    });
  }

  loadReceivedGuestsIntoCheckIn(): void {
    const tenants = this.guestCheckInAccess?.submissions?.flatMap(submission => submission.tenants) || [];
    if (tenants.length === 0) return;
    const targetTenants = this.guestAccessMode === 'express' ? this.expressTenants : this.existingTenants;
    if (this.guestAccessMode === 'express') {
      this.expressForm.get('cantidadPersonas')?.setValue(tenants.length);
    } else {
      this.setExistingTenantCount(tenants.length);
    }
    tenants.forEach((tenant, index) => {
      targetTenants.at(index).patchValue({
        documentNumber: tenant.documentNumber,
        firstName: tenant.firstName,
        lastName: tenant.lastName,
        email: tenant.email || '',
        phoneNumber: tenant.phoneNumber,
        dateOfBirth: tenant.dateOfBirth || ''
      });
    });
    if (this.guestAccessMode === 'reservation') this.useReservanteAsTenant = false;
    this.showGuestCheckInAccessModal = false;
  }

  /**
   * Cuando el usuario marca/desmarca el checkbox "Usar reservante como inquilino",
   * se prellena o limpia el primer tenant con los datos de quien hizo la reserva.
   * IMPORTANTE: [checked] es unidireccional, así que hay que invertir el booleano
   * manualmente al inicio del método.
   */
  onUseReservanteAsTenant(): void {
    if (!this.selectedReservation) return;

    // Invertir el booleano porque [checked] no actualiza la variable automáticamente
    this.useReservanteAsTenant = !this.useReservanteAsTenant;

    const firstTenant = this.existingTenants.at(0) as FormGroup;
    if (!firstTenant) return;

    if (this.useReservanteAsTenant) {
      firstTenant.patchValue({
        documentNumber: this.selectedReservation.documentNumber || '',
        firstName: this.selectedReservation.firstName || '',
        lastName: this.selectedReservation.lastName || '',
        phoneNumber: this.selectedReservation.phoneNumber || ''
      }, { emitEvent: false });
    } else {
      firstTenant.reset({
        documentNumber: '',
        firstName: '',
        lastName: '',
        email: '',
        phoneNumber: '',
        dateOfBirth: ''
      }, { emitEvent: false });
    }
  }

  onCheckInFromReservation(): void {
    this.updateEarlyCheckInScheduleConflicts();
    if (this.hasEarlyCheckInScheduleBlock) return;
    this.updateCheckInPaymentValidator();

    const checkInDateControl = this.existingForm.get('fechaHoraCheckInReal');
    const checkInDateTime = checkInDateControl?.value;
    if (!checkInDateTime) {
      this.existingForm.markAllAsTouched();
      return;
    }

    const isRetroactive = this.isBeforeYesterday(checkInDateTime);
    this.updateEntryConditionValidator(isRetroactive);
    if (!isRetroactive && new Date(checkInDateTime).getTime() > Date.now()) {
      this.checkInDateBusinessError = 'La fecha y hora del check-in no puede estar en el futuro.';
      checkInDateControl?.markAsTouched();
      return;
    }

    if (isRetroactive && !this.retroactiveCheckInAcknowledged) {
      this.showRetroactiveCheckInModal = true;
      return;
    }

    if (this.existingForm.invalid) {
      this.existingForm.markAllAsTouched();
      if (this.existingForm.get('estadoDepartamentoAlIngreso')?.hasError('required')) {
        this.errorMessage = 'Para realizar el check-in, indicá la condición en que se entrega el departamento.';
        this.showErrorModal = true;
      }
      return;
    }
    const formValue = this.existingForm.value;
    const paymentAmount = Number(formValue.montoPagadoEnCheckIn || 0);
    if (!Number.isFinite(paymentAmount) || paymentAmount < 0 || paymentAmount > this.getCheckInOutstandingAmount()) {
      this.errorMessage = 'El pago ingresado no puede superar el saldo pendiente de la reserva.';
      this.showErrorModal = true;
      return;
    }

    const actualCheckInDate = checkInDateTime.slice(0, 10);
    if (!isRetroactive
        && this.selectedReservation?.estadoOperativo === 'UNATTENDED'
        && actualCheckInDate <= this.selectedReservation.fechaCheckIn) {
      this.checkInDateBusinessError = 'La reserva está desatendida. El check-in normal solo se permite si el huésped llegó después de la fecha reservada; si llegó en fecha, cargá el check-in como retroactivo.';
      checkInDateControl?.markAsTouched();
      return;
    }

    const request: CheckInRequest = {
      reservationId: formValue.reservationId,
      fechaHoraCheckInReal: checkInDateTime,
      ownerTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      comentariosCheckIn: formValue.comentariosCheckIn,
      montoPagadoEnCheckIn: paymentAmount,
      estadoDepartamentoAlIngreso: formValue.estadoDepartamentoAlIngreso || undefined,
      tenants: formValue.tenants as TenantRequest[]
    };

    // Compare the actual check-in date entered in the form with the planned date.
    if (this.selectedReservation) {
      if (actualCheckInDate !== this.selectedReservation.fechaCheckIn) {
        // Show justification modal instead of blocking
        const direction = actualCheckInDate < this.selectedReservation.fechaCheckIn ? 'antes' : 'después';
        this.justificationContext = 'checkIn';
        this.justificationMessage =
          `La reserva tiene fecha de check-in: <strong>${this.selectedReservation.fechaCheckIn}</strong>. ` +
          `El huésped llegó <strong>${direction}</strong> del día planeado (fecha real: <strong>${actualCheckInDate}</strong>).`;
        this.justificationComment = '';
        this.justificationError = '';

        // Prepare the pending request
        this.pendingCheckInRequest = request;
        this.pendingCheckInIsRetroactive = isRetroactive;
        this.showJustificationModal = true;
        return;
      }

    }

    if (!isRetroactive && !formValue.estadoDepartamentoAlIngreso) {
      this.errorMessage = 'Para realizar el check-in, indicá la condición en que se entrega el departamento.';
      this.showErrorModal = true;
      return;
    }

    this.processExistingCheckIn(request, isRetroactive);
  }

  private processExistingCheckIn(request: CheckInRequest, retroactive = false): void {
    if (!retroactive && this.selectedReservation) {
      const currentCondition = this.getDepartmentCondition(this.selectedReservation.departmentId);
      const deliveredCondition = request.estadoDepartamentoAlIngreso;
      if (requiresCheckInConditionConfirmation(
        currentCondition,
        this.selectedReservation.estadoDepartamentoAceptado,
        deliveredCondition
      ) && !request.confirmacionEstadoDepartamento) {
        this.openDepartmentConditionConfirmation(
          'existing',
          request,
          currentCondition,
          deliveredCondition || currentCondition
        );
        return;
      }

      const actualDate = request.fechaHoraCheckInReal.slice(0, 10);
      const plannedTime = this.selectedReservation.horaCheckInPlaneada?.slice(0, 5);
      const actualTime = request.fechaHoraCheckInReal.slice(11, 16);
      if (plannedTime && actualDate === this.selectedReservation.fechaCheckIn && actualTime < plannedTime) {
        this.pendingEarlyCheckInRequest = request;
        this.showEarlyCheckInWarningModal = true;
        return;
      }
    }
    this.executeCheckInFromReservation(request, retroactive);
  }

  confirmEarlyCheckInWarning(): void {
    const request = this.pendingEarlyCheckInRequest;
    if (!request) return;
    this.showEarlyCheckInWarningModal = false;
    this.pendingEarlyCheckInRequest = null;
    this.executeCheckInFromReservation(request);
  }

  cancelEarlyCheckInWarning(): void {
    this.showEarlyCheckInWarningModal = false;
    this.pendingEarlyCheckInRequest = null;
  }

  private isBeforeYesterday(value: string | null | undefined): boolean {
    return Boolean(value && value.slice(0, 10) < this.getCheckInMinimumDateTime().slice(0, 10));
  }

  getCheckInOutstandingAmount(): number {
    if (!this.selectedReservation) return 0;
    return Math.max(0, this.getCheckInTotalAmount() - (this.selectedReservation.montoSenia || 0));
  }

  isSelectedReservationPaused(): boolean {
    const departmentId = this.selectedReservation?.departmentId;
    return departmentId !== undefined
      && this.departments.some(department => department.id === departmentId && department.pausado);
  }

  getDepartmentCondition(departmentId: number | null | undefined): DepartmentCondition {
    return this.departments.find(department => department.id === departmentId)?.estadoOperativo || 'GOOD';
  }

  getExpressSelectedDepartment(): DepartmentResponse | undefined {
    const departmentId = Number(this.expressForm.get('departmentId')?.value);
    return this.departments.find(department => department.id === departmentId);
  }

  getDepartmentConditionLabel(condition: DepartmentCondition | null | undefined): string {
    const labels: Record<DepartmentCondition, string> = {
      GOOD: 'listo',
      MINOR_DAMAGE: 'daños menores',
      MAJOR_DAMAGE: 'daños mayores',
      CLEANING_REQUIRED: 'requiere limpieza'
    };
    return condition ? labels[condition] : '';
  }

  private openDepartmentConditionConfirmation(
    type: 'express' | 'existing',
    request: StayRequest | CheckInRequest,
    currentCondition: DepartmentCondition,
    deliveredCondition: DepartmentCondition,
    retroactive = false
  ): void {
    this.pendingConditionCheckIn = { type, request, retroactive };
    this.departmentConditionConfirmationMessage = currentCondition === 'MAJOR_DAMAGE'
      || deliveredCondition === 'MAJOR_DAMAGE'
      ? `El departamento está en condición de daños mayores. Confirmá explícitamente que autorizás el ingreso de los huéspedes.`
      : currentCondition === deliveredCondition
        ? `El departamento está en condición de ${this.getDepartmentConditionLabel(currentCondition)}. Confirmá explícitamente que aceptás esta condición.`
        : `El estado actual es ${this.getDepartmentConditionLabel(currentCondition)} y se entregará en condición de ${this.getDepartmentConditionLabel(deliveredCondition)}. Confirmá explícitamente antes de que ingresen los huéspedes.`;
    this.showDepartmentConditionConfirmation = true;
  }

  cancelDepartmentConditionConfirmation(): void {
    this.showDepartmentConditionConfirmation = false;
    this.departmentConditionConfirmationMessage = '';
    this.pendingConditionCheckIn = null;
  }

  confirmDepartmentConditionCheckIn(): void {
    const pending = this.pendingConditionCheckIn;
    if (!pending) return;
    pending.request.confirmacionEstadoDepartamento = true;
    this.showDepartmentConditionConfirmation = false;
    this.departmentConditionConfirmationMessage = '';
    this.pendingConditionCheckIn = null;
    if (pending.type === 'express') {
      this.persistExpressCheckIn(pending.request as StayRequest);
      return;
    }
    this.processExistingCheckIn(pending.request as CheckInRequest, pending.retroactive);
  }

  getCheckInOriginalTotalAmount(): number {
    return this.selectedReservation?.precioTotal || 0;
  }

  getCheckInAdditionalNights(): number {
    if (!this.selectedReservation) return 0;
    const actualCheckInDateTime = this.pendingCheckInRequest?.fechaHoraCheckInReal
      || this.existingForm?.get('fechaHoraCheckInReal')?.value;
    const actualCheckInDate = actualCheckInDateTime?.slice(0, 10);
    if (!actualCheckInDate || actualCheckInDate >= this.selectedReservation.fechaCheckIn) return 0;

    const plannedDate = Date.parse(`${this.selectedReservation.fechaCheckIn}T00:00:00Z`);
    const actualDate = Date.parse(`${actualCheckInDate}T00:00:00Z`);
    return Math.round((plannedDate - actualDate) / 86_400_000);
  }

  getCheckInTotalAmount(): number {
    if (!this.selectedReservation) return 0;
    const department = this.departments.find(item => item.id === this.selectedReservation?.departmentId);
    return this.getCheckInOriginalTotalAmount() + this.getCheckInAdditionalNights() * (department?.precioPorNoche || 0);
  }

  updateCheckInPaymentValidator(): void {
    const paymentControl = this.existingForm.get('montoPagadoEnCheckIn');
    if (!paymentControl) return;
    paymentControl.setValidators([Validators.min(0), Validators.max(this.getCheckInOutstandingAmount())]);
    paymentControl.updateValueAndValidity({ emitEvent: false });
  }

  private updateEntryConditionValidator(retroactive: boolean): void {
    const conditionControl = this.existingForm.get('estadoDepartamentoAlIngreso');
    if (!conditionControl) return;
    conditionControl.setValidators(retroactive ? [] : [Validators.required]);
    conditionControl.updateValueAndValidity({ emitEvent: false });
  }

  getCheckInOutstandingAfterPayment(): number {
    const payment = Number(this.existingForm?.get('montoPagadoEnCheckIn')?.value || 0);
    return Math.max(0, this.getCheckInOutstandingAmount() - payment);
  }

  getCheckoutOutstandingAmount(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    const pendingReturn = this.pendingCheckoutRequest?.montoSeniaDevueltaAdicional || 0;
    const netPaid = Math.max(0,
      (stay?.montoPagadoReserva || 0) - (stay?.montoSeniaDevueltaReserva || 0) - pendingReturn);
    return Math.max(0, this.getCheckoutTotalAmount(stayId) - netPaid);
  }

  getCheckoutTotalAmount(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    if (!stay) return 0;

    const checkoutDate = (this.pendingCheckoutRequest?.fechaHoraCheckOutReal
      || this.checkoutForm?.get('fechaHoraCheckOutReal')?.value)?.slice(0, 10);
    if (stay.checkoutPendingDate && stay.checkoutPendingDate === checkoutDate && stay.checkoutPendingTotal != null) {
      return stay.checkoutPendingTotal;
    }

    const department = this.departments.find(item => item.id === stay.departmentId);
    const nightlyPrice = department?.precioPorNoche || 0;
    const originalTotal = stay.checkoutPendingBaseTotal ?? stay.precioTotalReserva ?? 0;
    let total = originalTotal;
    total += this.getCheckoutAdditionalNights(stayId) * nightlyPrice;
    if (this.pendingCheckoutRequest?.recalcularPrecioSalidaAnticipada) {
      const oneNightMinimum = Math.min(originalTotal, nightlyPrice);
      total = Math.max(oneNightMinimum, total - this.getCheckoutEarlyDepartureNights(stayId) * nightlyPrice);
    }
    return Math.max(0, total);
  }

  getCheckoutPreviousTotalAmount(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    return stay?.checkoutPendingBaseTotal ?? stay?.precioTotalReserva ?? 0;
  }

  getCheckoutAdditionalNights(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    const actualCheckOutDate = this.checkoutForm?.get('fechaHoraCheckOutReal')?.value?.slice(0, 10);
    if (!stay?.fechaCheckOutPlaneada || !actualCheckOutDate || actualCheckOutDate <= stay.fechaCheckOutPlaneada) return 0;

    const plannedDate = Date.parse(`${stay.fechaCheckOutPlaneada}T00:00:00Z`);
    const actualDate = Date.parse(`${actualCheckOutDate}T00:00:00Z`);
    return Math.round((actualDate - plannedDate) / 86_400_000);
  }

  getCheckoutEarlyDepartureNights(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    const actualCheckOutDate = (this.pendingCheckoutRequest?.fechaHoraCheckOutReal
      || this.checkoutForm?.get('fechaHoraCheckOutReal')?.value)?.slice(0, 10);
    if (!stay?.fechaCheckOutPlaneada || !actualCheckOutDate || actualCheckOutDate >= stay.fechaCheckOutPlaneada) return 0;

    const plannedDate = Date.parse(`${stay.fechaCheckOutPlaneada}T00:00:00Z`);
    const actualDate = Date.parse(`${actualCheckOutDate}T00:00:00Z`);
    return Math.round((plannedDate - actualDate) / 86_400_000);
  }

  getCheckoutRecalculatedTotalAmount(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    const department = this.departments.find(item => item.id === stay?.departmentId);
    const reduction = this.getCheckoutEarlyDepartureNights(stayId) * (department?.precioPorNoche || 0);
    const originalTotal = stay?.checkoutPendingBaseTotal ?? stay?.precioTotalReserva ?? 0;
    const oneNightMinimum = Math.min(originalTotal, department?.precioPorNoche || 0);
    return Math.max(oneNightMinimum, originalTotal - reduction);
  }

  openCheckout(stay: StayResponse): void {
    this.checkoutStayId = stay.id;
    if (!stay.checkoutPendingDate) return;
    const currentTime = this.checkoutForm.get('fechaHoraCheckOutReal')?.value?.slice(11)
      || getCurrentLocalDateTimeString().slice(11);
    this.checkoutForm.patchValue({
      fechaHoraCheckOutReal: `${stay.checkoutPendingDate}T${currentTime}`
    });
  }

  getCheckoutRefundLimit(stayId: number | null): number {
    if (stayId === null) return 0;
    const stay = this.stays.find(item => item.id === stayId);
    const received = stay?.montoPagadoReserva || 0;
    const alreadyReturned = stay?.montoSeniaDevueltaReserva || 0;
    const pendingReturn = this.pendingCheckoutRequest?.montoSeniaDevueltaAdicional || 0;
    const netPaid = Math.max(0, received - alreadyReturned - pendingReturn);
    return Math.max(0, Math.min(received - alreadyReturned - pendingReturn, netPaid - this.getCheckoutTotalAmount(stayId)));
  }

  getCheckoutRemainingAfterPayment(): number {
    if (this.pendingCheckoutStayId === null) return 0;
    const outstanding = this.getCheckoutOutstandingAmount(this.pendingCheckoutStayId);
    return Math.max(0, outstanding - Number(this.checkoutPaymentAmount || 0));
  }

  formatCheckoutAmount(amount: number): string {
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(amount);
  }

  executeCheckInFromReservation(request: CheckInRequest, retroactive = false): void {
    if (this.isSubmittingCheckIn) return;
    this.error = '';
    this.success = '';
    this.checkInDateBusinessError = '';
    this.isSubmittingCheckIn = true;
    const operation = retroactive
      ? this.stayService.retroactiveCheckInFromReservation(request as RetroactiveCheckInRequest)
      : this.stayService.checkInFromReservation(request);
    operation.subscribe({
      next: () => {
        this.isSubmittingCheckIn = false;
        this.success = '';
        this.showCheckInSuccessModal = true;
        this.selectedReservation = null;
        this.earlyCheckInScheduleServerMessage = '';
        this.retroactiveCheckInAcknowledged = false;
        this.existingForm.reset({
          fechaHoraCheckInReal: getCurrentLocalDateTimeString(),
          montoPagadoEnCheckIn: 0
        });
        while (this.existingTenants.length > 1) this.existingTenants.removeAt(1);
        this.loadStays();
        this.loadReservations();
      },
      error: (err) => {
        this.isSubmittingCheckIn = false;
        this.errorMessage = this.extractErrorMessage(err);
        if (err?.status === 409 && !retroactive) {
          this.earlyCheckInScheduleServerMessage = this.errorMessage;
          this.loadReservations();
          return;
        }
        if (/fecha y hora del check-in/i.test(this.errorMessage) && /hoy o ayer|futuro|retroactiva/i.test(this.errorMessage)) {
          this.checkInDateBusinessError = this.errorMessage;
          this.existingForm.get('fechaHoraCheckInReal')?.markAsTouched();
        } else if (/reserva está desatendida/i.test(this.errorMessage)) {
          this.checkInDateBusinessError = this.errorMessage;
          this.existingForm.get('fechaHoraCheckInReal')?.markAsTouched();
        }
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  onCreateRetroactive(): void {
    if (this.isSubmittingRetroactiveStay) return;
    this.retroactiveForm.get('fechaCheckIn')?.updateValueAndValidity();
    this.retroactiveForm.get('fechaCheckOut')?.updateValueAndValidity();
    if (this.retroactiveForm.invalid) {
      this.retroactiveForm.markAllAsTouched();
      return;
    }
    const formValue = this.retroactiveForm.value;

    const request: RetroactiveStayRequest = {
      reservationId: this.linkedRetroactiveReservation?.id,
      departmentId: formValue.departmentId,
      fechaCheckIn: formValue.fechaCheckIn,
      fechaCheckOut: formValue.fechaCheckOut,
      cantidadPersonas: formValue.cantidadPersonas,
      cantidadVehiculos: formValue.cantidadVehiculos,
      precioTotal: formValue.precioTotal,
      montoSenia: formValue.montoSenia,
      comentariosCheckIn: formValue.comentariosCheckIn,
      estadoDepartamentoAlIngreso: formValue.estadoDepartamentoAlIngreso || undefined,
      tenants: formValue.tenants as TenantRequest[],
      classificationScore: formValue.classificationScore,
      classificationReviewComment: formValue.classificationReviewComment
    };
    this.error = '';
    this.success = '';
    this.isSubmittingRetroactiveStay = true;
    this.stayService.createRetroactiveStay(request).subscribe({
      next: () => {
        this.isSubmittingRetroactiveStay = false;
        this.showRetroactiveStaySuccessModal = true;
        this.linkedRetroactiveReservation = null;
        this.retroactiveReservationId = null;
        this.retroactiveForm.reset({
          cantidadPersonas: 1,
          cantidadVehiculos: 0,
          cantidadNoches: null
        });
        this.calculateRetroactivePricing();
        while (this.retroactiveTenants.length > 1) this.retroactiveTenants.removeAt(1);
        this.loadStays();
        this.loadReservations();
      },
      error: (err) => {
        this.isSubmittingRetroactiveStay = false;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  /**
   * Validador personalizado: la fecha de check-out debe ser posterior a la de check-in.
   */
  checkoutAfterCheckInValidator(): (control: AbstractControl) => ValidationErrors | null {
    return (control: AbstractControl): ValidationErrors | null => {
      const checkIn = control.get('fechaCheckIn')?.value;
      const checkOut = control.get('fechaCheckOut')?.value;
      const errors: ValidationErrors = {};
      if (checkIn && checkOut && new Date(checkOut) <= new Date(checkIn)) {
        errors['checkoutAfterCheckIn'] = true;
      }

      const activeStay = this.findActiveStayForDepartment(control.get('departmentId')?.value);
      const activeStayStart = activeStay?.fechaHoraCheckInReal?.slice(0, 10);
      const latestAllowedCheckout = activeStayStart === getCurrentLocalDateString()
        ? this.getRetroactiveMaxDate()
        : activeStayStart;
      if (checkOut && latestAllowedCheckout && checkOut > latestAllowedCheckout) {
        errors['checkoutOverlapsActiveStay'] = true;
      }

      return Object.keys(errors).length ? errors : null;
    };
  }

  private findActiveStayForDepartment(departmentId: unknown): StayResponse | undefined {
    const normalizedDepartmentId = Number(departmentId);
    if (!Number.isFinite(normalizedDepartmentId)) return undefined;

    return this.stays.find(stay =>
      Number(stay.departmentId) === normalizedDepartmentId
      && Boolean(stay.fechaHoraCheckInReal)
      && !stay.fechaHoraCheckOutReal
    );
  }

  getRetroactiveCurrentOccupancy(): StayResponse | undefined {
    return this.findActiveStayForDepartment(this.retroactiveForm.get('departmentId')?.value);
  }

  getRetroactiveCheckOutMaxDate(): string {
    const activeStayStart = this.getRetroactiveCurrentOccupancy()?.fechaHoraCheckInReal?.slice(0, 10);
    if (!activeStayStart) return '';
    return activeStayStart === getCurrentLocalDateString() ? this.getRetroactiveMaxDate() : activeStayStart;
  }

  /**
   * Devuelve la fecha mínima para el check-out en retroactivo (día después del check-in).
   */
  getRetroactiveCheckOutMinDate(): string {
    const checkIn = this.retroactiveForm.get('fechaCheckIn')?.value;
    if (!checkIn) return '';
    return addNightsToDate(checkIn, 1);
  }

  private retroactiveCheckInDateNotPast(control: AbstractControl): ValidationErrors | null {
    const value = control.value as string | null;
    return value && value > this.getRetroactiveMaxDate() ? { notPast: true } : null;
  }

  /**
   * Calcula la cantidad de noches del formulario retroactivo a partir de las fechas.
   */
  calculateRetroactiveNights(): void {
    const checkIn = this.retroactiveForm.get('fechaCheckIn')?.value;
    const checkOut = this.retroactiveForm.get('fechaCheckOut')?.value;
    this.retroactiveForm.get('cantidadNoches')?.setValue(calculateNightCount(checkIn, checkOut), { emitEvent: false });
  }

  /**
   * Calcula el precio total automáticamente para la estadía retroactiva.
   * Usa el precioPorNoche del departamento seleccionado y la cantidad de noches.
   */
  calculateRetroactivePricing(): void {
    const deptId = this.retroactiveForm.get('departmentId')?.value;
    const nights = Number(this.retroactiveForm.get('cantidadNoches')?.value);

    const dept = this.departments.find(d => d.id === Number(deptId));
    this.retroactiveSelectedDepartmentPrice = dept?.precioPorNoche ?? null;
    this.retroactiveCalculatedTotal = Number.isFinite(nights) && nights >= 1 && this.retroactiveSelectedDepartmentPrice !== null
      ? nights * this.retroactiveSelectedDepartmentPrice
      : null;

    const priceControl = this.retroactiveForm.get('precioTotal');
    if (priceControl?.pristine) {
      priceControl.setValue(this.retroactiveCalculatedTotal, { emitEvent: false });
    }
  }

  /**
   * Cuando el usuario cambia la cantidad de noches en el formulario retroactivo,
   * ajustar la fecha de check-out.
   */
  onRetroactiveNightsChange(nights: number | null): void {
    const checkIn = this.retroactiveForm.get('fechaCheckIn')?.value;
    if (!checkIn || !nights || nights < 1) return;

    const checkOut = addNightsToDate(checkIn, nights);
    if (!checkOut) return;
    this.retroactiveForm.get('fechaCheckOut')?.setValue(checkOut, { emitEvent: false });
  }

  onCheckout(stayId: number): void {
    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      return;
    }
    const formValue = this.checkoutForm.value;
    const request: StayFinalizationRequest = {
      fechaHoraCheckOutReal: formValue.fechaHoraCheckOutReal,
      comentariosCheckOut: formValue.comentariosCheckOut,
      ownerTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      recalcularPrecioSalidaAnticipada: false,
      estadoDepartamento: formValue.estadoDepartamento,
      classificationScore: formValue.classificationScore && formValue.classificationReviewComment?.trim()
        ? formValue.classificationScore
        : undefined,
      classificationReviewComment: formValue.classificationScore && formValue.classificationReviewComment?.trim()
        ? formValue.classificationReviewComment.trim()
        : undefined
    };

    const stay = this.stays.find(item => item.id === stayId);
    const plannedDate = stay?.fechaCheckOutPlaneada;
    const actualDate = request.fechaHoraCheckOutReal.slice(0, 10);
    const pendingMatches = stay?.checkoutPendingDate === actualDate && stay.checkoutPendingTotal != null;
    if (plannedDate && actualDate < plannedDate && !pendingMatches) {
      this.pendingCheckoutStayId = stayId;
      this.pendingCheckoutRequest = request;
      this.showCheckoutEarlyDepartureModal = true;
      return;
    }

    this.startCheckoutFlow(stayId, request, pendingMatches);
  }

  confirmEarlyCheckoutPrice(recalculate: boolean): void {
    const stayId = this.pendingCheckoutStayId;
    const request = this.pendingCheckoutRequest;
    if (stayId === null || !request) return;

    request.recalcularPrecioSalidaAnticipada = recalculate;
    this.showCheckoutEarlyDepartureModal = false;
    this.startCheckoutFlow(stayId, request);
  }

  cancelEarlyCheckoutPrice(): void {
    this.showCheckoutEarlyDepartureModal = false;
    this.pendingCheckoutStayId = null;
    this.pendingCheckoutRequest = null;
    this.pendingCheckoutPrepared = false;
  }

  private startCheckoutFlow(stayId: number, request: StayFinalizationRequest, alreadyPrepared = false): void {
    this.pendingCheckoutStayId = stayId;
    this.pendingCheckoutRequest = request;
    this.pendingCheckoutPrepared = alreadyPrepared;
    this.isPreparingCheckout = false;
    this.checkoutPaymentAmount = 0;
    this.checkoutDebtComment = '';
    this.checkoutPaymentError = '';
    this.checkoutRefundAmount = 0;
    this.checkoutRefundError = '';
    this.continueCheckout(stayId, request);
  }

  confirmCheckoutRefund(): void {
    const stayId = this.pendingCheckoutStayId;
    const request = this.pendingCheckoutRequest;
    if (stayId === null || !request) return;

    const amount = Number(this.checkoutRefundAmount);
    const limit = this.getCheckoutRefundLimit(stayId);
    if (!Number.isFinite(amount) || amount < 0 || amount > limit + 0.01) {
      this.checkoutRefundError = `La devolución no puede superar el excedente de $${this.formatCheckoutAmount(limit)}.`;
      return;
    }

    request.montoSeniaDevueltaAdicional = amount;
    this.showCheckoutRefundModal = false;
    this.checkoutRefundError = '';
    this.continueCheckout(stayId, request, true);
  }

  cancelCheckoutRefund(): void {
    this.showCheckoutRefundModal = false;
    this.pendingCheckoutStayId = null;
    this.pendingCheckoutRequest = null;
    this.pendingCheckoutPrepared = false;
    this.checkoutRefundAmount = 0;
    this.checkoutRefundError = '';
  }

  private continueCheckout(stayId: number, request: StayFinalizationRequest, skipClassificationReminder = false): void {
    this.pendingCheckoutStayId = stayId;
    this.pendingCheckoutRequest = request;
    const stay = this.stays.find(s => s.id === stayId);
    const actualDate = request.fechaHoraCheckOutReal.slice(0, 10);
    if (stay?.fechaCheckOutPlaneada
      && actualDate !== stay.fechaCheckOutPlaneada
      && !request.comentariosCheckOut?.includes('[FECHA JUSTIFICADA] Motivo:')) {
      const direction = actualDate < stay.fechaCheckOutPlaneada ? 'antes' : 'después';
      this.justificationContext = 'checkout';
      this.justificationMessage =
        `La estadía tiene fecha de check-out planeada: <strong>${stay.fechaCheckOutPlaneada}</strong>. ` +
        `El huésped se va <strong>${direction}</strong> del día planeado (fecha real: <strong>${actualDate}</strong>).`;
      this.justificationComment = '';
      this.justificationError = '';
      this.showJustificationModal = true;
      return;
    }

    if (!this.pendingCheckoutPrepared && request.recalcularPrecioSalidaAnticipada
      && this.getCheckoutRefundLimit(stayId) > 0
      && request.montoSeniaDevueltaAdicional === undefined) {
      this.checkoutRefundAmount = 0;
      this.checkoutRefundError = '';
      this.showCheckoutRefundModal = true;
      return;
    }

    const checkoutOutstanding = this.getCheckoutOutstandingAmount(stayId);
    const hasOutstandingDebtReason = request.comentariosCheckOut?.includes('[SALDO IMPAGO:') ?? false;
    if (checkoutOutstanding > 0
      && (request.montoPagadoEnCheckOut === undefined || !hasOutstandingDebtReason)) {
      this.showCheckoutPaymentReminder = true;
      return;
    }

    if (!this.pendingCheckoutPrepared) {
      this.prepareCheckoutAndContinue(stayId, request, skipClassificationReminder);
      return;
    }

    if (!skipClassificationReminder && (!request.classificationScore || !request.classificationReviewComment?.trim())) {
      this.showCheckoutClassificationReminder = true;
      return;
    }

    this.executeCheckout(stayId, request);
  }

  private prepareCheckoutAndContinue(
    stayId: number,
    request: StayFinalizationRequest,
    skipClassificationReminder: boolean
  ): void {
    if (this.isPreparingCheckout) return;
    this.isPreparingCheckout = true;
    const preparation: StayCheckoutPreparationRequest = {
      fechaHoraCheckOutReal: request.fechaHoraCheckOutReal,
      ownerTimeZone: request.ownerTimeZone,
      comentariosCheckOut: request.comentariosCheckOut,
      recalcularPrecioSalidaAnticipada: request.recalcularPrecioSalidaAnticipada ?? false,
      montoPagadoEnCheckOut: request.montoPagadoEnCheckOut ?? 0,
      montoSeniaDevueltaAdicional: request.montoSeniaDevueltaAdicional ?? 0
    };

    this.stayService.prepareCheckout(stayId, preparation).subscribe({
      next: updatedStay => {
        this.stays = this.stays.map(stay => stay.id === updatedStay.id ? updatedStay : stay);
        request.montoPagadoEnCheckOut = 0;
        request.montoSeniaDevueltaAdicional = 0;
        this.pendingCheckoutPrepared = true;
        this.isPreparingCheckout = false;
        this.checkoutPaymentAmount = 0;
        this.checkoutDebtComment = '';
        this.success = 'El pago y el total de salida quedaron guardados; la estadía sigue en curso.';
        this.continueCheckout(stayId, request, skipClassificationReminder);
      },
      error: err => {
        this.isPreparingCheckout = false;
        this.checkoutPaymentError = err?.error?.message || 'No se pudo guardar el pago y el ajuste de check-out.';
        this.checkoutPaymentAmount = request.montoPagadoEnCheckOut || 0;
        this.showCheckoutPaymentReminder = true;
      }
    });
  }

  confirmCheckoutPaymentReminder(): void {
    const stayId = this.pendingCheckoutStayId;
    const request = this.pendingCheckoutRequest;
    if (stayId === null || !request) return;

    const outstanding = this.getCheckoutOutstandingAmount(stayId);
    const paymentReceived = Number(this.checkoutPaymentAmount);
    if (!Number.isFinite(paymentReceived) || paymentReceived < 0) {
      this.checkoutPaymentError = 'Ingresá un importe válido, igual o mayor a cero.';
      return;
    }
    if (paymentReceived > outstanding + 0.01) {
      this.checkoutPaymentError = 'El pago no puede superar el saldo pendiente.';
      return;
    }

    const remaining = Math.max(outstanding - paymentReceived, 0);
    if (remaining > 0.01 && !this.checkoutDebtComment.trim()) {
      this.checkoutPaymentError = 'Explicá el motivo del saldo impago para cerrar la estadía.';
      return;
    }

    request.montoPagadoEnCheckOut = paymentReceived;
    if (remaining > 0.01) {
      const debtNote = `[SALDO IMPAGO: $${this.formatCheckoutAmount(remaining)}] Motivo: ${this.checkoutDebtComment.trim()}`;
      request.comentariosCheckOut = [request.comentariosCheckOut?.trim(), debtNote]
        .filter(Boolean)
        .join('\n');
    }

    this.showCheckoutPaymentReminder = false;
    this.checkoutPaymentError = '';
    this.prepareCheckoutAndContinue(stayId, request, false);
  }

  confirmCheckoutWithoutClassification(): void {
    const stayId = this.pendingCheckoutStayId;
    const request = this.pendingCheckoutRequest;
    if (stayId === null || !request) return;

    this.showCheckoutClassificationReminder = false;
    this.pendingCheckoutStayId = null;
    this.pendingCheckoutRequest = null;
    this.continueCheckout(stayId, request, true);
  }

  closeCheckoutClassificationReminder(): void {
    this.showCheckoutClassificationReminder = false;
    this.pendingCheckoutStayId = null;
    this.pendingCheckoutRequest = null;
    this.pendingCheckoutPrepared = false;
  }

  closeCheckoutPaymentReminder(): void {
    this.showCheckoutPaymentReminder = false;
    this.pendingCheckoutStayId = null;
    this.pendingCheckoutRequest = null;
    this.pendingCheckoutPrepared = false;
    this.isPreparingCheckout = false;
    this.checkoutPaymentAmount = 0;
    this.checkoutDebtComment = '';
    this.checkoutPaymentError = '';
  }

  executeCheckout(stayId: number, request: StayFinalizationRequest): void {
    if (this.isSubmittingCheckout) return;
    this.error = '';
    this.success = '';
    this.isSubmittingCheckout = true;
    this.stayService.finalizeStay(stayId, request).subscribe({
      next: () => {
        this.isSubmittingCheckout = false;
        this.success = '';
        this.checkoutStayId = null;
        this.pendingCheckoutStayId = null;
        this.pendingCheckoutRequest = null;
        this.pendingCheckoutPrepared = false;
        this.isPreparingCheckout = false;
        this.showCheckoutEarlyDepartureModal = false;
        this.showCheckoutRefundModal = false;
        this.showCheckoutSuccessModal = true;
        this.checkoutForm.reset({
          fechaHoraCheckOutReal: getCurrentLocalDateTimeString(),
          estadoDepartamento: ''
        });
        this.loadStays();
        this.loadReservations();
      },
      error: (err) => {
        this.isSubmittingCheckout = false;
        const message = this.extractErrorMessage(err);
        if (/check-out.*futuro/i.test(message)) {
          this.checkoutDateBusinessError = message;
          this.checkoutForm.get('fechaHoraCheckOutReal')?.setErrors({ futureCheckOut: true });
        } else {
          this.errorMessage = message;
          this.showErrorModal = true;
        }
        console.error(err);
      }
    });
  }

  // ----------------------------------------------------------------------
  // Modal de justificación de fecha
  // ----------------------------------------------------------------------

  confirmJustification(): void {
    const reason = this.justificationComment.trim();
    if (!reason) {
      this.justificationError = this.justificationContext === 'checkIn'
        ? 'La justificación es obligatoria para continuar con el check-in.'
        : 'La justificación es obligatoria para continuar con el check-out.';
      return;
    }

    if (this.justificationContext === 'checkIn' && this.pendingCheckInRequest) {
      const justificationNote = '[FECHA JUSTIFICADA] Motivo: ' + reason;
      // Agregar la nota a los comentarios de check-in
      const existingComment = this.pendingCheckInRequest.comentariosCheckIn;
      this.pendingCheckInRequest.comentariosCheckIn = existingComment && existingComment.trim()
        ? existingComment + ' ' + justificationNote
        : justificationNote;
      this.processExistingCheckIn(this.pendingCheckInRequest, this.pendingCheckInIsRetroactive);
    } else if (this.justificationContext === 'checkout' && this.pendingCheckoutRequest && this.pendingCheckoutStayId) {
      const justificationNote = '[FECHA JUSTIFICADA] Motivo: ' + reason;
      // Agregar la nota a los comentarios de check-out
      const existingComment = this.pendingCheckoutRequest.comentariosCheckOut;
      this.pendingCheckoutRequest.comentariosCheckOut = existingComment && existingComment.trim()
        ? existingComment + ' ' + justificationNote
        : justificationNote;
      const stayId = this.pendingCheckoutStayId;
      const request = this.pendingCheckoutRequest;
      this.closeJustificationModal();
      this.continueCheckout(stayId, request, true);
      return;
    }
    this.closeJustificationModal();
  }

  closeJustificationModal(): void {
    this.showJustificationModal = false;
    this.justificationContext = '';
    this.justificationMessage = '';
    this.justificationComment = '';
    this.justificationError = '';
    this.pendingCheckInRequest = null;
    this.pendingCheckInIsRetroactive = false;
    this.pendingCheckoutStayId = null;
    this.pendingCheckoutRequest = null;
  }

  closeErrorModal(): void {
    this.showErrorModal = false;
    this.errorMessage = '';
  }

  // ----------------------------------------------------------------------
  // Auto-relleno con datos de ejemplo
  // ----------------------------------------------------------------------

  onAutoFillExpressDetails(): void {
    const availableDepartments = this.departments.filter(department =>
      !department.pausado && department.estadoOperativo !== 'MAJOR_DAMAGE');
    if (availableDepartments.length === 0) return;

    const reservationDetails = this.autoFill.autoFillReservation();
    const checkInDateTime = getCurrentLocalDateTimeString();
    const nights = 1 + Math.floor(Math.random() * 7);
    const checkOutDate = addNightsToDate(checkInDateTime, nights);
    const department = availableDepartments[Math.floor(Math.random() * availableDepartments.length)];
    const guestCount = Math.max(reservationDetails.cantidadPersonas, this.expressTenants.length);

    this.expressForm.patchValue({
      departmentId: department.id,
      fechaHoraCheckInReal: checkInDateTime,
      fechaCheckOutPlaneada: checkOutDate,
      cantidadNoches: nights,
      cantidadPersonas: guestCount,
      cantidadVehiculos: reservationDetails.cantidadVehiculos,
      precioTotal: null
    }, { emitEvent: false });
    this.syncExpressTenantCount(guestCount);
    this.expressForm.get('precioTotal')?.markAsPristine();
    this.calculateExpressPricing();
  }

  onAutoFillExpress(): void {
    const tenant = this.autoFill.autoFillTenant();
    this.expressForm.patchValue({
      cantidadPersonas: 1,
      cantidadVehiculos: Math.floor(Math.random() * 2),
      comentariosCheckIn: ''
    });
    // Rellenar el primer tenant
    const tenants = this.expressForm.get('tenants') as FormArray;
    if (tenants.at(0)) {
      const tenantControl = tenants.at(0) as FormGroup;
      tenantControl.patchValue(tenant, { emitEvent: false });
      // Marcar controles como dirty y touched, y re-evaluar validators (incluyendo async)
      Object.keys(tenantControl.controls).forEach(key => {
        const control = tenantControl.get(key);
        control?.markAsDirty();
        control?.markAsTouched();
        control?.updateValueAndValidity({ emitEvent: false });
      });
    }
  }

  onAutoFillExpressTenant(index: number): void {
    const tenantControl = this.expressTenants.at(index) as FormGroup | undefined;
    if (!tenantControl) return;

    tenantControl.patchValue(this.autoFill.autoFillTenant(), { emitEvent: false });
    Object.keys(tenantControl.controls).forEach(key => {
      const control = tenantControl.get(key);
      control?.markAsDirty();
      control?.markAsTouched();
      control?.updateValueAndValidity({ emitEvent: false });
    });
  }

  onAutoFillExisting(): void {
    this.checkInDateBusinessError = '';
    this.retroactiveCheckInAcknowledged = false;
    this.showRetroactiveCheckInModal = false;
    const checkInData = this.autoFill.autoFillCheckIn(this.getCheckInOutstandingAmount());
    this.existingForm.patchValue(checkInData, { emitEvent: false });
    this.updateCheckInPaymentValidator();
    ['fechaHoraCheckInReal', 'montoPagadoEnCheckIn', 'comentariosCheckIn'].forEach(key => {
      const control = this.existingForm.get(key);
      control?.markAsDirty();
      control?.markAsTouched();
      control?.updateValueAndValidity({ emitEvent: false });
    });
  }

  onAutoFillExistingTenant(index: number): void {
    const tenantControl = this.existingTenants.at(index) as FormGroup | undefined;
    if (!tenantControl) return;

    tenantControl.patchValue(this.autoFill.autoFillTenant(), { emitEvent: false });
    Object.keys(tenantControl.controls).forEach(key => {
      const control = tenantControl.get(key);
      control?.markAsDirty();
      control?.markAsTouched();
      control?.updateValueAndValidity({ emitEvent: false });
    });
  }

  onAutoFillRetroactive(): void {
    const tenant = this.autoFill.autoFillTenant();
    this.retroactiveForm.patchValue({
      cantidadPersonas: 1,
      cantidadVehiculos: Math.floor(Math.random() * 2),
      comentariosCheckIn: ''
    });
    // Rellenar el primer tenant
    const tenants = this.retroactiveForm.get('tenants') as FormArray;
    if (tenants.at(0)) {
      const tenantControl = tenants.at(0) as FormGroup;
      tenantControl.patchValue(tenant, { emitEvent: false });
      // Marcar controles como dirty y touched, y re-evaluar validators (incluyendo async)
      Object.keys(tenantControl.controls).forEach(key => {
        const control = tenantControl.get(key);
        control?.markAsDirty();
        control?.markAsTouched();
        control?.updateValueAndValidity({ emitEvent: false });
      });
    }
  }

  onAutoFillCheckout(): void {
    const data = this.autoFill.autoFillCheckout();
    this.checkoutForm.patchValue(data);
  }

  private extractErrorMessage(err: any): string {
    // Intentar extraer el cuerpo del error de varias formas posibles
    let body = err.error;

    // Si err.error es un objeto Text (sin parsear), intentar parsearlo
    if (body && typeof body === 'object' && !body.validationErrors && !body.businessErrorDescription && !body.error && !body.message) {
      try {
        // A veces Angular no parsea el JSON automáticamente
        if (typeof body === 'string') {
          body = JSON.parse(body);
        }
      } catch (e) {
        // No es JSON, usar el texto como mensaje
        return String(body);
      }
    }

    // 1. validationErrors (Set<String> serializado como array)
    if (body?.validationErrors) {
      const errors = Array.isArray(body.validationErrors) ? body.validationErrors : [body.validationErrors];
      if (errors.length > 0) {
        return errors.join('. ');
      }
    }
    // 2. businessErrorDescription
    if (body?.businessErrorDescription) {
      return body.businessErrorDescription;
    }
    // 3. error
    if (body?.error) {
      return body.error;
    }
    // 4. message
    if (body?.message) {
      return body.message;
    }
    // 5. Fallback con status text
    if (err?.statusText) {
      return `Error ${err.status}: ${err.statusText}`;
    }
    return 'Error de servidor. Verificá los datos e intentá de nuevo.';
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '—';
    const date = new Date(dateStr);
    return date.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  formatCalendarDate(dateStr: string): string {
    if (!dateStr) return '—';
    const [year, month, day] = dateStr.slice(0, 10).split('-').map(Number);
    if (!year || !month || !day) return '—';
    return new Date(year, month - 1, day).toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  }

  formatScheduleConflictDateTime(date: string, time?: string | null): string {
    return `${this.formatCalendarDate(date)}${time ? ` ${time.slice(0, 5)}` : ' · horario pendiente'}`;
  }

  // ----------------------------------------------------------------------
  // Búsqueda de inquilino existente por DNI
  // ----------------------------------------------------------------------

  /**
   * Suscribe a valueChanges del campo DNI de un tenant específico.
   * Se llama UNA SOLA VEZ por tenant (en ngOnInit o al agregar un nuevo tenant).
   * Usa debounce para no hacer demasiadas consultas.
   */
  subscribeToDocumentSearch(formArray: FormArray, index: number): void {
    const tenantControl = formArray.at(index) as FormGroup;
    const docControl = tenantControl?.get('documentNumber');

    if (!docControl) return;

    docControl.valueChanges.pipe(
      debounceTime(400),
      distinctUntilChanged(),
      switchMap((docNumber: string) => {
        // Solo buscar si tiene al menos 6 caracteres (DNI mínimo)
        if (!docNumber || docNumber.length < 6) {
          delete this.foundTenants[index];
          this.searchingTenants[index] = false;
          return of(null);
        }
        this.searchingTenants[index] = true;
        return this.tenantService.searchTenantByDocumentNumber(docNumber).pipe(
          tap((tenant) => {
            this.foundTenants[index] = tenant;
            this.searchingTenants[index] = false;
          }),
          catchError((err) => {
            // Error: inquilino no encontrado (404) u otro error
            delete this.foundTenants[index];
            this.searchingTenants[index] = false;
            return of(null);
          })
        );
      })
    ).subscribe();
  }

  /**
   * Autocompleta los campos del formulario con los datos del inquilino encontrado.
   */
  fillTenantFromExisting(formArray: FormArray, index: number): void {
    const tenant = this.foundTenants[index];
    if (!tenant) return;

    const tenantControl = formArray.at(index) as FormGroup;
    tenantControl.patchValue({
      firstName: tenant.firstName,
      lastName: tenant.lastName,
      email: tenant.email || '',
      phoneNumber: tenant.phoneNumber || '',
      dateOfBirth: tenant.dateOfBirth || ''
    });

    // Limpiar el resultado después de autocompletar
    delete this.foundTenants[index];
  }

  /**
   * Verifica si los datos del formulario coinciden con el inquilino encontrado.
   * Devuelve true si hay discrepancias (posible suplantación de identidad).
   */
  hasDataMismatch(formArray: FormArray, index: number): boolean {
    const tenant = this.foundTenants[index];
    if (!tenant) return false;

    const tenantControl = formArray.at(index) as FormGroup;
    const formValue = tenantControl.value;

    // Si los campos están vacíos, no hay discrepancia
    if (!formValue.firstName && !formValue.lastName && !formValue.email) {
      return false;
    }

    // Verificar si los datos ingresados difieren de los datos del inquilino encontrado
    if (formValue.firstName && formValue.firstName.toLowerCase().trim() !== tenant.firstName.toLowerCase().trim()) {
      return true;
    }
    if (formValue.lastName && formValue.lastName.toLowerCase().trim() !== tenant.lastName.toLowerCase().trim()) {
      return true;
    }
    if (formValue.email && formValue.email.toLowerCase().trim() !== (tenant.email || '').toLowerCase().trim()) {
      return true;
    }
    return false;
  }

  /**
   * Desestima el inquilino encontrado y permite crear uno nuevo con el mismo DNI.
   */
  dismissFoundTenant(index: number): void {
    delete this.foundTenants[index];
  }

  /**
   * Devuelve la nota promedio formateada.
   */
  formatScore(score: number | null | undefined): string {
    if (score == null) return 'Sin clasificación';
    return `(${score.toFixed(1)}/5)`;
  }

  getDepartmentConditionIcon(condition: string | null | undefined): string {
    switch (condition) {
      case 'MINOR_DAMAGE': return 'icon-alert-triangle';
      case 'MAJOR_DAMAGE': return 'icon-x';
      case 'CLEANING_REQUIRED': return 'icon-broom';
      default: return 'icon-check';
    }
  }
}
