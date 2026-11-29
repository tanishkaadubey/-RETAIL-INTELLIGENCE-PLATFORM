from rest_framework import serializers


class DashboardSummarySerializer(serializers.Serializer):
    total_sales = serializers.FloatField()
    order_count = serializers.IntegerField()
    average_transaction_value = serializers.FloatField()
    total_items_sold = serializers.IntegerField()


class DailySalesSerializer(serializers.Serializer):
    date = serializers.CharField()
    total_sales = serializers.FloatField()
    order_count = serializers.IntegerField()
    items_sold = serializers.IntegerField()


class TopProductSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    product_name = serializers.CharField()
    category = serializers.CharField()
    total_sales = serializers.FloatField()
    quantity_sold = serializers.IntegerField()
    order_count = serializers.IntegerField()


class TopCategorySerializer(serializers.Serializer):
    category = serializers.CharField()
    total_sales = serializers.FloatField()
    quantity_sold = serializers.IntegerField()
    order_count = serializers.IntegerField()


class DashboardOverviewSerializer(serializers.Serializer):
    summary = DashboardSummarySerializer()
    daily_sales = DailySalesSerializer(many=True)
    top_products = TopProductSerializer(many=True)
    top_categories = TopCategorySerializer(many=True)
