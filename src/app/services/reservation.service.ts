import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';
import { ReservationRequest, ReservationResponse } from '../models/reservation.models';

@Injectable({
  providedIn: 'root'
})
export class ReservationService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/reservations`;

  getMyReservations(
    startDate?: string,
    endDate?: string,
    documentNumber?: string,
    name?: string
  ): Observable<ReservationResponse[]> {
    const params: any = { ownerTimeZone: this.getOwnerTimeZone() };
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (documentNumber) params.documentNumber = documentNumber;
    if (name) params.name = name;
    return this.http.get<ReservationResponse[]>(this.baseUrl, { params });
  }

  getReservationById(id: number): Observable<ReservationResponse> {
    return this.http.get<ReservationResponse>(`${this.baseUrl}/${id}`, {
      params: { ownerTimeZone: this.getOwnerTimeZone() }
    });
  }

  createReservation(request: ReservationRequest): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(this.baseUrl, request);
  }

  updateReservation(id: number, request: ReservationRequest): Observable<ReservationResponse> {
    return this.http.put<ReservationResponse>(`${this.baseUrl}/${id}`, request);
  }

  updateActiveReservationCheckoutTime(id: number, horaCheckOutPlaneada: string): Observable<ReservationResponse> {
    return this.http.patch<ReservationResponse>(`${this.baseUrl}/${id}/checkout-schedule`, { horaCheckOutPlaneada });
  }

  cancelReservation(id: number, montoSeniaDevueltaAdicional?: number): Observable<void> {
    const body = montoSeniaDevueltaAdicional === undefined
      ? undefined
      : { montoSeniaDevueltaAdicional };
    return this.http.delete<void>(`${this.baseUrl}/${id}`, { body });
  }

  registerDeposit(id: number, monto: number): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(`${this.baseUrl}/${id}/deposit`, {
      monto,
      ownerTimeZone: this.getOwnerTimeZone()
    });
  }

  confirmReservationManually(id: number): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(`${this.baseUrl}/${id}/confirm`, null, {
      params: { ownerTimeZone: this.getOwnerTimeZone() }
    });
  }

  completePayment(id: number): Observable<ReservationResponse> {
    return this.http.post<ReservationResponse>(`${this.baseUrl}/${id}/complete`, null, {
      params: { ownerTimeZone: this.getOwnerTimeZone() }
    });
  }

  private getOwnerTimeZone(): string {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
}
