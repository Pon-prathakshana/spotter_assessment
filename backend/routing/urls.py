"""URL routing for the weather-aware truck routing API."""

from django.urls import path
from . import views

urlpatterns = [
    path('health/', views.health_check, name='health-check'),
    path('geocode/', views.geocode_places, name='geocode-places'),
    path('plan-route/', views.plan_route, name='plan-route'),
]
