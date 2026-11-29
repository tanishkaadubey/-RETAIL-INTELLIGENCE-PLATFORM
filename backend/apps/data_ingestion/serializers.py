from rest_framework import serializers


class SalesUploadSerializer(serializers.Serializer):
    """Validate uploaded multipart CSV file metadata."""

    file = serializers.FileField()

    def validate_file(self, value):
        if not value.name.lower().endswith(".csv"):
            raise serializers.ValidationError("Only .csv files are supported.")
        if value.size == 0:
            raise serializers.ValidationError("Uploaded CSV file is empty.")
        return value
