import { TestBed } from '@angular/core/testing';
import { FormBuilder, FormControl } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ComplexService } from '../../services/complex.service';
import { DepartmentService } from '../../services/department.service';
import { ReservationService } from '../../services/reservation.service';
import { StayService } from '../../services/stay.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { DepartmentResponse } from '../../models/department.models';
import { ReservationResponse } from '../../models/reservation.models';
import { DepartmentsComponent } from './departments';
import { addNightsToDate, getCurrentLocalDateString } from '../../shared/pricing.utils';

describe('DepartmentsComponent filters and pause confirmation', () => {
  let component: DepartmentsComponent;

  const department = (
    id: number,
    complexId: number,
    tieneCocina: boolean,
    pausado = false,
    estadoOperativo: DepartmentResponse['estadoOperativo'] = 'GOOD'
  ) => ({
    id,
    nombre: `Departamento ${id}`,
    complexId,
    tieneCocina,
    pausado,
    disponible: true,
    estadoOperativo
  } as DepartmentResponse);

  const reservation = (id: number, fechaCheckIn: string, estado = 'PENDING', enEstadia = false) => ({
    id,
    firstName: `Huésped ${id}`,
    lastName: 'Prueba',
    fechaCheckIn,
    departmentId: 1,
    estado,
    enEstadia
  } as ReservationResponse);

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DepartmentsComponent],
      providers: [
        provideRouter([]),
        FormBuilder,
        { provide: DepartmentService, useValue: {
          getMyDepartments: () => of([]),
          createDepartment: () => of({}),
          updateDepartment: () => of({}),
          deleteDepartment: () => of({}),
          pauseDepartment: (id: number) => of(department(id, 1, false, true)),
          resumeDepartment: (id: number) => of(department(id, 1, false, false)),
          markReady: (id: number) => of(department(id, 1, false, false, 'GOOD'))
        } },
        { provide: ComplexService, useValue: { getMyComplexs: () => of([]) } },
        { provide: ReservationService, useValue: { getMyReservations: () => of([]) } },
        { provide: StayService, useValue: { getMyStays: () => of([]) } },
        { provide: AutoFillService, useValue: {} }
      ]
    });
    component = TestBed.runInInjectionContext(() => new DepartmentsComponent());
    component.ngOnInit();
  });

  afterEach(() => component.ngOnDestroy());

  it('keeps the department form collapsed until requested', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('[data-testid="department-form-panel"]') as HTMLElement;
    const toggle = fixture.nativeElement.querySelector('[data-testid="toggle-department-form"]') as HTMLButtonElement;
    expect(panel.hidden).toBeTrue();
    expect(toggle.textContent).toContain('Crear departamento');

    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBeFalse();

    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBeTrue();
  });

  it('marks a department ready without removing its manual pause and reminds the owner', () => {
    const pausedDepartment = department(1, 1, false, true, 'CLEANING_REQUIRED');
    const readyDepartment = { ...pausedDepartment, estadoOperativo: 'GOOD' as const };
    component.departments = [pausedDepartment];
    const markReadySpy = spyOn(TestBed.inject(DepartmentService), 'markReady').and.returnValue(of(readyDepartment));

    component.markDepartmentReady(pausedDepartment);

    expect(markReadySpy).toHaveBeenCalledWith(1);
    expect(component.departments[0].estadoOperativo).toBe('GOOD');
    expect(component.departments[0].pausado).toBeTrue();
    expect(component.success).toContain('Sigue pausado');
  });

  it('shows active departments as occupied in red and free departments as available in green', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    fixture.componentInstance.departments = [department(1, 1, false), department(2, 1, false)];
    spyOn(TestBed.inject(StayService), 'getMyStays').and.returnValue(of([{
      departmentId: 1,
      fechaHoraCheckInReal: '2025-12-15T10:00:00',
      fechaHoraCheckOutReal: null
    } as any]));

    fixture.componentInstance.loadActiveStays();
    fixture.detectChanges();

    const occupiedStatuses = fixture.nativeElement.querySelectorAll('[data-testid="department-status-1"]') as NodeListOf<HTMLElement>;
    const availableStatuses = fixture.nativeElement.querySelectorAll('[data-testid="department-status-2"]') as NodeListOf<HTMLElement>;
    expect(occupiedStatuses.length).toBe(2);
    expect(Array.from(occupiedStatuses).every(status => status.textContent?.includes('Ocupado'))).toBeTrue();
    expect(Array.from(occupiedStatuses).every(status => status.classList.contains('bg-red-50') && status.classList.contains('text-red-700'))).toBeTrue();
    expect(availableStatuses.length).toBe(2);
    expect(Array.from(availableStatuses).every(status => status.textContent?.includes('Disponible'))).toBeTrue();
    expect(Array.from(availableStatuses).every(status => status.classList.contains('bg-green-50') && status.classList.contains('text-green-700'))).toBeTrue();

    fixture.componentInstance.selectDepartmentFilter('AVAILABLE');
    expect(fixture.componentInstance.filteredDepartments.map(item => item.id)).toEqual([2]);
  });

  it('shows a department alert within four hours and hides it after marking the department ready', () => {
    const checkInDate = getCurrentLocalDateString();
    const [year, month, day] = checkInDate.split('-').map(Number);
    const needsAttention = department(1, 1, false, false, 'MAJOR_DAMAGE');
    component.departments = [needsAttention];
    component.reservations = [reservation(1, checkInDate, 'CONFIRMED')];
    component.now = new Date(year, month - 1, day, 9, 0);

    expect(component.getDepartmentConditionAlert(needsAttention)?.reservations[0].id).toBe(1);

    component.departments = [department(1, 1, false, false, 'GOOD')];

    expect(component.getDepartmentConditionAlert(component.departments[0])).toBeNull();
  });

  it('unites selected complexes while intersecting them with the active department filter', () => {
    component.departments = [
      department(1, 1, true),
      department(2, 1, false),
      department(3, 2, true),
      department(4, 1, true, true)
    ];
    component.selectDepartmentFilter('KITCHEN');
    component.toggleComplexFilter(1);
    component.toggleComplexFilter(2);

    expect(component.filteredDepartments.map(item => item.id)).toEqual([1, 3, 4]);

    component.selectDepartmentFilter('PAUSED');

    expect(component.selectedDepartmentFilter).toBe('PAUSED');
    expect(component.filteredDepartments.map(item => item.id)).toEqual([4]);
  });

  it('makes Todos exclusive and clears complex and status selections', () => {
    component.departments = [department(1, 1, true), department(2, 2, false)];
    component.selectDepartmentFilter('KITCHEN');
    component.toggleComplexFilter(1);

    component.selectDepartmentFilter('ALL');

    expect(component.isAllDepartmentsSelected).toBeTrue();
    expect(component.selectedComplexIds.size).toBe(0);
    expect(component.filteredDepartments.map(item => item.id)).toEqual([1, 2]);
  });

  it('deselects department status, complex, and Todos tags when clicked again', () => {
    component.departments = [department(1, 1, true), department(2, 2, false)];

    component.selectDepartmentFilter('AVAILABLE');
    component.selectDepartmentFilter('AVAILABLE');
    expect(component.selectedDepartmentFilter).toBeNull();

    component.selectDepartmentFilter('KITCHEN');
    component.selectDepartmentFilter('KITCHEN');
    expect(component.selectedDepartmentFilter).toBeNull();

    component.selectDepartmentFilter('PAUSED');
    component.selectDepartmentFilter('PAUSED');
    expect(component.selectedDepartmentFilter).toBeNull();

    expect(component.isAllDepartmentsSelected).toBeFalse();

    component.toggleComplexFilter(1);
    component.toggleComplexFilter(1);
    expect(component.selectedComplexIds.size).toBe(0);

    component.selectDepartmentFilter('ALL');
    expect(component.isAllDepartmentsSelected).toBeTrue();
    component.selectDepartmentFilter('ALL');
    expect(component.isAllDepartmentsSelected).toBeFalse();
    expect(component.filteredDepartments.map(item => item.id)).toEqual([1, 2]);
  });

  it('allows a department name that differs only by letter case', () => {
    component.departments = [{ ...department(1, 1, false), nombre: 'B1' }];
    component.createForm.patchValue({ nombre: 'b1', complexId: 1 } as any);

    expect(component.createForm.errors?.['duplicateDepartmentName']).toBeUndefined();
  });

  it('trims outer spaces when detecting an exact department-name duplicate', () => {
    component.departments = [{ ...department(1, 1, false), nombre: 'B1' }];
    component.createForm.patchValue({ nombre: ' B1 ', complexId: 1 } as any);

    expect(component.createForm.errors?.['duplicateDepartmentName']).toBeTrue();
  });

  it('defaults the room count to one', () => {
    const rooms = component.createForm.get('numeroHabitaciones') as FormControl<number | null>;
    expect(rooms.value).toBe(1);
  });

  it('enforces room, nightly-price, and surface ranges and decimal precision', () => {
    const rooms = component.createForm.get('numeroHabitaciones') as FormControl<number | null>;
    const price = component.createForm.get('precioPorNoche') as FormControl<number | null>;
    const area = component.createForm.get('tamañoM2') as FormControl<number | null>;

    rooms.setValue(0);
    expect(rooms.invalid).toBeTrue();
    rooms.setValue(1.5);
    expect(rooms.invalid).toBeTrue();
    rooms.setValue(1);
    expect(rooms.valid).toBeTrue();

    price.setValue(0);
    expect(price.invalid).toBeTrue();
    price.setValue(80_000.001);
    expect(price.invalid).toBeTrue();
    price.setValue(80_000.01);
    expect(price.valid).toBeTrue();

    area.setValue(0);
    expect(area.invalid).toBeTrue();
    area.setValue(42.5);
    expect(area.valid).toBeTrue();
  });

  it('marks invalid numeric fields red and explains the correction', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    const form = fixture.componentInstance.createForm;
    form.patchValue({ numeroHabitaciones: 0, precioPorNoche: 0, tamañoM2: 0 } as any);
    form.get('numeroHabitaciones')?.markAsTouched();
    form.get('precioPorNoche')?.markAsTouched();
    form.get('tamañoM2')?.markAsTouched();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[formcontrolname="numeroHabitaciones"]').className).toMatch(/border-red-/);
    expect(fixture.nativeElement.querySelector('[formcontrolname="precioPorNoche"]').className).toMatch(/border-red-/);
    expect(fixture.nativeElement.querySelector('[formcontrolname="tamañoM2"]').className).toMatch(/border-red-/);
    expect(fixture.nativeElement.textContent).toContain('Al menos una habitación');
    expect(fixture.nativeElement.textContent).toContain('mayor que cero');
    expect(fixture.nativeElement.textContent).toContain('superficie debe ser mayor que cero');
  });

  it('allows the same name in another complex and when editing the matching department', () => {
    component.departments = [{ ...department(1, 1, false), nombre: 'B1' }];

    component.createForm.patchValue({ nombre: 'B1', complexId: 2 } as any);
    expect(component.createForm.errors?.['duplicateDepartmentName']).toBeUndefined();

    component.editingDepartmentId = 1;
    component.createForm.patchValue({ complexId: 1 } as any);
    expect(component.createForm.errors?.['duplicateDepartmentName']).toBeUndefined();
  });

  it('shows an inline duplicate-name message on the department form', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    fixture.componentInstance.departments = [{ ...department(1, 1, false), nombre: 'B1' }];
    fixture.componentInstance.createForm.patchValue({ nombre: 'B1', complexId: 1 } as any);
    fixture.componentInstance.createForm.get('nombre')?.markAsTouched();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="duplicate-department-name"]')?.textContent)
      .toContain('Ya existe un departamento con ese nombre en este complejo.');
  });

  it('confirms a department update with an accessible success dialog', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    const departmentService = TestBed.inject(DepartmentService);
    const updateDepartment = spyOn(departmentService, 'updateDepartment').and.returnValue(of({} as DepartmentResponse));
    fixture.detectChanges();
    fixture.componentInstance.editingDepartmentId = 1;
    fixture.componentInstance.createForm.patchValue({
      nombre: 'Departamento actualizado',
      numeroHabitaciones: 2,
      precioPorNoche: 100,
      porcentajeSeniaRequerida: 0,
      montoSeniaRequerida: 0,
      tamañoM2: 50,
      complexId: 1
    } as any);

    fixture.componentInstance.onSubmit();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"][aria-labelledby="department-success-title"]');
    expect(updateDepartment).toHaveBeenCalledWith(1, jasmine.any(Object));
    expect(dialog?.textContent).toContain('Departamento actualizado con éxito');
    expect(fixture.nativeElement.textContent).not.toContain('Departamento actualizado exitosamente.');

    (dialog.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-labelledby="department-success-title"]')).toBeNull();
  });

  it('confirms a department creation with an accessible success dialog', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    const departmentService = TestBed.inject(DepartmentService);
    const createDepartment = spyOn(departmentService, 'createDepartment').and.returnValue(of({} as DepartmentResponse));
    fixture.detectChanges();
    fixture.componentInstance.createForm.patchValue({
      nombre: 'Departamento nuevo',
      numeroHabitaciones: 2,
      precioPorNoche: 100,
      porcentajeSeniaRequerida: 0,
      montoSeniaRequerida: 0,
      tamañoM2: 50,
      complexId: 1
    } as any);

    fixture.componentInstance.onSubmit();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"][aria-labelledby="department-success-title"]');
    expect(createDepartment).toHaveBeenCalledWith(jasmine.any(Object));
    expect(dialog?.textContent).toContain('Departamento creado con éxito');
    expect(fixture.nativeElement.textContent).not.toContain('Departamento creado exitosamente.');
  });

  it('keeps percentage and fixed deposit configuration separate and reports the fixed amount as a night-price percentage', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    fixture.componentInstance.createForm.patchValue({
      precioPorNoche: 80_000,
      porcentajeSeniaRequerida: 20,
      montoSeniaRequerida: 40_000
    } as any);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('input[formcontrolname="porcentajeSeniaRequerida"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('input[formcontrolname="montoSeniaRequerida"]')).not.toBeNull();
    expect(fixture.componentInstance.getFixedDepositPercentage()).toBe(50);
    expect(fixture.nativeElement.textContent).toContain('Equivale al 50% del precio de una noche.');

    fixture.componentInstance.createForm.get('montoSeniaRequerida')?.setValue(80_000);
    expect(fixture.componentInstance.createForm.errors?.['fixedDepositExceedsPrice']).toBeUndefined();
    fixture.componentInstance.createForm.get('montoSeniaRequerida')?.setValue(80_001);
    expect(fixture.componentInstance.createForm.errors?.['fixedDepositExceedsPrice']).toBeTrue();
  });

  it('starts both deposit settings empty and requires at least one configured mode', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    const form = fixture.componentInstance.createForm;
    const percentage = form.get('porcentajeSeniaRequerida')!;
    const fixedAmount = form.get('montoSeniaRequerida')!;

    expect(percentage.value).toBeNull();
    expect(fixedAmount.value).toBeNull();
    percentage.markAsTouched();
    fixedAmount.markAsTouched();
    fixture.detectChanges();
    expect(form.errors?.['atLeastOneDepositType']).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Configurá al menos una modalidad de seña;');

    percentage.setValue(0);
    expect(form.errors?.['atLeastOneDepositType']).toBeUndefined();
    expect(fixedAmount.value).toBeNull();
  });

  it('marks a deposit percentage with more than two decimals invalid', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    const percentage = fixture.componentInstance.createForm.get('porcentajeSeniaRequerida')!;
    percentage.setValue(12.345);
    percentage.markAsTouched();
    fixture.detectChanges();

    expect(percentage.hasError('maxTwoDecimals')).toBeTrue();
    expect((fixture.nativeElement.querySelector('input[formcontrolname="porcentajeSeniaRequerida"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('El porcentaje solo admite hasta dos decimales.');

    percentage.setValue(100);
    fixture.detectChanges();
    expect(percentage.valid).toBeTrue();
  });

  it('allows exactly one hundred percent and explains a higher deposit percentage', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    const percentage = fixture.componentInstance.createForm.get('porcentajeSeniaRequerida')!;
    percentage.setValue(100);
    expect(percentage.valid).toBeTrue();

    percentage.setValue(100.01);
    percentage.markAsTouched();
    fixture.detectChanges();

    expect(percentage.hasError('max')).toBeTrue();
    expect((fixture.nativeElement.querySelector('input[formcontrolname="porcentajeSeniaRequerida"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Ingresá un porcentaje entre 0 y 100.');
  });

  it('marks and explains a fixed deposit amount above the nightly price', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    fixture.componentInstance.createForm.patchValue({
      precioPorNoche: 80_000,
      montoSeniaRequerida: 80_001
    } as any);
    const amount = fixture.componentInstance.createForm.get('montoSeniaRequerida')!;
    amount.markAsTouched();
    fixture.detectChanges();

    expect(fixture.componentInstance.createForm.errors?.['fixedDepositExceedsPrice']).toBeTrue();
    expect((fixture.nativeElement.querySelector('input[formcontrolname="montoSeniaRequerida"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Ingresá un importe igual o menor al precio de una noche.');
  });

  it('marks a fixed deposit amount with more than two decimals invalid', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    fixture.componentInstance.createForm.patchValue({ precioPorNoche: 80_000 } as any);
    const fixedAmount = fixture.componentInstance.createForm.get('montoSeniaRequerida')!;
    fixedAmount.setValue(12_345.678);
    fixedAmount.markAsTouched();
    fixture.detectChanges();

    expect(fixedAmount.hasError('maxTwoDecimals')).toBeTrue();
    expect((fixture.nativeElement.querySelector('input[formcontrolname="montoSeniaRequerida"]') as HTMLInputElement)
      .classList.contains('border-red-500')).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('El monto fijo solo admite hasta dos decimales.');
  });

  it('renders a strong visible style for the active department filter tag', () => {
    const fixture = TestBed.createComponent(DepartmentsComponent);
    fixture.detectChanges();
    const activeTag = fixture.nativeElement.querySelector(
      '[aria-label="Filtrar departamentos"] button[aria-pressed="true"]'
    ) as HTMLButtonElement;

    expect(activeTag.classList).toContain('filter-tag');
    expect(getComputedStyle(activeTag).borderTopWidth).toBe('2px');
    expect(getComputedStyle(activeTag).fontWeight).toBe('700');
    expect(getComputedStyle(activeTag).boxShadow).not.toBe('none');
  });

  it('warns about the nearest future booking and excludes cancelled or ongoing stays', () => {
    const today = getCurrentLocalDateString();
    const target = department(1, 1, false);
    component.reservations = [
      reservation(1, addNightsToDate(today, 5)),
      reservation(2, addNightsToDate(today, 1), 'CANCELED'),
      reservation(3, addNightsToDate(today, 2), 'PENDING', true),
      reservation(4, addNightsToDate(today, 3), 'COMPLETED')
    ];

    component.openPauseConfirmation(target);

    expect(component.showPauseConfirmation).toBeTrue();
    expect(component.upcomingReservations.map(item => item.id)).toEqual([4, 1]);
  });

  it('does not open pause confirmation while an occupant is staying', () => {
    component.activeDepartmentIds = new Set([1]);

    component.openPauseConfirmation(department(1, 1, false));

    expect(component.showPauseConfirmation).toBeFalse();
  });
});