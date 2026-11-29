from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from apps.authentication.permissions import get_accessible_stores
from .serializers import StoreSerializer


class StoreListView(generics.ListAPIView):
    """List stores accessible to the authenticated user (all for Admin, own store for StoreManager)."""

    permission_classes = [IsAuthenticated]
    serializer_class = StoreSerializer

    def get_queryset(self):
        return get_accessible_stores(self.request.user).order_by("name")
