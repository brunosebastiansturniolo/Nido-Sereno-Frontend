import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ClassificationResponse, TenantResponse } from '../../models/tenant.models';
import { TenantService } from '../../services/tenant.service';
import { TenantsComponent } from './tenants';

describe('TenantsComponent history and search', () => {
  let component: TenantsComponent;
  let tenantService: jasmine.SpyObj<TenantService>;

  const tenant: TenantResponse = {
    id: 17,
    documentNumber: '123456789',
    firstName: 'Ana',
    lastName: 'Pérez',
    email: 'ana@example.com',
    phoneNumber: '099123456',
    dateOfBirth: '1990-04-15',
    averageScore: 4.5
  };

  const classification: ClassificationResponse = {
    id: 31,
    score: 5,
    reviewComment: 'Buena estadía',
    date: '2026-12-01T10:00:00',
    stayId: 44,
    tenantName: 'Ana Pérez'
  };

  beforeEach(() => {
    tenantService = jasmine.createSpyObj<TenantService>('TenantService', [
      'getMyTenants',
      'getTenantClassifications'
    ]);
    tenantService.getMyTenants.and.returnValue(of([tenant]));
    tenantService.getTenantClassifications.and.returnValue(of([classification]));

    TestBed.configureTestingModule({
      providers: [{ provide: TenantService, useValue: tenantService }, provideRouter([])]
    });
    component = TestBed.runInInjectionContext(() => new TenantsComponent());
  });

  it('loads the owner tenant history without search filters on initialization', () => {
    component.ngOnInit();

    expect(tenantService.getMyTenants).toHaveBeenCalledOnceWith(undefined, undefined);
    expect(component.tenants).toEqual([tenant]);
    expect(component.loading).toBeFalse();
  });

  it('forwards partial document and name search values to the owner history service', () => {
    component.searchDocument = '345';
    component.searchName = 'Ana Pérez';

    component.onSearch();

    expect(tenantService.getMyTenants).toHaveBeenCalledOnceWith('345', 'Ana Pérez');
    expect(component.tenants).toEqual([tenant]);
  });

  it('clears both filters and reloads the full owner history', () => {
    component.searchDocument = '345';
    component.searchName = 'Ana';

    component.onClear();

    expect(component.searchDocument).toBe('');
    expect(component.searchName).toBe('');
    expect(tenantService.getMyTenants).toHaveBeenCalledOnceWith(undefined, undefined);
    expect(component.tenants).toEqual([tenant]);
  });

  it('loads a tenant classification history with score, comment, and date data', () => {
    component.onViewClassifications(tenant.id);

    expect(tenantService.getTenantClassifications).toHaveBeenCalledOnceWith(tenant.id);
    expect(component.selectedTenantId).toBe(tenant.id);
    expect(component.classifications).toEqual([classification]);
    expect(component.loadingClassifications).toBeFalse();
  });

  it('shows and links the stay associated with a classification', () => {
    const fixture = TestBed.createComponent(TenantsComponent);
    fixture.detectChanges();
    fixture.componentInstance.onViewClassifications(tenant.id);
    fixture.detectChanges();

    const stayLink = fixture.nativeElement.querySelector('[data-testid="classification-stay-link-31"]') as HTMLAnchorElement;
    expect(fixture.nativeElement.textContent).toContain('Estadía #44');
    expect(stayLink.textContent).toContain('Ver estadía');
    expect(stayLink.getAttribute('href')).toContain('detailStayId=44');
  });

  it('closes and clears the classification history when toggling the selected tenant', () => {
    component.onViewClassifications(tenant.id);
    component.onViewClassifications(tenant.id);

    expect(component.selectedTenantId).toBeNull();
    expect(component.classifications).toEqual([]);
    expect(tenantService.getTenantClassifications).toHaveBeenCalledOnceWith(tenant.id);
  });

  it('stops the classification loader when the history request fails', () => {
    spyOn(console, 'error');
    tenantService.getTenantClassifications.and.returnValue(throwError(() => new Error('history unavailable')));

    component.onViewClassifications(tenant.id);

    expect(component.selectedTenantId).toBe(tenant.id);
    expect(component.loadingClassifications).toBeFalse();
    expect(console.error).toHaveBeenCalled();
  });
});