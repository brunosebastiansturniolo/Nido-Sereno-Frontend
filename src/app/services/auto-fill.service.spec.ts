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
});