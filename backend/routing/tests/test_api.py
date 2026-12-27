"""API tests for health, geocode, and plan-route endpoints using mocked upstream APIs."""

from unittest.mock import patch
from django.test import TestCase
from rest_framework.test import APIClient

from routing.services.routing import METERS_PER_MILE


def _fake_osrm_route(miles: float, duration_sec: float, lat_offset: float, summary: str) -> dict:
    coords = [
        [-87.63, 41.88],
        [-96.0, 41.2 + lat_offset],
        [-104.99, 39.74],
    ]
    return {
        'distance': miles * METERS_PER_MILE,
        'duration': duration_sec,
        'geometry': {'type': 'LineString', 'coordinates': coords},
        'legs': [
            {
                'summary': summary,
                'steps': [{'distance': miles * METERS_PER_MILE, 'duration': duration_sec}],
            }
        ],
    }


def _fake_weather_entry(wind: float, rain: float = 0.0, snow: float = 0.0) -> dict:
    times = [f'2026-12-17T{h:02d}:00' for h in range(24)] + [
        f'2026-12-18T{h:02d}:00' for h in range(24)
    ] + [f'2026-12-19T{h:02d}:00' for h in range(24)]
    n = len(times)
    return {
        'hourly': {
            'time': times,
            'wind_speed_10m': [wind] * n,
            'wind_gusts_10m': [wind * 1.2] * n,
            'rain': [rain] * n,
            'snowfall': [snow] * n,
            'temperature_2m': [35.0] * n,
            'weather_code': [3] * n,
        }
    }


class RoutingApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_health_endpoint(self):
        resp = self.client.get('/api/health/')
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()['status'], 'ok')

    def test_plan_route_validation_errors(self):
        resp = self.client.post(
            '/api/plan-route/',
            {
                'origin': 'Chicago, IL',
                'destination': 'Chicago, IL',
                'departure_time': '2026-12-17T10:00:00Z',
                'load_weight_lbs': 35000,
                'sample_interval_miles': 25,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 400)

    @patch('routing.services.planner.fetch_hourly_weather_batch')
    @patch('routing.services.planner.fetch_three_routes')
    @patch('routing.services.planner.resolve_location')
    def test_plan_route_success_and_heatmap_shape(self, mock_loc, mock_routes, mock_weather):
        mock_loc.side_effect = [
            {'label': 'Chicago, Illinois', 'lat': 41.88, 'lon': -87.63},
            {'label': 'Denver, Colorado', 'lat': 39.74, 'lon': -104.99},
        ]
        mock_routes.return_value = [
            _fake_osrm_route(950, 54000, 0.5, 'I-80 W'),
            _fake_osrm_route(1020, 58000, -1.2, 'I-70 W'),
            _fake_osrm_route(1100, 62000, 1.8, 'I-90 W'),
        ]
        mock_weather.side_effect = lambda pts, *_args: [_fake_weather_entry(15.0) for _ in pts]

        resp = self.client.post(
            '/api/plan-route/',
            {
                'origin': 'Chicago, IL',
                'destination': 'Denver, CO',
                'departure_time': '2026-12-17T12:00:00Z',
                'load_weight_lbs': 38000,
                'sample_interval_miles': 50,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(len(body['routes']), 3)
        self.assertTrue(body['routes'][0]['recommended'])
        self.assertEqual(len(body['corridor_heatmap']['hours']), 49)
        self.assertGreater(len(body['corridor_heatmap']['points']), 5)
        self.assertEqual(len(body['corridor_heatmap']['points'][0]['risk']), 49)
