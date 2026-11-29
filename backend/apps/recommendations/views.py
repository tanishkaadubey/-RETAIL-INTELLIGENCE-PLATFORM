import httpx
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import get_accessible_stores
from apps.stores.models import Product, Store
from .services import (
    fetch_product_recommendations,
    fetch_store_recommendations,
    generate_store_recommendations,
)


def _check_store_access(user, store_id: int):
    if not Store.objects.filter(id=store_id).exists():
        return Response({"detail": "Store not found."}, status=status.HTTP_404_NOT_FOUND)
    if not get_accessible_stores(user).filter(id=store_id).exists():
        return Response({"detail": "You do not have access to this store."}, status=status.HTTP_403_FORBIDDEN)
    return None


class StoreRecommendationsView(APIView):
    """Proxy GET /api/recommendations/<store_id>/ to FastAPI /recommend/<store_id>/."""

    permission_classes = [IsAuthenticated]

    def get(self, request, store_id: int):
        denied = _check_store_access(request.user, store_id)
        if denied:
            return denied

        try:
            code, data = fetch_store_recommendations(store_id)
            return Response(data, status=code)
        except httpx.RequestError as exc:
            return Response(
                {"detail": f"ML service unavailable: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


class StoreRecommendationsGenerateView(APIView):
    """Proxy POST /api/recommendations/<store_id>/generate/ to FastAPI."""

    permission_classes = [IsAuthenticated]

    def post(self, request, store_id: int):
        denied = _check_store_access(request.user, store_id)
        if denied:
            return denied

        try:
            code, data = generate_store_recommendations(store_id)
            return Response(data, status=code)
        except httpx.RequestError as exc:
            return Response(
                {"detail": f"ML service unavailable: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )


class ProductRecommendationsView(APIView):
    """Proxy GET /api/recommendations/product/<product_id>/ to FastAPI."""

    permission_classes = [IsAuthenticated]

    def get(self, request, product_id: int):
        if not Product.objects.filter(id=product_id).exists():
            return Response({"detail": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            code, data = fetch_product_recommendations(product_id)
            return Response(data, status=code)
        except httpx.RequestError as exc:
            return Response(
                {"detail": f"ML service unavailable: {exc}"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
