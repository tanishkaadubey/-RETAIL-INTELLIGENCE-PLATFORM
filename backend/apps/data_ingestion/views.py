import io

from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import IsAdmin
from .serializers import SalesUploadSerializer
from .services import import_sales


class SalesUploadView(APIView):
    """Validate and atomically import a CSV file of sales records (Admin only)."""

    permission_classes = [IsAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        serializer = SalesUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        uploaded_file = serializer.validated_data["file"]
        uploaded_file.seek(0)
        text_stream = io.TextIOWrapper(uploaded_file.file, encoding="utf-8-sig", newline="")
        try:
            result = import_sales(text_stream)
        finally:
            text_stream.detach()

        http_status = (
            status.HTTP_400_BAD_REQUEST if result["errors"] else status.HTTP_200_OK
        )
        return Response(result, status=http_status)
