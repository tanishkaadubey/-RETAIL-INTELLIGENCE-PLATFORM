from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.alerts.models import Alert, AlertAuditLog
from apps.analytics.models import SalesAnomaly
from apps.data_ingestion.models import Sale
from apps.forecasting.models import Forecast
from apps.stores.models import Product, Store

User = get_user_model()


class AlertsAndReportsPhase78Tests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.indore = Store.objects.create(name="Indore", location="Indore", region="MP")
        self.bhopal = Store.objects.create(name="Bhopal", location="Bhopal", region="MP")

        self.admin = User.objects.create_user(
            username="admin_p7",
            email="admin_p7@retail.test",
            password="StrongPassword123!",
            role=User.Role.ADMIN,
            name="Admin User",
        )
        self.indore_mgr = User.objects.create_user(
            username="indore_mgr_p7",
            email="indore_mgr_p7@retail.test",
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

        base_date = date(2026, 2, 1)
        for day_idx in range(10):
            d = base_date + timedelta(days=day_idx)
            Sale.objects.create(
                transaction_id=f"P7-IND-{day_idx}",
                store=self.indore,
                product=self.p_phone if day_idx < 8 else self.p_cable,
                quantity=2 if day_idx < 8 else 1,
                amount=Decimal("60000.00") if day_idx < 8 else Decimal("500.00"),
                sale_date=d,
            )
            Sale.objects.create(
                transaction_id=f"P7-BPL-{day_idx}",
                store=self.bhopal,
                product=self.p_cable,
                quantity=3,
                amount=Decimal("1500.00"),
                sale_date=d,
            )

        # Anomaly in Indore and Bhopal
        self.indore_anomaly = SalesAnomaly.objects.create(
            store=self.indore,
            detection_date=base_date + timedelta(days=9),
            anomaly_type=SalesAnomaly.AnomalyType.REVENUE_DROP,
            severity=SalesAnomaly.Severity.HIGH,
            detection_method="z_score",
            actual_value=Decimal("500.00"),
            expected_value=Decimal("60000.00"),
            deviation_pct=Decimal("-99.17"),
            explanation="Sharp revenue drop on final day.",
            fingerprint=f"test-ind-{base_date.isoformat()}",
        )
        self.bhopal_anomaly = SalesAnomaly.objects.create(
            store=self.bhopal,
            detection_date=base_date + timedelta(days=9),
            anomaly_type=SalesAnomaly.AnomalyType.REVENUE_SPIKE,
            severity=SalesAnomaly.Severity.MEDIUM,
            detection_method="z_score",
            actual_value=Decimal("15000.00"),
            expected_value=Decimal("1500.00"),
            deviation_pct=Decimal("900.00"),
            explanation="Sudden spike in Bhopal.",
            fingerprint=f"test-bpl-{base_date.isoformat()}",
        )

        # Forecast demand shift for Indore
        Forecast.objects.create(
            store=self.indore,
            forecast_date=base_date + timedelta(days=11),
            predicted_revenue=Decimal("120000.00"),
            lower_bound=Decimal("100000.00"),
            upper_bound=Decimal("140000.00"),
        )

    def test_health_check_endpoint(self):
        resp = self.client.get("/api/health/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data if hasattr(resp, "data") else resp.json(), {"status": "ok", "database": "ok"})

    def test_generate_alerts_and_deduplication(self):
        self.client.force_authenticate(user=self.admin)
        resp1 = self.client.post("/api/alerts/generate/", {}, format="json")
        self.assertEqual(resp1.status_code, status.HTTP_200_OK)
        self.assertGreater(resp1.data["created"], 0)
        first_count = Alert.objects.count()

        # Second run should update/deduplicate rather than creating duplicates
        resp2 = self.client.post("/api/alerts/generate/", {}, format="json")
        self.assertEqual(resp2.status_code, status.HTTP_200_OK)
        self.assertEqual(resp2.data["created"], 0)
        self.assertEqual(Alert.objects.count(), first_count)

    def test_store_manager_isolation_and_alert_audit_log(self):
        self.client.force_authenticate(user=self.admin)
        self.client.post("/api/alerts/generate/", {}, format="json")

        bhopal_alert = Alert.objects.filter(store=self.bhopal).first()
        indore_alert = Alert.objects.filter(store=self.indore).first()
        self.assertIsNotNone(bhopal_alert)
        self.assertIsNotNone(indore_alert)

        # Store manager sees only Indore alerts
        self.client.force_authenticate(user=self.indore_mgr)
        list_resp = self.client.get("/api/alerts/")
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        returned_stores = {item["store_id"] for item in list_resp.data["results"]}
        self.assertEqual(returned_stores, {self.indore.id})

        # Store manager cannot access Bhopal alert
        forbidden_resp = self.client.get(f"/api/alerts/{bhopal_alert.id}/")
        self.assertEqual(forbidden_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Store manager can update Indore alert status and creates audit log
        patch_resp = self.client.patch(
            f"/api/alerts/{indore_alert.id}/",
            {"status": "reviewed", "is_read": True, "notes": "Investigating drop"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["status"], "reviewed")
        self.assertTrue(patch_resp.data["is_read"])
        self.assertEqual(AlertAuditLog.objects.filter(alert=indore_alert).count(), 1)

    def test_notifications_summary_and_mark_all_read(self):
        self.client.force_authenticate(user=self.admin)
        self.client.post("/api/alerts/generate/", {}, format="json")

        summary_resp = self.client.get("/api/alerts/notifications/")
        self.assertEqual(summary_resp.status_code, status.HTTP_200_OK)
        self.assertGreater(summary_resp.data["unread_count"], 0)
        self.assertGreater(len(summary_resp.data["recent"]), 0)

        mark_resp = self.client.post("/api/alerts/mark-all-read/", {}, format="json")
        self.assertEqual(mark_resp.status_code, status.HTTP_200_OK)

        after_resp = self.client.get("/api/alerts/notifications/")
        self.assertEqual(after_resp.data["unread_count"], 0)

    def test_executive_reports_endpoint_and_role_scoping(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.get(
            "/api/analytics/reports/?report_type=sales_summary&start_date=2026-02-01&end_date=2026-02-10"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIn("executive_kpis", resp.data)
        self.assertIn("store_contribution", resp.data)
        self.assertIn("monthly_performance", resp.data)
        self.assertEqual(len(resp.data["store_contribution"]), 2)

        # Invalid report_type returns 400
        bad_resp = self.client.get("/api/analytics/reports/?report_type=invalid_type")
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # StoreManager sees only their store
        self.client.force_authenticate(user=self.indore_mgr)
        mgr_resp = self.client.get(
            "/api/analytics/reports/?report_type=store_performance&start_date=2026-02-01&end_date=2026-02-10"
        )
        self.assertEqual(mgr_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mgr_resp.data["store_contribution"]), 1)
        self.assertEqual(mgr_resp.data["store_contribution"][0]["store_id"], self.indore.id)

    def test_executive_reports_date_ranges_atv_and_previous_period_growth(self):
        self.client.force_authenticate(user=self.admin)

        # 1) Single-day filter (2026-02-10: Indore 500 + Bhopal 1500 = 2000, 2 orders, ATV = 1000.0)
        # Previous day (2026-02-09: Indore 500 + Bhopal 1500 = 2000, 2 orders) => 0.0% growth
        day_resp = self.client.get(
            "/api/analytics/reports/?report_type=sales_summary&start_date=2026-02-10&end_date=2026-02-10"
        )
        self.assertEqual(day_resp.status_code, status.HTTP_200_OK)
        kpis = day_resp.data["executive_kpis"]
        self.assertEqual(kpis["total_revenue"], 2000.0)
        self.assertEqual(kpis["total_orders"], 2)
        self.assertEqual(kpis["average_transaction_value"], 1000.0)
        self.assertEqual(kpis["revenue_growth_pct"], 0.0)
        self.assertEqual(kpis["orders_growth_pct"], 0.0)
        self.assertEqual(len(day_resp.data["monthly_performance"]), 1)
        # Accessories category had 2000 on 2026-02-10 and 2000 on 2026-02-09 => 0.0% growth
        self.assertEqual(day_resp.data["category_performance"][0]["growth_pct"], 0.0)

        # 2) Multi-day range (2026-02-06..2026-02-10 = 5 days) vs prev 5 days (2026-02-01..2026-02-05)
        # Curr 5 days: 3*60000 + 2*500 + 5*1500 = 188500, 10 orders, ATV = 18850.0
        # Prev 5 days: 5*60000 + 5*1500 = 307500
        range_resp = self.client.get(
            "/api/analytics/reports/?report_type=sales_summary&start_date=2026-02-06&end_date=2026-02-10"
        )
        self.assertEqual(range_resp.status_code, status.HTTP_200_OK)
        rkpis = range_resp.data["executive_kpis"]
        self.assertEqual(rkpis["total_revenue"], 188500.0)
        self.assertEqual(rkpis["total_orders"], 10)
        self.assertEqual(rkpis["average_transaction_value"], 18850.0)
        self.assertIsNotNone(rkpis["revenue_growth_pct"])
        self.assertLess(rkpis["revenue_growth_pct"], 0)

        # 3) All Time (no date filters): 8*60000 + 2*500 + 10*1500 = 496000, 20 orders, ATV = 24800.0
        all_resp = self.client.get("/api/analytics/reports/?report_type=sales_summary")
        self.assertEqual(all_resp.status_code, status.HTTP_200_OK)
        akpis = all_resp.data["executive_kpis"]
        self.assertEqual(akpis["total_revenue"], 496000.0)
        self.assertEqual(akpis["total_orders"], 20)
        self.assertEqual(akpis["average_transaction_value"], 24800.0)
        self.assertIsNone(akpis["revenue_growth_pct"])

        # 4) Empty date range: safely returns 0 orders and 0.0 ATV
        empty_resp = self.client.get(
            "/api/analytics/reports/?report_type=sales_summary&start_date=2025-01-01&end_date=2025-01-07"
        )
        self.assertEqual(empty_resp.status_code, status.HTTP_200_OK)
        ekpis = empty_resp.data["executive_kpis"]
        self.assertEqual(ekpis["total_revenue"], 0.0)
        self.assertEqual(ekpis["total_orders"], 0)
        self.assertEqual(ekpis["average_transaction_value"], 0.0)
        self.assertIsNone(ekpis["revenue_growth_pct"])
