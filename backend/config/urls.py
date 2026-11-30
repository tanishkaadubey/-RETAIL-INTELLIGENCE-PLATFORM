from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    """Lightweight health check verifying Django and PostgreSQL connectivity."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return JsonResponse({"status": "ok", "database": "ok"}, status=200)
    except Exception:
        return JsonResponse({"status": "error", "database": "unavailable"}, status=503)


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="health-check"),
    path("api/auth/", include("apps.authentication.urls")),
    path("api/stores/", include("apps.stores.urls")),
    path("api/data/", include("apps.data_ingestion.urls")),
    path("api/dashboard/", include("apps.dashboard.urls")),
    path("api/forecast/", include("apps.forecasting.urls")),
    path("api/recommendations/", include("apps.recommendations.urls")),
    path("api/analytics/", include("apps.analytics.urls")),
    path("api/alerts/", include("apps.alerts.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
