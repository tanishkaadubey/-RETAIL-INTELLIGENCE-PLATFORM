from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import IsAdmin

from .services.anomalies import (
    get_anomaly_detail,
    list_anomalies,
    run_anomaly_detection,
    update_anomaly_workflow,
)
from .services.common import parse_analytics_filters
from .services.comparison import get_sales_comparison_data
from .services.overview import get_advanced_analytics_overview, get_drilldown_data
from .services.reports import get_executive_report_data


class SalesComparisonView(APIView):
    """Phase 4: Multi-store sales comparison KPIs, rankings, and trend series."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_analytics_filters(request.query_params, request.user)
        return Response(get_sales_comparison_data(request.user, filters))


class AdvancedAnalyticsOverviewView(APIView):
    """Phase 5: Advanced analytics overview (time-based, category, product, insights)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_analytics_filters(request.query_params, request.user)
        return Response(get_advanced_analytics_overview(request.user, filters))


class AnalyticsDrilldownView(APIView):
    """Phase 5: Interactive Store -> Category -> Product drill-down."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_analytics_filters(request.query_params, request.user)
        level = request.query_params.get("level", "store")
        return Response(get_drilldown_data(request.user, filters, level))


class AnomalyListView(APIView):
    """Phase 6: Paginated anomaly dashboard, distributions, and table."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(list_anomalies(request.user, request.query_params))


class AnomalyDetectView(APIView):
    """Phase 6: Trigger statistical anomaly detection on accessible stores."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        result = run_anomaly_detection(request.user, request.data or request.query_params)
        return Response(result, status=status.HTTP_200_OK)


class AnomalyDetailView(APIView):
    """Phase 6: Retrieve anomaly details + audit history, or update status/notes (Admin)."""

    def get_permissions(self):
        if self.request.method in {"PATCH", "PUT"}:
            return [IsAuthenticated(), IsAdmin()]
        return [IsAuthenticated()]

    def get(self, request, anomaly_id):
        return Response(get_anomaly_detail(request.user, anomaly_id))

    def patch(self, request, anomaly_id):
        return Response(update_anomaly_workflow(request.user, anomaly_id, request.data))


class ExecutiveReportView(APIView):
    """Phase 7: Executive summary and custom report builder endpoint."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_analytics_filters(request.query_params, request.user)
        report_type = request.query_params.get("report_type", "sales_summary")
        return Response(get_executive_report_data(request.user, filters, report_type))
