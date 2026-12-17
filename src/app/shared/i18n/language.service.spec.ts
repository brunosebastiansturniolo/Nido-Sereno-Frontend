import { TestBed } from '@angular/core/testing';
import { LanguageService } from './language.service';

describe('LanguageService', () => {
  let service: LanguageService;

  beforeEach(() => {
    localStorage.removeItem('nido-sereno-language');
    TestBed.configureTestingModule({});
    service = TestBed.inject(LanguageService);
  });

  it('defaults to Spanish and persists the selected language', () => {
    expect(service.language()).toBe('es');

    service.setLanguage('en');

    expect(service.language()).toBe('en');
    expect(localStorage.getItem('nido-sereno-language')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('translates page copy and switches it back to Spanish', () => {
    expect(service.translate('Crear departamento', 'en')).toBe('Create apartment');
    expect(service.translate('Create apartment', 'es')).toBe('Crear departamento');
    expect(service.translate('Nido Sereno', 'en')).toBe('Nido Sereno');
  });

  it('translates labels inside composed text without matching substrings inside a word', () => {
    expect(service.translate('Complejos disponibles', 'en')).toBe('Properties available');
    expect(service.translate('incompleto', 'en')).toBe('incompleto');
  });

  it('translates overlooked page copy and phrases around dynamic values', () => {
    expect(service.translate('Contraseña', 'en')).toBe('Password');
    expect(service.translate('Reenviar en 00:30', 'en')).toBe('Resend in 00:30');
    expect(service.translate('Datos recibidos (3 huéspedes)', 'en')).toBe('Received data (3 guests)');
    expect(service.translate('Salida en preparación: 2026-12-20 · Total $ 45000', 'en'))
      .toBe('Checkout pending: 2026-12-20 · Total $ 45000');
    expect(service.translate('Reducing the number will remove 2 form(s) containing data. If you continue, that data will be lost.', 'es'))
      .toBe('Al reducir la cantidad se quitarán 2 formulario(s) que contienen datos. Si continuás, esos datos se perderán.');
  });

  it('translates date-conflict and missing-schedule guidance', () => {
    expect(service.translate('El departamento estará ocupado en las fechas seleccionadas por la reserva de Carla Méndez. Cambiá las fechas para continuar.', 'en'))
      .toBe('The apartment will be occupied on the selected dates by the reservation for Carla Méndez. Change the dates to continue.');
    expect(service.translate('Ingresá la hora de salida programada de esta reserva para comprobar el recambio.', 'en'))
      .toBe('Enter this reservation’s scheduled checkout time to check the turnover.');
  });
});