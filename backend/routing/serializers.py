"""DRF serializers validating trip planning and geocoding inputs."""

from rest_framework import serializers


class CoordinatesSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0)


class PlanRouteRequestSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=255, trim_whitespace=True)
    destination = serializers.CharField(max_length=255, trim_whitespace=True)
    origin_coords = CoordinatesSerializer(required=False, allow_null=True)
    destination_coords = CoordinatesSerializer(required=False, allow_null=True)
    departure_time = serializers.DateTimeField()
    load_weight_lbs = serializers.FloatField(min_value=0.0, max_value=200000.0)
    sample_interval_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)
    weather_mode = serializers.ChoiceField(choices=['live', 'demo_storm'], default='live')
    empty_high_profile = serializers.BooleanField(default=False)
    include_hos_breaks = serializers.BooleanField(default=False)

    def validate(self, attrs):
        if attrs['origin'].lower() == attrs['destination'].lower():
            oc = attrs.get('origin_coords')
            dc = attrs.get('destination_coords')
            if not (oc and dc and (abs(oc['lat'] - dc['lat']) > 0.01 or abs(oc['lon'] - dc['lon']) > 0.01)):
                raise serializers.ValidationError(
                    'Origin and destination must be different locations.'
                )
        return attrs
