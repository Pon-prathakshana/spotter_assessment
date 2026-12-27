"""Batched Open-Meteo hourly weather client, ETA interpolation, and corridor grid builder."""

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
import logging
import math
from typing import Any
from django.core.cache import cache
import requests

from .risk import classify_weather_risk
from .routing import haversine_miles

logger = logging.getLogger(__name__)

OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
MET_NO_URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact'
MET_NO_HEADERS = {
    'User-Agent': 'SpotterWeatherTruckRouting/1.0 (https://github.com/Pon-prathakshana/spotter_assessment)',
}
BATCH_SIZE = 100
HOURLY_VARS = 'temperature_2m,rain,snowfall,wind_speed_10m,wind_gusts_10m,weather_code'
OPEN_METEO_CIRCUIT_KEY = 'wx:open_meteo_429'


class WeatherError(Exception):
    """Raised when weather forecast data cannot be retrieved."""


def _fetch_open_meteo_batch(
    points: list[tuple[float, float]],
    start_date: str,
    end_date: str,
) -> list[dict[str, Any]]:
    lats = ','.join(f'{lat:.4f}' for lat, _ in points)
    lons = ','.join(f'{lon:.4f}' for _, lon in points)
    params = {
        'latitude': lats,
        'longitude': lons,
        'hourly': HOURLY_VARS,
        'wind_speed_unit': 'mph',
        'precipitation_unit': 'inch',
        'temperature_unit': 'fahrenheit',
        'timezone': 'UTC',
        'start_date': start_date,
        'end_date': end_date,
    }
    resp = requests.get(OPEN_METEO_URL, params=params, timeout=15)
    resp.raise_for_status()
    data = resp.json()
    if isinstance(data, dict):
        return [data]
    return data


def _weather_cache_key(lat: float, lon: float, hour_bucket: str, start_str: str, end_str: str) -> str:
    return f'wx:v2:{lat:.1f}:{lon:.1f}:{hour_bucket}:{start_str}:{end_str}'


def _met_symbol_to_wmo(symbol: str) -> int:
    s = symbol.lower()
    if 'thunder' in s:
        return 95
    if 'heavysnow' in s:
        return 75
    if 'snow' in s:
        return 71
    if 'sleet' in s:
        return 68
    if 'heavyrain' in s:
        return 65
    if 'rain' in s:
        return 61
    if 'fog' in s:
        return 45
    if 'cloudy' in s or 'partlycloudy' in s:
        return 3
    return 0


def _convert_met_no_to_hourly(payload: dict[str, Any]) -> dict[str, Any]:
    """Convert MET Norway Locationforecast timeseries into uniform 1h Open-Meteo-compatible dict."""
    timeseries = payload.get('properties', {}).get('timeseries', [])
    if not timeseries:
        return {}

    parsed_points: list[tuple[datetime, float, float, float, float, int]] = []
    for entry in timeseries:
        ts = datetime.fromisoformat(entry['time'].replace('Z', '+00:00')).astimezone(timezone.utc)
        data = entry.get('data', {})
        instant = data.get('instant', {}).get('details', {})
        wind_ms = float(instant.get('wind_speed', 0.0) or 0.0)
        wind_mph = wind_ms * 2.23694
        temp_c = float(instant.get('air_temperature', 10.0) or 10.0)
        temp_f = temp_c * 9.0 / 5.0 + 32.0

        next1 = data.get('next_1_hours', {})
        next6 = data.get('next_6_hours', {})
        if next1:
            precip_mm_hr = float(next1.get('details', {}).get('precipitation_amount', 0.0) or 0.0)
            symbol = str(next1.get('summary', {}).get('symbol_code', 'cloudy'))
        elif next6:
            precip_mm_hr = float(next6.get('details', {}).get('precipitation_amount', 0.0) or 0.0) / 6.0
            symbol = str(next6.get('summary', {}).get('symbol_code', 'cloudy'))
        else:
            precip_mm_hr = 0.0
            symbol = 'cloudy'

        liquid_in_hr = precip_mm_hr / 25.4
        sym_lower = symbol.lower()
        if 'snow' in sym_lower:
            snow_in = liquid_in_hr * 10.0  # 10:1 snow-to-liquid depth ratio
            rain_in = 0.0
        elif 'sleet' in sym_lower:
            snow_in = liquid_in_hr * 5.0
            rain_in = liquid_in_hr * 0.5
        else:
            rain_in = liquid_in_hr
            snow_in = 0.0

        parsed_points.append((ts, temp_f, rain_in, snow_in, wind_mph, _met_symbol_to_wmo(symbol)))

    start_ts = parsed_points[0][0].replace(minute=0, second=0, microsecond=0)
    end_ts = parsed_points[-1][0].replace(minute=0, second=0, microsecond=0)
    total_hours = max(1, int((end_ts - start_ts).total_seconds() // 3600) + 1)

    times: list[str] = []
    temp_arr: list[float] = []
    rain_arr: list[float] = []
    snow_arr: list[float] = []
    wind_arr: list[float] = []
    gust_arr: list[float] = []
    code_arr: list[int] = []

    p_idx = 0
    for h in range(total_hours):
        cur = start_ts + timedelta(hours=h)
        while p_idx < len(parsed_points) - 2 and parsed_points[p_idx + 1][0] <= cur:
            p_idx += 1
        p0 = parsed_points[p_idx]
        p1 = parsed_points[min(len(parsed_points) - 1, p_idx + 1)]
        span = (p1[0] - p0[0]).total_seconds()
        frac = max(0.0, min(1.0, (cur - p0[0]).total_seconds() / span)) if span > 0 else 0.0

        times.append(cur.strftime('%Y-%m-%dT%H:%M'))
        temp_arr.append(round(p0[1] + frac * (p1[1] - p0[1]), 1))
        rain_arr.append(round(p0[2] + frac * (p1[2] - p0[2]), 2))
        snow_arr.append(round(p0[3] + frac * (p1[3] - p0[3]), 2))
        w_val = p0[4] + frac * (p1[4] - p0[4])
        wind_arr.append(round(w_val, 1))
        gust_arr.append(round(w_val * 1.25, 1))
        code_arr.append(p0[5])

    return {
        'hourly': {
            'time': times,
            'temperature_2m': temp_arr,
            'rain': rain_arr,
            'snowfall': snow_arr,
            'wind_speed_10m': wind_arr,
            'wind_gusts_10m': gust_arr,
            'weather_code': code_arr,
        }
    }


def _fetch_met_no_station(lat: float, lon: float) -> dict[str, Any]:
    cache_key = f'wx:metno:{lat:.1f}:{lon:.1f}'
    cached = cache.get(cache_key)
    if cached:
        return cached
    resp = requests.get(
        MET_NO_URL,
        params={'lat': f'{lat:.2f}', 'lon': f'{lon:.2f}'},
        headers=MET_NO_HEADERS,
        timeout=10,
    )
    resp.raise_for_status()
    converted = _convert_met_no_to_hourly(resp.json())
    if converted:
        cache.set(cache_key, converted, timeout=1800)
    return converted


def _fetch_met_no_for_points(points: list[tuple[float, float]]) -> list[dict[str, Any]]:
    """Fetch live MET Norway weather across ~35-mile spatial stations and map to all points."""
    if not points:
        return []

    # Bucket points to 0.5-deg (~35-mile) stations, capped politely at 26 stations
    stations: list[tuple[float, float]] = []
    for lat, lon in points:
        if all(haversine_miles(lat, lon, s_lat, s_lon) >= 35.0 for s_lat, s_lon in stations):
            stations.append((round(lat, 2), round(lon, 2)))
        if len(stations) >= 26:
            break

    station_data: list[dict[str, Any]] = [{}] * len(stations)
    with ThreadPoolExecutor(max_workers=6) as pool:
        future_map = {
            pool.submit(_fetch_met_no_station, s_lat, s_lon): idx
            for idx, (s_lat, s_lon) in enumerate(stations)
        }
        for fut in as_completed(future_map):
            idx = future_map[fut]
            try:
                station_data[idx] = fut.result()
            except requests.RequestException as exc:
                logger.warning('MET Norway fetch failed for station %s: %s', stations[idx], exc)

    if not any(station_data):
        raise WeatherError('Both Open-Meteo and MET Norway weather services failed.')

    mapped: list[dict[str, Any]] = []
    for lat, lon in points:
        best_idx = 0
        best_dist = float('inf')
        for idx, (s_lat, s_lon) in enumerate(stations):
            if not station_data[idx]:
                continue
            d = (lat - s_lat) ** 2 + (lon - s_lon) ** 2
            if d < best_dist:
                best_dist = d
                best_idx = idx
        mapped.append(station_data[best_idx])
    return mapped


def fetch_hourly_weather_batch(
    points: list[tuple[float, float]],
    start_utc: datetime,
    end_utc: datetime,
) -> list[dict[str, Any]]:
    """Fetch hourly forecasts using Django cache, Open-Meteo primary, and MET Norway fallback."""
    if not points:
        return []

    now_utc = datetime.now(timezone.utc)
    min_allowed = (now_utc - timedelta(days=2)).date()
    max_allowed = (now_utc + timedelta(days=14)).date()

    req_start = max(min_allowed, min(max_allowed, start_utc.date()))
    req_end = max(req_start, min(max_allowed, end_utc.date() + timedelta(days=1)))

    start_str = req_start.isoformat()
    end_str = req_end.isoformat()
    hour_bucket = now_utc.strftime('%Y-%m-%dT%H')

    keys = [_weather_cache_key(lat, lon, hour_bucket, start_str, end_str) for lat, lon in points]
    cached_map = cache.get_many(keys)

    results: list[dict[str, Any] | None] = [cached_map.get(k) for k in keys]
    missing_indices = [idx for idx, val in enumerate(results) if val is None]

    if not missing_indices:
        return [r if r is not None else {} for r in results]

    missing_points = [points[idx] for idx in missing_indices]
    fetched_missing: list[dict[str, Any] | None] = [None] * len(missing_points)

    use_met_no_directly = bool(cache.get(OPEN_METEO_CIRCUIT_KEY))
    if not use_met_no_directly:
        batches: list[tuple[int, list[tuple[float, float]]]] = [
            (offset, missing_points[offset : offset + BATCH_SIZE])
            for offset in range(0, len(missing_points), BATCH_SIZE)
        ]
        try:
            with ThreadPoolExecutor(max_workers=4) as pool:
                future_map = {
                    pool.submit(_fetch_open_meteo_batch, chunk, start_str, end_str): offset
                    for offset, chunk in batches
                }
                for fut in as_completed(future_map):
                    offset = future_map[fut]
                    batch_data = fut.result()
                    for i, item in enumerate(batch_data):
                        fetched_missing[offset + i] = item
        except requests.HTTPError as exc:
            if exc.response is not None and exc.response.status_code == 429:
                logger.warning('Open-Meteo rate-limited (429); switching to MET Norway fallback.')
                cache.set(OPEN_METEO_CIRCUIT_KEY, True, timeout=900)
                use_met_no_directly = True
            else:
                logger.warning('Open-Meteo HTTP error (%s); trying MET Norway fallback.', exc)
                use_met_no_directly = True
        except requests.RequestException as exc:
            logger.warning('Open-Meteo request failed (%s); trying MET Norway fallback.', exc)
            use_met_no_directly = True

    if use_met_no_directly:
        met_results = _fetch_met_no_for_points(missing_points)
        for i, item in enumerate(met_results):
            fetched_missing[i] = item

    to_cache: dict[str, dict[str, Any]] = {}
    for m_idx, orig_idx in enumerate(missing_indices):
        item = fetched_missing[m_idx] if fetched_missing[m_idx] is not None else {}
        results[orig_idx] = item
        if item:
            to_cache[keys[orig_idx]] = item

    if to_cache:
        cache.set_many(to_cache, timeout=1800)

    return [r if r is not None else {} for r in results]


def _safe_val(arr: list[Any], idx: int, default: float = 0.0) -> float:
    if not arr or idx < 0 or idx >= len(arr) or arr[idx] is None:
        return default
    return float(arr[idx])


def interpolate_weather_at_time(
    forecast_entry: dict[str, Any],
    target_utc: datetime,
) -> dict[str, Any]:
    """Linearly interpolate hourly Open-Meteo metrics to the exact ETA timestamp."""
    hourly = forecast_entry.get('hourly', {})
    times = hourly.get('time', [])
    if not times:
        return {
            'wind_mph': 0.0,
            'wind_gusts_mph': 0.0,
            'rain_in_hr': 0.0,
            'snow_in_hr': 0.0,
            'temperature_f': 50.0,
            'weather_code': 0,
        }

    t0 = datetime.fromisoformat(times[0]).replace(tzinfo=timezone.utc)
    offset_h = (target_utc - t0).total_seconds() / 3600.0
    offset_h = max(0.0, min(float(len(times) - 1), offset_h))

    i0 = int(math.floor(offset_h))
    i1 = min(len(times) - 1, i0 + 1)
    frac = offset_h - i0

    def lerp(key: str, default: float = 0.0) -> float:
        arr = hourly.get(key, [])
        v0 = _safe_val(arr, i0, default)
        v1 = _safe_val(arr, i1, default)
        return v0 + frac * (v1 - v0)

    nearest_idx = round(offset_h)
    code_arr = hourly.get('weather_code', [])
    weather_code = int(_safe_val(code_arr, nearest_idx, 0))

    return {
        'wind_mph': round(lerp('wind_speed_10m'), 1),
        'wind_gusts_mph': round(lerp('wind_gusts_10m'), 1),
        'rain_in_hr': round(lerp('rain'), 2),
        'snow_in_hr': round(lerp('snowfall'), 2),
        'temperature_f': round(lerp('temperature_2m', 50.0), 1),
        'weather_code': weather_code,
    }


def build_corridor_grid_points(
    route_geometries: list[list[list[float]]],
    max_points: int = 66,
) -> list[tuple[float, float]]:
    """
    Build a spatially distributed corridor grid covering all 3 route options
    plus lateral buffer points so the 0-48h WebGL heatmap forms a continuous swath.
    """
    candidates: list[tuple[float, float]] = []
    if not route_geometries:
        return candidates

    # Compute corridor scale to determine lateral offset & spacing
    all_pts = [pt for geom in route_geometries for pt in geom]
    lons = [p[0] for p in all_pts]
    lats = [p[1] for p in all_pts]
    span_miles = max(20.0, haversine_miles(min(lats), min(lons), max(lats), max(lons)))
    lateral_deg = max(0.08, min(0.45, (span_miles * 0.03) / 69.0))
    min_sep_miles = max(4.0, span_miles / 36.0)

    samples_per_route = 14
    for geom in route_geometries:
        if len(geom) < 2:
            continue

        # Build cumulative distance along geometry so even straight segments get even stations
        cum_dists = [0.0]
        for k in range(1, len(geom)):
            cum_dists.append(
                cum_dists[-1] + haversine_miles(geom[k - 1][1], geom[k - 1][0], geom[k][1], geom[k][0])
            )
        total_len = cum_dists[-1]
        if total_len <= 1e-6:
            continue

        g_idx = 1
        for i in range(samples_per_route):
            target_d = total_len * (i / (samples_per_route - 1))
            while g_idx < len(cum_dists) - 1 and cum_dists[g_idx] < target_d:
                g_idx += 1
            d0, d1 = cum_dists[g_idx - 1], cum_dists[g_idx]
            ratio = (target_d - d0) / (d1 - d0) if (d1 - d0) > 1e-9 else 0.0
            lon = geom[g_idx - 1][0] + ratio * (geom[g_idx][0] - geom[g_idx - 1][0])
            lat = geom[g_idx - 1][1] + ratio * (geom[g_idx][1] - geom[g_idx - 1][1])
            candidates.append((round(lat, 4), round(lon, 4)))

            # Add lateral corridor flank points on alternating interior stations
            if 0 < i < samples_per_route - 1 and i % 2 == 1:
                dx = geom[g_idx][0] - geom[g_idx - 1][0]
                dy = geom[g_idx][1] - geom[g_idx - 1][1]
                norm = math.hypot(dx, dy) or 1.0
                nx, ny = -dy / norm, dx / norm
                candidates.append((round(lat + ny * lateral_deg, 4), round(lon + nx * lateral_deg, 4)))
                candidates.append((round(lat - ny * lateral_deg, 4), round(lon - nx * lateral_deg, 4)))

    # Spatial deduplication so Open-Meteo receives <= max_points well-spaced stations
    filtered: list[tuple[float, float]] = []
    for lat, lon in candidates:
        if all(haversine_miles(lat, lon, f_lat, f_lon) >= min_sep_miles for f_lat, f_lon in filtered):
            filtered.append((lat, lon))
        if len(filtered) >= max_points:
            break

    return filtered


def build_corridor_heatmap_payload(
    grid_points: list[tuple[float, float]],
    forecasts: list[dict[str, Any]],
    departure_utc: datetime,
    load_weight_lbs: float,
    empty_high_profile: bool = False,
) -> dict[str, Any]:
    """Assemble compact 0-48h hourly matrix per corridor point for smooth client scrubbing."""
    base_hour_utc = departure_utc.replace(minute=0, second=0, microsecond=0)
    hours = list(range(49))  # 0..48 hours
    heatmap_points: list[dict[str, Any]] = []

    for (lat, lon), fc in zip(grid_points, forecasts):
        risk_series: list[int] = []
        wind_series: list[float] = []
        rain_series: list[float] = []
        snow_series: list[float] = []

        for h in hours:
            sample = interpolate_weather_at_time(fc, base_hour_utc + timedelta(hours=h))
            assessment = classify_weather_risk(
                sample['wind_mph'],
                sample['rain_in_hr'],
                sample['snow_in_hr'],
                load_weight_lbs,
                empty_high_profile=empty_high_profile,
            )
            risk_series.append(assessment.score)
            wind_series.append(sample['wind_mph'])
            rain_series.append(sample['rain_in_hr'])
            snow_series.append(sample['snow_in_hr'])

        heatmap_points.append(
            {
                'lon': lon,
                'lat': lat,
                'risk': risk_series,
                'wind': wind_series,
                'rain': rain_series,
                'snow': snow_series,
            }
        )

    return {
        'base_time_iso': base_hour_utc.isoformat(),
        'hours': hours,
        'points': heatmap_points,
    }


def generate_demo_storm_forecast(
    points: list[tuple[float, float]],
    start_utc: datetime,
    total_hours: int = 96,
) -> list[dict[str, Any]]:
    """
    Deterministic moving winter storm front for rule/UI demonstration when
    live weather along a corridor is completely calm.
    """
    if not points:
        return []

    lats = [p[0] for p in points]
    lons = [p[1] for p in points]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)
    lat_span = max(0.5, max_lat - min_lat)
    lon_span = max(0.5, max_lon - min_lon)

    base_utc = start_utc.replace(minute=0, second=0, microsecond=0)
    time_strs = [
        (base_utc + timedelta(hours=h)).strftime('%Y-%m-%dT%H:%M')
        for h in range(total_hours)
    ]

    entries: list[dict[str, Any]] = []
    for lat, lon in points:
        norm_x = (lon - min_lon) / lon_span  # 0..1 west->east
        norm_y = (lat - min_lat) / lat_span  # 0..1 south->north

        wind_arr: list[float] = []
        gust_arr: list[float] = []
        rain_arr: list[float] = []
        snow_arr: list[float] = []
        temp_arr: list[float] = []
        code_arr: list[int] = []

        for h in range(total_hours):
            # Storm core tracks west->east over 0..36h along northern/central band (norm_y ~ 0.62)
            storm_x = (h % 48) / 36.0
            dist = math.hypot((norm_x - storm_x) * 1.4, (norm_y - 0.62) * 1.5)
            intensity = math.exp(-(dist ** 2) / 0.14)

            wind = round(12.0 + 46.0 * intensity, 1)
            gust = round(wind * 1.25, 1)
            # Northern band gets heavy snow; southern fringe gets rain
            is_cold = norm_y >= 0.45
            snow = round(2.6 * intensity if is_cold and intensity > 0.25 else 0.0, 2)
            rain = round(0.85 * intensity if (not is_cold) and intensity > 0.25 else 0.0, 2)
            temp = round(24.0 + 22.0 * (1.0 - norm_y) - 10.0 * intensity, 1)
            code = 75 if snow >= 0.5 else (65 if rain >= 0.25 else (3 if intensity > 0.2 else 1))

            wind_arr.append(wind)
            gust_arr.append(gust)
            rain_arr.append(rain)
            snow_arr.append(snow)
            temp_arr.append(temp)
            code_arr.append(code)

        entries.append(
            {
                'hourly': {
                    'time': time_strs,
                    'wind_speed_10m': wind_arr,
                    'wind_gusts_10m': gust_arr,
                    'rain': rain_arr,
                    'snowfall': snow_arr,
                    'temperature_2m': temp_arr,
                    'weather_code': code_arr,
                }
            }
        )
    return entries
