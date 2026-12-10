import { Component, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { AuthenticationRequest } from '../../models/auth-response.models';
import { APP_VERSION } from '../../app.constants';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginComponent implements OnDestroy {
  appVersion = APP_VERSION;
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]]
  });

  error = '';
  errorAction: 'register' | 'forgot-password' | 'activate-account' | null = null;
  loading = false;
  resendLoading = false;
  resendMessage = '';
  resendError = '';
  resendStatusLoading = false;
  resendCooldownSeconds = 0;
  private resendCooldownTimer: ReturnType<typeof setInterval> | null = null;

  ngOnDestroy(): void {
    this.clearResendCooldownTimer();
  }

  onSubmit(): void {
    if (this.loginForm.invalid) return;

    this.loading = true;
    this.error = '';
    this.errorAction = null;
    this.resendMessage = '';
    this.resendError = '';

    const request: AuthenticationRequest = this.loginForm.value;
    this.auth.login(request).subscribe({
      next: (response) => {
        this.auth.saveAuthResponse(response);
        this.loading = false;
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        const errorCode = this.auth.getAuthErrorCode(err);
        if (errorCode === 'ACCOUNT_DISABLED') {
          this.error = 'Tu cuenta aún no está activada. Activala antes de iniciar sesión.';
          this.errorAction = 'activate-account';
          this.loadActivationStatus(request.email);
        } else if (errorCode === 'EMAIL_NOT_FOUND' || err?.status === 404) {
          this.error = 'No encontramos una cuenta registrada con ese email. Verificá la dirección o registrate.';
          this.errorAction = 'register';
        } else if (errorCode === 'INVALID_PASSWORD' || err?.status === 401) {
          this.error = 'La contraseña ingresada es incorrecta.';
          this.errorAction = 'forgot-password';
        } else if (errorCode === 'ACCOUNT_LOCKED') {
          this.error = 'La cuenta está bloqueada. Contactá al equipo de soporte.';
        } else {
          this.error = 'No se pudo iniciar sesión. Intentá nuevamente más tarde.';
        }
        this.loading = false;
        console.error(err);
      }
    });
  }

  requestActivationCode(): void {
    const email = String(this.loginForm.get('email')?.value ?? '').trim();
    if (this.loginForm.get('email')?.invalid || this.resendStatusLoading || this.resendCooldownSeconds > 0) return;

    this.resendLoading = true;
    this.resendMessage = '';
    this.resendError = '';
    this.auth.requestActivationResend(email).subscribe({
      next: response => {
        this.resendMessage = response.message;
        this.startResendCooldown(response.retryAfterSeconds);
        this.resendLoading = false;
      },
      error: err => {
        this.resendError = err?.error?.error ?? 'No se pudo reenviar el código. Intentá nuevamente.';
        const retryAfterSeconds = this.auth.getRetryAfterSeconds(err);
        if (retryAfterSeconds > 0) this.startResendCooldown(retryAfterSeconds);
        this.resendLoading = false;
      }
    });
  }

  formatCooldown(seconds: number): string {
    const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
    const remainingSeconds = (seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${remainingSeconds}`;
  }

  private loadActivationStatus(email: string): void {
    this.resendStatusLoading = true;
    this.auth.getActivationStatus(email).subscribe({
      next: status => {
        this.startResendCooldown(status.resendCooldownSeconds);
        this.resendStatusLoading = false;
      },
      error: () => this.resendStatusLoading = false
    });
  }

  private startResendCooldown(seconds: number): void {
    this.clearResendCooldownTimer();
    this.resendCooldownSeconds = Math.max(0, Math.ceil(seconds));
    if (this.resendCooldownSeconds === 0) return;

    this.resendCooldownTimer = setInterval(() => {
      this.resendCooldownSeconds = Math.max(0, this.resendCooldownSeconds - 1);
      if (this.resendCooldownSeconds === 0) this.clearResendCooldownTimer();
    }, 1000);
  }

  private clearResendCooldownTimer(): void {
    if (this.resendCooldownTimer) clearInterval(this.resendCooldownTimer);
    this.resendCooldownTimer = null;
  }
}
