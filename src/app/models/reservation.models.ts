import { DepartmentCondition } from './department.models';

export type DepositType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export interface ReservationRequest {
  firstName: string;
  lastName: string;
  documentNumber: string;
  cantidadPersonas: number;
  fechaCheckIn: string;
  fechaCheckOut: string;
  ownerTimeZone: string;
  horaCheckInPlaneada?: string | null;
  horaCheckOutPlaneada?: string | null;
  cantidadVehiculos: number;
  phoneNumber: string;
  departmentId: number;
  precioTotal: number;
  montoSenia?: number;
  montoSeniaDevueltaAdicional?: number;
  montoSeniaMinimaAcordada?: number;
  tipoSenia: DepositType;
  estado?: 'PENDING' | 'CONFIRMED';
  confirmacionManual?: boolean;
  estadoDepartamentoAceptado?: DepartmentCondition | null;
  confirmacionEstadoDepartamento?: boolean;
}

export interface ReservationResponse {
  id: number;
  firstName: string;
  lastName: string;
  documentNumber: string;
  cantidadPersonas: number;
  fechaCheckIn: string;
  fechaCheckOut: string;
  horaCheckInPlaneada?: string | null;
  horaCheckOutPlaneada?: string | null;
  cantidadVehiculos: number;
  phoneNumber: string;
  estado: string;
  estadoOperativo?: string | null;
  estadoCarga?: string | null;
  precioTotal: number;
  montoSenia: number;
  montoSeniaDevuelta?: number;
  montoSeniaNeta?: number;
  montoSeniaMinimaAcordada?: number | null;
  tipoSenia?: DepositType;
  cantidadNoches: number;
  departmentId: number;
  departmentName: string;
  checkInRealizado: boolean;
  enEstadia: boolean;
  estadoDepartamentoAceptado?: DepartmentCondition | null;
}

export interface ReservationCheckoutScheduleRequest {
  horaCheckOutPlaneada: string;
}
