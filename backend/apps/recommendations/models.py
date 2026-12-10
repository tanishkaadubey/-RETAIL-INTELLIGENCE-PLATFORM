from django.db import models


class Recommendation(models.Model):
    store = models.ForeignKey(
        "stores.Store",
        on_delete=models.CASCADE,
        related_name="recommendations",
    )
    antecedent_product = models.ForeignKey(
        "stores.Product",
        on_delete=models.CASCADE,
        related_name="antecedent_recommendations",
    )
    consequent_product = models.ForeignKey(
        "stores.Product",
        on_delete=models.CASCADE,
        related_name="consequent_recommendations",
    )
    support = models.DecimalField(max_digits=10, decimal_places=6)
    confidence = models.DecimalField(max_digits=10, decimal_places=6)
    lift = models.DecimalField(max_digits=10, decimal_places=6)
    generated_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.antecedent_product.name} -> {self.consequent_product.name}"
