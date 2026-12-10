import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Observable, of, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { RegistrationRequest } from '../models/auth.models';
import { AuthenticationRequest, AuthenticationResponse } from '../models/auth-response.models';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/auth`;

  register(request: RegistrationRequest): Observable<any> {
    return this.http.post(`${this.baseUrl}/register`, request, { responseType: 'text' });
  }

  login(request: AuthenticationRequest): Observable<AuthenticationResponse> {
    return this.http.post<AuthenticationResponse>(`${this.baseUrl}/authenticate`, request);
  }

  activateAccount(email: string, token: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/activate-account`, { email, token });
  }

  requestActivationResend(email: string): Observable<{ message: string; retryAfterSeconds: number }> {
    return this.http.post<{ message: string; retryAfterSeconds: number }>(
      `${this.baseUrl}/resend-activation`,
      { email }
    );
  }

  getActivationStatus(email: string): Observable<{ resendCooldownSeconds: number; verificationCooldownSeconds: number }> {
    return this.http.get<{ resendCooldownSeconds: number; verificationCooldownSeconds: number }>(
      `${this.baseUrl}/activation-resend-status`,
      { params: { email } }
    );
  }

  getRetryAfterSeconds(error: unknown): number {
    const body = (error as { error?: unknown })?.error;
    if (typeof body !== 'object' || body === null) return 0;
    const value = (body as { retryAfterSeconds?: unknown }).retryAfterSeconds;
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
  }

  requestPasswordReset(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/forgot-password`, { email });
  }

  getAuthErrorCode(error: unknown): string | null {
    const body = (error as { error?: unknown })?.error;
    const response = typeof body === 'object' && body !== null
      ? body as {
          businessErrorCode?: number;
          detail?: string;
          errorCode?: string;
          error?: string;
          message?: string;
        }
      : undefined;

    if (response?.errorCode) return response.errorCode;
    if (response?.businessErrorCode === 303) return 'ACCOUNT_DISABLED';
    if (response?.businessErrorCode === 302) return 'ACCOUNT_LOCKED';
    if (response?.businessErrorCode === 304) return 'INVALID_PASSWORD';

    const message = [
      typeof body === 'string' ? body : undefined,
      response?.detail,
      response?.error,
      response?.message
    ]
      .filter((value): value is string => typeof value === 'string')
      .join(' ');
    const code = message.match(
      /\b(ACCOUNT_PENDING_ACTIVATION|EMAIL_ALREADY_REGISTERED|EMAIL_NOT_FOUND|INVALID_PASSWORD)\b/
    );
    return code?.[1] ?? null;
  }

  resetPassword(token: string, password: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/reset-password`, { token, password });
  }

  refreshToken(): Observable<AuthenticationResponse> {
    const refreshToken = localStorage.getItem('refreshToken');
    return this.http.post<AuthenticationResponse>(
      `${this.baseUrl}/refresh-token`,
      {},
      { headers: { Authorization: `Bearer ${refreshToken}` } }
    ).pipe(
      tap(response => this.saveAuthResponse(response)),
      catchError(() => {
        this.clearLocalSession();
        return throwError(() => new Error('Sesión expirada'));
      })
    );
  }

  saveAuthResponse(response: AuthenticationResponse): void {
    localStorage.setItem('token', response.token);
    localStorage.setItem('refreshToken', response.refreshToken);
    localStorage.setItem('user', JSON.stringify(response.user));
  }

  logout(): Observable<void> {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      this.clearLocalSession();
      return of(void 0);
    }

    return this.http.post<void>(`${this.baseUrl}/logout`, {}, {
      headers: { Authorization: `Bearer ${refreshToken}` }
    }).pipe(
      tap(() => this.clearLocalSession())
    );
  }

  clearLocalSession(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  }

  getToken(): string | null {
    return localStorage.getItem('token');
  }

  getUser(): any {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  }

  isTokenExpired(): boolean {
    const token = this.getToken();
    if (!token) return true;
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.exp * 1000 < Date.now();
    } catch {
      return true;
    }
  }

  isAuthenticated(): boolean {
    return !!this.getToken() && !this.isTokenExpired();
  }

  hasRole(role: string): boolean {
    const user = this.getUser();
    return user?.roles?.includes(role) ?? false;
  }
}
