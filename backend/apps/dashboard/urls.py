from django.urls import path

from .views import (
    DashboardDailySalesView,
    DashboardOverviewView,
    DashboardSummaryView,
    DashboardTopCategoriesView,
    DashboardTopProductsView,
)

urlpatterns = [
    path("", DashboardOverviewView.as_view(), name="dashboard_overview"),
    path("summary/", DashboardSummaryView.as_view(), name="dashboard_summary"),
    path("daily-sales/", DashboardDailySalesView.as_view(), name="dashboard_daily_sales"),
    path("top-products/", DashboardTopProductsView.as_view(), name="dashboard_top_products"),
    path("top-categories/", DashboardTopCategoriesView.as_view(), name="dashboard_top_categories"),
]
