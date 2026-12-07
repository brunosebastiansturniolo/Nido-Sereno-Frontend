import { DepartmentCondition, DepartmentResponse } from '../models/department.models';
import { ReservationResponse } from '../models/reservation.models';

export interface DepartmentConditionAlert {
  department: DepartmentResponse;
  reservations: ReservationResponse[];
}

export function isConditionWithBookingWarning(condition: DepartmentCondition | null | undefined): boolean {
  return condition === 'MINOR_DAMAGE' || condition === 'CLEANING_REQUIRED';
}

export function requiresCheckInConditionConfirmation(
  currentCondition: DepartmentCondition | null | undefined,
  acceptedCondition: DepartmentCondition | null | undefined,
  deliveredCondition: DepartmentCondition | null | undefined
): boolean {
  if (!deliveredCondition) return true;
  const current = currentCondition || 'GOOD';
  const acceptedConditionMatches = acceptedCondition !== null && acceptedCondition !== undefined
    && acceptedCondition === current
    && acceptedCondition === deliveredCondition;
  const warningCondition = current === 'MAJOR_DAMAGE'
    || deliveredCondition === 'MAJOR_DAMAGE'
    || isConditionWithBookingWarning(current)
    || isConditionWithBookingWarning(deliveredCondition);
  return (warningCondition && !acceptedConditionMatches)
    || (acceptedCondition !== null && acceptedCondition !== undefined && !acceptedConditionMatches);
}

export function getDepartmentConditionAlerts(
  departments: DepartmentResponse[],
  reservations: ReservationResponse[],
  now: Date
): DepartmentConditionAlert[] {
  const alertWindowEnd = now.getTime() + 4 * 60 * 60 * 1000;
  return departments
    .filter(department => department.estadoOperativo !== 'GOOD')
    .map(department => ({
      department,
      reservations: reservations
        .filter(reservation => Number(reservation.departmentId) === Number(department.id))
        .filter(reservation => !isCancelled(reservation)
          && !reservation.enEstadia
          && !reservation.checkInRealizado)
        .map(reservation => ({ reservation, arrival: getPlannedArrival(reservation) }))
        .filter(item => item.arrival.getTime() <= alertWindowEnd)
        .sort((first, second) => first.arrival.getTime() - second.arrival.getTime())
        .map(item => item.reservation)
    }))
    .filter(alert => alert.reservations.length > 0)
    .sort((first, second) => first.department.nombre.localeCompare(second.department.nombre));
}

export function getPlannedArrival(reservation: ReservationResponse): Date {
  const [year, month, day] = reservation.fechaCheckIn.split('-').map(Number);
  const time = reservation.horaCheckInPlaneada?.slice(0, 5) || '13:00';
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes);
}

function isCancelled(reservation: ReservationResponse): boolean {
  return reservation.estado === 'CANCELED' || reservation.estado === 'CANCELLED';
}