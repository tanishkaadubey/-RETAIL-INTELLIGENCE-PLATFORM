from django.db import models


class Sale(models.Model):
    transaction_id = models.CharField(max_length=100, db_index=True)
    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.CASCADE,
        related_name="sales",
    )
    product = models.ForeignKey(
        "stores.Product",
        on_delete=models.CASCADE,
        related_name="sales",
    )
    quantity = models.IntegerField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    sale_date = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.transaction_id} - {self.product.name}"
