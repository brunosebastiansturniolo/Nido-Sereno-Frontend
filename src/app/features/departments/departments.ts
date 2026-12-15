import { Component, ElementRef, inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DepartmentService } from '../../services/department.service';
import { ComplexService } from '../../services/complex.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { DepartmentCondition, DepartmentRequest, DepartmentResponse, DepositCalculationBase } from '../../models/department.models';
import { ComplexResponse } from '../../models/complex.models';
import { ReservationResponse } from '../../models/reservation.models';
import { ErrorModalComponent } from '../../shared/error-modal/error-modal';
import { ReservationService } from '../../services/reservation.service';
import { StayService } from '../../services/stay.service';
import { getCurrentLocalDateString } from '../../shared/pricing.utils';
import { DepartmentConditionAlert, getDepartmentConditionAlerts } from '../../shared/department-condition.utils';

type DepartmentFilter = 'AVAILABLE' | 'KITCHEN' | 'PAUSED';
type DepartmentStatus = 'AVAILABLE' | 'OCCUPIED' | 'PAUSED';

@Component({
  selector: 'app-departments',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ErrorModalComponent, RouterLink],
  templateUrl: './departments.html',
  styleUrl: './departments.css'
})
export class DepartmentsComponent implements OnInit, OnDestroy {
  @ViewChild('departmentForm') private departmentFormElement?: ElementRef<HTMLElement>;

  private fb = inject(FormBuilder);
  private deptService = inject(DepartmentService);
  private complexService = inject(ComplexService);
  private autoFill = inject(AutoFillService);
  private reservationService = inject(ReservationService);
  private stayService = inject(StayService);

  departments: DepartmentResponse[] = [];
  complexes: ComplexResponse[] = [];
  reservations: ReservationResponse[] = [];
  activeDepartmentIds = new Set<number>();
  selectedDepartmentFilter: DepartmentFilter | null = null;
  selectedComplexIds = new Set<number>();
  allDepartmentsSelected = true;
  loading = false;
  error = '';
  success = '';
  showDepartmentForm = false;
  showErrorModal = false;
  showDepartmentSuccessModal = false;
  departmentSuccessAction: 'created' | 'updated' = 'created';
  savingDepartment = false;
  errorMessage = '';
  editingDepartmentId: number | null = null;
  showPauseConfirmation = false;
  pauseTarget: DepartmentResponse | null = null;
  upcomingReservations: ReservationResponse[] = [];
  departmentActionInProgressId: number | null = null;
  now = new Date();
  expandedConditionAlerts = new Set<number>();
  private alertClock: ReturnType<typeof setInterval> | null = null;

  get noComplexes(): boolean {
    return this.complexes.length === 0;
  }

  toggleDepartmentForm(): void {
    if (this.editingDepartmentId !== null || this.savingDepartment) return;
    this.showDepartmentForm = !this.showDepartmentForm;
  }

  get filteredDepartments(): DepartmentResponse[] {
    return this.departments.filter(department => {
      const matchesComplex = this.selectedComplexIds.size === 0 || this.selectedComplexIds.has(department.complexId);
      const matchesFilter = this.selectedDepartmentFilter === 'AVAILABLE'
        ? this.getDepartmentStatus(department) === 'AVAILABLE' && department.estadoOperativo !== 'MAJOR_DAMAGE'
        : this.selectedDepartmentFilter === 'KITCHEN'
          ? department.tieneCocina
          : this.selectedDepartmentFilter === 'PAUSED'
            ? department.pausado
            : true;
      return matchesComplex && matchesFilter;
    });
  }

  get isAllDepartmentsSelected(): boolean {
    return this.allDepartmentsSelected;
  }

  private validateTwoDecimalPlaces = (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') return null;
    const value = Number(control.value);
    if (!Number.isFinite(value)) return null;
    const scaledValue = value * 100;
    const tolerance = Number.EPSILON * Math.max(1, Math.abs(scaledValue));
    return Math.abs(scaledValue - Math.round(scaledValue)) > tolerance ? { maxTwoDecimals: true } : null;
  };

  private validateWholeNumber = (control: AbstractControl): ValidationErrors | null => {
    if (control.value === null || control.value === undefined || control.value === '') return null;
    return Number.isInteger(Number(control.value)) ? null : { wholeNumber: true };
  };

  private validateAtLeastOneDepositType = (group: AbstractControl): ValidationErrors | null => {
    const percentage = group.get('porcentajeSeniaRequerida')?.value;
    const fixedAmount = group.get('montoSeniaRequerida')?.value;
    const hasPercentage = percentage !== null && percentage !== undefined && percentage !== '';
    const hasFixedAmount = fixedAmount !== null && fixedAmount !== undefined && fixedAmount !== '';
    return hasPercentage || hasFixedAmount ? null : { atLeastOneDepositType: true };
  };

  createForm = this.fb.group({
    nombre: ['', Validators.required],
    numeroHabitaciones: [1, [Validators.required, Validators.min(1), this.validateWholeNumber]],
    precioPorNoche: [null, [Validators.required, Validators.min(0.01), this.validateTwoDecimalPlaces]],
    porcentajeSeniaRequerida: [null as number | null, [Validators.min(0), Validators.max(100), this.validateTwoDecimalPlaces]],
    montoSeniaRequerida: [null as number | null, [Validators.min(0), this.validateTwoDecimalPlaces]],
    baseCalculoSenia: ['RESERVATION_TOTAL', Validators.required],
    tamañoM2: [null, [Validators.required, Validators.min(0.01)]],
    incluyeCochera: [false],
    incluyeDesayuno: [false],
    tieneCocina: [false],
    tieneWifi: [false],
    tienePileta: [false],
    complexId: [null, Validators.required]
  }, { validators: [
    this.validateAtLeastOneDepositType,
    this.validateNightDepositAmount,
    (group: AbstractControl) => this.validateUniqueDepartmentName(group)
  ] });

  ngOnInit(): void {
    this.loadDepartments();
    this.loadComplexes();
    this.loadReservations();
    this.loadActiveStays();
    this.alertClock = setInterval(() => {
      this.now = new Date();
      this.loadActiveStays();
    }, 60_000);
    this.createForm.get('montoSeniaRequerida')?.valueChanges.subscribe(() => {
      this.createForm.updateValueAndValidity({ emitEvent: false });
    });
    this.createForm.get('porcentajeSeniaRequerida')?.valueChanges.subscribe(() => {
      this.createForm.updateValueAndValidity({ emitEvent: false });
    });
    this.createForm.get('precioPorNoche')?.valueChanges.subscribe(() => {
      this.createForm.updateValueAndValidity({ emitEvent: false });
    });
  }

  ngOnDestroy(): void {
    if (this.alertClock !== null) clearInterval(this.alertClock);
  }

  get conditionAttentionAlerts(): DepartmentConditionAlert[] {
    return getDepartmentConditionAlerts(this.departments, this.reservations, this.now);
  }

  getDepartmentConditionAlert(department: DepartmentResponse): DepartmentConditionAlert | null {
    return this.conditionAttentionAlerts.find(alert => alert.department.id === department.id) ?? null;
  }

  isConditionAlertExpanded(departmentId: number): boolean {
    return this.expandedConditionAlerts.has(departmentId);
  }

  toggleConditionAlert(departmentId: number): void {
    const expanded = new Set(this.expandedConditionAlerts);
    if (expanded.has(departmentId)) expanded.delete(departmentId);
    else expanded.add(departmentId);
    this.expandedConditionAlerts = expanded;
  }

  getConditionLabel(condition: DepartmentCondition): string {
    const labels: Record<DepartmentCondition, string> = {
      GOOD: 'Listo',
      MINOR_DAMAGE: 'Daños menores',
      MAJOR_DAMAGE: 'Daños mayores',
      CLEANING_REQUIRED: 'Requiere limpieza'
    };
    return labels[condition] || condition;
  }

  getReservationArrivalTime(reservation: ReservationResponse): string {
    return reservation.horaCheckInPlaneada?.slice(0, 5) || '13:00';
  }

  loadDepartments(): void {
    this.loading = true;
    this.deptService.getMyDepartments().subscribe({
      next: (data) => {
        this.departments = data;
        this.createForm.updateValueAndValidity({ emitEvent: false });
        this.loading = false;
      },
      error: (err) => { console.error(err); this.loading = false; }
    });
  }

  loadComplexes(): void {
    this.complexService.getMyComplexs().subscribe({
      next: (data) => { this.complexes = data; },
      error: (err) => console.error(err)
    });
  }

  loadReservations(): void {
    this.reservationService.getMyReservations().subscribe({
      next: reservations => { this.reservations = reservations; },
      error: err => console.error(err)
    });
  }

  loadActiveStays(): void {
    this.stayService.getMyStays(undefined, undefined, true).subscribe({
      next: stays => {
        this.activeDepartmentIds = new Set(stays
          .filter(stay => stay.fechaHoraCheckInReal && !stay.fechaHoraCheckOutReal)
          .map(stay => stay.departmentId));
      },
      error: err => console.error(err)
    });
  }

  selectDepartmentFilter(filter: DepartmentFilter | 'ALL'): void {
    if (filter === 'ALL') {
      if (this.allDepartmentsSelected) {
        this.allDepartmentsSelected = false;
        return;
      }
      this.selectedDepartmentFilter = null;
      this.selectedComplexIds = new Set<number>();
      this.allDepartmentsSelected = true;
      return;
    }
    this.selectedDepartmentFilter = this.selectedDepartmentFilter === filter ? null : filter;
    this.allDepartmentsSelected = false;
  }

  toggleComplexFilter(complexId: number): void {
    const selected = new Set(this.selectedComplexIds);
    if (selected.has(complexId)) selected.delete(complexId);
    else selected.add(complexId);
    this.selectedComplexIds = selected;
    this.allDepartmentsSelected = false;
  }

  isDepartmentOccupied(department: DepartmentResponse): boolean {
    return this.activeDepartmentIds.has(department.id);
  }

  getDepartmentStatus(department: DepartmentResponse): DepartmentStatus {
    if (this.isDepartmentOccupied(department)) return 'OCCUPIED';
    if (department.pausado) return 'PAUSED';
    if (!department.disponible) return 'OCCUPIED';
    return 'AVAILABLE';
  }

  openPauseConfirmation(department: DepartmentResponse): void {
    if (this.isDepartmentOccupied(department) || department.pausado) return;
    this.pauseTarget = department;
    this.upcomingReservations = this.reservations
      .filter(reservation => reservation.departmentId === department.id
        && reservation.fechaCheckIn >= getCurrentLocalDateString()
        && !this.isCancelled(reservation)
        && !reservation.enEstadia)
      .sort((first, second) => first.fechaCheckIn.localeCompare(second.fechaCheckIn));
    this.showPauseConfirmation = true;
  }

  closePauseConfirmation(): void {
    if (this.departmentActionInProgressId !== null) return;
    this.showPauseConfirmation = false;
    this.pauseTarget = null;
    this.upcomingReservations = [];
  }

  confirmPause(): void {
    if (!this.pauseTarget || this.departmentActionInProgressId !== null || this.savingDepartment) return;
    const department = this.pauseTarget;
    this.departmentActionInProgressId = department.id;
    this.deptService.pauseDepartment(department.id).subscribe({
      next: updatedDepartment => {
        this.departments = this.departments.map(item => item.id === updatedDepartment.id ? updatedDepartment : item);
        this.success = `Departamento "${department.nombre}" pausado.`;
        this.departmentActionInProgressId = null;
        this.closePauseConfirmation();
      },
      error: err => {
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        this.departmentActionInProgressId = null;
        this.closePauseConfirmation();
      }
    });
  }

  resumeDepartment(department: DepartmentResponse): void {
    if (this.departmentActionInProgressId !== null || this.savingDepartment) return;
    this.departmentActionInProgressId = department.id;
    this.deptService.resumeDepartment(department.id).subscribe({
      next: updatedDepartment => {
        this.departments = this.departments.map(item => item.id === updatedDepartment.id ? updatedDepartment : item);
        this.success = `Departamento "${department.nombre}" reactivado.`;
        this.departmentActionInProgressId = null;
      },
      error: err => {
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        this.departmentActionInProgressId = null;
      }
    });
  }

  markDepartmentReady(department: DepartmentResponse): void {
    if (department.estadoOperativo === 'GOOD' || this.departmentActionInProgressId !== null || this.savingDepartment) return;
    this.departmentActionInProgressId = department.id;
    this.deptService.markReady(department.id).subscribe({
      next: updatedDepartment => {
        this.departments = this.departments.map(item => item.id === updatedDepartment.id ? updatedDepartment : item);
        this.success = updatedDepartment.pausado
          ? `Departamento "${department.nombre}" marcado como listo. Sigue pausado; reactivá la unidad si querés aceptar nuevas reservas.`
          : `Departamento "${department.nombre}" marcado como listo y disponible para nuevas reservas.`;
        this.departmentActionInProgressId = null;
      },
      error: err => {
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        this.departmentActionInProgressId = null;
      }
    });
  }

  private isCancelled(reservation: ReservationResponse): boolean {
    return reservation.estado === 'CANCELED' || reservation.estado === 'CANCELLED';
  }

  onSubmit(): void {
    if (this.savingDepartment || this.departmentActionInProgressId !== null) return;
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    const formVal = this.createForm.value;
    const request: DepartmentRequest = {
      nombre: formVal.nombre || '',
      numeroHabitaciones: formVal.numeroHabitaciones || 0,
      precioPorNoche: formVal.precioPorNoche || 0,
      porcentajeSeniaRequerida: formVal.porcentajeSeniaRequerida ?? null,
      montoSeniaRequerida: formVal.montoSeniaRequerida ?? null,
      baseCalculoSenia: (formVal.baseCalculoSenia || 'RESERVATION_TOTAL') as DepositCalculationBase,
      tamañoM2: formVal.tamañoM2 || 0,
      incluyeCochera: formVal.incluyeCochera || false,
      incluyeDesayuno: formVal.incluyeDesayuno || false,
      tieneCocina: formVal.tieneCocina || false,
      tieneWifi: formVal.tieneWifi || false,
      tienePileta: formVal.tienePileta || false,
      complexId: formVal.complexId || 0
    };
    this.error = '';
    this.success = '';
    this.savingDepartment = true;
    const saveRequest = this.editingDepartmentId === null
      ? this.deptService.createDepartment(request)
      : this.deptService.updateDepartment(this.editingDepartmentId, request);

    saveRequest.subscribe({
      next: () => {
        this.savingDepartment = false;
        const wasEditing = this.editingDepartmentId !== null;
        this.success = '';
        this.departmentSuccessAction = wasEditing ? 'updated' : 'created';
        this.showDepartmentSuccessModal = true;
        this.loadDepartments();
        this.cancelEdit();
      },
      error: (err) => {
        this.savingDepartment = false;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  closeDepartmentSuccessModal(): void {
    this.showDepartmentSuccessModal = false;
  }

  onEdit(department: DepartmentResponse): void {
    this.editingDepartmentId = department.id;
    this.showDepartmentForm = true;
    this.success = '';
    this.errorMessage = '';
    this.createForm.patchValue({
      nombre: department.nombre,
      numeroHabitaciones: department.numeroHabitaciones,
      precioPorNoche: department.precioPorNoche,
      porcentajeSeniaRequerida: department.porcentajeSeniaRequerida,
      baseCalculoSenia: department.baseCalculoSenia,
      montoSeniaRequerida: department.montoSeniaRequerida,
      tamañoM2: department.tamañoM2,
      incluyeCochera: department.incluyeCochera,
      incluyeDesayuno: department.incluyeDesayuno,
      tieneCocina: department.tieneCocina,
      tieneWifi: department.tieneWifi,
      tienePileta: department.tienePileta,
      complexId: department.complexId
    } as any);
    this.departmentFormElement?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.departmentFormElement?.nativeElement
      .querySelector<HTMLInputElement>('#department-name')?.focus({ preventScroll: true });
  }

  cancelEdit(): void {
    if (this.savingDepartment) return;
    this.editingDepartmentId = null;
    this.showDepartmentForm = false;
    this.createForm.reset({
      nombre: '',
      numeroHabitaciones: null,
      precioPorNoche: null,
      porcentajeSeniaRequerida: null,
      montoSeniaRequerida: null,
      baseCalculoSenia: 'RESERVATION_TOTAL',
      tamañoM2: null,
      incluyeCochera: false,
      incluyeDesayuno: false,
      tieneCocina: false,
      tieneWifi: false,
      tienePileta: false,
      complexId: null
    });
  }

  onDelete(department: DepartmentResponse): void {
    if (this.departmentActionInProgressId !== null || this.savingDepartment) return;
    const confirmed = window.confirm(
      `¿Querés quitar el departamento "${department.nombre}" de las listas? Se conservará su historial de reservas y estadías. Solo se puede si no tiene reservas ni estadías activas.`
    );
    if (!confirmed) return;

    this.errorMessage = '';
    this.success = '';
    this.departmentActionInProgressId = department.id;
    this.deptService.deleteDepartment(department.id).subscribe({
      next: () => {
        this.departmentActionInProgressId = null;
        this.success = 'Departamento archivado. Ya no estará disponible en las listas y se conservará su historial.';
        if (this.editingDepartmentId === department.id) this.cancelEdit();
        this.loadDepartments();
      },
      error: (err) => {
        this.departmentActionInProgressId = null;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
      }
    });
  }

  closeErrorModal(): void {
    this.showErrorModal = false;
    this.errorMessage = '';
  }

  onAutoFill(): void {
    const data = this.autoFill.autoFillDepartment();
    this.createForm.patchValue({
      nombre: data.nombre,
      numeroHabitaciones: data.numeroHabitaciones,
      precioPorNoche: data.precioPorNoche,
      tamañoM2: data.tamañoM2,
      incluyeCochera: data.incluyeCochera,
      incluyeDesayuno: data.incluyeDesayuno,
      tieneCocina: data.tieneCocina,
      tieneWifi: data.tieneWifi,
      tienePileta: data.tienePileta
    } as any);
  }

  getFixedDepositPercentage(): number | null {
    const rawAmount = this.createForm.get('montoSeniaRequerida')?.value;
    if (rawAmount === null || rawAmount === undefined) return null;
    const amount = Number(rawAmount);
    const nightlyPrice = Number(this.createForm.get('precioPorNoche')?.value);
    if (!Number.isFinite(amount) || !Number.isFinite(nightlyPrice) || nightlyPrice <= 0) return null;
    return amount / nightlyPrice * 100;
  }

  private validateNightDepositAmount(group: AbstractControl): ValidationErrors | null {

    const amountValue = group.get('montoSeniaRequerida')?.value;
    const nightPriceValue = group.get('precioPorNoche')?.value;
    if (amountValue === null || nightPriceValue === null) return null;

    const amount = Number(amountValue);
    const nightPrice = Number(nightPriceValue);
    if (!Number.isFinite(amount) || !Number.isFinite(nightPrice)) return null;

    return amount > nightPrice ? { fixedDepositExceedsPrice: true } : null;
  }

  private validateUniqueDepartmentName(group: AbstractControl): ValidationErrors | null {
    const nombre = String(group.get('nombre')?.value ?? '').trim();
    const complexId = Number(group.get('complexId')?.value);
    if (!nombre || !complexId) return null;

    const duplicate = this.departments.some(department => department.id !== this.editingDepartmentId
      && department.complexId === complexId
      && department.nombre.trim() === nombre);

    return duplicate ? { duplicateDepartmentName: true } : null;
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
}
