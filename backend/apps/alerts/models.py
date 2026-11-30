from django.conf import settings
from django.db import models


class Alert(models.Model):
    class AlertType(models.TextChoices):
        REVENUE_DROP = "revenue_drop", "Revenue Drop"
        REVENUE_SPIKE = "revenue_spike", "Revenue Spike"
        LOW_PERFORMING_PRODUCT = "low_performing_product", "Low-Performing Product"
        UNUSUAL_SALES_PATTERN = "unusual_sales_pattern", "Unusual Sales Pattern"
        FORECAST_DEMAND_CHANGE = "forecast_demand_change", "Forecast Demand Change"
        STORE_PERFORMANCE_DECLINE = "store_performance_decline", "Store Performance Decline"

    class Severity(models.TextChoices):
        CRITICAL = "critical", "Critical"
        HIGH = "high", "High"
        MEDIUM = "medium", "Medium"
        LOW = "low", "Low"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        REVIEWED = "reviewed", "Reviewed"
        RESOLVED = "resolved", "Resolved"

    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.CASCADE,
        related_name="alerts",
    )
    title = models.CharField(max_length=255, default="")
    description = models.TextField(default="")
    alert_type = models.CharField(max_length=100, choices=AlertType.choices)
    message = models.TextField()
    severity = models.CharField(max_length=20, choices=Severity.choices, default=Severity.MEDIUM)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    is_read = models.BooleanField(default=False)
    detection_date = models.DateField(null=True, blank=True)
    alert_date = models.DateField(auto_now_add=True)
    triggered_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    actual_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    expected_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    deviation_pct = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)

    related_type = models.CharField(max_length=50, blank=True, default="")
    related_id = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")
    fingerprint = models.CharField(max_length=255, unique=True, null=True, blank=True)

    class Meta:
        ordering = ["-detection_date", "-triggered_at"]
        indexes = [
            models.Index(fields=["store", "-triggered_at"]),
            models.Index(fields=["severity", "status"]),
            models.Index(fields=["is_read", "-triggered_at"]),
        ]

    def __str__(self):
        return f"[{self.severity}] {self.store.name} - {self.title or self.alert_type}"


class AlertAuditLog(models.Model):
    alert = models.ForeignKey(
        Alert,
        on_delete=models.CASCADE,
        related_name="audit_logs",
    )
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="alert_audit_logs",
    )
    previous_status = models.CharField(max_length=20)
    new_status = models.CharField(max_length=20)
    previous_is_read = models.BooleanField(default=False)
    new_is_read = models.BooleanField(default=False)
    notes = models.TextField(blank=True, default="")
    changed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-changed_at"]

    def __str__(self):
        return f"Alert#{self.alert_id}: {self.previous_status} -> {self.new_status}"
