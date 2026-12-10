from django.urls import path

from .views import (
    ProductRecommendationsView,
    StoreRecommendationsGenerateView,
    StoreRecommendationsView,
)

urlpatterns = [
    path("product/<int:product_id>/", ProductRecommendationsView.as_view(), name="product_recommendations"),
    path("<int:store_id>/", StoreRecommendationsView.as_view(), name="store_recommendations"),
    path(
        "<int:store_id>/generate/",
        StoreRecommendationsGenerateView.as_view(),
        name="store_recommendations_generate",
    ),
]
