from django.conf import settings
from django.db import models


class Target(models.Model):
    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.CASCADE,
        related_name="targets",
    )
    month = models.IntegerField()
    year = models.IntegerField()
    target_revenue = models.DecimalField(max_digits=12, decimal_places=2)
    target_units = models.DecimalField(max_digits=12, decimal_places=2)
    set_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="targets_set",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ["store", "month", "year"]

    def __str__(self):
        return f"{self.store.name} - {self.month}/{self.year}"
