"""Unit tests for every wind/rain/snow threshold, load rule, and route ranking rule."""

from django.test import SimpleTestCase

from routing.services.risk import (
    classify_weather_risk,
    rank_and_recommend_routes,
    summarize_route_risk,
)


class RiskClassificationTests(SimpleTestCase):
    def test_wind_thresholds(self):
        self.assertEqual(classify_weather_risk(24.9, 0, 0, 10000).level, 'LOW')
        self.assertEqual(classify_weather_risk(25.0, 0, 0, 10000).level, 'MODERATE')
        self.assertEqual(classify_weather_risk(34.9, 0, 0, 10000).level, 'MODERATE')
        self.assertEqual(classify_weather_risk(35.0, 0, 0, 10000).level, 'HIGH')
        self.assertEqual(classify_weather_risk(44.9, 0, 0, 10000).level, 'HIGH')
        self.assertEqual(classify_weather_risk(45.0, 0, 0, 10000).level, 'SEVERE')
        self.assertEqual(classify_weather_risk(54.9, 0, 0, 10000).level, 'SEVERE')
        self.assertEqual(classify_weather_risk(55.0, 0, 0, 0).level, 'NO_TRAVEL')

    def test_rain_thresholds(self):
        self.assertEqual(classify_weather_risk(0, 0.09, 0, 10000).level, 'LOW')
        self.assertEqual(classify_weather_risk(0, 0.10, 0, 10000).level, 'MODERATE')
        self.assertEqual(classify_weather_risk(0, 0.24, 0, 10000).level, 'MODERATE')
        self.assertEqual(classify_weather_risk(0, 0.25, 0, 10000).level, 'HIGH')
        self.assertEqual(classify_weather_risk(0, 0.49, 0, 10000).level, 'HIGH')
        self.assertEqual(classify_weather_risk(0, 0.50, 0, 10000).level, 'SEVERE')
        self.assertEqual(classify_weather_risk(0, 1.00, 0, 10000).level, 'SEVERE')
        self.assertEqual(classify_weather_risk(0, 1.01, 0, 10000).level, 'NO_TRAVEL')

    def test_snow_thresholds(self):
        self.assertEqual(classify_weather_risk(0, 0, 0.49, 10000).level, 'LOW')
        self.assertEqual(classify_weather_risk(0, 0, 0.50, 10000).level, 'MODERATE')
        self.assertEqual(classify_weather_risk(0, 0, 0.99, 10000).level, 'MODERATE')
        self.assertEqual(classify_weather_risk(0, 0, 1.00, 10000).level, 'HIGH')
        self.assertEqual(classify_weather_risk(0, 0, 1.99, 10000).level, 'HIGH')
        self.assertEqual(classify_weather_risk(0, 0, 2.00, 10000).level, 'SEVERE')
        self.assertEqual(classify_weather_risk(0, 0, 3.00, 10000).level, 'SEVERE')
        self.assertEqual(classify_weather_risk(0, 0, 3.01, 10000).level, 'NO_TRAVEL')

    def test_load_weight_overrides(self):
        # 45-54 mph + <=30,000 lb -> Severe; + >30,000 lb -> No Travel
        self.assertEqual(classify_weather_risk(48.0, 0, 0, 30000).level, 'SEVERE')
        res_over_30k = classify_weather_risk(48.0, 0, 0, 30001)
        self.assertEqual(res_over_30k.level, 'NO_TRAVEL')
        self.assertTrue(any('30,000' in d for d in res_over_30k.drivers))

        # 35-44 mph + <=40,000 lb -> High; + >40,000 lb -> Severe
        self.assertEqual(classify_weather_risk(38.0, 0, 0, 40000).level, 'HIGH')
        res_over_40k = classify_weather_risk(38.0, 0, 0, 40001)
        self.assertEqual(res_over_40k.level, 'SEVERE')
        self.assertTrue(any('40,000' in d for d in res_over_40k.drivers))

        # >=55 mph -> No Travel for any load (even 0 lb empty trailer)
        self.assertEqual(classify_weather_risk(55.0, 0, 0, 0).level, 'NO_TRAVEL')

    def test_empty_high_profile_trailer_tightens_wind_thresholds(self):
        # 31 mph is Moderate normally, but High for Empty/High-Profile (+5 mph sensitivity)
        self.assertEqual(classify_weather_risk(31.0, 0, 0, 12000, empty_high_profile=False).level, 'MODERATE')
        res = classify_weather_risk(31.0, 0, 0, 12000, empty_high_profile=True)
        self.assertEqual(res.level, 'HIGH')
        self.assertTrue(any('Empty/High-Profile' in d for d in res.drivers))
        # 50 mph -> No Travel when empty/high-profile
        self.assertEqual(classify_weather_risk(50.0, 0, 0, 12000, empty_high_profile=True).level, 'NO_TRAVEL')


class RouteRecommendationTests(SimpleTestCase):
    def _make_route(
        self,
        name: str,
        *,
        no_travel: float = 0.0,
        severe: float = 0.0,
        high: float = 0.0,
        avg_risk: float = 0.0,
        duration_sec: int = 3600,
    ) -> dict:
        return {
            'id': name,
            'name': name,
            'no_travel_miles': no_travel,
            'severe_miles': severe,
            'high_miles': high,
            'moderate_miles': 0.0,
            'low_miles': 100.0,
            'avg_risk_score': avg_risk,
            'duration_seconds': duration_sec,
            'duration_formatted': f'{duration_sec // 3600}h {(duration_sec % 3600) // 60}m',
        }

    def test_ranking_priority_order(self):
        # Route A is slower but has 0 Severe miles; Route B has Severe miles; Route C has No Travel
        r_no_travel = self._make_route('R-NoTravel', no_travel=25.0, severe=0.0, duration_sec=3000)
        r_severe = self._make_route('R-Severe', severe=25.0, high=0.0, avg_risk=0.5, duration_sec=3200)
        r_safe = self._make_route('R-Safe', severe=0.0, high=50.0, avg_risk=1.0, duration_sec=4000)

        ranked, advisory = rank_and_recommend_routes([r_no_travel, r_severe, r_safe])
        self.assertEqual([r['name'] for r in ranked], ['R-Safe', 'R-Severe', 'R-NoTravel'])
        self.assertTrue(ranked[0]['recommended'])
        self.assertIsNone(advisory)

    def test_tiebreakers_high_miles_avg_risk_and_duration(self):
        # Same severe (0), compare high miles -> avg risk -> duration
        r1 = self._make_route('R1', severe=0.0, high=25.0, avg_risk=0.4, duration_sec=3600)
        r2 = self._make_route('R2', severe=0.0, high=0.0, avg_risk=0.6, duration_sec=5000)
        r3 = self._make_route('R3', severe=0.0, high=0.0, avg_risk=0.3, duration_sec=4500)
        r4 = self._make_route('R4', severe=0.0, high=0.0, avg_risk=0.3, duration_sec=3900)

        ranked, _ = rank_and_recommend_routes([r1, r2, r3, r4])
        self.assertEqual([r['name'] for r in ranked], ['R4', 'R3', 'R2', 'R1'])

    def test_summarize_route_risk_weighted(self):
        checkpoints = [
            {'segment_miles': 50.0, 'risk_level': 'LOW', 'risk_score': 0},
            {'segment_miles': 50.0, 'risk_level': 'SEVERE', 'risk_score': 3},
        ]
        summary = summarize_route_risk(checkpoints, 100.0)
        self.assertEqual(summary['severe_miles'], 50.0)
        self.assertEqual(summary['low_miles'], 50.0)
        self.assertEqual(summary['avg_risk_score'], 1.5)
        self.assertEqual(summary['max_risk_level'], 'SEVERE')
