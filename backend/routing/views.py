"""API views for health check, place geocoding, and weather-aware truck routing."""

from django.http import HttpResponse
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .serializers import PlanRouteRequestSerializer
from .services.geocoding import GeocodingError, search_places
from .services.planner import plan_weather_aware_trip
from .services.routing import RoutingError
from .services.weather import WeatherError


def api_root(request):
    if 'text/html' in request.headers.get('Accept', ''):
        return HttpResponse(
            """<!doctype html>
<html><body style="font-family:system-ui,sans-serif;background:#020617;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
  <div style="max-width:480px;padding:24px;border:1px solid #1e293b;border-radius:12px;background:#0f172a">
    <h2 style="margin:0 0 8px;color:#38bdf8">Spotter Truck Routing API</h2>
    <p style="margin:0 0 16px;color:#94a3b8;font-size:14px">This is the Django API backend (port 8000). Open the React + MapLibre UI on port 5173:</p>
    <a href="http://127.0.0.1:5173/" style="display:inline-block;padding:10px 16px;background:#06b6d4;color:#020617;font-weight:700;text-decoration:none;border-radius:8px">Open App (http://127.0.0.1:5173/)</a>
    <p style="margin:16px 0 0;font-size:12px;color:#64748b">Endpoints: <a href="/api/health/" style="color:#38bdf8">/api/health/</a> · /api/geocode/ · /api/plan-route/</p>
  </div>
</body></html>""",
            content_type='text/html',
        )
    return HttpResponse(
        '{"status":"ok","service":"spotter-weather-routing","endpoints":["/api/health/","/api/geocode/","/api/plan-route/"]}',
        content_type='application/json',
    )


@api_view(['GET'])
def health_check(request):
    return Response({'status': 'ok', 'service': 'spotter-weather-routing'})


@api_view(['GET'])
def geocode_places(request):
    query = request.query_params.get('q', '').strip()
    if len(query) < 2:
        return Response({'results': []})
    results = search_places(query, limit=6)
    return Response({'results': results})


@api_view(['POST'])
def plan_route(request):
    serializer = PlanRouteRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {'error': 'Invalid trip parameters.', 'details': serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    data = serializer.validated_data
    try:
        result = plan_weather_aware_trip(
            origin_query=data['origin'],
            destination_query=data['destination'],
            departure_dt=data['departure_time'],
            load_weight_lbs=data['load_weight_lbs'],
            sample_interval_miles=data['sample_interval_miles'],
            origin_coords=data.get('origin_coords'),
            destination_coords=data.get('destination_coords'),
            weather_mode=data.get('weather_mode', 'live'),
            empty_high_profile=data.get('empty_high_profile', False),
            include_hos_breaks=data.get('include_hos_breaks', False),
        )
        return Response(result, status=status.HTTP_200_OK)
    except GeocodingError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    except RoutingError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
    except WeatherError as exc:
        return Response({'error': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)
