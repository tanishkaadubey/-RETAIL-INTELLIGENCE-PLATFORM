import math
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import User
from .permissions import IsAdmin, is_admin_user
from .serializers import (
    AdminResetPasswordSerializer,
    AdminUserCreateSerializer,
    AdminUserUpdateSerializer,
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
    ProfileUpdateSerializer,
    UserSerializer,
    record_user_audit,
)

DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 50


class CustomTokenObtainPairView(TokenObtainPairView):
    """JWT login endpoint returning access/refresh tokens and user metadata."""

    serializer_class = CustomTokenObtainPairSerializer


class MeView(APIView):
    """Retrieve or update the currently authenticated user's own profile."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        return Response(UserSerializer(request.user, context={"request": request}).data)

    def patch(self, request):
        # Store Managers cannot modify their own email, role, or store assignment.
        if not is_admin_user(request.user):
            restricted_fields = {"email", "role", "store_id"} & set(request.data.keys())
            if restricted_fields:
                return Response(
                    {"detail": "Only Admin users can modify email or role."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        serializer = ProfileUpdateSerializer(
            request.user,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        updated_user = serializer.save()
        return Response(
            UserSerializer(updated_user, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class ChangePasswordView(APIView):
    """Allow an authenticated user to securely change their own password."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        return Response(
            {"detail": "Password updated successfully."},
            status=status.HTTP_200_OK,
        )


class AdminUserListCreateView(APIView):
    """Admin-only endpoint to list/search/filter/paginate users and create new users."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def get(self, request):
        qs = User.objects.select_related("store").order_by("-created_at", "id")

        search = (request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(email__icontains=search)
                | Q(username__icontains=search)
            )

        role = (request.query_params.get("role") or "").strip()
        if role:
            qs = qs.filter(role=role)

        store_id = (request.query_params.get("store_id") or "").strip()
        if store_id:
            if store_id == "unassigned":
                qs = qs.filter(store__isnull=True)
            else:
                try:
                    qs = qs.filter(store_id=int(store_id))
                except ValueError:
                    return Response(
                        {"store_id": ["store_id must be a valid integer."]},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

        is_active_param = (request.query_params.get("is_active") or "").strip().lower()
        if is_active_param in {"true", "1"}:
            qs = qs.filter(is_active=True)
        elif is_active_param in {"false", "0"}:
            qs = qs.filter(is_active=False)

        try:
            page = max(1, int(request.query_params.get("page", 1)))
        except ValueError:
            page = 1

        try:
            page_size = int(request.query_params.get("page_size", DEFAULT_PAGE_SIZE))
            page_size = max(1, min(page_size, MAX_PAGE_SIZE))
        except ValueError:
            page_size = DEFAULT_PAGE_SIZE

        total_count = qs.count()
        total_pages = max(1, math.ceil(total_count / page_size)) if total_count > 0 else 1
        if page > total_pages:
            page = total_pages

        offset = (page - 1) * page_size
        page_items = qs[offset : offset + page_size]

        return Response(
            {
                "count": total_count,
                "page": page,
                "page_size": page_size,
                "total_pages": total_pages,
                "results": UserSerializer(
                    page_items, many=True, context={"request": request}
                ).data,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = AdminUserCreateSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        created_user = serializer.save()
        return Response(
            UserSerializer(created_user, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class AdminUserDetailView(APIView):
    """Admin-only endpoint to update a specific user's details, role, store, or status."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def patch(self, request, user_id: int):
        target_user = get_object_or_404(User, pk=user_id)
        serializer = AdminUserUpdateSerializer(
            target_user,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        updated_user = serializer.save()
        return Response(
            UserSerializer(updated_user, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class AdminUserResetPasswordView(APIView):
    """Admin-only endpoint to securely set/reset a user's password."""

    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request, user_id: int):
        target_user = get_object_or_404(User, pk=user_id)
        serializer = AdminResetPasswordSerializer(
            data=request.data,
            context={"request": request, "target_user": target_user},
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            target_user.set_password(serializer.validated_data["new_password"])
            target_user.save(update_fields=["password"])
            record_user_audit(
                actor=request.user,
                target_user=target_user,
                action="USER_PASSWORD_RESET",
                details={"target_email": target_user.email},
            )

        return Response(
            {"detail": "User password reset successfully."},
            status=status.HTTP_200_OK,
        )
