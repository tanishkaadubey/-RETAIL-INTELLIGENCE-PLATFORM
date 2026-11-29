from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("apps.authentication.urls")),
    path("api/stores/", include("apps.stores.urls")),
    path("api/data/", include("apps.data_ingestion.urls")),
    path("api/dashboard/", include("apps.dashboard.urls")),
    path("api/forecast/", include("apps.forecasting.urls")),
    path("api/recommendations/", include("apps.recommendations.urls")),
]
