"""OSRM routing client, distinct 3-route generator, and checkpoint/ETA sampling."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import logging
import math
from typing import Any
from django.core.cache import cache
import requests

logger = logging.getLogger(__name__)

OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving'
METERS_PER_MILE = 1609.344
EARTH_RADIUS_MILES = 3958.7613
REQUEST_HEADERS = {'User-Agent': 'SpotterWeatherTruckRouting/1.0'}


class RoutingError(Exception):
    """Raised when routes cannot be computed between origin and destination."""


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in statute miles between two WGS84 coordinates."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_MILES * math.asin(min(1.0, math.sqrt(a)))


def format_duration(seconds: float) -> str:
    """Format seconds into a concise human-readable duration (e.g. '17h 45m')."""
    total_minutes = max(1, round(seconds / 60))
    hours, minutes = divmod(total_minutes, 60)
    if hours == 0:
        return f'{minutes}m'
    if minutes == 0:
        return f'{hours}h'
    return f'{hours}h {minutes}m'


def _query_osrm(waypoints: list[tuple[float, float]], alternatives: int = 1) -> list[dict[str, Any]]:
    coord_str = ';'.join(f'{lon:.6f},{lat:.6f}' for lat, lon in waypoints)
    params = {
        'overview': 'full',
        'geometries': 'geojson',
        'steps': 'true',
        'alternatives': '3' if alternatives >= 3 else 'false',
    }
    resp = requests.get(
        f'{OSRM_BASE_URL}/{coord_str}',
        params=params,
        headers=REQUEST_HEADERS,
        timeout=15,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get('code') != 'Ok':
        return []
    return payload.get('routes', [])


def _route_signature_points(coords: list[list[float]], samples: int = 10) -> list[tuple[float, float]]:
    if not coords:
        return []
    if len(coords) <= samples:
        return [(c[1], c[0]) for c in coords]
    step = (len(coords) - 1) / (samples - 1)
    return [(coords[round(i * step)][1], coords[round(i * step)][0]) for i in range(samples)]


def _routes_are_distinct(route_a: dict[str, Any], route_b: dict[str, Any]) -> bool:
    """Check whether two routes follow meaningfully different corridors."""
    sig_a = _route_signature_points(route_a['geometry']['coordinates'])
    sig_b = _route_signature_points(route_b['geometry']['coordinates'])
    if not sig_a or not sig_b or len(sig_a) != len(sig_b):
        return True

    # Average lateral separation across interior sample points
    interior_a = sig_a[1:-1]
    interior_b = sig_b[1:-1]
    if not interior_a:
        return False

    separations = [
        haversine_miles(a[0], a[1], b[0], b[1]) for a, b in zip(interior_a, interior_b)
    ]
    avg_sep = sum(separations) / len(separations)
    max_sep = max(separations)

    dist_a = route_a['distance'] / METERS_PER_MILE
    dist_b = route_b['distance'] / METERS_PER_MILE
    threshold = max(2.0, min(12.0, dist_a * 0.02))
    return max_sep > threshold or avg_sep > (threshold * 0.5) or abs(dist_a - dist_b) > max(3.0, dist_a * 0.03)


def _generate_detour_waypoints(
    origin: tuple[float, float],
    destination: tuple[float, float],
) -> list[tuple[float, float]]:
    """Build perpendicular via-points to elicit genuine alternate highway corridors."""
    lat1, lon1 = origin
    lat2, lon2 = destination
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    chord_deg = math.hypot(dlat, dlon)
    if chord_deg < 0.02:
        return []

    # Unit normal vector in (lat, lon) space (scaled slightly for latitude cosine)
    cos_mid = max(0.25, math.cos(math.radians((lat1 + lat2) / 2.0)))
    dx = dlon * cos_mid
    dy = dlat
    norm = math.hypot(dx, dy) or 1.0
    nx = -dy / norm  # east-west normal component
    ny = dx / norm   # north-south normal component

    candidates: list[tuple[float, float]] = []
    for t in (0.48, 0.35, 0.65):
        base_lat = lat1 + t * dlat
        base_lon = lon1 + t * dlon
        for factor in (0.16, -0.16, 0.28, -0.28):
            offset_deg = max(0.08, min(3.0, chord_deg * abs(factor)))
            sign = 1.0 if factor > 0 else -1.0
            via_lat = max(-85.0, min(85.0, base_lat + sign * ny * offset_deg))
            via_lon = max(-179.9, min(179.9, base_lon + sign * (nx / cos_mid) * offset_deg))
            candidates.append((via_lat, via_lon))
    return candidates


def fetch_three_routes(
    origin: tuple[float, float],
    destination: tuple[float, float],
) -> list[dict[str, Any]]:
    """Fetch 3 distinct driving routes between origin and destination using OSRM (cached)."""
    cache_key = f'osrm:v1:{origin[0]:.4f},{origin[1]:.4f}:{destination[0]:.4f},{destination[1]:.4f}'
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        primary_routes = _query_osrm([origin, destination], alternatives=3)
    except requests.RequestException as exc:
        raise RoutingError(f'Routing service request failed: {exc}') from exc

    if not primary_routes:
        raise RoutingError('No drivable route found between the specified origin and destination.')

    selected: list[dict[str, Any]] = []
    for rt in sorted(primary_routes, key=lambda r: r['duration']):
        if all(_routes_are_distinct(rt, existing) for existing in selected):
            selected.append(rt)
        if len(selected) == 3:
            break

    # If OSRM returned <3 alternatives, query detour via-points in parallel
    if len(selected) < 3:
        via_points = _generate_detour_waypoints(origin, destination)
        detour_candidates: list[dict[str, Any]] = []
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [
                pool.submit(_query_osrm, [origin, via, destination], 1)
                for via in via_points[:8]
            ]
            for fut in as_completed(futures):
                try:
                    routes = fut.result()
                    if routes:
                        detour_candidates.append(routes[0])
                except requests.RequestException:
                    continue

        base_dist = selected[0]['distance']
        # Prefer detours that are reasonably fast/direct while genuinely distinct
        detour_candidates.sort(key=lambda r: r['duration'])
        for rt in detour_candidates:
            if rt['distance'] > base_dist * 1.65:
                continue
            if all(_routes_are_distinct(rt, existing) for existing in selected):
                selected.append(rt)
            if len(selected) == 3:
                break

        # Last-resort fill if corridor is extremely constrained (e.g. island/peninsula)
        if len(selected) < 3:
            for rt in detour_candidates:
                if rt not in selected:
                    selected.append(rt)
                if len(selected) == 3:
                    break

    while len(selected) < 3:
        selected.append(selected[-1])

    result = selected[:3]
    cache.set(cache_key, result, timeout=900)
    return result


def _build_step_time_curve(osrm_route: dict[str, Any]) -> list[tuple[float, float]]:
    """Build cumulative (distance_miles, duration_seconds) profile from OSRM steps."""
    total_miles = osrm_route['distance'] / METERS_PER_MILE
    total_sec = float(osrm_route['duration'])
    curve: list[tuple[float, float]] = [(0.0, 0.0)]

    cum_m = 0.0
    cum_s = 0.0
    for leg in osrm_route.get('legs', []):
        for step in leg.get('steps', []):
            cum_m += float(step.get('distance', 0.0))
            cum_s += float(step.get('duration', 0.0))
            curve.append((cum_m / METERS_PER_MILE, cum_s))

    if len(curve) <= 1 or curve[-1][0] <= 0:
        return [(0.0, 0.0), (max(0.01, total_miles), total_sec)]

    # Normalize final endpoint to match route totals exactly
    last_d, last_t = curve[-1]
    if last_d > 0 and last_t > 0:
        scale_d = total_miles / last_d
        scale_t = total_sec / last_t
        curve = [(d * scale_d, t * scale_t) for d, t in curve]

    return curve


def _interpolate_duration_at_mile(curve: list[tuple[float, float]], target_mile: float) -> float:
    if target_mile <= 0:
        return 0.0
    if target_mile >= curve[-1][0]:
        return curve[-1][1]
    for i in range(1, len(curve)):
        d0, t0 = curve[i - 1]
        d1, t1 = curve[i]
        if target_mile <= d1:
            span = d1 - d0
            ratio = (target_mile - d0) / span if span > 1e-9 else 0.0
            return t0 + ratio * (t1 - t0)
    return curve[-1][1]


def simplify_polyline(coords: list[list[float]], max_points: int = 20000) -> list[list[float]]:
    """Preserve full-resolution road-snapped OSRM geometry rounded to ~1m (5 decimal places)."""
    n = len(coords)
    if n <= max_points:
        return [[round(c[0], 5), round(c[1], 5)] for c in coords]

    step = (n - 1) / (max_points - 1)
    indices = [round(i * step) for i in range(max_points)]
    indices[-1] = n - 1
    return [[round(coords[idx][0], 5), round(coords[idx][1], 5)] for idx in indices]


def extract_route_summary(osrm_route: dict[str, Any], index: int) -> str:
    """Create a human-readable highway corridor summary from OSRM leg summaries."""
    parts: list[str] = []
    for leg in osrm_route.get('legs', []):
        raw = leg.get('summary', '').strip()
        if not raw:
            continue
        for token in raw.split(','):
            cleaned = token.strip()
            if cleaned and cleaned not in parts:
                parts.append(cleaned)
    joined = ', '.join(parts[:3])
    return joined if joined else f'Corridor Option {index + 1}'


HOS_DRIVING_BLOCK_SEC = 8 * 3600
HOS_BREAK_DURATION_SEC = 30 * 60


def apply_hos_breaks(driving_seconds: float) -> tuple[float, int]:
    """Add mandatory 30-min FMCSA rest breaks after each completed 8h driving block."""
    if driving_seconds <= HOS_DRIVING_BLOCK_SEC:
        return driving_seconds, 0
    breaks_taken = int((driving_seconds - 1e-6) // HOS_DRIVING_BLOCK_SEC)
    return driving_seconds + breaks_taken * HOS_BREAK_DURATION_SEC, breaks_taken


def sample_route_checkpoints(
    osrm_route: dict[str, Any],
    interval_miles: int,
    include_hos_breaks: bool = False,
) -> tuple[list[dict[str, Any]], float, float]:
    """
    Place checkpoints every `interval_miles` along the route polyline.

    Returns:
        (checkpoints, total_distance_miles, total_duration_seconds)
    """
    coords: list[list[float]] = osrm_route['geometry']['coordinates']
    total_distance_miles = osrm_route['distance'] / METERS_PER_MILE
    raw_driving_seconds = float(osrm_route['duration'])
    total_duration_seconds = (
        apply_hos_breaks(raw_driving_seconds)[0] if include_hos_breaks else raw_driving_seconds
    )

    if len(coords) < 2:
        lat, lon = coords[0][1], coords[0][0]
        return (
            [
                {
                    'index': 0,
                    'lat': round(lat, 5),
                    'lon': round(lon, 5),
                    'mile_marker': 0.0,
                    'segment_miles': round(total_distance_miles, 2),
                    'eta_seconds': 0.0,
                }
            ],
            total_distance_miles,
            total_duration_seconds,
        )

    # Compute cumulative Haversine mileage along geometry points, scaled to OSRM total miles
    cum_raw = [0.0]
    for i in range(1, len(coords)):
        lon0, lat0 = coords[i - 1][0], coords[i - 1][1]
        lon1, lat1 = coords[i][0], coords[i][1]
        cum_raw.append(cum_raw[-1] + haversine_miles(lat0, lon0, lat1, lon1))

    raw_total = cum_raw[-1]
    scale = (total_distance_miles / raw_total) if raw_total > 1e-6 else 1.0
    cum_miles = [d * scale for d in cum_raw]

    # Target mile markers: 0, interval, 2*interval, ..., and destination
    targets: list[float] = [0.0]
    d = float(interval_miles)
    while d < total_distance_miles - 0.5:
        targets.append(d)
        d += float(interval_miles)
    if total_distance_miles > 0.1:
        targets.append(total_distance_miles)

    time_curve = _build_step_time_curve(osrm_route)

    # Walk geometry once to interpolate (lat, lon) at each target mile
    sampled: list[dict[str, Any]] = []
    geom_idx = 1
    for cp_idx, target_m in enumerate(targets):
        while geom_idx < len(cum_miles) - 1 and cum_miles[geom_idx] < target_m:
            geom_idx += 1

        d0 = cum_miles[geom_idx - 1]
        d1 = cum_miles[geom_idx]
        span = d1 - d0
        ratio = max(0.0, min(1.0, (target_m - d0) / span)) if span > 1e-9 else 0.0

        lon = coords[geom_idx - 1][0] + ratio * (coords[geom_idx][0] - coords[geom_idx - 1][0])
        lat = coords[geom_idx - 1][1] + ratio * (coords[geom_idx][1] - coords[geom_idx - 1][1])
        eta_sec = _interpolate_duration_at_mile(time_curve, target_m)
        hos_breaks = 0
        if include_hos_breaks:
            eta_sec, hos_breaks = apply_hos_breaks(eta_sec)

        sampled.append(
            {
                'index': cp_idx,
                'lat': round(lat, 5),
                'lon': round(lon, 5),
                'mile_marker': round(target_m, 1),
                'eta_seconds': eta_sec,
                'hos_breaks_taken': hos_breaks,
            }
        )

    # Assign Voronoi midpoint-to-midpoint segment miles so sum(segment_miles) == total_distance_miles
    for i, cp in enumerate(sampled):
        if len(sampled) == 1:
            seg = total_distance_miles
        elif i == 0:
            seg = (sampled[1]['mile_marker'] - cp['mile_marker']) / 2.0
        elif i == len(sampled) - 1:
            seg = (cp['mile_marker'] - sampled[i - 1]['mile_marker']) / 2.0
        else:
            left = (cp['mile_marker'] - sampled[i - 1]['mile_marker']) / 2.0
            right = (sampled[i + 1]['mile_marker'] - cp['mile_marker']) / 2.0
            seg = left + right
        cp['segment_miles'] = round(seg, 2)

    return sampled, total_distance_miles, total_duration_seconds
