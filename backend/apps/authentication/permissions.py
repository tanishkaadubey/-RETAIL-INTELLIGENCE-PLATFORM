from rest_framework.permissions import BasePermission

from apps.stores.models import Store
from .models import User


def is_admin_user(user) -> bool:
    """Return True if the user is an authenticated Admin or superuser."""
    return bool(
        user
        and user.is_authenticated
        and (user.is_superuser or user.role == User.Role.ADMIN)
    )


class IsAdmin(BasePermission):
    """Allow access only to Admin users."""

    def has_permission(self, request, view):
        return is_admin_user(request.user)


def get_accessible_stores(user):
    """Return the Store queryset visible to the given user based on role."""
    if not user or not user.is_authenticated:
        return Store.objects.none()
    if is_admin_user(user):
        return Store.objects.all()
    if user.role == User.Role.STORE_MANAGER and user.store_id:
        return Store.objects.filter(id=user.store_id)
    return Store.objects.none()


def scope_queryset_by_store(queryset, user, store_field="store"):
    """Filter a store-related queryset to the stores accessible by the user."""
    if not user or not user.is_authenticated:
        return queryset.none()
    if is_admin_user(user):
        return queryset
    if user.role == User.Role.STORE_MANAGER and user.store_id:
        return queryset.filter(**{f"{store_field}_id": user.store_id})
    return queryset.none()
