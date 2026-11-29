from pathlib import Path

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication.models import User
from apps.stores.models import Product, Store
from .models import Sale


class SalesUploadApiTests(APITestCase):
    """Verify CSV upload endpoint permissions, validation errors, and persistence."""

    def setUp(self):
        self.store = Store.objects.create(name="Indore")
        self.admin = User.objects.create_user(
            username="admin_upload",
            email="admin_upload@example.com",
            password="StrongPass123!",
            role=User.Role.ADMIN,
        )
        self.manager = User.objects.create_user(
            username="manager_upload",
            email="manager_upload@example.com",
            password="StrongPass123!",
            role=User.Role.STORE_MANAGER,
            store=self.store,
        )
        self.upload_url = reverse("sales_upload")

    def _authenticate(self, email, password):
        resp = self.client.post(
            reverse("token_obtain_pair"),
            {"email": email, "password": password},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")

    def test_upload_requires_admin(self):
        csv_file = SimpleUploadedFile("test.csv", b"transaction_id,store,product,category,quantity,amount,sale_date\n", content_type="text/csv")
        unauth_resp = self.client.post(self.upload_url, {"file": csv_file}, format="multipart")
        self.assertEqual(unauth_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        self._authenticate("manager_upload@example.com", "StrongPass123!")
        csv_file.seek(0)
        mgr_resp = self.client.post(self.upload_url, {"file": csv_file}, format="multipart")
        self.assertEqual(mgr_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_upload_invalid_csv_returns_all_15_problems_and_saves_nothing(self):
        self._authenticate("admin_upload@example.com", "StrongPass123!")
        invalid_path = settings.BASE_DIR.parent / "sample_data" / "sales_invalid.csv"
        with invalid_path.open("rb") as f:
            upload = SimpleUploadedFile("sales_invalid.csv", f.read(), content_type="text/csv")

        resp = self.client.post(self.upload_url, {"file": upload}, format="multipart")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp.data["rows_read"], 61)
        self.assertEqual(resp.data["inserted"], 0)
        self.assertEqual(Sale.objects.count(), 0)

        error_rows = [err["row"] for err in resp.data["errors"]]
        warning_rows = [warn["row"] for warn in resp.data["warnings"]]
        self.assertEqual(error_rows, [5, 8, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50])
        self.assertEqual(warning_rows, [54, 58])

    def test_upload_valid_csv_saves_and_is_idempotent(self):
        self._authenticate("admin_upload@example.com", "StrongPass123!")
        csv_bytes = (
            b"transaction_id,store,product,category,quantity,amount,sale_date\n"
            b"TXN9001,Indore,Pulse Earbuds,Audio & Smart Home,2,1900.00,2025-11-01\n"
            b"TXN9002,Bhopal,HDMI Cable 2m,Accessories,1,180.00,2025-11-01\n"
        )
        upload_1 = SimpleUploadedFile("valid.csv", csv_bytes, content_type="text/csv")
        resp_1 = self.client.post(self.upload_url, {"file": upload_1}, format="multipart")
        self.assertEqual(resp_1.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_1.data["rows_read"], 2)
        self.assertEqual(resp_1.data["inserted"], 2)
        self.assertEqual(resp_1.data["skipped_duplicates"], 0)
        self.assertEqual(Sale.objects.count(), 2)
        self.assertEqual(Store.objects.count(), 2)
        self.assertEqual(Product.objects.count(), 2)

        upload_2 = SimpleUploadedFile("valid.csv", csv_bytes, content_type="text/csv")
        resp_2 = self.client.post(self.upload_url, {"file": upload_2}, format="multipart")
        self.assertEqual(resp_2.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_2.data["inserted"], 0)
        self.assertEqual(resp_2.data["skipped_duplicates"], 2)
        self.assertEqual(Sale.objects.count(), 2)
