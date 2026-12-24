# VOEGO AIR 2.0 — visual preview

This isolated directory contains the redesigned landing page supplied for review. It is deliberately not the GitHub Pages entry point and is marked `noindex,nofollow`.

## Implemented
- Responsive travel discovery landing page.
- Mobile navigation with Escape-key support and accessible state.
- Destination and category cards populate the accessible search form.
- Category-aware search for flights, hotels, experiences, car rental, packages and travel insurance.
- Flight origin, passenger count, departure/return dates and lodging/car date ranges with client-side validation.
- Search URLs are encoded with the URL API and opened safely in a separate tab.
- Clear notice that external search does not verify prices or availability.
- Contact action through the VOEGO AIR contact mailbox.
- Links to the repository's existing privacy and terms pages.
- Skip link, semantic landmarks, image alternatives and responsive layout.

## Not connected
- External search handoff only: no live supplier inventory, verified price quotes, booking, reservation or affiliate tracking.
- Flight and hotel searches use Google Travel; other categories use Google Search. The traveler confirms all terms with the supplier.
- Partner links remain inactive until official accounts and URLs are configured.
- No newsletter database or new personal-data collection is enabled.
- Images and fonts load from external providers.

## Validation
Run `python scripts/validate_design_preview.py` from the repository root. The script checks page structure, keyboard navigation, image metadata, internal links and inline JavaScript syntax.

The existing homepage, PWA shell, service worker, SEO routes and deployment configuration remain unchanged while this redesign is reviewed. See [INTEGRATION-PLAN.md](INTEGRATION-PLAN.md) for the protected file list and the approval-gated integration sequence.
