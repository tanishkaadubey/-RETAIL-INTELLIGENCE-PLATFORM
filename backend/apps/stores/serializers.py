from rest_framework import serializers

from .models import Store


class StoreSerializer(serializers.ModelSerializer):
    """Serialize Store details for authenticated store listings."""

    class Meta:
        model = Store
        fields = ("id", "name", "location", "region", "is_active", "created_at")
        read_only_fields = fields
