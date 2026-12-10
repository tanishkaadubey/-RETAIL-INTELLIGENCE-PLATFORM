from django.urls import path

from .views import (
    AdvancedAnalyticsOverviewView,
    AnalyticsDrilldownView,
    AnomalyDetailView,
    AnomalyDetectView,
    AnomalyListView,
    ExecutiveReportView,
    SalesComparisonView,
)

urlpatterns = [
    path("comparison/", SalesComparisonView.as_view(), name="analytics_comparison"),
    path("overview/", AdvancedAnalyticsOverviewView.as_view(), name="analytics_overview"),
    path("drilldown/", AnalyticsDrilldownView.as_view(), name="analytics_drilldown"),
    path("reports/", ExecutiveReportView.as_view(), name="analytics_reports"),
    path("anomalies/", AnomalyListView.as_view(), name="analytics_anomalies"),
    path("anomalies/detect/", AnomalyDetectView.as_view(), name="analytics_anomalies_detect"),
    path("anomalies/<int:anomaly_id>/", AnomalyDetailView.as_view(), name="analytics_anomaly_detail"),
]
