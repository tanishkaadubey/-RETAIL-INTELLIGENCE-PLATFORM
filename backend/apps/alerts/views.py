from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .services import (
    generate_business_alerts,
    get_alert_detail,
    get_notifications_summary,
    list_alerts,
    mark_all_alerts_read,
    update_alert_status,
)


class AlertListView(APIView):
    """List paginated business alerts scoped by user role."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(list_alerts(request.user, request.query_params))


class AlertGenerateView(APIView):
    """Generate/refresh business alerts from real sales, anomalies, and forecasts."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        result = generate_business_alerts(request.user, request.data or request.query_params)
        return Response(result, status=status.HTTP_200_OK)


class NotificationSummaryView(APIView):
    """Return unread alert count and recent notifications for Header bell."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(get_notifications_summary(request.user))


class MarkAllAlertsReadView(APIView):
    """Mark all accessible unread alerts as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        return Response(mark_all_alerts_read(request.user), status=status.HTTP_200_OK)


class AlertDetailView(APIView):
    """Retrieve alert detail + audit log, or update read/status/notes."""

    permission_classes = [IsAuthenticated]

    def get(self, request, alert_id):
        return Response(get_alert_detail(request.user, alert_id))

    def patch(self, request, alert_id):
        return Response(update_alert_status(request.user, alert_id, request.data))
