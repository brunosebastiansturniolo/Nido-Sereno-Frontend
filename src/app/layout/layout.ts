import { Component, inject, OnInit, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './layout.html',
  styleUrl: './layout.css'
})
export class LayoutComponent implements OnInit {
  private auth = inject(AuthService);
  private router = inject(Router);
  user = this.auth.getUser();
  logoutError: string | null = null;
  sidebarExpanded = true;
  mobileSidebarOpen = false;
  isMobile = false;


  ngOnInit(): void {
    this.isMobile = window.innerWidth < 1024;
  }

  @HostListener('window:resize')
  onResize(): void {
    this.isMobile = window.innerWidth < 1024;
  }

  toggleSidebar(): void {
    this.sidebarExpanded = !this.sidebarExpanded;
  }

  logout(): void {
    this.logoutError = null;
    this.auth.logout().subscribe({
      next: () => {
        this.router.navigate(['/login']);
      },
      error: () => {
        this.logoutError = 'No se pudo cerrar la sesión. Intentá nuevamente.';
      }
    });
  }

  hasRole(role: string): boolean {
    return this.auth.hasRole(role);
  }

}
