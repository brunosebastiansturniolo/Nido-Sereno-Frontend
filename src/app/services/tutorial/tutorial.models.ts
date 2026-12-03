// Modelos in-memory para el tutorial — espejo de los modelos reales pero con IDs auto-incrementales

export interface TutorialComplex {
  id: number;
  nombre: string;
  ubicacion: string;
  descripcion: string;
  latitud?: number | null;
  longitud?: number | null;
  createdAt: string;
}

export interface TutorialDepartment {
  id: number;
  nombre: string;
  numeroHabitaciones: number;
  precioPorNoche: number;
  porcentajeSeniaRequerida: number;
  montoSeniaRequerida: number;
  baseCalculoSenia: 'RESERVATION_TOTAL' | 'NIGHT_PRICE';
  tamanoM2: number;
  incluyeCochera: boolean;
  incluyeDesayuno: boolean;
  tieneCocina: boolean;
  tieneWifi: boolean;
  tienePileta: boolean;
  disponible: boolean;
  pausado: boolean;
  complexId: number;
  complejoNombre: string;
  createdAt: string;
  deletedAt: string | null;
  history: TutorialDepartmentSnapshot[];
}

export interface TutorialDepartmentSnapshot {
  effectiveAt: string;
  nombre: string;
  numeroHabitaciones: number;
  precioPorNoche: number;
  porcentajeSeniaRequerida: number;
  montoSeniaRequerida: number;
  baseCalculoSenia: 'RESERVATION_TOTAL' | 'NIGHT_PRICE';
  tamanoM2: number;
  incluyeCochera: boolean;
  incluyeDesayuno: boolean;
  tieneCocina: boolean;
  tieneWifi: boolean;
  tienePileta: boolean;
  pausado: boolean;
  complexId: number;
  complejoNombre: string;
}

export interface TutorialReservationStatusEvent {
  estado: TutorialReservation['estado'];
  effectiveAt: string;
}

export interface TutorialReservationScheduleEvent {
  effectiveAt: string;
  horaCheckInPlaneada: string | null;
  horaCheckOutPlaneada: string | null;
}

export interface TutorialReservation {
  id: number;
  firstName: string;
  lastName: string;
  documentNumber: string;
  cantidadPersonas: number;
  fechaCheckIn: string;
  fechaCheckOut: string;
  horaCheckInPlaneada: string | null;
  horaCheckOutPlaneada: string | null;
  cantidadVehiculos: number;
  phoneNumber: string;
  estado: 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED';
  statusHistory: TutorialReservationStatusEvent[];
  scheduleHistory: TutorialReservationScheduleEvent[];
  precioTotal: number;
  montoSenia: number;
  tipoSenia: 'PERCENTAGE' | 'FIXED_AMOUNT';
  paymentHistory: Array<{ amount: number; effectiveAt: string }>;
  cantidadNoches: number;
  departmentId: number;
  departamentoNombre: string;
  createdAt: string;
}

export interface TutorialTenant {
  id: number;
  documentNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  dateOfBirth: string;
  averageScore: number | null;
  createdAt: string;
}

export interface TutorialStayStatusEvent {
  status: 'ACTIVE' | 'COMPLETED';
  effectiveAt: string;
}

export interface TutorialStay {
  id: number;
  fechaHoraCheckInReal: string;
  fechaHoraCheckOutReal: string | null;
  fechaCheckOutPlaneada: string;
  comentariosCheckIn: string;
  comentariosCheckOut: string;
  estadoDepartamento: string | null;
  status: 'ACTIVE' | 'COMPLETED';
  statusHistory: TutorialStayStatusEvent[];
  reservationId: number | null;
  departmentId: number;
  departamentoNombre: string;
  cantidadNoches: number;
  precioTotal: number;
  montoPagado: number;
  paymentHistory: Array<{ amount: number; effectiveAt: string }>;
  tenants: TutorialTenant[];
  classificationScore: number | null;
  classificationReviewComment: string | null;
  createdAt: string;
}

export interface TutorialClassification {
  id: number;
  tenantId: number;
  score: number;
  reviewComment: string;
  date: string;
  stayId: number;
  tenantName: string;
}
