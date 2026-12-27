export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE' | 'NO_TRAVEL';

export type SamplingInterval = 10 | 25 | 50;

export type HeatmapMetric = 'risk' | 'wind' | 'rain' | 'snow';

export type TruckTypeId = 'semi_van' | 'reefer' | 'flatbed' | 'tanker' | 'box_truck';

export type BasemapStyleId = 'dark' | 'satellite' | 'light';

export interface GeoLocation {
  label: string;
  lat: number;
  lon: number;
}

export interface Checkpoint {
  index: number;
  lat: number;
  lon: number;
  mile_marker: number;
  segment_miles: number;
  eta_iso: string;
  eta_hours_from_departure: number;
  wind_mph: number;
  wind_gusts_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  temperature_f: number;
  weather_code: number;
  risk_level: RiskLevel;
  risk_score: number;
  risk_drivers: string[];
  hos_breaks_taken?: number;
}

export interface RiskBreakdownMiles {
  LOW: number;
  MODERATE: number;
  HIGH: number;
  SEVERE: number;
  NO_TRAVEL: number;
}

export interface RouteOption {
  id: string;
  name: string;
  summary: string;
  rank: number;
  recommended: boolean;
  recommendation_reason: string;
  winning_tiebreaker?: string | null;
  distance_miles: number;
  duration_seconds: number;
  duration_formatted: string;
  no_travel_miles: number;
  severe_miles: number;
  high_miles: number;
  moderate_miles: number;
  low_miles: number;
  avg_risk_score: number;
  max_risk_level: RiskLevel;
  risk_breakdown_miles: RiskBreakdownMiles;
  geometry: [number, number][]; // [lon, lat][]
  checkpoints: Checkpoint[];
}

export interface HeatmapPoint {
  lon: number;
  lat: number;
  risk: number[]; // length 49 (0..48h)
  wind: number[];
  rain: number[];
  snow: number[];
}

export interface CorridorHeatmap {
  base_time_iso: string;
  hours: number[]; // [0..48]
  points: HeatmapPoint[];
}

export interface PlanRouteRequest {
  origin: string;
  destination: string;
  origin_coords?: { lat: number; lon: number };
  destination_coords?: { lat: number; lon: number };
  departure_time: string; // ISO-8601
  load_weight_lbs: number;
  sample_interval_miles: SamplingInterval;
  weather_mode?: 'live' | 'demo_storm';
  empty_high_profile?: boolean;
  include_hos_breaks?: boolean;
}

export interface PlanRouteResponse {
  origin: GeoLocation;
  destination: GeoLocation;
  departure_time_iso: string;
  load_weight_lbs: number;
  sample_interval_miles: SamplingInterval;
  weather_mode: 'live' | 'demo_storm';
  empty_high_profile?: boolean;
  include_hos_breaks?: boolean;
  advisory: string | null;
  routes: RouteOption[];
  corridor_heatmap: CorridorHeatmap;
}
