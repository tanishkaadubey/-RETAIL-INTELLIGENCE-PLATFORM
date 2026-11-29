from django.urls import path

from .views import SalesUploadView

urlpatterns = [
    path("upload/", SalesUploadView.as_view(), name="sales_upload"),
]
