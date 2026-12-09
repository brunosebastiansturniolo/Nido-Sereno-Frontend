import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './forgot-password.html'
})
export class ForgotPasswordComponent {
  private auth = inject(AuthService);

  email = '';
  loading = false;
  submitted = false;
  error = '';
  errorAction: 'register' | 'activate-account' | null = null;
  successMessage = '';

  submit(): void {
    if (!this.email.trim()) return;

    this.loading = true;
    this.error = '';
    this.errorAction = null;
    this.auth.requestPasswordReset(this.email.trim()).subscribe({
      next: (response) => {
        this.submitted = true;
        this.successMessage = response.message || 'Recibirás instrucciones para recuperar tu contraseña; el correo puede tardar aproximadamente 5 minutos en llegar.';
        this.loading = false;
      },
      error: (err) => {
        const errorCode = this.auth.getAuthErrorCode(err);
        if (errorCode === 'ACCOUNT_DISABLED') {
          this.error = 'El correo es correcto, pero la cuenta aún no fue activada. Activala antes de continuar.';
          this.errorAction = 'activate-account';
        } else if (errorCode === 'EMAIL_NOT_FOUND' || err?.status === 404) {
          this.error = 'No encontramos una cuenta registrada con ese email. Verificá la dirección o registrate.';
          this.errorAction = 'register';
        } else {
          this.error = 'No se pudo procesar la solicitud. Intentá nuevamente más tarde.';
        }
        this.loading = false;
      }
    });
  }
}