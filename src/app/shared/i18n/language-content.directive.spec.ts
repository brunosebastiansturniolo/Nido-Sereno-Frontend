import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageContentDirective } from './language-content.directive';
import { Language } from './language.service';

@Component({
  standalone: true,
  imports: [LanguageContentDirective],
  template: `
    <div [appLanguageContent]="language">
      <button title="Cerrar menú">Cerrar sesión</button>
      <svg aria-label="Cerrar mapa"></svg>
      <span>Crear departamento</span>
    </div>
  `
})
class LanguageContentHostComponent {
  language: Language = 'es';
}

describe('LanguageContentDirective', () => {
  let fixture: ComponentFixture<LanguageContentHostComponent>;

  beforeEach(async () => {
    localStorage.removeItem('nido-sereno-language');
    await TestBed.configureTestingModule({
      imports: [LanguageContentHostComponent]
    }).compileComponents();
    fixture = TestBed.createComponent(LanguageContentHostComponent);
    fixture.detectChanges();
  });

  it('updates rendered text and accessible attributes when the language changes', () => {
    fixture.componentInstance.language = 'en';
    fixture.detectChanges();

    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const icon = fixture.nativeElement.querySelector('svg') as SVGElement;
    const label = fixture.nativeElement.querySelector('span') as HTMLSpanElement;
    expect(button.textContent).toContain('Sign out');
    expect(button.title).toBe('Close menu');
    expect(icon.getAttribute('aria-label')).toBe('Close map');
    expect(label.textContent).toBe('Create apartment');

    fixture.componentInstance.language = 'es';
    fixture.detectChanges();

    expect(button.textContent).toContain('Cerrar sesión');
    expect(button.title).toBe('Cerrar menú');
    expect(icon.getAttribute('aria-label')).toBe('Cerrar mapa');
    expect(label.textContent).toBe('Crear departamento');
  });
});