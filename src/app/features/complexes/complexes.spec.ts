import { FormBuilder } from '@angular/forms';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { AutoFillService } from '../../services/auto-fill.service';
import { ComplexService } from '../../services/complex.service';
import { ReverseGeocodingService } from '../../services/reverse-geocoding.service';
import { ComplexResponse } from '../../models/complex.models';
import { ComplexesComponent } from './complexes';

describe('ComplexesComponent location selection', () => {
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

  it('requires either a typed address or a selected map point', () => {
    component.createForm.patchValue({ nombre: 'Complejo' });

    component.onCreate();

    expect(createComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.hasError('locationRequired')).toBeTrue();
  });

  it('creates a complex with a manually entered address and no coordinates', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Calle Mitre 200, Bariloche' });

    component.onCreate();

    expect(createComplexSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      ubicacion: 'Calle Mitre 200, Bariloche',
      latitud: null,
      longitud: null
    }));
  });

  it('fills in the suggested address after a map point is selected', fakeAsync(() => {
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);

    expect(component.createForm.controls.latitud.value).toBeNull();
    expect(component.createForm.controls.longitud.value).toBeNull();
    component.confirmLocation();

    tick(1000);

    expect(reverseGeocodeSpy).toHaveBeenCalledWith(-41.1335, -71.3103);
    expect(component.createForm.controls.ubicacion.value).toBe('Av. Exequiel Bustillo 1234');
  }));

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

  it('does not replace a manually corrected address with a pending map suggestion', fakeAsync(() => {
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);
    component.confirmLocation();
    component.createForm.controls.ubicacion.setValue('Dirección corregida a mano');

    tick(1000);

    expect(component.createForm.controls.ubicacion.value).toBe('Dirección corregida a mano');
  }));

  it('sends the selected map coordinates when creating a complex', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Bariloche' });
    spyOn(navigator.geolocation, 'getCurrentPosition').and.stub();
    component.openLocationMap();
    component.updateDraftLocation(-41.1335, -71.3103);
    component.confirmLocation();

    component.onCreate();

    expect(createComplexSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      nombre: 'Complejo',
      ubicacion: 'Ubicación seleccionada en el mapa',
      latitud: -41.1335,
      longitud: -71.3103
    }));
  });
});