import { AutoFillService } from './auto-fill.service';

describe('AutoFillService', () => {
  it('generates tenant emails without accents and in a valid email format', () => {
    const service = new AutoFillService();
    const emailPattern = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

    for (let attempt = 0; attempt < 100; attempt++) {
      const email = service.autoFillTenant().email;

      expect(email).toMatch(emailPattern);
      expect(email).not.toMatch(/[^\x00-\x7F]/);
    }
  });

  it('generates check-in details with a payment between zero and the outstanding balance', () => {
    const service = new AutoFillService();

    for (let attempt = 0; attempt < 100; attempt++) {
      const data = service.autoFillCheckIn(1250.5);

      expect(data.fechaHoraCheckInReal).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      expect(data.montoPagadoEnCheckIn).toBeGreaterThanOrEqual(0);
      expect(data.montoPagadoEnCheckIn).toBeLessThanOrEqual(1250.5);
      expect(data.comentariosCheckIn.trim().length).toBeGreaterThan(0);
    }
  });
});