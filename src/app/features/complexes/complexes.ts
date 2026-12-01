import { AfterViewInit, Component, ElementRef, inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, ReactiveFormsModule, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import * as L from 'leaflet';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, map, switchMap } from 'rxjs/operators';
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
  const hasAddress = typeof address === 'string' && address.trim().length > 0;
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
  return hasAddress || hasCoordinates ? null : { locationRequired: true };
}

@Component({
  selector: 'app-complexes',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ErrorModalComponent],
  templateUrl: './complexes.html',
  styleUrl: './complexes.css'
})
export class ComplexesComponent implements AfterViewInit, OnDestroy, OnInit {
  private fb = inject(FormBuilder);
  private complexService = inject(ComplexService);
  private autoFill = inject(AutoFillService);
  private reverseGeocoding = inject(ReverseGeocodingService);
  @ViewChild('locationMap') private locationMap?: ElementRef<HTMLDivElement>;

  private map?: L.Map;
  private marker?: L.CircleMarker;
  private readonly fallbackMapCenter: L.LatLngExpression = [-34.6037, -58.3816];
  private readonly locationSelections = new Subject<{
    latitud: number;
    longitud: number;
    requestId: number;
    addressEditVersion: number;
  }>();
  private locationSelectionSubscription?: Subscription;
  private addressSubscription?: Subscription;
  private reverseGeocodeRequestId = 0;
  private addressEditVersion = 0;

  complexes: ComplexResponse[] = [];
  loading = false;
  error = '';
  success = '';
  showErrorModal = false;
  errorMessage = '';
  locationStatus = 'Solicitando permiso para detectar tu ubicación…';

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
    this.locationSelectionSubscription = this.locationSelections.pipe(
      debounceTime(1000),
      switchMap(selection => this.reverseGeocoding.reverseGeocode(selection.latitud, selection.longitud).pipe(
        map(address => ({ selection, address }))
      ))
    ).subscribe(({ selection, address }) => {
      if (selection.requestId !== this.reverseGeocodeRequestId ||
          selection.addressEditVersion !== this.addressEditVersion) return;

      this.createForm.controls.ubicacion.setValue(address || MAP_LOCATION_LABEL, { emitEvent: false });
      this.locationStatus = address
        ? 'Dirección sugerida por OpenStreetMap. Revisala y editála si hace falta.'
        : 'No encontramos una calle para este punto. Se guardará el punto del mapa; también podés escribir una dirección.';
    });
    this.loadComplexs();
  }

  ngAfterViewInit(): void {
    this.initializeMap();
    this.requestCurrentLocation();
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.locationSelectionSubscription?.unsubscribe();
    this.addressSubscription?.unsubscribe();
    this.locationSelections.complete();
  }

  get selectedLocation(): { latitud: number; longitud: number } | null {
    const latitud = this.createForm.controls.latitud.value;
    const longitud = this.createForm.controls.longitud.value;
    return typeof latitud === 'number' && typeof longitud === 'number' ? { latitud, longitud } : null;
  }

  selectLocation(latitud: number, longitud: number, centerMap = false): void {
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return;

    const requestId = ++this.reverseGeocodeRequestId;
    this.createForm.patchValue({ latitud, longitud, ubicacion: MAP_LOCATION_LABEL }, { emitEvent: false });
    if (this.map) {
      const location = L.latLng(latitud, longitud);
      if (centerMap) this.map.setView(location, 15);
      if (this.marker) this.marker.setLatLng(location);
      else {
        this.marker = L.circleMarker(location, {
          radius: 9,
          color: '#174a35',
          weight: 3,
          fillColor: '#a8cf45',
          fillOpacity: 1
        }).addTo(this.map);
      }
    }
    this.locationStatus = centerMap
      ? 'Ubicación actual detectada. Buscando la dirección; podés ajustar el punto haciendo clic en el mapa.'
      : 'Punto seleccionado. Buscando la dirección…';
    this.locationSelections.next({ latitud, longitud, requestId, addressEditVersion: this.addressEditVersion });
  }

  onUseCurrentLocation(): void {
    this.locationStatus = 'Buscando tu ubicación…';
    this.requestCurrentLocation();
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
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    const formValue = this.createForm.getRawValue();
    const hasCoordinates = formValue.latitud !== null && formValue.longitud !== null;
    const request: ComplexRequest = {
      nombre: formValue.nombre ?? '',
      ubicacion: formValue.ubicacion?.trim() || (hasCoordinates ? MAP_LOCATION_LABEL : ''),
      descripcion: formValue.descripcion ?? '',
      latitud: hasCoordinates ? formValue.latitud : null,
      longitud: hasCoordinates ? formValue.longitud : null
    };
    this.error = '';
    this.success = '';
    this.complexService.createComplex(request).subscribe({
      next: () => {
        this.success = 'Complejo creado exitosamente.';
        this.loadComplexs();
        this.createForm.reset({
          nombre: '',
          ubicacion: '',
          descripcion: '',
          latitud: null,
          longitud: null
        });
        this.marker?.remove();
        this.marker = undefined;
        this.locationStatus = 'Escribí una ubicación o elegí un punto en el mapa.';
      },
      error: (err) => {
        this.errorMessage = this.extractErrorMessage(err);
        this.showErrorModal = true;
        console.error(err);
      }
    });
  }

  closeErrorModal(): void {
    this.showErrorModal = false;
    this.errorMessage = '';
  }

  onAutoFill(): void {
    const data = this.autoFill.autoFillComplex();
    this.createForm.patchValue(data);
  }

  private initializeMap(): void {
    const mapElement = this.locationMap?.nativeElement;
    if (!mapElement) return;

    this.map = L.map(mapElement, { scrollWheelZoom: false }).setView(this.fallbackMapCenter, 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(this.map);
    this.map.on('click', event => this.selectLocation(event.latlng.lat, event.latlng.lng));
  }

  private requestCurrentLocation(): void {
    if (!navigator.geolocation) {
      this.locationStatus = 'No se pudo detectar tu ubicación. Elegí el punto haciendo clic en el mapa.';
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => this.selectLocation(position.coords.latitude, position.coords.longitude, true),
      () => {
        this.locationStatus = 'No se pudo acceder a tu ubicación. Elegí el punto haciendo clic en el mapa.';
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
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
