"""Weather risk classification, load rules, and route recommendation logic."""

from dataclasses import dataclass
from typing import Any


RISK_ORDER = ('LOW', 'MODERATE', 'HIGH', 'SEVERE', 'NO_TRAVEL')
RISK_SCORE_MAP = {name: idx for idx, name in enumerate(RISK_ORDER)}
RISK_LABELS = {
    'LOW': 'Low',
    'MODERATE': 'Moderate',
    'HIGH': 'High',
    'SEVERE': 'Severe',
    'NO_TRAVEL': 'No Travel',
}


@dataclass(frozen=True)
class RiskAssessment:
    level: str
    score: int
    drivers: list[str]


def _classify_wind_base(wind_mph: float) -> str:
    if wind_mph >= 55.0:
        return 'NO_TRAVEL'
    if wind_mph >= 45.0:
        return 'SEVERE'
    if wind_mph >= 35.0:
        return 'HIGH'
    if wind_mph >= 25.0:
        return 'MODERATE'
    return 'LOW'


def _classify_rain(rain_in_hr: float) -> str:
    if rain_in_hr > 1.00:
        return 'NO_TRAVEL'
    if rain_in_hr >= 0.50:
        return 'SEVERE'
    if rain_in_hr >= 0.25:
        return 'HIGH'
    if rain_in_hr >= 0.10:
        return 'MODERATE'
    return 'LOW'


def _classify_snow(snow_in_hr: float) -> str:
    if snow_in_hr > 3.0:
        return 'NO_TRAVEL'
    if snow_in_hr >= 2.0:
        return 'SEVERE'
    if snow_in_hr >= 1.0:
        return 'HIGH'
    if snow_in_hr >= 0.5:
        return 'MODERATE'
    return 'LOW'


def classify_weather_risk(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_weight_lbs: float,
    empty_high_profile: bool = False,
) -> RiskAssessment:
    """Classify weather risk at a checkpoint applying precipitation, wind, and load rules."""
    wind_mph = max(0.0, float(wind_mph))
    rain_in_hr = max(0.0, float(rain_in_hr))
    snow_in_hr = max(0.0, float(snow_in_hr))
    load_weight_lbs = max(0.0, float(load_weight_lbs))

    wind_level = _classify_wind_base(wind_mph)
    drivers: list[str] = []

    # Load-weight wind overrides per specification
    if wind_mph >= 55.0:
        wind_level = 'NO_TRAVEL'
        drivers.append(f'Wind {wind_mph:.1f} mph (>=55 mph No Travel for any load)')
    elif 45.0 <= wind_mph < 55.0 and load_weight_lbs > 30000:
        wind_level = 'NO_TRAVEL'
        drivers.append(
            f'Wind {wind_mph:.1f} mph + load {load_weight_lbs:,.0f} lb (>30,000 lb -> No Travel)'
        )
    elif 35.0 <= wind_mph < 45.0 and load_weight_lbs > 40000:
        wind_level = 'SEVERE'
        drivers.append(
            f'Wind {wind_mph:.1f} mph + load {load_weight_lbs:,.0f} lb (>40,000 lb -> Severe)'
        )
    elif wind_level != 'LOW':
        drivers.append(f'Wind {wind_mph:.1f} mph ({RISK_LABELS[wind_level]})')

    # Empty / High-Profile trailer tightens wind thresholds by 5 mph
    if empty_high_profile:
        tightened_level = _classify_wind_base(wind_mph + 5.0)
        if RISK_SCORE_MAP[tightened_level] > RISK_SCORE_MAP[wind_level]:
            wind_level = tightened_level
            drivers.append(
                f'Wind {wind_mph:.1f} mph + Empty/High-Profile trailer (-5 mph threshold -> {RISK_LABELS[wind_level]})'
            )

    rain_level = _classify_rain(rain_in_hr)
    if rain_level != 'LOW':
        drivers.append(f'Rain {rain_in_hr:.2f} in/hr ({RISK_LABELS[rain_level]})')

    snow_level = _classify_snow(snow_in_hr)
    if snow_level != 'LOW':
        drivers.append(f'Snow {snow_in_hr:.2f} in/hr ({RISK_LABELS[snow_level]})')

    final_score = max(
        RISK_SCORE_MAP[wind_level],
        RISK_SCORE_MAP[rain_level],
        RISK_SCORE_MAP[snow_level],
    )
    final_level = RISK_ORDER[final_score]

    if not drivers:
        drivers.append('Clear / within low-risk thresholds')

    return RiskAssessment(level=final_level, score=final_score, drivers=drivers)


def summarize_route_risk(
    checkpoints: list[dict[str, Any]],
    total_distance_miles: float,
) -> dict[str, Any]:
    """Compute risk mileage breakdown, weighted average risk, and peak risk level."""
    miles_by_level = {level: 0.0 for level in RISK_ORDER}
    weighted_score_sum = 0.0
    total_seg_miles = 0.0
    max_score = 0

    for cp in checkpoints:
        seg = float(cp.get('segment_miles', 0.0))
        level = cp['risk_level']
        score = int(cp['risk_score'])
        miles_by_level[level] += seg
        weighted_score_sum += score * seg
        total_seg_miles += seg
        if score > max_score:
            max_score = score

    denom = total_seg_miles if total_seg_miles > 0 else total_distance_miles
    if denom > 0:
        avg_risk = weighted_score_sum / denom
    elif checkpoints:
        avg_risk = sum(int(cp['risk_score']) for cp in checkpoints) / len(checkpoints)
    else:
        avg_risk = 0.0

    rounded_breakdown = {k: round(v, 1) for k, v in miles_by_level.items()}
    return {
        'no_travel_miles': rounded_breakdown['NO_TRAVEL'],
        'severe_miles': rounded_breakdown['SEVERE'],
        'high_miles': rounded_breakdown['HIGH'],
        'moderate_miles': rounded_breakdown['MODERATE'],
        'low_miles': rounded_breakdown['LOW'],
        'avg_risk_score': round(avg_risk, 3),
        'max_risk_level': RISK_ORDER[max_score],
        'risk_breakdown_miles': rounded_breakdown,
    }


def _recommendation_sort_key(route: dict[str, Any]) -> tuple[float, float, float, float, float]:
    """Sort by: No Travel miles -> Severe miles -> High miles -> Avg risk -> Travel time."""
    return (
        round(float(route['no_travel_miles']), 1),
        round(float(route['severe_miles']), 1),
        round(float(route['high_miles']), 1),
        round(float(route['avg_risk_score']), 3),
        float(route['duration_seconds']),
    )


def _explain_ranking(winner: dict[str, Any], runner_up: dict[str, Any] | None) -> tuple[str, str]:
    if not runner_up:
        return ('Only viable route evaluated.', 'Only Viable Route')

    if winner['no_travel_miles'] < runner_up['no_travel_miles']:
        return (
            f"Avoids No-Travel conditions ({winner['no_travel_miles']:.1f} mi vs "
            f"{runner_up['no_travel_miles']:.1f} mi on {runner_up['name']}).",
            'Avoids No-Travel Miles',
        )
    if winner['severe_miles'] < runner_up['severe_miles']:
        return (
            f"Fewest Severe weather miles ({winner['severe_miles']:.1f} mi vs "
            f"{runner_up['severe_miles']:.1f} mi on {runner_up['name']}).",
            'Fewest Severe Miles',
        )
    if winner['high_miles'] < runner_up['high_miles']:
        return (
            f"Tied on Severe miles ({winner['severe_miles']:.1f} mi); fewest High-risk miles "
            f"({winner['high_miles']:.1f} mi vs {runner_up['high_miles']:.1f} mi).",
            'Fewest High Miles',
        )
    if winner['avg_risk_score'] < runner_up['avg_risk_score']:
        return (
            f"Lowest average corridor risk ({winner['avg_risk_score']:.2f} vs "
            f"{runner_up['avg_risk_score']:.2f} on {runner_up['name']}).",
            'Lowest Average Risk',
        )
    return (
        f"Matched lowest weather risk with fastest travel time "
        f"({winner['duration_formatted']} vs {runner_up['duration_formatted']}).",
        'Shortest Travel Time',
    )


def rank_and_recommend_routes(routes: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], str | None]:
    """Rank routes by safety + time rules and attach recommendation explanations."""
    if not routes:
        return [], None

    ranked = sorted(routes, key=_recommendation_sort_key)
    runner_up = ranked[1] if len(ranked) > 1 else None

    for idx, route in enumerate(ranked, start=1):
        route['rank'] = idx
        route['recommended'] = idx == 1
        if idx == 1:
            reason, tiebreaker = _explain_ranking(route, runner_up)
            route['recommendation_reason'] = reason
            route['winning_tiebreaker'] = tiebreaker
        else:
            diffs = []
            if route['no_travel_miles'] > ranked[0]['no_travel_miles']:
                diffs.append(f"+{route['no_travel_miles'] - ranked[0]['no_travel_miles']:.1f} No-Travel mi")
            if route['severe_miles'] > ranked[0]['severe_miles']:
                diffs.append(f"+{route['severe_miles'] - ranked[0]['severe_miles']:.1f} Severe mi")
            if route['high_miles'] > ranked[0]['high_miles']:
                diffs.append(f"+{route['high_miles'] - ranked[0]['high_miles']:.1f} High mi")
            if not diffs and route['avg_risk_score'] > ranked[0]['avg_risk_score']:
                diffs.append(f"+{route['avg_risk_score'] - ranked[0]['avg_risk_score']:.2f} avg risk")
            if not diffs:
                extra_min = max(1, round((route['duration_seconds'] - ranked[0]['duration_seconds']) / 60))
                diffs.append(f"+{extra_min} min travel time")
            route['recommendation_reason'] = f"Ranked #{idx}: {', '.join(diffs)} vs recommended route."
            route['winning_tiebreaker'] = None

    advisory = None
    if all(r['no_travel_miles'] > 0 for r in ranked):
        advisory = (
            'All 3 route options encounter No-Travel conditions for your departure time and load weight. '
            'Use the 0-48h forecast slider to identify a safer departure window.'
        )
    elif ranked[0]['severe_miles'] > 0:
        advisory = (
            f"Recommended route still includes {ranked[0]['severe_miles']:.1f} miles of Severe weather. "
            'Exercise caution or evaluate delaying departure.'
        )

    return ranked, advisory
