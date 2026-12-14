import type { Config, Context } from "@netlify/functions";
import { requireUser } from "../lib/auth.ts";
import { errorResponse, HttpError, json, methodNotAllowed, requestIdOf } from "../lib/http.ts";
import { ATTRIBUTION, defaultClient, OpenMeteoError, unitsForCurrency } from "../lib/openMeteo.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/weather?property_id=<uuid> — Open-Meteo forecast for a property the caller can see.
// The property row is read AS THE USER, so RLS decides membership: a non-member gets the same
// 404 as a property that does not exist (no existence oracle). Open-Meteo is called only here.
export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    if (req.method !== "GET") return methodNotAllowed("GET");
    const { supabase } = await requireUser(req);

    const propertyId = new URL(req.url).searchParams.get("property_id") ?? "";
    if (!UUID.test(propertyId)) throw new HttpError(400, "invalid_request", "property_id must be a valid UUID");

    const { data, error } = await supabase
      .from("properties")
      .select("id, latitude, longitude, timezone, currency")
      .eq("id", propertyId)
      .maybeSingle();
    if (error) {
      console.error(`[${requestId}] property query failed: ${error.code ?? ""}`);
      throw new HttpError(500, "internal_error", "Internal error");
    }
    if (!data) throw new HttpError(404, "not_found", "Property not found");

    // PostgREST returns numeric columns as JSON numbers; Number() also tolerates strings.
    const latitude = data.latitude === null || data.latitude === undefined ? NaN : Number(data.latitude);
    const longitude = data.longitude === null || data.longitude === undefined ? NaN : Number(data.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new HttpError(422, "no_coordinates", "This property has no coordinates. Add latitude and longitude in settings.");
    }
    const timezone = String(data.timezone);
    const units = unitsForCurrency(String(data.currency));

    let result;
    try {
      result = await defaultClient.getForecast({ latitude, longitude, timezone, units });
    } catch (err) {
      // Log the cause server-side only; the client gets a generic message.
      const detail = err instanceof OpenMeteoError ? `${err.kind}${err.status ? ` ${err.status}` : ""}: ${err.message}` : String(err);
      console.error(`[${requestId}] open-meteo failure: ${detail}`);
      throw new HttpError(502, "upstream_error", "Weather service is temporarily unavailable");
    }

    return json(
      200,
      {
        property_id: data.id,
        location: { latitude, longitude, timezone },
        units: result.forecast.units,
        current: result.forecast.current,
        daily: result.forecast.daily,
        attribution: ATTRIBUTION,
        fetched_at: result.fetchedAt,
        cached: result.cached,
        stale: result.stale,
      },
      { "cache-control": "private, max-age=300" },
    );
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/weather" };
