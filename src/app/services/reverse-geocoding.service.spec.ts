import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ReverseGeocodingService } from './reverse-geocoding.service';

describe('ReverseGeocodingService', () => {
  let service: ReverseGeocodingService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(ReverseGeocodingService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  it('formats the street, house number, locality and province from the map point', () => {
    let result: string | null | undefined;
    service.reverseGeocode(-41.1335, -71.3103).subscribe(address => result = address);

    const request = httpTesting.expectOne(request => request.url === 'https://nominatim.openstreetmap.org/reverse');
    expect(request.request.params.get('format')).toBe('jsonv2');
    expect(request.request.params.get('addressdetails')).toBe('1');
    expect(request.request.params.get('accept-language')).toBe('es');
    request.flush({
      address: {
        road: 'Av. Exequiel Bustillo',
        house_number: '1234',
        city: 'San Carlos de Bariloche',
        state: 'Río Negro',
        country: 'Argentina'
      }
    });

    expect(result).toBe('Av. Exequiel Bustillo 1234, San Carlos de Bariloche, Río Negro, Argentina');
  });

  it('uses the available place name when the map has no street details and caches the result', () => {
    let firstResult: string | null | undefined;
    service.reverseGeocode(-34.6037, -58.3816).subscribe(address => firstResult = address);
    httpTesting.expectOne(request => request.url === 'https://nominatim.openstreetmap.org/reverse')
      .flush({ display_name: 'Buenos Aires, Argentina' });

    let cachedResult: string | null | undefined;
    service.reverseGeocode(-34.6037, -58.3816).subscribe(address => cachedResult = address);

    expect(firstResult).toBe('Buenos Aires, Argentina');
    expect(cachedResult).toBe(firstResult);
    httpTesting.expectNone(request => request.url === 'https://nominatim.openstreetmap.org/reverse');
  });
});