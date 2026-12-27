import type { GeoLocation, PlanRouteRequest, PlanRouteResponse } from '../types/routing';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export async function geocodePlaces(
  query: string,
  signal?: AbortSignal,
): Promise<GeoLocation[]> {
  if (query.trim().length < 2) return [];
  const url = `${API_BASE}/api/geocode/?q=${encodeURIComponent(query.trim())}`;
  const resp = await fetch(url, { signal });
  if (!resp.ok) return [];
  const data = (await resp.json()) as { results?: GeoLocation[] };
  return data.results ?? [];
}

export async function planTrip(payload: PlanRouteRequest): Promise<PlanRouteResponse> {
  const resp = await fetch(`${API_BASE}/api/plan-route/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const detailMsg =
      typeof data?.details === 'object'
        ? Object.values(data.details).flat().join(' ')
        : '';
    throw new Error(data?.error || detailMsg || `Request failed (${resp.status})`);
  }
  return data as PlanRouteResponse;
}
