export type DepositCalculationBase = 'RESERVATION_TOTAL' | 'NIGHT_PRICE';
export type DepartmentCondition = 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'CLEANING_REQUIRED';

export interface DepartmentRequest {
  nombre: string;
  numeroHabitaciones: number;
  precioPorNoche: number;
  porcentajeSeniaRequerida: number | null;
  montoSeniaRequerida: number | null;
  baseCalculoSenia: DepositCalculationBase;
  tamañoM2: number;
  incluyeCochera: boolean;
  incluyeDesayuno: boolean;
  tieneCocina: boolean;
  tieneWifi: boolean;
  tienePileta: boolean;
  complexId: number;
}

export interface DepartmentResponse {
  id: number;
  nombre: string;
  numeroHabitaciones: number;
  precioPorNoche: number;
  porcentajeSeniaRequerida: number | null;
  montoSeniaRequerida: number | null;
  baseCalculoSenia: DepositCalculationBase;
  tamañoM2: number;
  incluyeCochera: boolean;
  incluyeDesayuno: boolean;
  tieneCocina: boolean;
  tieneWifi: boolean;
  tienePileta: boolean;
  disponible: boolean;
  pausado: boolean;
  estadoOperativo: DepartmentCondition;
  complexId: number;
  complexNombre: string;
}
