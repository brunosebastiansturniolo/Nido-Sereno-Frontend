import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';
import { StayRequest, StayResponse, CheckInRequest, RetroactiveCheckInRequest, StayFinalizationRequest, RetroactiveStayRequest, StayPaymentRequest, StayCheckoutPreparationRequest, StayExtensionRequest, RetroactiveStayPaymentRequest } from '../models/stay.models';

@Injectable({
  providedIn: 'root'
})
export class StayService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/stays`;

  getMyStays(
    documentNumber?: string,
    name?: string,
    active?: boolean,
    ownerTimeZone?: string
  ): Observable<StayResponse[]> {
    const params: any = {};
    if (documentNumber) params.documentNumber = documentNumber;
    if (name) params.name = name;
    if (active !== undefined) params.active = active;
    if (ownerTimeZone) params['ownerTimeZone'] = ownerTimeZone;
    return this.http.get<StayResponse[]>(this.baseUrl, { params });
  }

  getStayById(id: number, ownerTimeZone?: string): Observable<StayResponse> {
    const params: Record<string, string> = {};
    if (ownerTimeZone) params['ownerTimeZone'] = ownerTimeZone;
    return this.http.get<StayResponse>(`${this.baseUrl}/${id}`, { params });
  }

  createStay(request: StayRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(this.baseUrl, request);
  }

  updateStay(id: number, request: StayRequest): Observable<StayResponse> {
    return this.http.put<StayResponse>(`${this.baseUrl}/${id}`, request);
  }

  checkInFromReservation(request: CheckInRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(`${this.baseUrl}/checkin`, request);
  }

  retroactiveCheckInFromReservation(request: RetroactiveCheckInRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(`${this.baseUrl}/checkin/retroactive`, request);
  }

  finalizeStay(id: number, request: StayFinalizationRequest): Observable<StayResponse> {
    return this.http.patch<StayResponse>(`${this.baseUrl}/${id}/checkout`, request);
  }

  registerPayment(id: number, request: StayPaymentRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(`${this.baseUrl}/${id}/payments`, request);
  }

  updateRetroactivePayment(id: number, request: RetroactiveStayPaymentRequest): Observable<StayResponse> {
    return this.http.put<StayResponse>(`${this.baseUrl}/${id}/retroactive-payment`, request);
  }

  extendStay(id: number, request: StayExtensionRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(`${this.baseUrl}/${id}/extension`, request);
  }

  prepareCheckout(id: number, request: StayCheckoutPreparationRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(`${this.baseUrl}/${id}/checkout/preparation`, request);
  }

  deleteStay(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  createRetroactiveStay(request: RetroactiveStayRequest): Observable<StayResponse> {
    return this.http.post<StayResponse>(`${this.baseUrl}/retroactive`, request);
  }
}
