import { DepartmentResponse } from '../models/department.models';
import { ReservationResponse } from '../models/reservation.models';
import { getDepartmentConditionAlerts, requiresCheckInConditionConfirmation } from './department-condition.utils';

describe('department-condition.utils', () => {
  const department = {
    id: 8,
    nombre: 'Cabaña norte',
    estadoOperativo: 'CLEANING_REQUIRED'
  } as DepartmentResponse;

  const reservation = (
    id: number,
    fechaCheckIn: string,
    horaCheckInPlaneada: string | null,
    status: string = 'CONFIRMED',
    enEstadia = false
  ) => ({
    id,
    departmentId: 8,
    firstName: `Huésped ${id}`,
    lastName: 'Prueba',
    fechaCheckIn,
    horaCheckInPlaneada,
    estado: status,
    enEstadia,
    checkInRealizado: false
  }) as ReservationResponse;

  it('alerts within four hours and sorts the nearest reservation first, defaulting missing time to 13:00', () => {
    const alerts = getDepartmentConditionAlerts([
      department,
      { ...department, id: 9, estadoOperativo: 'GOOD' } as DepartmentResponse
    ], [
      reservation(1, '2026-12-07', null),
      reservation(2, '2026-12-07', '12:30:00'),
      reservation(3, '2026-12-07', '14:00:00')
    ], new Date(2026, 11, 7, 9, 0));

    expect(alerts).toHaveSize(1);
    expect(alerts[0].reservations.map(item => item.id)).toEqual([2, 1]);
  });

  it('excludes cancelled and already checked-in reservations', () => {
    const alerts = getDepartmentConditionAlerts([department], [
      reservation(1, '2026-12-07', '10:00:00', 'CANCELED'),
      reservation(2, '2026-12-07', '10:30:00', 'CONFIRMED', true),
      reservation(3, '2026-12-07', '11:00:00')
    ], new Date(2026, 11, 7, 8, 0));

    expect(alerts).toHaveSize(1);
    expect(alerts[0].reservations.map(item => item.id)).toEqual([3]);
  });

  it('requires a new check-in confirmation if the delivered condition differs from the accepted state', () => {
    expect(requiresCheckInConditionConfirmation('MINOR_DAMAGE', 'MINOR_DAMAGE', 'MINOR_DAMAGE')).toBeFalse();
    expect(requiresCheckInConditionConfirmation('MINOR_DAMAGE', null, 'MINOR_DAMAGE')).toBeTrue();
    expect(requiresCheckInConditionConfirmation('GOOD', 'MINOR_DAMAGE', 'GOOD')).toBeTrue();
    expect(requiresCheckInConditionConfirmation('MAJOR_DAMAGE', null, 'MAJOR_DAMAGE')).toBeTrue();
  });
});