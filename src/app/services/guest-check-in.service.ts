import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  GuestCheckInAccessRequest,
  GuestCheckInAccessResponse
} from '../models/guest-check-in.models';

@Injectable({ providedIn: 'root' })
export class GuestCheckInService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/guest-check-in`;

  getOwnerAccess(reservationId: number): Observable<GuestCheckInAccessResponse> {
    return this.http.get<GuestCheckInAccessResponse>(`${this.baseUrl}/reservations/${reservationId}/access`);
  }

  activateAccess(reservationId: number, request: GuestCheckInAccessRequest): Observable<GuestCheckInAccessResponse> {
    return this.http.post<GuestCheckInAccessResponse>(`${this.baseUrl}/reservations/${reservationId}/access`, request);
  }

  closeAccess(reservationId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/reservations/${reservationId}/access`);
  }

  getOwnerExpressAccess(departmentId: number): Observable<GuestCheckInAccessResponse> {
    return this.http.get<GuestCheckInAccessResponse>(`${this.baseUrl}/express/departments/${departmentId}/access`);
  }

  activateExpressAccess(departmentId: number, request: GuestCheckInAccessRequest): Observable<GuestCheckInAccessResponse> {
    return this.http.post<GuestCheckInAccessResponse>(`${this.baseUrl}/express/departments/${departmentId}/access`, request);
  }

  closeExpressAccess(departmentId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/express/departments/${departmentId}/access`);
  }

  getPublicCheckInLink(accessId: string): string {
    if (!environment.guestCheckInUrl) return '';
    const url = new URL(environment.guestCheckInUrl, window.location.origin);
    url.searchParams.set('access', accessId);
    return url.toString();
  }

  getDepartmentQrCheckInLink(departmentQrToken: string): string {
    if (!environment.guestCheckInUrl) return '';
    const url = new URL(environment.guestCheckInUrl, window.location.origin);
    url.searchParams.set('department', departmentQrToken);
    return url.toString();
  }

}