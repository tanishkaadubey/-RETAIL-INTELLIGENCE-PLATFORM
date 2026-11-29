from datetime import date
from decimal import Decimal

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication.models import User
from apps.data_ingestion.models import Sale
from apps.stores.models import Product, Store


class DashboardApiTests(APITestCase):
    """Verify dashboard KPIs, distinct-transaction ATV math, filtering, and role scoping."""

    def setUp(self):
        self.store_bhopal = Store.objects.create(name="Bhopal")
        self.store_indore = Store.objects.create(name="Indore")

        self.prod_phone = Product.objects.create(name="Vega 5G", category="Phones")
        self.prod_case = Product.objects.create(name="Phone Case", category="Accessories")
        self.prod_cable = Product.objects.create(name="USB-C Cable", category="Accessories")

        self.admin = User.objects.create_user(
            username="dash_admin",
            email="dash_admin@example.com",
            password="StrongPass123!",
            role=User.Role.ADMIN,
        )
        self.manager = User.objects.create_user(
            username="dash_mgr",
            email="dash_mgr@example.com",
            password="StrongPass123!",
            role=User.Role.STORE_MANAGER,
            store=self.store_bhopal,
        )
        self.unassigned_mgr = User.objects.create_user(
            username="dash_unassigned",
            email="dash_unassigned@example.com",
            password="StrongPass123!",
            role=User.Role.STORE_MANAGER,
            store=None,
        )

        # TXN1 in Bhopal has 3 line items -> 1 distinct order, sum = 1500.00
        Sale.objects.create(
            transaction_id="TXN1",
            store=self.store_bhopal,
            product=self.prod_phone,
            quantity=1,
            amount=Decimal("1000.00"),
            sale_date=date(2026, 1, 10),
        )
        Sale.objects.create(
            transaction_id="TXN1",
            store=self.store_bhopal,
            product=self.prod_case,
            quantity=2,
            amount=Decimal("300.00"),
            sale_date=date(2026, 1, 10),
        )
        Sale.objects.create(
            transaction_id="TXN1",
            store=self.store_bhopal,
            product=self.prod_cable,
            quantity=1,
            amount=Decimal("200.00"),
            sale_date=date(2026, 1, 10),
        )
        # TXN2 in Indore -> 1 distinct order, sum = 500.00
        Sale.objects.create(
            transaction_id="TXN2",
            store=self.store_indore,
            product=self.prod_phone,
            quantity=1,
            amount=Decimal("500.00"),
            sale_date=date(2026, 1, 15),
        )

    def _auth(self, email):
        resp = self.client.post(
            reverse("token_obtain_pair"),
            {"email": email, "password": "StrongPass123!"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")

    def test_requires_authentication(self):
        resp = self.client.get(reverse("dashboard_overview"))
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_sees_all_and_atv_uses_distinct_transactions(self):
        self._auth("dash_admin@example.com")
        resp = self.client.get(reverse("dashboard_overview"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        summary = resp.data["summary"]
        self.assertEqual(summary["total_sales"], 2000.0)
        self.assertEqual(summary["order_count"], 2)
        self.assertEqual(summary["average_transaction_value"], 1000.0)
        self.assertEqual(summary["total_items_sold"], 5)
        self.assertIsInstance(summary["total_sales"], float)

        self.assertEqual(len(resp.data["daily_sales"]), 2)
        self.assertEqual(resp.data["top_products"][0]["product_name"], "Vega 5G")
        self.assertEqual(resp.data["top_products"][0]["order_count"], 2)
        self.assertEqual(resp.data["top_categories"][0]["category"], "Phones")

    def test_manager_scoping_and_other_store_403(self):
        self._auth("dash_mgr@example.com")

        # Own store only
        resp = self.client.get(reverse("dashboard_summary"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["total_sales"], 1500.0)
        self.assertEqual(resp.data["order_count"], 1)
        self.assertEqual(resp.data["average_transaction_value"], 1500.0)

        # Own store_id explicitly is allowed
        own_resp = self.client.get(reverse("dashboard_summary"), {"store_id": self.store_bhopal.id})
        self.assertEqual(own_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(own_resp.data["total_sales"], 1500.0)

        # Other store_id -> 403
        other_resp = self.client.get(reverse("dashboard_summary"), {"store_id": self.store_indore.id})
        self.assertEqual(other_resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_manager_without_store_gets_empty_results(self):
        self._auth("dash_unassigned@example.com")
        resp = self.client.get(reverse("dashboard_overview"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["summary"],
            {
                "total_sales": 0.0,
                "order_count": 0,
                "average_transaction_value": 0.0,
                "total_items_sold": 0,
            },
        )
        self.assertEqual(resp.data["daily_sales"], [])
        self.assertEqual(resp.data["top_products"], [])
        self.assertEqual(resp.data["top_categories"], [])

    def test_inclusive_date_filters_and_empty_range(self):
        self._auth("dash_admin@example.com")

        resp = self.client.get(
            reverse("dashboard_summary"),
            {"start_date": "2026-01-10", "end_date": "2026-01-10"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["total_sales"], 1500.0)
        self.assertEqual(resp.data["order_count"], 1)

        empty_resp = self.client.get(
            reverse("dashboard_summary"),
            {"start_date": "2026-02-01", "end_date": "2026-02-28"},
        )
        self.assertEqual(empty_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(empty_resp.data["order_count"], 0)
        self.assertEqual(empty_resp.data["average_transaction_value"], 0.0)

    def test_invalid_query_params_return_400(self):
        self._auth("dash_admin@example.com")
        bad_cases = [
            {"start_date": "10-01-2026"},
            {"end_date": "not-a-date"},
            {"start_date": "2026-02-01", "end_date": "2026-01-01"},
            {"store_id": "abc"},
            {"limit": "abc"},
            {"limit": "0"},
            {"limit": "51"},
        ]
        for params in bad_cases:
            resp = self.client.get(reverse("dashboard_summary"), params)
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST, msg=params)
