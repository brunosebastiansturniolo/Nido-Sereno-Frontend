import { Component, ElementRef, HostListener, inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, ReactiveFormsModule, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import * as L from 'leaflet';
import { of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { ComplexService } from '../../services/complex.service';
import { AutoFillService } from '../../services/auto-fill.service';
import { ReverseGeocodingService } from '../../services/reverse-geocoding.service';
import { ComplexRequest, ComplexResponse } from '../../models/complex.models';
import { ErrorModalComponent } from '../../shared/error-modal/error-modal';

const MAP_LOCATION_LABEL = 'Ubicación seleccionada en el mapa';

function locationRequiredValidator(control: AbstractControl): ValidationErrors | null {
  const address = control.get('ubicacion')?.value;
  const latitude = control.get('latitud')?.value;
  const longitude = control.get('longitud')?.value;
  const writtenAddress = typeof address === 'string' ? address.trim() : '';
  const hasAddress = writtenAddress.length > 0 && writtenAddress !== MAP_LOCATION_LABEL;
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
  return hasAddress && hasCoordinates ? null : { locationRequired: true };
}

@Component({
  selector: 'app-complexes',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ErrorModalComponent],
  templateUrl: './complexes.html',
  styleUrl: './complexes.css'
})
export class ComplexesComponent implements OnDestroy, OnInit {
  private fb = inject(FormBuilder);
  private complexService = inject(ComplexService);
  private autoFill = inject(AutoFillService);
  private reverseGeocoding = inject(ReverseGeocodingService);
  @ViewChild('locationMap')
  set locationMap(element: ElementRef<HTMLDivElement> | undefined) {
    if (element && this.isLocationModalOpen) this.initializeMap(element.nativeElement);
  }

  private map?: L.Map;
  private draftMarker?: L.CircleMarker;
  private readonly fallbackMapCenter: L.LatLngExpression = [-34.6037, -58.3816];
  private reverseGeocodeSubscription?: Subscription;
  private addressSubscription?: Subscription;
  private reverseGeocodeRequestId = 0;
  private addressEditVersion = 0;
  private currentLocationRequestId = 0;

  complexes: ComplexResponse[] = [];
  loading = false;
  error = '';
  success = '';
  showErrorModal = false;
  errorMessage = '';
  savingComplex = false;
  editingComplexId: number | null = null;
  showComplexSuccessModal = false;
  showCancelEditConfirmation = false;
  showArchiveConfirmation = false;
  archiveTarget: ComplexResponse | null = null;
  archiveCheckingId: number | null = null;
  archiveDepartmentCount = 0;
  archivingComplexId: number | null = null;
  showDuplicateNameModal = false;
  duplicateNameMessage = '';
  suggestedComplexName = '';
  isLocationModalOpen = false;
  isResolvingLocation = false;
  isLocating = false;
  draftLocation: { latitud: number; longitud: number } | null = null;
  locationStatus = 'Escribí una dirección y confirmá un punto en el mapa.';
  mapStatus = '';
  mapTileStatus = '';

  createForm = this.fb.group({
    nombre: ['', Validators.required],
    ubicacion: [''],
    descripcion: [''],
    latitud: [null as number | null, [Validators.min(-90), Validators.max(90)]],
    longitud: [null as number | null, [Validators.min(-180), Validators.max(180)]]
  }, { validators: [locationRequiredValidator] });

  ngOnInit(): void {
    this.addressSubscription = this.createForm.controls.ubicacion.valueChanges.subscribe(() => {
      this.addressEditVersion++;
    });
    this.loadComplexs();
  }

  ngOnDestroy(): void {
    this.removeMap();
    this.reverseGeocodeSubscription?.unsubscribe();
    this.addressSubscription?.unsubscribe();
  }

  get selectedLocation(): { latitud: number; longitud: number } | null {
    const latitud = this.createForm.controls.latitud.value;
    const longitud = this.createForm.controls.longitud.value;
    return typeof latitud === 'number' && typeof longitud === 'number' ? { latitud, longitud } : null;
  }

  removeSelectedMapLocation(): void {
    if (this.isResolvingLocation) return;
    this.createForm.patchValue({ latitud: null, longitud: null }, { emitEvent: false });
    this.locationStatus = 'Punto de mapa quitado. Para crear el complejo, seleccioná y confirmá un punto.';
  }

  openLocationMap(): void {
    if (this.isResolvingLocation) return;
    this.draftLocation = this.selectedLocation;
    this.isLocationModalOpen = true;
    this.mapStatus = this.draftLocation
      ? 'Ajustá el punto si hace falta y confirmá para guardar los cambios.'
      : 'Buscando tu ubicación; también podés mover el mapa manualmente.';

    if (!this.draftLocation) this.requestCurrentLocation();
  }

  closeLocationMap(): void {
    this.isLocationModalOpen = false;
    this.currentLocationRequestId++;
    this.isLocating = false;
    this.removeMap();
    this.draftLocation = null;
  }

  confirmLocation(): void {
    if (!this.draftLocation || this.isResolvingLocation) return;
    const { latitud, longitud } = this.draftLocation;
    const requestId = ++this.reverseGeocodeRequestId;
    const addressEditVersion = this.addressEditVersion;
    this.createForm.patchValue({ latitud, longitud, ubicacion: MAP_LOCATION_LABEL }, { emitEvent: false });
    this.isResolvingLocation = true;
    this.locationStatus = 'Cargando ubicación...';
    this.closeLocationMap();
    this.reverseGeocodeSubscription?.unsubscribe();
    this.reverseGeocodeSubscription = this.reverseGeocoding.reverseGeocode(latitud, longitud).pipe(
      timeout({ first: 15000 }),
      catchError(() => of(null))
    ).subscribe(address => {
      if (requestId !== this.reverseGeocodeRequestId) return;
      this.isResolvingLocation = false;
      if (addressEditVersion !== this.addressEditVersion) {
        this.locationStatus = 'Dirección editada manualmente; se conservará el texto ingresado.';
        return;
      }

      this.createForm.controls.ubicacion.setValue(address || MAP_LOCATION_LABEL, { emitEvent: false });
      this.locationStatus = address
        ? 'Dirección sugerida por OpenStreetMap. Revisala y editála si hace falta.'
        : 'No encontramos una calle para este punto. Se guardará el punto del mapa; también podés escribir una dirección.';
    });
  }

  updateDraftLocation(latitud: number, longitud: number, centerMap = false): void {
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return;
    if (!centerMap && this.isLocating) {
      this.currentLocationRequestId++;
      this.isLocating = false;
    }

    this.draftLocation = { latitud, longitud };
    if (this.map) {
      const location = L.latLng(latitud, longitud);
      if (centerMap) this.map.setView(location, 15);
      if (this.draftMarker) this.draftMarker.setLatLng(location);
      else {
        this.draftMarker = L.circleMarker(location, {
          radius: 9,
          color: '#174a35',
          weight: 3,
          fillColor: '#a8cf45',
          fillOpacity: 1
        }).addTo(this.map);
      }
    }
    const coordinates = `${latitud.toFixed(5)}, ${longitud.toFixed(5)}`;
    this.mapStatus = centerMap
      ? `Ubicación actual encontrada: ${coordinates}. Confirmá para guardarla o elegí otro punto.`
      : `Punto seleccionado: ${coordinates}. Confirmá para guardarlo.`;
  }

  onUseCurrentLocation(): void {
    if (this.isLocating) return;
    this.mapStatus = 'Buscando tu ubicación…';
    this.requestCurrentLocation();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isLocationModalOpen) {
      this.closeLocationMap();
    } else if (this.showCancelEditConfirmation) {
      this.continueEditingComplex();
    } else if (this.showArchiveConfirmation) {
      this.closeArchiveConfirmation();
    }
  }

  loadComplexs(): void {
    this.loading = true;
    this.complexService.getMyComplexs().subscribe({
      next: (data) => {
        this.complexes = data;
        this.loading = false;
      },
      error: (err) => {
        console.error(err);
        this.loading = false;
      }
    });
  }

  onCreate(): void {
    if (this.savingComplex || this.archivingComplexId !== null) return;
    if (this.isResolvingLocation) return;
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    const formValue = this.createForm.getRawValue();
    const request: ComplexRequest = {
      nombre: formValue.nombre ?? '',
      ubicacion: formValue.ubicacion?.trim() ?? '',
      descripcion: formValue.descripcion ?? '',
      latitud: formValue.latitud,
      longitud: formValue.longitud
    };
    this.error = '';
    this.success = '';
    this.savingComplex = true;
    const editingId = this.editingComplexId;
    const saveRequest = editingId === null
      ? this.complexService.createComplex(request)
      : this.complexService.updateComplex(editingId, request);
    saveRequest.subscribe({
      next: savedComplex => {
        this.savingComplex = false;
        if (editingId === null) {
          this.success = 'Complejo creado exitosamente.';
          this.loadComplexs();
          this.resetComplexForm();
        } else {
          this.complexes = this.complexes.map(complex => complex.id === editingId ? savedComplex : complex);
          this.resetComplexForm();
          this.showComplexSuccessModal = true;
        }
      },
      error: (err) => {
        this.savingComplex = false;
        if (err.status === 409 && typeof err.error?.suggestedName === 'string') {
          this.duplicateNameMessage = err.error.error || 'Ese nombre no está disponible. Probá con la sugerencia.';
          this.suggestedComplexName = err.error.suggestedName;
          this.showDuplicateNameModal = true;
          return;
        }
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  startEditingComplex(complex: ComplexResponse): void {
    if (this.savingComplex || this.archiveCheckingId !== null || this.archivingComplexId !== null) return;
    this.cancelAddressResolution();
    this.editingComplexId = complex.id;
    this.createForm.reset({
      nombre: complex.nombre,
      ubicacion: complex.ubicacion,
      descripcion: complex.descripcion ?? '',
      latitud: complex.latitud,
      longitud: complex.longitud
    }, { emitEvent: false });
    this.createForm.markAsPristine();
    this.createForm.markAsUntouched();
    this.draftMarker?.remove();
    this.draftMarker = undefined;
    this.draftLocation = null;
    this.locationStatus = 'Revisá la dirección y el punto confirmado; ambos son obligatorios para guardar.';
  }

  cancelEditingComplex(): void {
    if (this.editingComplexId === null || this.savingComplex) return;
    if (this.createForm.dirty) {
      this.showCancelEditConfirmation = true;
      return;
    }
    this.discardComplexChanges();
  }

  continueEditingComplex(): void {
    this.showCancelEditConfirmation = false;
  }

  discardComplexChanges(): void {
    this.showCancelEditConfirmation = false;
    this.resetComplexForm();
    document.getElementById('complex-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  closeComplexSuccessModal(): void {
    this.showComplexSuccessModal = false;
    document.getElementById('complex-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  openArchiveConfirmation(complex: ComplexResponse): void {
    if (this.savingComplex || this.archiveCheckingId !== null || this.archivingComplexId !== null || this.editingComplexId !== null) return;
    this.archiveTarget = complex;
    this.archiveCheckingId = complex.id;
    this.complexService.getArchiveStatus(complex.id).subscribe({
      next: archiveStatus => {
        if (this.archiveCheckingId !== complex.id) return;
        this.archiveCheckingId = null;
        this.archiveDepartmentCount = archiveStatus.departmentCount;
        this.showArchiveConfirmation = true;
      },
      error: err => {
        if (this.archiveCheckingId !== complex.id) return;
        this.archiveCheckingId = null;
        this.archiveTarget = null;
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
      }
    });
  }

  closeArchiveConfirmation(): void {
    if (this.archiveCheckingId !== null || this.archivingComplexId !== null) return;
    this.showArchiveConfirmation = false;
    this.archiveTarget = null;
    this.archiveDepartmentCount = 0;
  }

  editComplexInsteadOfArchiving(): void {
    const complex = this.archiveTarget;
    if (!complex || this.archivingComplexId !== null) return;
    this.closeArchiveConfirmation();
    this.startEditingComplex(complex);
  }

  confirmArchive(): void {
    if (!this.archiveTarget || this.archiveCheckingId !== null || this.archivingComplexId !== null) return;
    const complex = this.archiveTarget;
    this.archivingComplexId = complex.id;
    this.complexService.archiveComplex(complex.id).subscribe({
      next: () => {
        this.complexes = this.complexes.filter(item => item.id !== complex.id);
        this.success = this.archiveDepartmentCount > 0
          ? `El complejo "${complex.nombre}" y sus departamentos se archivaron. El historial se conservó.`
          : `El complejo "${complex.nombre}" se archivó. El historial se conservó.`;
        this.archivingComplexId = null;
        this.showArchiveConfirmation = false;
        this.archiveTarget = null;
        this.archiveDepartmentCount = 0;
      },
      error: err => {
        this.archivingComplexId = null;
        this.closeArchiveConfirmation();
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
      }
    });
  }

  private resetComplexForm(): void {
    this.cancelAddressResolution();
    this.editingComplexId = null;
    this.createForm.reset({
      nombre: '',
      ubicacion: '',
      descripcion: '',
      latitud: null,
      longitud: null
    }, { emitEvent: false });
    this.draftMarker?.remove();
    this.draftMarker = undefined;
    this.draftLocation = null;
    this.locationStatus = 'Escribí una dirección y confirmá un punto en el mapa.';
  }

  private cancelAddressResolution(): void {
    this.reverseGeocodeRequestId++;
    this.reverseGeocodeSubscription?.unsubscribe();
    this.reverseGeocodeSubscription = undefined;
    this.isResolvingLocation = false;
    this.closeLocationMap();
  }

  closeErrorModal(): void {
    this.showErrorModal = false;
    this.errorMessage = '';
  }

  closeDuplicateNameModal(): void {
    this.showDuplicateNameModal = false;
    this.duplicateNameMessage = '';
    this.suggestedComplexName = '';
  }

  useSuggestedComplexName(): void {
    if (!this.suggestedComplexName) return;
    this.createForm.controls.nombre.setValue(this.suggestedComplexName);
    this.closeDuplicateNameModal();
  }

  onAutoFill(): void {
    if (this.isResolvingLocation) return;
    const data = this.autoFill.autoFillComplex();
    this.createForm.patchValue(data);
  }

  private initializeMap(mapElement: HTMLDivElement): void {
    this.removeMap();
    const initialLocation = this.draftLocation;
    this.map = L.map(mapElement, { scrollWheelZoom: false }).setView(
      initialLocation ? [initialLocation.latitud, initialLocation.longitud] : this.fallbackMapCenter,
      initialLocation ? 15 : 5
    );
    this.mapTileStatus = 'Cargando mapa...';
    let tileLoadFailed = false;
    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      updateWhenZooming: false,
      updateWhenIdle: true,
      keepBuffer: 3,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    tileLayer.on('loading', () => {
      tileLoadFailed = false;
      this.mapTileStatus = 'Cargando mapa...';
    });
    tileLayer.on('load', () => {
      if (!tileLoadFailed) this.mapTileStatus = '';
    });
    tileLayer.on('tileerror', () => {
      tileLoadFailed = true;
      this.mapTileStatus = 'Algunas partes del mapa no se pudieron cargar; podés seguir eligiendo el punto.';
    });
    tileLayer.addTo(this.map);
    this.map.on('click', event => this.updateDraftLocation(event.latlng.lat, event.latlng.lng));
    if (initialLocation) this.updateDraftLocation(initialLocation.latitud, initialLocation.longitud);
    setTimeout(() => this.map?.invalidateSize(), 100);
  }

  private requestCurrentLocation(): void {
    if (!window.isSecureContext) {
      this.isLocating = false;
      this.mapStatus = 'El navegador solo permite ubicación en HTTPS o localhost. Elegí el punto manualmente en el mapa.';
      return;
    }

    if (!navigator.geolocation) {
      this.isLocating = false;
      this.mapStatus = 'No se pudo detectar tu ubicación. Elegí el punto haciendo clic en el mapa.';
      return;
    }

    const requestId = ++this.currentLocationRequestId;
    this.isLocating = true;
    navigator.geolocation.getCurrentPosition(
      position => {
        if (requestId !== this.currentLocationRequestId) return;
        this.isLocating = false;
        if (!this.isLocationModalOpen) return;
        this.updateDraftLocation(position.coords.latitude, position.coords.longitude, true);
      },
      error => {
        if (requestId !== this.currentLocationRequestId) return;
        this.isLocating = false;
        if (error.code === 1) {
          this.mapStatus = 'El navegador no permitió acceder a tu ubicación. Revisá el permiso del sitio o elegí el punto manualmente.';
        } else if (error.code === 3) {
          this.mapStatus = 'La búsqueda de ubicación tardó demasiado. Podés volver a intentarlo o elegir el punto manualmente.';
        } else {
          this.mapStatus = 'No se pudo obtener tu ubicación. Comprobá el servicio de ubicación o elegí el punto manualmente.';
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  private removeMap(): void {
    this.map?.remove();
    this.map = undefined;
    this.draftMarker = undefined;
  }

  private extractErrorMessage(err: any): string {
    const body = err.error;
    if (body?.validationErrors && Array.isArray(body.validationErrors) && body.validationErrors.length > 0) {
      return body.validationErrors.join('. ');
    }
    if (body?.businessErrorDescription) {
      return body.businessErrorDescription;
    }
    if (body?.error) {
      return body.error;
    }
    if (body?.message) {
      return body.message;
    }
    return 'Error de servidor. Verificá los datos e intentá de nuevo.';
  }
}
