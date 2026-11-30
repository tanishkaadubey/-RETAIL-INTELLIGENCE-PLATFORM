from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.analytics.models import AnomalyAuditLog, SalesAnomaly
from apps.data_ingestion.models import Sale
from apps.stores.models import Product, Store

User = get_user_model()


class AnalyticsPhase456Tests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.indore = Store.objects.create(name="Indore", location="Indore", region="MP")
        self.bhopal = Store.objects.create(name="Bhopal", location="Bhopal", region="MP")
        self.jabalpur = Store.objects.create(name="Jabalpur", location="Jabalpur", region="MP")

        self.admin = User.objects.create_user(
            username="admin_test",
            email="admin@retail.test",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            name="Admin User",
        )
        self.manager = User.objects.create_user(
            username="indore_mgr_test",
            email="indore_mgr@retail.test",
            password="StrongPassword123!",
            role=User.Role.STORE_MANAGER,
            store=self.indore,
            name="Indore Manager",
        )

        self.p_phone = Product.objects.create(
            name="Galaxy S24", category="Phones", price=Decimal("60000.00")
        )
        self.p_cable = Product.objects.create(
            name="USB-C Cable", category="Accessories", price=Decimal("500.00")
        )
        self.p_audio = Product.objects.create(
            name="Studio Headphones", category="Audio", price=Decimal("10000.00")
        )

        # Create 15 days of baseline sales in Indore, Bhopal, Jabalpur + 1 huge spike in Indore
        base_date = date(2026, 1, 1)
        for day_idx in range(15):
            d = base_date + timedelta(days=day_idx)
            # Indore baseline ~1000/day, except day 14 has a massive spike (120000)
            indore_amt = Decimal("120000.00") if day_idx == 14 else Decimal("1000.00")
            indore_qty = 20 if day_idx == 14 else 2
            Sale.objects.create(
                transaction_id=f"IND-TXN-{day_idx}",
                store=self.indore,
                product=self.p_phone if day_idx == 14 else self.p_cable,
                quantity=indore_qty,
                amount=indore_amt,
                sale_date=d,
            )

            # Bhopal baseline ~2000/day
            Sale.objects.create(
                transaction_id=f"BPL-TXN-{day_idx}",
                store=self.bhopal,
                product=self.p_audio,
                quantity=1,
                amount=Decimal("2000.00"),
                sale_date=d,
            )

            # Jabalpur baseline ~1500/day
            Sale.objects.create(
                transaction_id=f"JBP-TXN-{day_idx}",
                store=self.jabalpur,
                product=self.p_cable,
                quantity=3,
                amount=Decimal("1500.00"),
                sale_date=d,
            )

    def test_comparison_admin_sees_all_three_stores_and_growth(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get(
            "/api/analytics/comparison/",
            {"start_date": "2026-01-08", "end_date": "2026-01-15"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(len(data["store_rankings"]), 3)
        self.assertTrue(data["overall_kpis"]["has_previous_period"])
        self.assertIsNotNone(data["overall_kpis"]["revenue_growth_pct"])

    def test_comparison_store_manager_scoped_and_forbidden_other_store(self):
        self.client.force_authenticate(user=self.manager)
        resp = self.client.get("/api/analytics/comparison/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        rankings = resp.json()["store_rankings"]
        self.assertEqual(len(rankings), 1)
        self.assertEqual(rankings[0]["store_id"], self.indore.id)

        # Attempting to request Bhopal must be rejected with 403
        forbidden = self.client.get("/api/analytics/comparison/", {"store_id": self.bhopal.id})
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

    def test_zero_baseline_returns_null_growth(self):
        self.client.force_authenticate(user=self.admin)
        # Period 2026-01-01..2026-01-07 has no prior data in 2025-12-25..2025-12-31
        resp = self.client.get(
            "/api/analytics/comparison/",
            {"start_date": "2026-01-01", "end_date": "2026-01-07"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        kpis = resp.json()["overall_kpis"]
        self.assertFalse(kpis["has_previous_period"])
        self.assertIsNone(kpis["revenue_growth_pct"])

    def test_advanced_analytics_and_drilldown_flow(self):
        self.client.force_authenticate(user=self.admin)
        overview = self.client.get("/api/analytics/overview/", {"granularity": "weekly"})
        self.assertEqual(overview.status_code, status.HTTP_200_OK)
        ov_data = overview.json()
        self.assertGreater(ov_data["kpis"]["total_revenue"], 0)
        self.assertEqual(len(ov_data["day_of_week"]), 7)
        self.assertTrue(len(ov_data["insights"]) >= 1)

        # Category drilldown
        cat_resp = self.client.get(
            "/api/analytics/drilldown/",
            {"level": "category", "category": "Phones"},
        )
        self.assertEqual(cat_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cat_resp.json()["level"], "category")
        self.assertEqual(len(cat_resp.json()["products"]), 1)

        # Product drilldown
        prod_resp = self.client.get(
            "/api/analytics/drilldown/",
            {"level": "product", "product_id": self.p_phone.id},
        )
        self.assertEqual(prod_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(prod_resp.json()["product"]["product_name"], "Galaxy S24")

    def test_anomaly_detection_and_workflow_permissions(self):
        self.client.force_authenticate(user=self.admin)
        detect_resp = self.client.post("/api/analytics/anomalies/detect/", {})
        self.assertEqual(detect_resp.status_code, status.HTTP_200_OK)
        self.assertGreater(detect_resp.json()["anomalies_detected"], 0)

        list_resp = self.client.get("/api/analytics/anomalies/")
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        items = list_resp.json()["results"]
        self.assertGreater(len(items), 0)

        indore_anomaly = SalesAnomaly.objects.filter(store=self.indore).first()
        self.assertIsNotNone(indore_anomaly)

        # Admin updates status & notes -> creates audit log
        patch_resp = self.client.patch(
            f"/api/analytics/anomalies/{indore_anomaly.id}/",
            {"status": "investigating", "notes": "Checking bulk corporate order."},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.json()["status"], "investigating")
        self.assertEqual(AnomalyAuditLog.objects.filter(anomaly=indore_anomaly).count(), 1)

        # Re-running detection preserves existing status & notes
        self.client.post("/api/analytics/anomalies/detect/", {})
        indore_anomaly.refresh_from_db()
        self.assertEqual(indore_anomaly.status, "investigating")
        self.assertEqual(indore_anomaly.notes, "Checking bulk corporate order.")

        # StoreManager can view Indore anomalies, cannot update workflow
        self.client.force_authenticate(user=self.manager)
        mgr_list = self.client.get("/api/analytics/anomalies/")
        self.assertEqual(mgr_list.status_code, status.HTTP_200_OK)
        for row in mgr_list.json()["results"]:
            self.assertEqual(row["store_id"], self.indore.id)

        mgr_patch = self.client.patch(
            f"/api/analytics/anomalies/{indore_anomaly.id}/",
            {"status": "resolved"},
            format="json",
        )
        self.assertEqual(mgr_patch.status_code, status.HTTP_403_FORBIDDEN)
