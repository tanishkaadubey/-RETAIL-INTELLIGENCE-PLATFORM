from django.conf import settings
from django.db import models


class SalesAnomaly(models.Model):
    class AnomalyType(models.TextChoices):
        HIGH_TRANSACTION = "HIGH_TRANSACTION", "Unusually High Transaction"
        LOW_TRANSACTION = "LOW_TRANSACTION", "Unusually Low Transaction"
        REVENUE_SPIKE = "REVENUE_SPIKE", "Sudden Revenue Spike"
        REVENUE_DROP = "REVENUE_DROP", "Sudden Revenue Drop"
        QUANTITY_SURGE = "QUANTITY_SURGE", "Unexpected Quantity Change"
        PRODUCT_ANOMALY = "PRODUCT_ANOMALY", "Unusual Product Performance"
        STORE_PATTERN = "STORE_PATTERN", "Unusual Store Sales Pattern"
        DAILY_ABNORMAL = "DAILY_ABNORMAL", "Abnormal Daily Sales"

    class Severity(models.TextChoices):
        HIGH = "high", "High"
        MEDIUM = "medium", "Medium"
        LOW = "low", "Low"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        REVIEWED = "reviewed", "Reviewed"
        INVESTIGATING = "investigating", "Investigating"
        RESOLVED = "resolved", "Resolved"

    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.CASCADE,
        related_name="sales_anomalies",
    )
    product = models.ForeignKey(
        "stores.Product",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sales_anomalies",
    )
    transaction_id = models.CharField(max_length=50, blank=True, default="", db_index=True)
    detection_date = models.DateField(db_index=True)
    anomaly_type = models.CharField(
        max_length=50,
        choices=AnomalyType.choices,
        db_index=True,
    )
    actual_value = models.DecimalField(max_digits=14, decimal_places=2)
    expected_value = models.DecimalField(max_digits=14, decimal_places=2)
    deviation_pct = models.DecimalField(max_digits=9, decimal_places=2)
    severity = models.CharField(
        max_length=20,
        choices=Severity.choices,
        db_index=True,
    )
    detection_method = models.CharField(max_length=64)
    explanation = models.TextField()
    historical_context = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
        db_index=True,
    )
    notes = models.TextField(blank=True, default="")
    fingerprint = models.CharField(max_length=160, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-detection_date", "-created_at"]
        indexes = [
            models.Index(fields=["store", "detection_date"]),
            models.Index(fields=["severity", "status"]),
            models.Index(fields=["anomaly_type", "detection_date"]),
        ]

    def __str__(self):
        return f"[{self.severity}] {self.store.name} - {self.anomaly_type} ({self.detection_date})"


class AnomalyAuditLog(models.Model):
    anomaly = models.ForeignKey(
        SalesAnomaly,
        on_delete=models.CASCADE,
        related_name="audit_logs",
    )
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="anomaly_audit_logs",
    )
    previous_status = models.CharField(max_length=20)
    new_status = models.CharField(max_length=20)
    notes = models.TextField(blank=True, default="")
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-changed_at"]

    def __str__(self):
        return f"Anomaly #{self.anomaly_id}: {self.previous_status} -> {self.new_status}"
