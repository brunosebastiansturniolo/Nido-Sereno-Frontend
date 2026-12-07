import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { environment } from '../../environments/environment';
import { StayService } from './stay.service';

describe('StayService', () => {
  let service: StayService;
  let httpTestingController: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(StayService);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTestingController.verify());

  it('updates the accumulated payment of a retroactive stay with the dedicated endpoint', () => {
    service.updateRetroactivePayment(42, { monto: 123.45 }).subscribe();

    const request = httpTestingController.expectOne(`${environment.apiUrl}/stays/42/retroactive-payment`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ monto: 123.45 });
    request.flush({ id: 42, montoPagadoRetroactivo: 123.45 });
  });
});