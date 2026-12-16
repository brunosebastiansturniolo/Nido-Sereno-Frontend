import { AfterViewInit, Directive, ElementRef, Input, OnChanges, OnDestroy } from '@angular/core';
import { Language, LanguageService } from './language.service';

@Directive({
  selector: '[appLanguageContent]',
  standalone: true
})
export class LanguageContentDirective implements AfterViewInit, OnChanges, OnDestroy {
  @Input() appLanguageContent: Language = 'es';

  private observer: MutationObserver | null = null;

  constructor(
    private readonly element: ElementRef<HTMLElement>,
    private readonly languageService: LanguageService
  ) {}

  ngAfterViewInit(): void {
    this.translateContent();
    this.observer = new MutationObserver(() => this.translateContent());
    this.observer.observe(this.element.nativeElement, {
      attributes: true,
      attributeFilter: ['aria-label', 'aria-description', 'aria-placeholder', 'aria-roledescription', 'aria-valuetext', 'alt', 'placeholder', 'title'],
      characterData: true,
      childList: true,
      subtree: true
    });
  }

  ngOnChanges(): void {
    this.translateContent();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  private translateContent(): void {
    const root = this.element.nativeElement;
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.currentNode;

    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (parent && !parent.closest('[data-i18n-ignore], script, style, svg')) {
          const currentText = node.nodeValue ?? '';
          const translatedText = this.languageService.translate(currentText, this.appLanguageContent);
          if (translatedText !== currentText) node.nodeValue = translatedText;
        }
      } else if (node instanceof Element && !node.closest('[data-i18n-ignore], script, style')) {
        for (const attribute of ['aria-label', 'aria-description', 'aria-placeholder', 'aria-roledescription', 'aria-valuetext', 'alt', 'placeholder', 'title']) {
          const currentValue = node.getAttribute(attribute);
          if (currentValue === null) continue;
          const translatedValue = this.languageService.translate(currentValue, this.appLanguageContent);
          if (translatedValue !== currentValue) node.setAttribute(attribute, translatedValue);
        }
      }
      node = walker.nextNode();
    }
  }
}