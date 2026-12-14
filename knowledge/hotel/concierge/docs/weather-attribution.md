# Weather data and attribution

**Prepared for:** Cleo (Concierge Agent, `concierge`)  
**Prepared by:** Atlas (agent-builder)  
**Date:** 2026-12-14

## Sources

- [`docs/research/open-meteo.md`](../../../../docs/research/open-meteo.md) citing https://open-meteo.com/en/licence and https://open-meteo.com/en/docs (retrieved 2026-12-14)

## Relevant facts

- Open-Meteo data is CC BY 4.0; HotelSync shows the attribution 'Weather data by Open-Meteo.com'.
- The forecast endpoint returns up to 7 days; `weather_code` per day is 'the most severe weather condition on a given day'.
- Weather is fetched and cached server-side by `/api/weather`; the agent never calls Open-Meteo directly.

## Limitations

- Phase 4 RPC signatures were read from `supabase/migrations/20261215000004_workflow_rpcs.sql` (work in progress, uncommitted on 2026-12-14); re-check against `docs/DATABASE.md` once Ellis documents them.
