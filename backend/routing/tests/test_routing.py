"""Unit tests for checkpoint sampling, Voronoi mileage conservation, and ETA interpolation."""

from django.test import SimpleTestCase

from routing.services.routing import METERS_PER_MILE, sample_route_checkpoints


class RoutingCheckpointTests(SimpleTestCase):
    def _mock_osrm_route(self, miles: float = 100.0, duration_sec: float = 7200.0) -> dict:
        # Straight east-west line near latitude 40N (~53.0 miles per degree longitude)
        dlon = miles / 53.0
        coords = [[-90.0 + (dlon * i / 20.0), 40.0] for i in range(21)]
        return {
            'distance': miles * METERS_PER_MILE,
            'duration': duration_sec,
            'geometry': {'type': 'LineString', 'coordinates': coords},
            'legs': [
                {
                    'summary': 'I-80 E',
                    'steps': [
                        {'distance': (miles * METERS_PER_MILE) / 2.0, 'duration': duration_sec * 0.4},
                        {'distance': (miles * METERS_PER_MILE) / 2.0, 'duration': duration_sec * 0.6},
                    ],
                }
            ],
        }

    def test_checkpoint_intervals_and_segment_sum(self):
        route = self._mock_osrm_route(miles=112.0, duration_sec=7200.0)
        for interval in (10, 25, 50):
            checkpoints, total_miles, total_sec = sample_route_checkpoints(route, interval)
            self.assertAlmostEqual(total_miles, 112.0, places=1)
            self.assertAlmostEqual(total_sec, 7200.0, places=1)
            self.assertEqual(checkpoints[0]['mile_marker'], 0.0)
            self.assertAlmostEqual(checkpoints[-1]['mile_marker'], 112.0, places=1)

            seg_sum = sum(cp['segment_miles'] for cp in checkpoints)
            self.assertAlmostEqual(seg_sum, 112.0, delta=0.2)

    def test_eta_is_monotonic_and_respects_step_speeds(self):
        route = self._mock_osrm_route(miles=100.0, duration_sec=10000.0)
        checkpoints, _, _ = sample_route_checkpoints(route, 25)
        etas = [cp['eta_seconds'] for cp in checkpoints]
        self.assertEqual(etas[0], 0.0)
        self.assertAlmostEqual(etas[-1], 10000.0, places=1)
        self.assertTrue(all(etas[i] < etas[i + 1] for i in range(len(etas) - 1)))
        # Midpoint at 50 miles ends step 1 (40% of duration = 4000s)
        mid = next(cp for cp in checkpoints if abs(cp['mile_marker'] - 50.0) < 0.5)
        self.assertAlmostEqual(mid['eta_seconds'], 4000.0, delta=50.0)

    def test_hos_breaks_shift_downstream_etas_after_8h(self):
        # 12h driving (43200s) across 720 miles -> 1 mandatory 30-min (1800s) break after 8h
        route = self._mock_osrm_route(miles=720.0, duration_sec=43200.0)
        cps_no_hos, _, total_no_hos = sample_route_checkpoints(route, 50, include_hos_breaks=False)
        cps_hos, _, total_hos = sample_route_checkpoints(route, 50, include_hos_breaks=True)
        self.assertEqual(total_hos, total_no_hos + 1800.0)
        self.assertEqual(cps_hos[0]['eta_seconds'], cps_no_hos[0]['eta_seconds'])
        self.assertEqual(cps_hos[-1]['eta_seconds'], cps_no_hos[-1]['eta_seconds'] + 1800.0)
        self.assertEqual(cps_hos[-1]['hos_breaks_taken'], 1)

    def test_weather_cache_prevents_duplicate_upstream_calls(self):
        from datetime import datetime, timezone
        from unittest.mock import patch
        from django.core.cache import cache
        from routing.services.weather import fetch_hourly_weather_batch

        cache.clear()
        now = datetime.now(timezone.utc)
        pts = [(41.88, -87.63), (39.74, -104.99)]
        fake_resp = [{'hourly': {'time': ['2026-12-17T00:00'], 'wind_speed_10m': [12.0]}}] * 2

        with patch('routing.services.weather._fetch_open_meteo_batch', return_value=fake_resp) as mock_fetch:
            first = fetch_hourly_weather_batch(pts, now, now)
            second = fetch_hourly_weather_batch(pts, now, now)
            self.assertEqual(len(first), 2)
            self.assertEqual(len(second), 2)
            self.assertEqual(mock_fetch.call_count, 1)

    def test_met_no_fallback_on_open_meteo_429(self):
        from datetime import datetime, timezone
        from unittest.mock import MagicMock, patch
        import requests
        from django.core.cache import cache
        from routing.services.weather import fetch_hourly_weather_batch

        cache.clear()
        now = datetime.now(timezone.utc)
        pts = [(41.88, -87.63)]
        resp_429 = MagicMock()
        resp_429.status_code = 429
        err_429 = requests.HTTPError('429 Too Many Requests', response=resp_429)
        fake_met_hourly = {'hourly': {'time': ['2026-12-17T00:00'], 'wind_speed_10m': [18.5]}}

        with (
            patch('routing.services.weather._fetch_open_meteo_batch', side_effect=err_429),
            patch('routing.services.weather._fetch_met_no_station', return_value=fake_met_hourly),
        ):
            res = fetch_hourly_weather_batch(pts, now, now)
            self.assertEqual(len(res), 1)
            self.assertEqual(res[0]['hourly']['wind_speed_10m'][0], 18.5)
