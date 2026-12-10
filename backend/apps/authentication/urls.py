from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    AdminUserDetailView,
    AdminUserListCreateView,
    AdminUserResetPasswordView,
    ChangePasswordView,
    CustomTokenObtainPairView,
    MeView,
)

urlpatterns = [
    path("login/", CustomTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("me/", MeView.as_view(), name="auth_me"),
    path("change-password/", ChangePasswordView.as_view(), name="auth_change_password"),
    path("users/", AdminUserListCreateView.as_view(), name="admin_user_list_create"),
    path("users/<int:user_id>/", AdminUserDetailView.as_view(), name="admin_user_detail"),
    path(
        "users/<int:user_id>/reset-password/",
        AdminUserResetPasswordView.as_view(),
        name="admin_user_reset_password",
    ),
]
