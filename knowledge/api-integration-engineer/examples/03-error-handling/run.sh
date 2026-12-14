#!/usr/bin/env bash
# LIVE: invalid latitude and an unknown variable, to capture Open-Meteo's real error format.
for q in 'latitude=999&longitude=-80.13&current=temperature_2m' 'latitude=25.79&longitude=-80.13&current=not_a_variable'; do
  echo "GET https://api.open-meteo.com/v1/forecast?$q"
  curl -sS --max-time 10 -w '\nHTTP %{http_code}\n' "https://api.open-meteo.com/v1/forecast?$q"
done
