from django.db import models


class Alert(models.Model):
    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.CASCADE,
        related_name="alerts",
    )
    alert_type = models.CharField(max_length=100)
    message = models.TextField()
    severity = models.CharField(max_length=20)
    is_read = models.BooleanField(default=False)
    alert_date = models.DateField(auto_now_add=True)
    triggered_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ["store", "alert_type", "alert_date"]

    def __str__(self):
        return f"[{self.severity}] {self.store.name} - {self.alert_type}"
