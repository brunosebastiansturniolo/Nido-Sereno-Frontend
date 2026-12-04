import { FormBuilder } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AutoFillService } from '../../services/auto-fill.service';
import { ComplexService } from '../../services/complex.service';
import { ReverseGeocodingService } from '../../services/reverse-geocoding.service';
import { ComplexResponse } from '../../models/complex.models';
import { ComplexesComponent } from './complexes';

describe('ComplexesComponent complex creation and location selection', () => {
  let component: ComplexesComponent;
  let createComplexSpy: jasmine.Spy;
  let reverseGeocodeSpy: jasmine.Spy;

  beforeEach(() => {
    const response: ComplexResponse = {
      id: 1,
      nombre: 'Complejo de prueba',
      ubicacion: 'Bariloche',
      descripcion: '',
      latitud: -41.1335,
      longitud: -71.3103
    };
    createComplexSpy = jasmine.createSpy('createComplex').and.returnValue(of(response));
    reverseGeocodeSpy = jasmine.createSpy('reverseGeocode').and.returnValue(of('Av. Exequiel Bustillo 1234'));

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ComplexService,
          useValue: {
            getMyComplexs: () => of([response]),
            createComplex: createComplexSpy
          }
        },
        { provide: ReverseGeocodingService, useValue: { reverseGeocode: reverseGeocodeSpy } },
        { provide: AutoFillService, useValue: { autoFillComplex: () => ({}) } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ComplexesComponent());
    component.ngOnInit();
  });

  it('requires both a typed address and a selected map point', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Dirección manual' });

    component.onCreate();

    expect(createComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.hasError('locationRequired')).toBeTrue();
  });

  it('requires a written address even when a map point is selected', () => {
    component.createForm.patchValue({ nombre: 'Complejo', latitud: -41.1335, longitud: -71.3103 });

    component.onCreate();

    expect(createComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.hasError('locationRequired')).toBeTrue();
  });

  it('creates a complex with a manual address and confirmed map coordinates', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Calle Mitre 200, Bariloche' });
    component.createForm.patchValue({ latitud: -41.1335, longitud: -71.3103 });

    component.onCreate();

    expect(createComplexSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      ubicacion: 'Calle Mitre 200, Bariloche',
      latitud: -41.1335,
      longitud: -71.3103
    }));
  });

  it('does not treat the map placeholder as a written address', () => {
    reverseGeocodeSpy.and.returnValue(of(null));
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.createForm.controls.nombre.setValue('Complejo');
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);
    component.confirmLocation();

    component.onCreate();

    expect(createComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.hasError('locationRequired')).toBeTrue();
  });

  it('shows a dedicated duplicate-name modal with the backend suggestion', () => {
    createComplexSpy.and.returnValue(throwError(() => ({
      status: 409,
      error: {
        error: 'Ese nombre no está disponible. Probá con: Bosque 4',
        suggestedName: 'Bosque 4'
      }
    })));
    component.createForm.patchValue({ nombre: 'Bosque 3', ubicacion: 'Bariloche', latitud: -41.1335, longitud: -71.3103 });

    component.onCreate();

    expect(component.showDuplicateNameModal).toBeTrue();
    expect(component.suggestedComplexName).toBe('Bosque 4');
    expect(component.duplicateNameMessage).toBe('Ese nombre no está disponible. Probá con: Bosque 4');
    expect(component.duplicateNameMessage).not.toContain('propietarios');
    expect(component.showErrorModal).toBeFalse();
  });

  it('uses the suggested complex name when chosen in the duplicate-name modal', () => {
    component.showDuplicateNameModal = true;
    component.suggestedComplexName = 'Bosque 4';
    component.createForm.controls.nombre.setValue('Bosque 3');

    component.useSuggestedComplexName();

    expect(component.createForm.controls.nombre.value).toBe('Bosque 4');
    expect(component.showDuplicateNameModal).toBeFalse();
  });

  it('removes the map point without changing the address and blocks creation', () => {
    component.createForm.patchValue({
      nombre: 'Complejo',
      ubicacion: 'Dirección corregida a mano',
      latitud: -41.1335,
      longitud: -71.3103
    });

    component.removeSelectedMapLocation();
    expect(component.createForm.controls.ubicacion.value).toBe('Dirección corregida a mano');
    expect(component.selectedLocation).toBeNull();
    expect(component.locationStatus).toContain('Solo se guardará la dirección escrita');

    component.onCreate();
    expect(createComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.hasError('locationRequired')).toBeTrue();
  });

  it('fills in the suggested address after a map point is selected', () => {
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);

    expect(component.createForm.controls.latitud.value).toBeNull();
    expect(component.createForm.controls.longitud.value).toBeNull();
    component.confirmLocation();

    expect(reverseGeocodeSpy).toHaveBeenCalledWith(-41.1335, -71.3103);
    expect(component.createForm.controls.ubicacion.value).toBe('Av. Exequiel Bustillo 1234');
    expect(component.isResolvingLocation).toBeFalse();
  });

  it('shows loading and prevents another map selection until the address is resolved', () => {
    const pendingAddress = new Subject<string | null>();
    reverseGeocodeSpy.and.returnValue(pendingAddress.asObservable());
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);

    component.confirmLocation();

    expect(component.isResolvingLocation).toBeTrue();
    expect(component.locationStatus).toBe('Cargando ubicación...');
    component.openLocationMap();
    expect(component.isLocationModalOpen).toBeFalse();

    pendingAddress.next('Av. Exequiel Bustillo 1234');
    pendingAddress.complete();

    expect(component.isResolvingLocation).toBeFalse();
    expect(component.createForm.controls.ubicacion.value).toBe('Av. Exequiel Bustillo 1234');
  });

  it('discards the provisional map point when the map is cancelled', () => {
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.createForm.controls.ubicacion.setValue('Dirección manual');

    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);
    component.closeLocationMap();

    expect(component.createForm.controls.ubicacion.value).toBe('Dirección manual');
    expect(component.createForm.controls.latitud.value).toBeNull();
    expect(component.createForm.controls.longitud.value).toBeNull();
  });

  it('does not replace a manually corrected address with a pending map suggestion', () => {
    const pendingAddress = new Subject<string | null>();
    reverseGeocodeSpy.and.returnValue(pendingAddress.asObservable());
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);
    component.confirmLocation();
    component.createForm.controls.ubicacion.setValue('Dirección corregida a mano');

    pendingAddress.next('Av. Exequiel Bustillo 1234');
    pendingAddress.complete();

    expect(component.createForm.controls.ubicacion.value).toBe('Dirección corregida a mano');
    expect(component.isResolvingLocation).toBeFalse();
  });

  it('explains when the browser denies geolocation and leaves manual map selection available', () => {
    const geolocationSpy = spyOn(navigator.geolocation, 'getCurrentPosition');
    component.openLocationMap();

    const errorCallback = geolocationSpy.calls.mostRecent().args[1];
    expect(errorCallback).toBeDefined();
    errorCallback?.({ code: 1, message: 'Permission denied' } as GeolocationPositionError);

    expect(component.isLocating).toBeFalse();
    expect(component.mapStatus).toContain('Revisá el permiso del sitio');
    expect(component.isLocationModalOpen).toBeTrue();
  });

  it('does not request browser geolocation more than once while the first request is pending', () => {
    const geolocationSpy = spyOn(navigator.geolocation, 'getCurrentPosition');
    component.openLocationMap();
    component.onUseCurrentLocation();

    expect(geolocationSpy).toHaveBeenCalledTimes(1);
    expect(component.isLocating).toBeTrue();
  });

  it('sends the selected map coordinates when creating a complex', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Bariloche' });
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);
    component.confirmLocation();

    component.onCreate();

    expect(createComplexSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      nombre: 'Complejo',
      ubicacion: 'Av. Exequiel Bustillo 1234',
      latitud: -41.1335,
      longitud: -71.3103
    }));
  });
});