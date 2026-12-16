import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('keeps the language selector in a reserved toolbar instead of overlaying page actions', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const toolbar = fixture.nativeElement.querySelector('[data-testid="language-toolbar"]') as HTMLElement;
    expect(toolbar).toBeTruthy();
    const selector = toolbar.querySelector('[role="group"]') as HTMLElement;
    expect(selector).toBeTruthy();
    expect(selector.classList.contains('fixed')).toBeFalse();
  });
});
