import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-activate',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './activate.html',
  styleUrl: './activate.css'
})
export class ActivateComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  email = '';
  token = '';
  error = '';
  info = '';
  success = '';
  loading = false;
  resendLoading = false;
  activationStatusLoading = false;
  resendCooldownSeconds = 0;
  verificationCooldownSeconds = 0;
  private resendCooldownTimer: ReturnType<typeof setInterval> | null = null;
  private verificationCooldownTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      const email = params.get('email');
      if (email) {
        this.email = email;
        this.refreshActivationStatus();
      }
    });
  }

  ngOnDestroy(): void {
    this.clearCooldownTimer('resend');
    this.clearCooldownTimer('verification');
  }

  submitCode(): void {
    const email = this.email.trim();
    const token = this.token.trim();
    this.error = '';
    this.info = '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.error = 'Ingresá un email válido para identificar tu cuenta.';
      return;
    }
    if (!/^\d{6}$/.test(token)) {
      this.error = 'Ingresá el código de activación de 6 dígitos.';
      return;
    }
    this.loading = true;
    this.auth.activateAccount(email, token).subscribe({
      next: () => {
        this.success = '¡Cuenta activada exitosamente! Podés iniciar sesión.';
        this.loading = false;
        setTimeout(() => this.router.navigate(['/login']), 3000);
      },
      error: (err) => {
        this.loading = false;
        const code = this.auth.getAuthErrorCode(err);
        const message = err?.error?.error ?? 'No se pudo activar la cuenta. Intentá nuevamente.';
        if (code === 'ACTIVATION_CODE_EXPIRED') {
          this.info = message;
          this.startCooldown('resend', this.auth.getRetryAfterSeconds(err));
        } else {
          this.error = message;
          if (code === 'ACTIVATION_ATTEMPTS_PAUSED') {
            this.startCooldown('verification', this.auth.getRetryAfterSeconds(err));
          }
        }
        console.error(err);
      }
    });
  }

  requestNewCode(): void {
    const email = this.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || this.activationStatusLoading
      || this.resendCooldownSeconds > 0) {
      return;
    }

    this.resendLoading = true;
    this.error = '';
    this.info = '';
    this.auth.requestActivationResend(email).subscribe({
      next: response => {
        this.info = response.message;
        this.startCooldown('resend', response.retryAfterSeconds);
        this.resendLoading = false;
      },
      error: err => {
        this.error = err?.error?.error ?? 'No se pudo reenviar el código. Intentá nuevamente.';
        const retryAfterSeconds = this.auth.getRetryAfterSeconds(err);
        if (retryAfterSeconds > 0) {
          this.startCooldown(this.auth.getAuthErrorCode(err) === 'ACTIVATION_ATTEMPTS_PAUSED'
            ? 'verification'
            : 'resend', retryAfterSeconds);
        }
        this.resendLoading = false;
      }
    });
  }

  refreshActivationStatus(): void {
    const email = this.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;

    this.activationStatusLoading = true;
    this.auth.getActivationStatus(email).subscribe({
      next: status => {
        this.startCooldown('resend', status.resendCooldownSeconds);
        this.startCooldown('verification', status.verificationCooldownSeconds);
        this.activationStatusLoading = false;
      },
      error: () => this.activationStatusLoading = false
    });
  }

  formatCooldown(seconds: number): string {
    const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
    const remainingSeconds = (seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${remainingSeconds}`;
  }

  private startCooldown(type: 'resend' | 'verification', seconds: number): void {
    this.clearCooldownTimer(type);
    const remaining = Math.max(0, Math.ceil(seconds));
    if (type === 'resend') {
      this.resendCooldownSeconds = remaining;
    } else {
      this.verificationCooldownSeconds = remaining;
    }
    if (remaining === 0) return;

    const timer = setInterval(() => {
      if (type === 'resend') {
        this.resendCooldownSeconds = Math.max(0, this.resendCooldownSeconds - 1);
        if (this.resendCooldownSeconds === 0) this.clearCooldownTimer(type);
      } else {
        this.verificationCooldownSeconds = Math.max(0, this.verificationCooldownSeconds - 1);
        if (this.verificationCooldownSeconds === 0) this.clearCooldownTimer(type);
      }
    }, 1000);
    if (type === 'resend') this.resendCooldownTimer = timer;
    else this.verificationCooldownTimer = timer;
  }

  private clearCooldownTimer(type: 'resend' | 'verification'): void {
    const timer = type === 'resend' ? this.resendCooldownTimer : this.verificationCooldownTimer;
    if (timer) clearInterval(timer);
    if (type === 'resend') this.resendCooldownTimer = null;
    else this.verificationCooldownTimer = null;
  }
}
