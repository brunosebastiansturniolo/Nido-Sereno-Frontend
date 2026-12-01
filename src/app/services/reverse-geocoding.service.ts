import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';

interface ReverseGeocodingResponse {
  display_name?: string;
  address?: Record<string, string>;
}

@Injectable({ providedIn: 'root' })
export class ReverseGeocodingService {
  private http = inject(HttpClient);
  private readonly endpoint = 'https://nominatim.openstreetmap.org/reverse';
  private readonly cache = new Map<string, string | null>();

  reverseGeocode(latitude: number, longitude: number): Observable<string | null> {
    const cacheKey = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
    if (this.cache.has(cacheKey)) return of(this.cache.get(cacheKey) ?? null);

    return this.http.get<ReverseGeocodingResponse>(this.endpoint, {
      params: {
        format: 'jsonv2',
        lat: latitude,
        lon: longitude,
        zoom: 18,
        addressdetails: 1,
        'accept-language': 'es'
      }
    }).pipe(
      map(response => this.formatAddress(response)),
      tap(address => this.cache.set(cacheKey, address)),
      catchError(() => {
        this.cache.set(cacheKey, null);
        return of(null);
      })
    );
  }

  private formatAddress(response: ReverseGeocodingResponse): string | null {
    const address = response.address;
    if (!address) return response.display_name?.trim() || null;

    const road = address['road'] || address['pedestrian'] || address['residential'];
    if (!road) return response.display_name?.trim() || null;

    const street = [road, address['house_number']].filter(Boolean).join(' ');
    const locality = address['city'] || address['town'] || address['village'] || address['municipality'];
    return [street, locality, address['state'], address['country']]
      .filter((part, index, parts): part is string => Boolean(part) && parts.indexOf(part) === index)
      .join(', ');
  }
}