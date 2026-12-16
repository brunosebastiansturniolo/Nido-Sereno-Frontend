import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LanguageContentDirective } from './shared/i18n/language-content.directive';
import { Language, LanguageService } from './shared/i18n/language.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, LanguageContentDirective],
  templateUrl: './app.html'
})
export class App {
  constructor(readonly languageService: LanguageService) {}

  title = 'nido-sereno';

  setLanguage(language: Language): void {
    this.languageService.setLanguage(language);
  }
}
