import httpx
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import get_accessible_stores
from apps.stores.models import Store
from .services import fetch_forecast, generate_forecast


def _check_store_access(user, store_id: int):
    if not Store.objects.filter(id=store_id).exists():
        return Response({"detail": "Store not found."}, status=status.HTTP_404_NOT_FOUND)
    if not get_accessible_stores(user).filter(id=store_id).exists():
        return Response({"detail": "You do not have access to this store."}, status=status.HTTP_403_FORBIDDEN)
    return None


class StoreForecastView(APIView):
    """Proxy GET /api/forecast/<store_id>/ to FastAPI /forecast/<store_id>/."""

    permission_classes = [IsAuthenticated]

    def get(self, request, store_id: int):
        denied = _check_store_access(request.user, store_id)
        if denied:
            return denied

        try:
            days = int(request.query_params.get("days", 30))
        except (TypeError, ValueError):
            return Response({"detail": "days must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            code, data = fetch_forecast(store_id, days=days)
            return Response(data, status=code)
        except httpx.RequestError as exc:
            return Response(
                {"detail": f"ML service unavailable: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


class StoreForecastGenerateView(APIView):
    """Proxy POST /api/forecast/<store_id>/generate/ to FastAPI."""

    permission_classes = [IsAuthenticated]

    def post(self, request, store_id: int):
        denied = _check_store_access(request.user, store_id)
        if denied:
            return denied

        try:
            days = int(request.query_params.get("days", 30))
        except (TypeError, ValueError):
            return Response({"detail": "days must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            code, data = generate_forecast(store_id, days=days)
            return Response(data, status=code)
        except httpx.RequestError as exc:
            return Response(
                {"detail": f"ML service unavailable: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
