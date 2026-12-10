from django.db import models


class Sale(models.Model):
    transaction_id = models.CharField(max_length=50, db_index=True)
    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.PROTECT,
        related_name="sales",
    )
    product = models.ForeignKey(
        "stores.Product",
        on_delete=models.PROTECT,
        related_name="sales",
    )
    quantity = models.PositiveIntegerField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    sale_date = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["store", "sale_date"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["transaction_id", "product"],
                name="uniq_transaction_product",
            ),
        ]

    def __str__(self):
        return f"{self.transaction_id} - {self.product.name}"
