import { FormBuilder } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AutoFillService } from '../../services/auto-fill.service';
import { ComplexService } from '../../services/complex.service';
import { ComplexResponse } from '../../models/complex.models';
import { ComplexesComponent } from './complexes';

describe('ComplexesComponent location selection', () => {
  let component: ComplexesComponent;
  let createComplexSpy: jasmine.Spy;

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
        { provide: AutoFillService, useValue: { autoFillComplex: () => ({}) } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ComplexesComponent());
    component.ngOnInit();
  });

  it('requires a selected map location before creating a complex', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Bariloche' });

    component.onCreate();

    expect(createComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.controls.latitud.hasError('required')).toBeTrue();
    expect(component.createForm.controls.longitud.hasError('required')).toBeTrue();
  });

  it('sends the selected map coordinates when creating a complex', () => {
    component.createForm.patchValue({ nombre: 'Complejo', ubicacion: 'Bariloche' });
    component.selectLocation(-41.1335, -71.3103);

    component.onCreate();

    expect(createComplexSpy).toHaveBeenCalledWith(jasmine.objectContaining({
      nombre: 'Complejo',
      ubicacion: 'Bariloche',
      latitud: -41.1335,
      longitud: -71.3103
    }));
  });
});