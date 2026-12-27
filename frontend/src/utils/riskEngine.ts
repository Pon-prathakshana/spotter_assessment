import type {
  Checkpoint,
  CorridorHeatmap,
  HeatmapPoint,
  RiskBreakdownMiles,
  RiskLevel,
  RouteOption,
} from '../types/routing';

const RISK_ORDER: RiskLevel[] = ['LOW', 'MODERATE', 'HIGH', 'SEVERE', 'NO_TRAVEL'];
const RISK_LABELS: Record<RiskLevel, string> = {
  LOW: 'Low',
  MODERATE: 'Moderate',
  HIGH: 'High',
  SEVERE: 'Severe',
  NO_TRAVEL: 'No Travel',
};

function riskScore(level: RiskLevel): number {
  return RISK_ORDER.indexOf(level);
}

function classifyWindBase(windMph: number): RiskLevel {
  if (windMph >= 55) return 'NO_TRAVEL';
  if (windMph >= 45) return 'SEVERE';
  if (windMph >= 35) return 'HIGH';
  if (windMph >= 25) return 'MODERATE';
  return 'LOW';
}

function classifyRain(rainInHr: number): RiskLevel {
  if (rainInHr > 1.0) return 'NO_TRAVEL';
  if (rainInHr >= 0.5) return 'SEVERE';
  if (rainInHr >= 0.25) return 'HIGH';
  if (rainInHr >= 0.1) return 'MODERATE';
  return 'LOW';
}

function classifySnow(snowInHr: number): RiskLevel {
  if (snowInHr > 3.0) return 'NO_TRAVEL';
  if (snowInHr >= 2.0) return 'SEVERE';
  if (snowInHr >= 1.0) return 'HIGH';
  if (snowInHr >= 0.5) return 'MODERATE';
  return 'LOW';
}

export function classifyCheckpointRiskClient(
  windMph: number,
  rainInHr: number,
  snowInHr: number,
  loadWeightLbs: number,
  emptyHighProfile: boolean,
): { level: RiskLevel; score: number; drivers: string[] } {
  const w = Math.max(0, windMph);
  const r = Math.max(0, rainInHr);
  const s = Math.max(0, snowInHr);
  const load = Math.max(0, loadWeightLbs);

  let windLevel = classifyWindBase(w);
  const drivers: string[] = [];

  if (w >= 55) {
    windLevel = 'NO_TRAVEL';
    drivers.push(`Wind ${w.toFixed(1)} mph (>=55 mph No Travel for any load)`);
  } else if (w >= 45 && w < 55 && load > 30000) {
    windLevel = 'NO_TRAVEL';
    drivers.push(`Wind ${w.toFixed(1)} mph + load ${load.toLocaleString()} lb (>30,000 lb -> No Travel)`);
  } else if (w >= 35 && w < 45 && load > 40000) {
    windLevel = 'SEVERE';
    drivers.push(`Wind ${w.toFixed(1)} mph + load ${load.toLocaleString()} lb (>40,000 lb -> Severe)`);
  } else if (windLevel !== 'LOW') {
    drivers.push(`Wind ${w.toFixed(1)} mph (${RISK_LABELS[windLevel]})`);
  }

  if (emptyHighProfile) {
    const tightened = classifyWindBase(w + 5);
    if (riskScore(tightened) > riskScore(windLevel)) {
      windLevel = tightened;
      drivers.push(
        `Wind ${w.toFixed(1)} mph + Empty/High-Profile trailer (-5 mph threshold -> ${RISK_LABELS[windLevel]})`,
      );
    }
  }

  const rainLevel = classifyRain(r);
  if (rainLevel !== 'LOW') {
    drivers.push(`Rain ${r.toFixed(2)} in/hr (${RISK_LABELS[rainLevel]})`);
  }

  const snowLevel = classifySnow(s);
  if (snowLevel !== 'LOW') {
    drivers.push(`Snow ${s.toFixed(2)} in/hr (${RISK_LABELS[snowLevel]})`);
  }

  const finalScore = Math.max(riskScore(windLevel), riskScore(rainLevel), riskScore(snowLevel));
  const finalLevel = RISK_ORDER[finalScore] ?? 'LOW';
  if (drivers.length === 0) {
    drivers.push('Clear / within low-risk thresholds');
  }
  return { level: finalLevel, score: finalScore, drivers };
}

function summarizeAndRankRoutes(routes: RouteOption[]): {
  routes: RouteOption[];
  advisory: string | null;
} {
  const sorted = [...routes].sort((a, b) => {
    const dNt = Number(a.no_travel_miles.toFixed(1)) - Number(b.no_travel_miles.toFixed(1));
    if (dNt !== 0) return dNt;
    const dSev = Number(a.severe_miles.toFixed(1)) - Number(b.severe_miles.toFixed(1));
    if (dSev !== 0) return dSev;
    const dHigh = Number(a.high_miles.toFixed(1)) - Number(b.high_miles.toFixed(1));
    if (dHigh !== 0) return dHigh;
    const dAvg = Number(a.avg_risk_score.toFixed(3)) - Number(b.avg_risk_score.toFixed(3));
    if (dAvg !== 0) return dAvg;
    return a.duration_seconds - b.duration_seconds;
  });

  const runnerUp = sorted[1];
  const ranked = sorted.map((route, idx) => {
    const rank = idx + 1;
    const recommended = rank === 1;
    let recommendation_reason = 'Only viable route evaluated.';
    let winning_tiebreaker: string | null = recommended ? 'Only Viable Route' : null;

    if (recommended && runnerUp) {
      if (route.no_travel_miles < runnerUp.no_travel_miles) {
        recommendation_reason = `Avoids No-Travel conditions (${route.no_travel_miles.toFixed(1)} mi vs ${runnerUp.no_travel_miles.toFixed(1)} mi on ${runnerUp.name}).`;
        winning_tiebreaker = 'Avoids No-Travel Miles';
      } else if (route.severe_miles < runnerUp.severe_miles) {
        recommendation_reason = `Fewest Severe weather miles (${route.severe_miles.toFixed(1)} mi vs ${runnerUp.severe_miles.toFixed(1)} mi on ${runnerUp.name}).`;
        winning_tiebreaker = 'Fewest Severe Miles';
      } else if (route.high_miles < runnerUp.high_miles) {
        recommendation_reason = `Tied on Severe miles (${route.severe_miles.toFixed(1)} mi); fewest High-risk miles (${route.high_miles.toFixed(1)} mi vs ${runnerUp.high_miles.toFixed(1)} mi).`;
        winning_tiebreaker = 'Fewest High Miles';
      } else if (route.avg_risk_score < runnerUp.avg_risk_score) {
        recommendation_reason = `Lowest average corridor risk (${route.avg_risk_score.toFixed(2)} vs ${runnerUp.avg_risk_score.toFixed(2)} on ${runnerUp.name}).`;
        winning_tiebreaker = 'Lowest Average Risk';
      } else {
        recommendation_reason = `Matched lowest weather risk with fastest travel time (${route.duration_formatted} vs ${runnerUp.duration_formatted}).`;
        winning_tiebreaker = 'Shortest Travel Time';
      }
    } else if (!recommended) {
      const winner = sorted[0];
      const diffs: string[] = [];
      if (route.no_travel_miles > winner.no_travel_miles) {
        diffs.push(`+${(route.no_travel_miles - winner.no_travel_miles).toFixed(1)} No-Travel mi`);
      }
      if (route.severe_miles > winner.severe_miles) {
        diffs.push(`+${(route.severe_miles - winner.severe_miles).toFixed(1)} Severe mi`);
      }
      if (route.high_miles > winner.high_miles) {
        diffs.push(`+${(route.high_miles - winner.high_miles).toFixed(1)} High mi`);
      }
      if (diffs.length === 0 && route.avg_risk_score > winner.avg_risk_score) {
        diffs.push(`+${(route.avg_risk_score - winner.avg_risk_score).toFixed(2)} avg risk`);
      }
      if (diffs.length === 0) {
        const extraMin = Math.max(1, Math.round((route.duration_seconds - winner.duration_seconds) / 60));
        diffs.push(`+${extraMin} min travel time`);
      }
      recommendation_reason = `Ranked #${rank}: ${diffs.join(', ')} vs recommended route.`;
    }

    return {
      ...route,
      rank,
      recommended,
      recommendation_reason,
      winning_tiebreaker,
    };
  });

  let advisory: string | null = null;
  if (ranked.length > 0 && ranked.every((r) => r.no_travel_miles > 0)) {
    advisory =
      'All 3 route options encounter No-Travel conditions for this load/rig configuration. Use the Best Departure Time optimizer or 0–48h forecast slider.';
  } else if (ranked.length > 0 && ranked[0].severe_miles > 0) {
    advisory = `Recommended route includes ${ranked[0].severe_miles.toFixed(1)} miles of Severe weather. Exercise caution or check delayed departure windows.`;
  }

  return { routes: ranked, advisory };
}

/**
 * Instantaneously recalculate checkpoint risk, mileage breakdown, and route ranking
 * on the frontend for What-If load weight and Empty/High-Profile toggles (zero API calls).
 */
export function recalculateRoutesForLoadClient(
  baseRoutes: RouteOption[],
  baseHeatmap: CorridorHeatmap,
  loadWeightLbs: number,
  emptyHighProfile: boolean,
): {
  routes: RouteOption[];
  corridorHeatmap: CorridorHeatmap;
  advisory: string | null;
} {
  const updatedRoutes: RouteOption[] = baseRoutes.map((route) => {
    const milesByLevel: RiskBreakdownMiles = {
      LOW: 0,
      MODERATE: 0,
      HIGH: 0,
      SEVERE: 0,
      NO_TRAVEL: 0,
    };
    let weightedSum = 0;
    let totalSeg = 0;
    let maxScore = 0;

    const updatedCps: Checkpoint[] = route.checkpoints.map((cp) => {
      const assessed = classifyCheckpointRiskClient(
        cp.wind_mph,
        cp.rain_in_hr,
        cp.snow_in_hr,
        loadWeightLbs,
        emptyHighProfile,
      );
      milesByLevel[assessed.level] += cp.segment_miles;
      weightedSum += assessed.score * cp.segment_miles;
      totalSeg += cp.segment_miles;
      if (assessed.score > maxScore) maxScore = assessed.score;

      return {
        ...cp,
        risk_level: assessed.level,
        risk_score: assessed.score,
        risk_drivers: assessed.drivers,
      };
    });

    const denom = totalSeg > 0 ? totalSeg : route.distance_miles;
    const avgRisk = denom > 0 ? weightedSum / denom : 0;
    const rounded: RiskBreakdownMiles = {
      LOW: Number(milesByLevel.LOW.toFixed(1)),
      MODERATE: Number(milesByLevel.MODERATE.toFixed(1)),
      HIGH: Number(milesByLevel.HIGH.toFixed(1)),
      SEVERE: Number(milesByLevel.SEVERE.toFixed(1)),
      NO_TRAVEL: Number(milesByLevel.NO_TRAVEL.toFixed(1)),
    };

    return {
      ...route,
      no_travel_miles: rounded.NO_TRAVEL,
      severe_miles: rounded.SEVERE,
      high_miles: rounded.HIGH,
      moderate_miles: rounded.MODERATE,
      low_miles: rounded.LOW,
      avg_risk_score: Number(avgRisk.toFixed(3)),
      max_risk_level: RISK_ORDER[maxScore] ?? 'LOW',
      risk_breakdown_miles: rounded,
      checkpoints: updatedCps,
    };
  });

  const ranked = summarizeAndRankRoutes(updatedRoutes);

  // Recalculate 0-48h heatmap risk scores for What-If load/empty trailer as well
  const updatedPoints: HeatmapPoint[] = baseHeatmap.points.map((pt) => ({
    ...pt,
    risk: baseHeatmap.hours.map((h) => {
      const assessed = classifyCheckpointRiskClient(
        pt.wind[h] ?? 0,
        pt.rain[h] ?? 0,
        pt.snow[h] ?? 0,
        loadWeightLbs,
        emptyHighProfile,
      );
      return assessed.score;
    }),
  }));

  return {
    routes: ranked.routes,
    corridorHeatmap: { ...baseHeatmap, points: updatedPoints },
    advisory: ranked.advisory,
  };
}

export interface DepartureWindowEvaluation {
  offsetHours: number;
  severeMiles: number;
  highMiles: number;
  noTravelMiles: number;
  avgRiskScore: number;
  peakLevel: RiskLevel;
  recommendedRouteName: string;
  isBest: boolean;
  improvementLabel: string;
}

/**
 * Evaluate +0h, +2h, +4h, +6h, and +12h departure windows against the already-fetched
 * 0-48h corridor heatmap data without making extra weather API calls.
 */
export function evaluateDepartureWindows(
  routes: RouteOption[],
  heatmap: CorridorHeatmap,
  loadWeightLbs: number,
  emptyHighProfile: boolean,
): DepartureWindowEvaluation[] {
  const offsets = [0, 2, 4, 6, 12];
  const pts = heatmap.points;

  function nearestCorridorPoint(lat: number, lon: number): HeatmapPoint | null {
    if (pts.length === 0) return null;
    let best = pts[0];
    let bestD = Infinity;
    for (const p of pts) {
      const d = (p.lat - lat) ** 2 + (p.lon - lon) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  const evals = offsets.map((offset) => {
    const simulatedRoutes: RouteOption[] = routes.map((route) => {
      const milesByLevel: RiskBreakdownMiles = {
        LOW: 0,
        MODERATE: 0,
        HIGH: 0,
        SEVERE: 0,
        NO_TRAVEL: 0,
      };
      let weightedSum = 0;
      let totalSeg = 0;
      let maxScore = 0;

      for (const cp of route.checkpoints) {
        const hIdx = Math.min(48, Math.max(0, Math.round(cp.eta_hours_from_departure + offset)));
        const station = nearestCorridorPoint(cp.lat, cp.lon);
        const w = offset === 0 ? cp.wind_mph : (station?.wind[hIdx] ?? cp.wind_mph);
        const r = offset === 0 ? cp.rain_in_hr : (station?.rain[hIdx] ?? cp.rain_in_hr);
        const s = offset === 0 ? cp.snow_in_hr : (station?.snow[hIdx] ?? cp.snow_in_hr);

        const assessed = classifyCheckpointRiskClient(w, r, s, loadWeightLbs, emptyHighProfile);
        milesByLevel[assessed.level] += cp.segment_miles;
        weightedSum += assessed.score * cp.segment_miles;
        totalSeg += cp.segment_miles;
        if (assessed.score > maxScore) maxScore = assessed.score;
      }

      const denom = totalSeg > 0 ? totalSeg : route.distance_miles;
      return {
        ...route,
        no_travel_miles: Number(milesByLevel.NO_TRAVEL.toFixed(1)),
        severe_miles: Number(milesByLevel.SEVERE.toFixed(1)),
        high_miles: Number(milesByLevel.HIGH.toFixed(1)),
        moderate_miles: Number(milesByLevel.MODERATE.toFixed(1)),
        low_miles: Number(milesByLevel.LOW.toFixed(1)),
        avg_risk_score: Number((denom > 0 ? weightedSum / denom : 0).toFixed(3)),
        max_risk_level: RISK_ORDER[maxScore] ?? 'LOW',
      };
    });

    const ranked = summarizeAndRankRoutes(simulatedRoutes).routes;
    const bestRoute = ranked[0];
    return {
      offsetHours: offset,
      severeMiles: bestRoute?.severe_miles ?? 0,
      highMiles: bestRoute?.high_miles ?? 0,
      noTravelMiles: bestRoute?.no_travel_miles ?? 0,
      avgRiskScore: bestRoute?.avg_risk_score ?? 0,
      peakLevel: bestRoute?.max_risk_level ?? 'LOW',
      recommendedRouteName: bestRoute?.name ?? '',
      isBest: false,
      improvementLabel: '',
    };
  });

  const baseline = evals[0];
  let bestIdx = 0;
  for (let i = 1; i < evals.length; i++) {
    const cur = evals[i];
    const best = evals[bestIdx];
    const better =
      cur.noTravelMiles < best.noTravelMiles ||
      (cur.noTravelMiles === best.noTravelMiles && cur.severeMiles < best.severeMiles) ||
      (cur.noTravelMiles === best.noTravelMiles &&
        cur.severeMiles === best.severeMiles &&
        cur.highMiles < best.highMiles) ||
      (cur.noTravelMiles === best.noTravelMiles &&
        cur.severeMiles === best.severeMiles &&
        cur.highMiles === best.highMiles &&
        cur.avgRiskScore < best.avgRiskScore - 0.02);
    if (better) bestIdx = i;
  }

  return evals.map((item, idx) => {
    const isBest = idx === bestIdx;
    let improvementLabel = 'Baseline';
    if (idx > 0 && baseline) {
      const sevDiff = baseline.severeMiles - item.severeMiles;
      const highDiff = baseline.highMiles - item.highMiles;
      const ntDiff = baseline.noTravelMiles - item.noTravelMiles;
      if (ntDiff > 0) improvementLabel = `-${ntDiff.toFixed(0)} No-Travel mi`;
      else if (sevDiff > 0) improvementLabel = `-${sevDiff.toFixed(0)} Severe mi`;
      else if (highDiff > 0) improvementLabel = `-${highDiff.toFixed(0)} High mi`;
      else if (item.avgRiskScore < baseline.avgRiskScore - 0.02) {
        improvementLabel = `-${(baseline.avgRiskScore - item.avgRiskScore).toFixed(2)} avg risk`;
      } else {
        improvementLabel = 'Similar risk';
      }
    }
    return { ...item, isBest, improvementLabel };
  });
}
