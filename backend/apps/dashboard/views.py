from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import (
    DailySalesSerializer,
    DashboardOverviewSerializer,
    DashboardSummarySerializer,
    TopCategorySerializer,
    TopProductSerializer,
)
from .services import (
    get_daily_sales,
    get_dashboard_overview,
    get_filtered_sales,
    get_summary,
    get_top_categories,
    get_top_products,
    parse_dashboard_filters,
)


class DashboardOverviewView(APIView):
    """Return combined dashboard metrics scoped by user role and filters."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        data = get_dashboard_overview(request.user, request.query_params)
        return Response(DashboardOverviewSerializer(data).data)


class DashboardSummaryView(APIView):
    """Return summary KPIs (total sales, order count, ATV, items sold)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_dashboard_filters(request.query_params, request.user)
        qs = get_filtered_sales(request.user, filters)
        return Response(DashboardSummarySerializer(get_summary(qs)).data)


class DashboardDailySalesView(APIView):
    """Return daily sales time series ordered ascending by date."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_dashboard_filters(request.query_params, request.user)
        qs = get_filtered_sales(request.user, filters)
        return Response(DailySalesSerializer(get_daily_sales(qs), many=True).data)


class DashboardTopProductsView(APIView):
    """Return top products ranked by total_sales desc, then name."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_dashboard_filters(request.query_params, request.user)
        qs = get_filtered_sales(request.user, filters)
        return Response(TopProductSerializer(get_top_products(qs, filters.limit), many=True).data)


class DashboardTopCategoriesView(APIView):
    """Return top categories ranked by total_sales desc, then category."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        filters = parse_dashboard_filters(request.query_params, request.user)
        qs = get_filtered_sales(request.user, filters)
        return Response(
            TopCategorySerializer(get_top_categories(qs, filters.limit), many=True).data
        )
