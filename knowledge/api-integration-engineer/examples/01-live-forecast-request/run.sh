#!/usr/bin/env bash
# LIVE request to the free Open-Meteo Forecast API for a fictional demo hotel in
# Miami Beach, South Florida (25.7907, -80.1300). Requires network access to api.open-meteo.com.
URL='https://api.open-meteo.com/v1/forecast?latitude=25.7907&longitude=-80.13&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=America%2FNew_York&forecast_days=3&temperature_unit=fahrenheit&wind_speed_unit=mph'
echo "Request URL: $URL"
echo "Requested at (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"
curl -sS --max-time 10 -w '\nHTTP %{http_code} in %{time_total}s\n' "$URL" | python3 -c "
import sys, json
raw = sys.stdin.read(); body, status = raw.rsplit('\n', 2)[0], raw.rsplit('\n', 2)[1]
d = json.loads(body)
print(status)
print('timezone:', d['timezone'], '| grid point:', d['latitude'], d['longitude'], '| elevation m:', d['elevation'])
print('current_units:', json.dumps(d['current_units']))
print('current:', json.dumps(d['current']))
print('daily:', json.dumps(d['daily']))
assert d['current_units']['temperature_2m'] == '°F' and len(d['daily']['time']) == 3
print('CHECK OK: fahrenheit units and 3 daily entries present')"
