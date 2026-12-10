from django.urls import path

from .views import (
    AlertDetailView,
    AlertGenerateView,
    AlertListView,
    MarkAllAlertsReadView,
    NotificationSummaryView,
)

urlpatterns = [
    path("", AlertListView.as_view(), name="alert-list"),
    path("generate/", AlertGenerateView.as_view(), name="alert-generate"),
    path("notifications/", NotificationSummaryView.as_view(), name="alert-notifications"),
    path("mark-all-read/", MarkAllAlertsReadView.as_view(), name="alert-mark-all-read"),
    path("<int:alert_id>/", AlertDetailView.as_view(), name="alert-detail"),
]
