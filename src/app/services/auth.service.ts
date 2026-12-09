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

  activateAccount(token: string): Observable<any> {
    return this.http.post(`${this.baseUrl}/activate-account`, { token });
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
          error?: string;
          message?: string;
        }
      : undefined;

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
