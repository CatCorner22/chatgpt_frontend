/** A text-first Product page gives the owner's details the space usually reserved for a lead image. */
export const PRODUCT_OVERVIEW_CSS = `
@media screen {
  /* Reserve repeatable controls' footprint while the selected embedded typefaces arrive. */
  .site-nav, .footer-link { min-inline-size: min(100%, 8rem); }
  .product-overview { display: grid; align-items: start; gap: clamp(1.75rem, 5vw, 5rem); padding-block: clamp(2rem, 5vw, 4.75rem); }
  .product-overview .hero, .product-overview .details-section { min-inline-size: 0; }
  .product-overview .hero { padding-block: 0; text-align: start; }
  .product-overview .hero-copy, .product-overview h1, .product-overview .hero-sub { margin-inline: 0; }
  .product-overview h1 { max-inline-size: 19ch; }
  .product-overview .hero-sub { max-inline-size: 49ch; margin-block-start: 1rem; }
  .product-overview .hero-actions { justify-content: start; margin-block-start: 1.5rem; }
  .product-overview .action { min-inline-size: min(100%, 13.5rem); justify-content: space-between; }
  .product-overview .details-section { display: block; padding: clamp(1rem, 3vw, 2.25rem); background: var(--surface); color: var(--surface-ink); border: 1px solid var(--muted); border-block-start: .25rem solid var(--accent); border-radius: var(--radius); }
  .product-overview .section-heading { margin-block-end: .75rem; }
  .product-overview .section-heading h2 { font-size: clamp(1.375rem, 2.15vw, 2rem); }
  .product-overview .feature-disclosure { border-color: var(--surface-muted); }
  .product-overview .feature-disclosure summary, .product-overview .feature-static-heading { align-items: center; gap: .65rem; padding-block: .85rem; }
  .product-overview .feature-disclosure summary h3, .product-overview .feature-static-heading h3 { min-inline-size: 0; font-size: clamp(1.05rem, 1.4vw, 1.3rem); }
  .product-overview .feature-number { flex: 0 0 1.7rem; color: var(--surface-muted); font-size: .875rem; }
  .product-overview .feature-body { padding: 0 0 1.1rem; color: var(--surface-muted); }
  .product-overview :is(summary, #details):focus-visible { outline: 3px solid var(--surface-ink); outline-offset: 3px; }
}
@media screen and (min-width: 52rem) {
  .product-overview { grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); }
}
@media screen and (forced-colors: active) {
  .product-overview .details-section { border-color: CanvasText; }
  .product-overview :is(summary, #details):focus-visible { outline-color: Highlight; }
}
`;
