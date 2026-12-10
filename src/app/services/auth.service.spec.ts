import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(AuthService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
    localStorage.clear();
  });

  it('revokes the current refresh token before clearing the local session', () => {
    localStorage.setItem('token', 'access-token');
    localStorage.setItem('refreshToken', 'refresh-token');
    localStorage.setItem('user', '{"id":1}');

    let completed = false;
    service.logout().subscribe(() => completed = true);

    const request = httpTestingController.expectOne(`${environment.apiUrl}/auth/logout`);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Authorization')).toBe('Bearer refresh-token');
    expect(localStorage.getItem('token')).toBe('access-token');
    expect(localStorage.getItem('refreshToken')).toBe('refresh-token');

    request.flush(null, { status: 204, statusText: 'No Content' });

    expect(completed).toBe(true);
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('preserves the local session when server revocation fails', () => {
    localStorage.setItem('token', 'access-token');
    localStorage.setItem('refreshToken', 'refresh-token');
    localStorage.setItem('user', '{"id":1}');

    let failed = false;
    service.logout().subscribe({ error: () => failed = true });

    const request = httpTestingController.expectOne(`${environment.apiUrl}/auth/logout`);
    request.flush({ message: 'Unavailable' }, { status: 503, statusText: 'Service Unavailable' });

    expect(failed).toBe(true);
    expect(localStorage.getItem('token')).toBe('access-token');
    expect(localStorage.getItem('refreshToken')).toBe('refresh-token');
    expect(localStorage.getItem('user')).toBe('{"id":1}');
  });

  it('extracts authentication codes from standard problem details and legacy responses', () => {
    expect(service.getAuthErrorCode({ error: { detail: 'EMAIL_NOT_FOUND: account missing' } }))
      .toBe('EMAIL_NOT_FOUND');
    expect(service.getAuthErrorCode({ error: { error: 'INVALID_PASSWORD: wrong password' } }))
      .toBe('INVALID_PASSWORD');
    expect(service.getAuthErrorCode({ error: { detail: 'ACCOUNT_PENDING_ACTIVATION: pending' } }))
      .toBe('ACCOUNT_PENDING_ACTIVATION');
    expect(service.getAuthErrorCode({ error: { error: 'EMAIL_ALREADY_REGISTERED: existing' } }))
      .toBe('EMAIL_ALREADY_REGISTERED');
    expect(service.getAuthErrorCode({ error: '{"error":"ACCOUNT_PENDING_ACTIVATION: pending"}' }))
      .toBe('ACCOUNT_PENDING_ACTIVATION');
    expect(service.getAuthErrorCode({ error: { businessErrorCode: 303 } }))
      .toBe('ACCOUNT_DISABLED');
    expect(service.getAuthErrorCode({ error: { businessErrorCode: 302 } }))
      .toBe('ACCOUNT_LOCKED');
    expect(service.getAuthErrorCode({ error: { errorCode: 'ACTIVATION_CODE_EXPIRED' } }))
      .toBe('ACTIVATION_CODE_EXPIRED');
  });

  it('sends the account email with its activation code', () => {
    service.activateAccount('owner@example.com', '123456').subscribe();

    const request = httpTestingController.expectOne(`${environment.apiUrl}/auth/activate-account`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ email: 'owner@example.com', token: '123456' });
    request.flush(null);
  });

  it('requests activation resend and cooldown status from the API', () => {
    service.getActivationStatus('owner@example.com').subscribe(status => {
      expect(status).toEqual({ resendCooldownSeconds: 300, verificationCooldownSeconds: 0 });
    });
    const statusRequest = httpTestingController.expectOne(
      request => request.url === `${environment.apiUrl}/auth/activation-resend-status`
    );
    expect(statusRequest.request.method).toBe('GET');
    expect(statusRequest.request.params.get('email')).toBe('owner@example.com');
    statusRequest.flush({ resendCooldownSeconds: 300, verificationCooldownSeconds: 0 });

    service.requestActivationResend('owner@example.com').subscribe(response => {
      expect(response.retryAfterSeconds).toBe(900);
    });
    const resendRequest = httpTestingController.expectOne(`${environment.apiUrl}/auth/resend-activation`);
    expect(resendRequest.request.method).toBe('POST');
    expect(resendRequest.request.body).toEqual({ email: 'owner@example.com' });
    resendRequest.flush({ message: 'Enviamos un nuevo código.', retryAfterSeconds: 900 });
  });

  it('reads the retry delay from structured activation errors', () => {
    expect(service.getRetryAfterSeconds({ error: { retryAfterSeconds: 900 } })).toBe(900);
    expect(service.getRetryAfterSeconds({ error: { retryAfterSeconds: '900' } })).toBe(0);
  });
});