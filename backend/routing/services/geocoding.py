"""Geocoding service using Open-Meteo Geocoding (primary) with Photon/Nominatim fallback."""

import logging
from typing import Any
from django.core.cache import cache
import requests

logger = logging.getLogger(__name__)

OPEN_METEO_GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search'
PHOTON_URL = 'https://photon.komoot.io/api/'
NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
REQUEST_HEADERS = {'User-Agent': 'SpotterWeatherTruckRouting/1.0'}


class GeocodingError(Exception):
    """Raised when an origin or destination cannot be resolved."""


def _format_open_meteo_label(item: dict[str, Any]) -> str:
    parts: list[str] = []
    name = item.get('name')
    admin1 = item.get('admin1')
    country = item.get('country')
    if name:
        parts.append(name)
    if admin1 and admin1 != name:
        parts.append(admin1)
    if country and country not in ('United States', 'USA'):
        parts.append(country)
    elif country in ('United States', 'USA') and not admin1:
        parts.append('USA')
    return ', '.join(parts) or 'Unknown location'


def _format_photon_label(props: dict[str, Any]) -> str:
    parts: list[str] = []
    name = props.get('name')
    city = props.get('city')
    state = props.get('state')
    country = props.get('country')

    if name:
        parts.append(name)
    if city and city != name:
        parts.append(city)
    if state:
        parts.append(state)
    if country and country not in ('United States', 'USA'):
        parts.append(country)
    elif country in ('United States', 'USA') and not state:
        parts.append('USA')
    return ', '.join(parts) or props.get('street') or 'Unknown location'


def search_places(query: str, limit: int = 6) -> list[dict[str, Any]]:
    """Return geocoded suggestions for a city, state, country, or address query."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return []

    cache_key = f'geo:v2:{cleaned.lower()}:{limit}'
    cached = cache.get(cache_key)
    if cached:
        return cached

    results: list[dict[str, Any]] = []

    # 1. Primary: Open-Meteo Geocoding (fast, reliable, zero API key)
    try:
        resp = requests.get(
            OPEN_METEO_GEOCODE_URL,
            params={'name': cleaned, 'count': limit, 'language': 'en', 'format': 'json'},
            timeout=6,
        )
        resp.raise_for_status()
        for item in resp.json().get('results', []):
            results.append(
                {
                    'label': _format_open_meteo_label(item),
                    'lat': round(float(item['latitude']), 6),
                    'lon': round(float(item['longitude']), 6),
                }
            )
    except requests.RequestException as exc:
        logger.warning('Open-Meteo geocoding failed for %r: %s', cleaned, exc)

    # 2. Fallback: Photon (helpful for detailed street addresses)
    if not results:
        try:
            resp = requests.get(
                PHOTON_URL,
                params={'q': cleaned, 'limit': limit, 'lang': 'en'},
                headers=REQUEST_HEADERS,
                timeout=6,
            )
            resp.raise_for_status()
            for feat in resp.json().get('features', []):
                coords = feat.get('geometry', {}).get('coordinates')
                if not coords or len(coords) < 2:
                    continue
                props = feat.get('properties', {})
                results.append(
                    {
                        'label': _format_photon_label(props),
                        'lat': round(float(coords[1]), 6),
                        'lon': round(float(coords[0]), 6),
                    }
                )
        except requests.RequestException as exc:
            logger.warning('Photon geocoding failed for %r: %s', cleaned, exc)

    # 3. Secondary Fallback: Nominatim
    if not results:
        try:
            resp = requests.get(
                NOMINATIM_URL,
                params={'q': cleaned, 'format': 'json', 'limit': limit},
                headers=REQUEST_HEADERS,
                timeout=6,
            )
            resp.raise_for_status()
            for item in resp.json():
                results.append(
                    {
                        'label': item.get('display_name', cleaned),
                        'lat': round(float(item['lat']), 6),
                        'lon': round(float(item['lon']), 6),
                    }
                )
        except requests.RequestException as exc:
            logger.warning('Nominatim geocoding failed for %r: %s', cleaned, exc)

    if results:
        cache.set(cache_key, results, timeout=3600)

    return results


def resolve_location(query: str, coords: dict[str, float] | None = None) -> dict[str, Any]:
    """Resolve an origin/destination string or preselected coordinates."""
    if coords and 'lat' in coords and 'lon' in coords:
        return {
            'label': query.strip() or f"{coords['lat']:.4f}, {coords['lon']:.4f}",
            'lat': float(coords['lat']),
            'lon': float(coords['lon']),
        }

    matches = search_places(query, limit=1)
    if not matches:
        raise GeocodingError(
            f'Could not find location for "{query}". Please try a city/state or address.'
        )
    return matches[0]
