import { TenantRequest } from './tenant.models';

export interface GuestCheckInSubmission {
  id: number;
  submittedAt: string;
  tenants: TenantRequest[];
}

export interface GuestCheckInAccessResponse {
  accessId?: string;
  departmentQrToken?: string | null;
  active: boolean;
  expiresAt: string | null;
  word?: string | null;
  submissions: GuestCheckInSubmission[];
}

export interface GuestCheckInAccessRequest {
  durationMinutes: number | null;
}