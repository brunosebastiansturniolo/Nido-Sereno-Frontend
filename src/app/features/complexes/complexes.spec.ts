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
  let updateComplexSpy: jasmine.Spy;
  let archiveComplexSpy: jasmine.Spy;
  let archiveStatusSpy: jasmine.Spy;
  let reverseGeocodeSpy: jasmine.Spy;
  let complexResponse: ComplexResponse;

  beforeEach(() => {
    const response: ComplexResponse = {
      id: 1,
      nombre: 'Complejo de prueba',
      ubicacion: 'Bariloche',
      descripcion: '',
      latitud: -41.1335,
      longitud: -71.3103
    };
    complexResponse = response;
    createComplexSpy = jasmine.createSpy('createComplex').and.returnValue(of(response));
    updateComplexSpy = jasmine.createSpy('updateComplex').and.returnValue(of(response));
    archiveComplexSpy = jasmine.createSpy('archiveComplex').and.returnValue(of(void 0));
    archiveStatusSpy = jasmine.createSpy('getArchiveStatus').and.returnValue(of({ departmentCount: 2 }));
    reverseGeocodeSpy = jasmine.createSpy('reverseGeocode').and.returnValue(of('Av. Exequiel Bustillo 1234'));

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ComplexService,
          useValue: {
            getMyComplexs: () => of([response]),
            createComplex: createComplexSpy,
            updateComplex: updateComplexSpy,
            archiveComplex: archiveComplexSpy,
            getArchiveStatus: archiveStatusSpy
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

  it('updates the selected complex without creating another one', () => {
    component.complexes = [complexResponse];
    (component as any).startEditingComplex(complexResponse);
    component.createForm.patchValue({
      nombre: 'Complejo actualizado',
      ubicacion: 'Nueva dirección',
      descripcion: 'Descripción actualizada',
      latitud: -41.2,
      longitud: -71.4
    });

    component.onCreate();

    expect(updateComplexSpy).toHaveBeenCalledWith(1, jasmine.objectContaining({
      nombre: 'Complejo actualizado',
      ubicacion: 'Nueva dirección',
      descripcion: 'Descripción actualizada',
      latitud: -41.2,
      longitud: -71.4
    }));
    expect(createComplexSpy).not.toHaveBeenCalled();
    expect((component as any).showComplexSuccessModal).toBeTrue();
    expect(component.editingComplexId).toBeNull();
    component.closeComplexSuccessModal();
    expect((component as any).showComplexSuccessModal).toBeFalse();
  });

  it('does not send an edit without a confirmed address and map point', () => {
    (component as any).startEditingComplex(complexResponse);
    component.createForm.patchValue({ ubicacion: '', latitud: null, longitud: null });

    component.onCreate();

    expect(updateComplexSpy).not.toHaveBeenCalled();
    expect(component.createForm.hasError('locationRequired')).toBeTrue();
    expect(component.createForm.controls.ubicacion.touched).toBeTrue();
  });

  it('preserves edits after a server error so the owner can retry', () => {
    updateComplexSpy.and.returnValue(throwError(() => ({
      status: 500,
      error: { error: 'No se pudieron guardar los cambios.' }
    })));
    (component as any).startEditingComplex(complexResponse);
    component.createForm.patchValue({
      nombre: 'Complejo actualizado',
      ubicacion: 'Nueva dirección',
      latitud: -41.2,
      longitud: -71.4
    });

    component.onCreate();

    expect(component.savingComplex).toBeFalse();
    expect(component.editingComplexId).toBe(1);
    expect(component.createForm.controls.nombre.value).toBe('Complejo actualizado');
    expect(component.showErrorModal).toBeTrue();
    expect(component.errorMessage).toBe('No se pudieron guardar los cambios.');
  });

  it('offers the available name suggestion when editing causes a duplicate', () => {
    updateComplexSpy.and.returnValue(throwError(() => ({
      status: 409,
      error: { error: 'Nombre no disponible', suggestedName: 'Complejo 2' }
    })));
    (component as any).startEditingComplex(complexResponse);
    component.createForm.patchValue({
      nombre: 'Complejo',
      ubicacion: 'Nueva dirección',
      latitud: -41.2,
      longitud: -71.4
    });

    component.onCreate();

    expect((component as any).showDuplicateNameModal).toBeTrue();
    expect((component as any).suggestedComplexName).toBe('Complejo 2');
    component.useSuggestedComplexName();
    expect(component.createForm.controls.nombre.value).toBe('Complejo 2');
    expect(component.editingComplexId).toBe(1);
  });

  it('shows update progress and ignores repeated submissions while the request is pending', () => {
    const pendingUpdate = new Subject<ComplexResponse>();
    updateComplexSpy.and.returnValue(pendingUpdate.asObservable());
    (component as any).startEditingComplex(complexResponse);
    component.createForm.patchValue({
      nombre: 'Complejo actualizado',
      ubicacion: 'Nueva dirección',
      latitud: -41.2,
      longitud: -71.4
    });

    component.onCreate();
    component.onCreate();

    expect(component.savingComplex).toBeTrue();
    expect(updateComplexSpy).toHaveBeenCalledTimes(1);
    pendingUpdate.next(complexResponse);
    pendingUpdate.complete();
    expect(component.savingComplex).toBeFalse();
  });

  it('archives a complex only after the owner confirms the combined archive', () => {
    component.complexes = [complexResponse];
    (component as any).openArchiveConfirmation(complexResponse);

    expect(archiveComplexSpy).not.toHaveBeenCalled();
    expect((component as any).showArchiveConfirmation).toBeTrue();

    (component as any).confirmArchive();

    expect(archiveComplexSpy).toHaveBeenCalledWith(1);
    expect(component.complexes).toEqual([]);
  });

  it('asks before discarding dirty edits and lets the owner resume or discard them', () => {
    (component as any).startEditingComplex(complexResponse);
    component.createForm.controls.nombre.setValue('Nombre modificado');
    component.createForm.controls.nombre.markAsDirty();

    component.cancelEditingComplex();
    expect((component as any).showCancelEditConfirmation).toBeTrue();

    (component as any).continueEditingComplex();
    expect(component.editingComplexId).toBe(1);
    expect(component.createForm.controls.nombre.value).toBe('Nombre modificado');

    component.cancelEditingComplex();
    (component as any).discardComplexChanges();
    expect(component.editingComplexId).toBeNull();
    expect(component.createForm.controls.nombre.value).toBe('');
  });

  it('keeps the complex listed and explains when the backend blocks its archive', () => {
    archiveComplexSpy.and.returnValue(throwError(() => ({
      status: 409,
      error: { error: 'No se puede archivar el complejo porque tiene reservas activas o estadías en curso.' }
    })));
    component.complexes = [complexResponse];
    (component as any).openArchiveConfirmation(complexResponse);

    (component as any).confirmArchive();

    expect(component.complexes).toEqual([complexResponse]);
    expect(component.showErrorModal).toBeTrue();
    expect(component.errorMessage).toContain('reservas activas');
    expect((component as any).showArchiveConfirmation).toBeFalse();
  });

  it('does not ask for archive confirmation when the preflight finds active reservations or stays', () => {
    archiveStatusSpy.and.returnValue(throwError(() => ({
      status: 409,
      error: { error: 'No se puede archivar el complejo porque tiene reservas activas o estadías en curso.' }
    })));
    component.complexes = [complexResponse];

    (component as any).openArchiveConfirmation(complexResponse);

    expect(archiveStatusSpy).toHaveBeenCalledWith(1);
    expect((component as any).showArchiveConfirmation).toBeFalse();
    expect(component.showErrorModal).toBeTrue();
    expect(component.errorMessage).toContain('estadías en curso');
    expect(archiveComplexSpy).not.toHaveBeenCalled();
  });

  it('offers editing the complex instead of archiving its departments', () => {
    component.complexes = [complexResponse];
    (component as any).openArchiveConfirmation(complexResponse);

    (component as any).editComplexInsteadOfArchiving();

    expect(archiveComplexSpy).not.toHaveBeenCalled();
    expect((component as any).showArchiveConfirmation).toBeFalse();
    expect(component.editingComplexId).toBe(1);
    expect(component.createForm.controls.nombre.value).toBe(complexResponse.nombre);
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
    expect(component.locationStatus).toContain('confirmá un punto');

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