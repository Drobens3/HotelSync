# Open-Meteo terms, limits and licensing

**Official source(s):**
- https://open-meteo.com/en/terms
- https://open-meteo.com/en/licence
- https://open-meteo.com/en/pricing

**Date retrieved:** 2026-12-14  
**Prepared for:** Miles (`api-integration-engineer`)

## Relevant technical information

- Free API: non-commercial use; limits 600/min, 5,000/hour, 10,000/day, 300,000/month.
- Limits are per IP; the terms warn that shared hosts (e.g. Netlify, Vercel) may hit limits earlier.
- Data licence CC BY 4.0 — attribution link required wherever data is shown, e.g. 'Weather data by Open-Meteo.com'.
- Commercial use: paid plans via `customer-api.open-meteo.com` with `apikey`.

## Implementation guidance for HotelSync

- Academic demo uses the free API; document that a commercial launch needs a paid plan.
- Show attribution in the weather widget.

## Known limitations

- Plan prices were not extractable as text from the pricing page during research.
