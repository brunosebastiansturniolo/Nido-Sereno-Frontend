import { TenantRequest, TenantResponse } from '../models/tenant.models';
import { DepartmentCondition } from './department.models';

export interface CheckInRequest {
  reservationId: number;
  fechaHoraCheckInReal: string;
  ownerTimeZone: string;
  comentariosCheckIn?: string;
  montoPagadoEnCheckIn?: number;
  estadoDepartamentoAlIngreso?: DepartmentCondition;
  confirmacionEstadoDepartamento?: boolean;
  tenants: TenantRequest[];
}

export interface StayPaymentRequest {
  monto: number;
  ownerTimeZone: string;
}

export interface RetroactiveStayPaymentRequest {
  monto: number;
}

export interface StayExtensionRequest {
  fechaCheckOut: string;
  ownerTimeZone: string;
}

export interface StayCheckoutPreparationRequest {
  fechaHoraCheckOutReal: string;
  ownerTimeZone: string;
  comentariosCheckOut?: string;
  recalcularPrecioSalidaAnticipada: boolean;
  montoPagadoEnCheckOut: number;
  montoSeniaDevueltaAdicional: number;
}

export interface RetroactiveCheckInRequest extends CheckInRequest {}

export interface StayRequest {
  reservationId?: number;
  departmentId?: number;
  fechaHoraCheckInReal: string;
  ownerTimeZone: string;
  fechaCheckOutPlaneada?: string;
  fechaHoraCheckOutPlaneada?: string;
  cantidadPersonas?: number;
  cantidadVehiculos?: number;
  precioTotal?: number;
  montoSenia?: number;
  comentariosCheckIn?: string;
  estadoDepartamentoAlIngreso?: DepartmentCondition;
  estadoDepartamentoAceptado?: DepartmentCondition;
  confirmacionEstadoDepartamento?: boolean;
  tenants: TenantRequest[];
  reservanteFirstName?: string;
  reservanteLastName?: string;
}

export interface StayResponse {
  id: number;
  fechaHoraCheckInReal?: string | null;
  fechaHoraCheckOutReal?: string;
  fechaCheckInPlaneada?: string;
  fechaCheckOutPlaneada?: string;
  fechaHoraCheckOutPlaneada?: string;
  checkoutPendingDate?: string | null;
  checkoutPendingTotal?: number | null;
  checkoutPendingBaseTotal?: number | null;
  comentariosCheckIn?: string;
  comentariosCheckOut?: string;
  estadoDepartamento?: DepartmentCondition | null;
  estadoDepartamentoAlIngreso?: DepartmentCondition | null;
  status: string; // 'PENDING', 'IN_PROGRESS', 'REQUIRES_ATTENTION', 'COMPLETED' o 'UNATTENDED'
  reservationId?: number;
  reservanteFirstName?: string;
  reservanteLastName?: string;
  reservanteDocumentNumber?: string;
  reservantePhoneNumber?: string;
  departmentId: number;
  departmentName?: string;
  departamentoNombre?: string;
  cantidadPersonas?: number;
  cantidadVehiculos?: number;
  precioTotalReserva?: number | null;
  montoPagadoReserva?: number | null;
  montoPagadoRetroactivo?: number | null;
  montoSeniaDevueltaReserva?: number | null;
  cantidadNoches?: number;
  tenants?: TenantResponse[];
  classificationScore?: number;
  classificationReviewComment?: string;
}

export interface StayFinalizationRequest {
  fechaHoraCheckOutReal: string;
  comentariosCheckOut?: string;
  ownerTimeZone: string;
  recalcularPrecioSalidaAnticipada?: boolean;
  estadoDepartamento: DepartmentCondition;
  montoPagadoEnCheckOut?: number;
  montoSeniaDevueltaAdicional?: number;
  classificationScore?: number;
  classificationReviewComment?: string;
}

export interface StayCheckoutPreparationRequest {
  fechaHoraCheckOutReal: string;
  ownerTimeZone: string;
  comentariosCheckOut?: string;
  recalcularPrecioSalidaAnticipada: boolean;
  montoPagadoEnCheckOut: number;
  montoSeniaDevueltaAdicional: number;
}

export interface RetroactiveStayRequest {
  reservationId?: number;
  departmentId: number;
  fechaCheckIn: string;
  fechaCheckOut: string;
  cantidadPersonas: number;
  cantidadVehiculos?: number;
  precioTotal?: number;
  montoSenia?: number;
  comentariosCheckIn?: string;
  estadoDepartamentoAlIngreso?: DepartmentCondition;
  tenants: TenantRequest[];
  reservanteFirstName?: string;
  reservanteLastName?: string;
  classificationScore?: number;
  classificationReviewComment?: string;
}
