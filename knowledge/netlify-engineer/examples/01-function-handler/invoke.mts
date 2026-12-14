// Local invocation harness: calls the handler with standard Request objects (no Netlify CLI needed).
import handler, { config } from "./weather.mts";
const base = "https://hotelsync.example/api/weather";
const cases: [string, Request][] = [
  ["no token", new Request(`${base}?propertyId=x`)],
  ["bad property id", new Request(`${base}?propertyId=../../etc`, { headers: { authorization: "Bearer test" } })],
  ["valid", new Request(`${base}?propertyId=3f1d2c4b-1111-4a2b-9c3d-123456789abc`, { headers: { authorization: "Bearer test" } })],
];
console.log("config:", JSON.stringify(config));
for (const [name, req] of cases) {
  const res = await handler(req, {});
  console.log(`${name}: HTTP ${res.status} cache-control=${res.headers.get("cache-control")} ${await res.text()}`);
}
