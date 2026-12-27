"""End-to-end trip planner orchestrating geocoding, 3-route generation, weather sampling, and ranking."""

from datetime import datetime, timedelta, timezone
from typing import Any

from .geocoding import resolve_location
from .risk import classify_weather_risk, rank_and_recommend_routes, summarize_route_risk
from .routing import (
    extract_route_summary,
    fetch_three_routes,
    format_duration,
    sample_route_checkpoints,
    simplify_polyline,
)
from .weather import (
    build_corridor_grid_points,
    build_corridor_heatmap_payload,
    fetch_hourly_weather_batch,
    generate_demo_storm_forecast,
    interpolate_weather_at_time,
)


def _spatial_weather_key(lat: float, lon: float) -> tuple[float, float]:
    """Snap coordinates to ~14-mile grid (~0.2 deg) to align with weather model cells and quotas."""
    return (round(lat * 5.0) / 5.0, round(lon * 5.0) / 5.0)


def plan_weather_aware_trip(
    *,
    origin_query: str,
    destination_query: str,
    departure_dt: datetime,
    load_weight_lbs: float,
    sample_interval_miles: int,
    origin_coords: dict[str, float] | None = None,
    destination_coords: dict[str, float] | None = None,
    weather_mode: str = 'live',
    empty_high_profile: bool = False,
    include_hos_breaks: bool = False,
) -> dict[str, Any]:
    """Generate 3 weather-scored route options and a 0-48h corridor heatmap."""
    departure_utc = (
        departure_dt.astimezone(timezone.utc)
        if departure_dt.tzinfo is not None
        else departure_dt.replace(tzinfo=timezone.utc)
    )

    origin = resolve_location(origin_query, origin_coords)
    destination = resolve_location(destination_query, destination_coords)

    raw_routes = fetch_three_routes(
        (origin['lat'], origin['lon']),
        (destination['lat'], destination['lon']),
    )

    route_shells: list[dict[str, Any]] = []
    max_eta_sec = 0.0
    unique_coords: dict[tuple[float, float], int] = {}
    coord_list: list[tuple[float, float]] = []

    def register_coord(lat: float, lon: float) -> int:
        key = _spatial_weather_key(lat, lon)
        if key not in unique_coords:
            unique_coords[key] = len(coord_list)
            coord_list.append(key)
        return unique_coords[key]

    for idx, osrm_route in enumerate(raw_routes):
        checkpoints, dist_miles, dur_sec = sample_route_checkpoints(
            osrm_route,
            sample_interval_miles,
            include_hos_breaks=include_hos_breaks,
        )
        max_eta_sec = max(max_eta_sec, dur_sec)
        for cp in checkpoints:
            cp['_weather_idx'] = register_coord(cp['lat'], cp['lon'])

        summary = extract_route_summary(osrm_route, idx)
        route_shells.append(
            {
                'id': f'route-{idx + 1}',
                'name': f'Route {idx + 1} · {summary}',
                'summary': summary,
                'distance_miles': round(dist_miles, 1),
                'duration_seconds': round(dur_sec),
                'duration_formatted': format_duration(dur_sec),
                'geometry': simplify_polyline(osrm_route['geometry']['coordinates']),
                'checkpoints': checkpoints,
            }
        )

    corridor_points = build_corridor_grid_points([r['geometry'] for r in route_shells], max_points=36)
    corridor_weather_indices = [register_coord(lat, lon) for lat, lon in corridor_points]

    horizon_end_utc = max(
        departure_utc + timedelta(hours=49),
        departure_utc + timedelta(seconds=max_eta_sec + 3600),
    )

    if weather_mode == 'demo_storm':
        forecasts = generate_demo_storm_forecast(
            coord_list,
            departure_utc,
            total_hours=max(96, int((horizon_end_utc - departure_utc).total_seconds() // 3600) + 24),
        )
    else:
        forecasts = fetch_hourly_weather_batch(coord_list, departure_utc, horizon_end_utc)

    # Evaluate weather & risk at each checkpoint's exact ETA
    scored_routes: list[dict[str, Any]] = []
    for shell in route_shells:
        enriched_checkpoints: list[dict[str, Any]] = []
        for cp in shell['checkpoints']:
            w_idx = cp.pop('_weather_idx')
            eta_sec = float(cp.pop('eta_seconds'))
            eta_utc = departure_utc + timedelta(seconds=eta_sec)
            weather = interpolate_weather_at_time(forecasts[w_idx], eta_utc)
            risk = classify_weather_risk(
                weather['wind_mph'],
                weather['rain_in_hr'],
                weather['snow_in_hr'],
                load_weight_lbs,
                empty_high_profile=empty_high_profile,
            )

            enriched_checkpoints.append(
                {
                    **cp,
                    'eta_iso': eta_utc.isoformat(),
                    'eta_hours_from_departure': round(eta_sec / 3600.0, 2),
                    **weather,
                    'risk_level': risk.level,
                    'risk_score': risk.score,
                    'risk_drivers': risk.drivers,
                }
            )

        risk_summary = summarize_route_risk(enriched_checkpoints, shell['distance_miles'])
        scored_routes.append(
            {
                **shell,
                **risk_summary,
                'checkpoints': enriched_checkpoints,
            }
        )

    ranked_routes, advisory = rank_and_recommend_routes(scored_routes)
    corridor_forecasts = [forecasts[w_idx] for w_idx in corridor_weather_indices]
    corridor_heatmap = build_corridor_heatmap_payload(
        corridor_points,
        corridor_forecasts,
        departure_utc,
        load_weight_lbs,
        empty_high_profile=empty_high_profile,
    )

    return {
        'origin': origin,
        'destination': destination,
        'departure_time_iso': departure_utc.isoformat(),
        'load_weight_lbs': load_weight_lbs,
        'sample_interval_miles': sample_interval_miles,
        'weather_mode': weather_mode,
        'empty_high_profile': empty_high_profile,
        'include_hos_breaks': include_hos_breaks,
        'advisory': advisory,
        'routes': ranked_routes,
        'corridor_heatmap': corridor_heatmap,
    }
