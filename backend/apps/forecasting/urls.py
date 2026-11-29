from django.urls import path

from .views import StoreForecastGenerateView, StoreForecastView

urlpatterns = [
    path("<int:store_id>/", StoreForecastView.as_view(), name="store_forecast"),
    path("<int:store_id>/generate/", StoreForecastGenerateView.as_view(), name="store_forecast_generate"),
]
