import { Component, inject } from '@angular/core';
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
export class LoginComponent {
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

  onSubmit(): void {
    if (this.loginForm.invalid) return;

    this.loading = true;
    this.error = '';
    this.errorAction = null;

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
}
