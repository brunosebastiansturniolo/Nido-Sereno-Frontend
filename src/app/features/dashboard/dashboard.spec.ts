import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ComplexService } from '../../services/complex.service';
import { DepartmentService } from '../../services/department.service';
import { ReservationService } from '../../services/reservation.service';
import { StayService } from '../../services/stay.service';
import { ComplexResponse } from '../../models/complex.models';
import { DepartmentResponse } from '../../models/department.models';
import { ReservationResponse } from '../../models/reservation.models';
import { StayResponse } from '../../models/stay.models';
import { DashboardComponent } from './dashboard';

describe('DashboardComponent department availability', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<DashboardComponent>>;
  let updateSystemDate: (date: Date) => void;

  beforeEach(async () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2025-01-10T12:00:00'));
    updateSystemDate = date => jasmine.clock().mockDate(date);
    const complex = { id: 1, nombre: 'El Mirador', ubicacion: 'Rosario' } as ComplexResponse;
    const departments = [
      { id: 1, nombre: 'D1', complexId: 1 } as DepartmentResponse,
      { id: 2, nombre: 'D2', complexId: 1 } as DepartmentResponse,
      { id: 3, nombre: 'D3', complexId: 1 } as DepartmentResponse,
      { id: 4, nombre: 'D4', complexId: 1 } as DepartmentResponse
    ];
    const reservations = [
      { departmentId: 1, estado: 'CONFIRMED', fechaCheckIn: '2025-01-08', fechaCheckOut: '2025-01-12' },
      { departmentId: 2, estado: 'PENDING', fechaCheckIn: '2025-01-15', fechaCheckOut: '2025-01-17' },
      { departmentId: 3, estado: 'CANCELLED', fechaCheckIn: '2025-01-15', fechaCheckOut: '2025-01-17' }
    ] as ReservationResponse[];
    const stays = [{
      id: 1,
      departmentId: 4,
      status: 'IN_PROGRESS',
      fechaHoraCheckInReal: '2025-01-09T15:00:00',
      fechaCheckOutPlaneada: '2025-01-13'
    }] as StayResponse[];

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        { provide: AuthService, useValue: { getUser: () => ({ fullName: 'Bruno' }) } },
        { provide: ComplexService, useValue: { getMyComplexs: () => of([complex]) } },
        { provide: DepartmentService, useValue: { getMyDepartments: () => of(departments) } },
        { provide: ReservationService, useValue: { getMyReservations: () => of(reservations) } },
        { provide: StayService, useValue: { getMyStays: () => of(stays) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    fixture.componentInstance.loading = false;
    fixture.detectChanges();
  });

  afterEach(() => jasmine.clock().uninstall());

  it('counts checked-in reservations as in progress on the dashboard', () => {
    const reservationService = TestBed.inject(ReservationService);
    spyOn(reservationService, 'getMyReservations').and.returnValue(of([
      { id: 5, estado: 'CHECKED_IN' } as ReservationResponse
    ]));

    fixture.componentInstance.loadDashboardData();
    fixture.componentInstance.loading = false;
    fixture.detectChanges();

    expect((fixture.componentInstance.reservationSummary as unknown as Record<string, number>)['inProgress']).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('En curso');
  });

  it('counts unattended reservations and scheduled stays as lost without blocking availability', () => {
    const reservationService = TestBed.inject(ReservationService);
    const stayService = TestBed.inject(StayService);
    spyOn(reservationService, 'getMyReservations').and.returnValue(of([{
      id: 20,
      departmentId: 1,
      estado: 'UNATTENDED',
      fechaCheckIn: '2025-01-08',
      fechaCheckOut: '2025-01-12'
    } as ReservationResponse]));
    spyOn(stayService, 'getMyStays').and.returnValue(of([{
      id: 21,
      departmentId: 1,
      status: 'UNATTENDED',
      fechaCheckInPlaneada: '2025-01-08',
      fechaCheckOutPlaneada: '2025-01-12'
    } as StayResponse]));

    fixture.componentInstance.loadDashboardData();
    fixture.componentInstance.loading = false;
    fixture.detectChanges();
    fixture.componentInstance.selectedComplexId = 1;
    fixture.detectChanges();

    expect((fixture.componentInstance.reservationSummary as unknown as Record<string, number>)['lost']).toBe(1);
    expect((fixture.componentInstance.staySummary as unknown as Record<string, number>)['lost']).toBe(1);
    expect(fixture.componentInstance.selectedComplexSummary?.departments.find(item => item.department.id === 1)?.status).toBe('FREE');
    expect(fixture.nativeElement.textContent).toContain('Perdidas');
  });

  it('opens the selected complex and shows occupied, upcoming, and indefinite availability', () => {
    const complexCard = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de El Mirador"]'
    ) as HTMLButtonElement | null;

    expect(complexCard).withContext('el resumen del complejo debe ser claramente clickeable').not.toBeNull();
    if (!complexCard) return;

    expect(complexCard.classList.contains('cursor-pointer')).toBeTrue();
    complexCard.click();
    fixture.detectChanges();

    const details = fixture.nativeElement.textContent as string;
    expect(details).toContain('D1');
    expect(details).toContain('Ocupado hasta');
    expect(details).toContain('12 de ene de 2025');
    expect(details).toContain('D2');
    expect(details).toContain('Libre hasta');
    expect(details).toContain('14 de ene de 2025');
    expect(details).toContain('15 de ene de 2025');
    expect(details).toContain('próxima reserva');
    expect(details).toContain('D3');
    expect(details).toContain('Libre indefinidamente');
    expect(details).toContain('D4');
    expect(details).toContain('13 de ene de 2025');

    updateSystemDate(new Date('2025-01-12T12:00:00'));
    fixture.componentInstance.loadDashboardData();
    fixture.componentInstance.loading = false;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('D1 Libre indefinidamente');

    updateSystemDate(new Date('2025-01-14T12:00:00'));
    fixture.componentInstance.loadDashboardData();
    fixture.componentInstance.loading = false;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('D4 Ocupado · salida sin fecha prevista');
  });

  it('shows the next reservation and expandable count for non-ready departments within four hours', () => {
    const component = fixture.componentInstance as unknown as {
      departments: DepartmentResponse[];
      reservations: ReservationResponse[];
      now: Date;
    };
    component.departments = [{
      id: 8,
      nombre: 'Cabaña norte',
      estadoOperativo: 'CLEANING_REQUIRED'
    } as DepartmentResponse];
    component.reservations = [
      {
        id: 1,
        departmentId: 8,
        firstName: 'Ana',
        lastName: 'Primera',
        fechaCheckIn: '2025-01-10',
        horaCheckInPlaneada: null,
        estado: 'CONFIRMED',
        checkInRealizado: false,
        enEstadia: false
      } as ReservationResponse,
      {
        id: 2,
        departmentId: 8,
        firstName: 'Luis',
        lastName: 'Segunda',
        fechaCheckIn: '2025-01-10',
        horaCheckInPlaneada: '12:30:00',
        estado: 'PENDING',
        checkInRealizado: false,
        enEstadia: false
      } as ReservationResponse
    ];
    component.now = new Date('2025-01-10T09:00:00');
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('[data-testid="dashboard-condition-alert"]') as HTMLElement;
    expect(alert.textContent).toContain('Cabaña norte');
    expect(alert.textContent).toContain('Luis Segunda');
    expect(alert.textContent).toContain('y 1 más');
    expect(alert.textContent).toContain('12:30');

    (alert.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(alert.textContent).toContain('Ana Primera');
  });

  it('gives complex summary cards a clearly visible hover treatment', () => {
    const complexCard = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de El Mirador"]'
    ) as HTMLButtonElement | null;

    expect(complexCard).not.toBeNull();
    if (!complexCard) return;

    expect(Array.from(complexCard.classList)).toEqual(jasmine.arrayContaining([
      'hover:border-emerald-700',
      'hover:bg-emerald-50',
      'hover:shadow-xl',
      'hover:-translate-y-1',
      'hover:scale-[1.01]',
      'hover:ring-2'
    ]));
  });

  it('keeps a visible action cue on complex cards for touch users', () => {
    const complexCard = fixture.nativeElement.querySelector(
      'button[aria-label="Ver detalle de El Mirador"]'
    ) as HTMLButtonElement | null;

    expect(complexCard).not.toBeNull();
    if (!complexCard) return;

    expect(complexCard.classList).toContain('complex-summary-card');
    const actionCue = complexCard.querySelector('.complex-card-action');
    expect(actionCue?.textContent).toContain('Ver disponibilidad de departamentos');
    expect(actionCue?.textContent).toContain('→');
  });
});