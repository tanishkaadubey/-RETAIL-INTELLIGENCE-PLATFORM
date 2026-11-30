from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import TruncMonth
from rest_framework.exceptions import ValidationError

from .common import (
    AnalyticsFilters,
    build_sales_queryset,
    compute_growth_pct,
    to_money,
)
from .comparison import get_sales_comparison_data
from .overview import get_advanced_analytics_overview

VALID_REPORT_TYPES = {
    "sales_summary",
    "store_performance",
    "product_performance",
    "category_performance",
    "monthly_performance",
}


def get_executive_report_data(user, filters: AnalyticsFilters, report_type: str = "sales_summary") -> dict:
    """Build Executive Summary & Custom Report Builder payload from real PostgreSQL sales."""
    clean_type = (report_type or "sales_summary").strip().lower()
    if clean_type not in VALID_REPORT_TYPES:
        raise ValidationError(
            {"report_type": f"Invalid report_type '{clean_type}'. Choose from {sorted(VALID_REPORT_TYPES)}."}
        )

    comparison = get_sales_comparison_data(user, filters)
    overview = get_advanced_analytics_overview(user, filters)
    current_qs = build_sales_queryset(user, filters, use_previous_period=False)

    # Monthly performance series (revenue, orders, units, atv, MoM growth)
    monthly_raw = list(
        current_qs.annotate(month=TruncMonth("sale_date"))
        .values("month")
        .annotate(
            revenue=Sum("amount"),
            orders=Count("transaction_id", distinct=True),
            units_sold=Sum("quantity"),
        )
        .order_by("month")
    )
    monthly_performance = []
    prev_m_rev = None
    for row in monthly_raw:
        if row["month"] is None:
            continue
        rev = to_money(row["revenue"])
        orders = row["orders"] or 0
        units = row["units_sold"] or 0
        atv = to_money(Decimal(str(rev)) / Decimal(orders)) if orders > 0 else 0.0
        mom_growth = compute_growth_pct(rev, prev_m_rev) if prev_m_rev is not None else None
        prev_m_rev = rev
        monthly_performance.append(
            {
                "month": row["month"].strftime("%Y-%m"),
                "label": row["month"].strftime("%b %Y"),
                "revenue": rev,
                "orders": orders,
                "units_sold": units,
                "atv": atv,
                "mom_growth_pct": mom_growth,
            }
        )

    # Full product performance list (up to 100 for custom report builder)
    prod_rows = list(
        current_qs.values("product_id", "product__name", "product__category")
        .annotate(
            revenue=Sum("amount"),
            units_sold=Sum("quantity"),
            order_count=Count("transaction_id", distinct=True),
        )
        .order_by("-revenue", "product__name")[:100]
    )
    total_rev = comparison["overall_kpis"]["total_revenue"]
    product_performance = []
    for idx, r in enumerate(prod_rows, start=1):
        rev = to_money(r["revenue"])
        orders = r["order_count"] or 0
        product_performance.append(
            {
                "rank": idx,
                "product_id": r["product_id"],
                "product_name": r["product__name"],
                "category": r["product__category"],
                "revenue": rev,
                "units_sold": r["units_sold"] or 0,
                "order_count": orders,
                "atv": to_money(Decimal(str(rev)) / Decimal(orders)) if orders > 0 else 0.0,
                "revenue_contribution_pct": round((rev / total_rev) * 100.0, 2) if total_rev > 0 else 0.0,
            }
        )

    return {
        "report_type": clean_type,
        "filters_applied": comparison["filters_applied"],
        "stores": comparison["stores"],
        "available_categories": comparison["available_categories"],
        "available_products": comparison["available_products"],
        "executive_kpis": comparison["overall_kpis"],
        "store_contribution": comparison["store_rankings"],
        "category_performance": overview["categories"],
        "top_products": overview["top_products"],
        "lowest_products": overview["lowest_products"],
        "product_performance": product_performance,
        "sales_trend": overview["time_series"],
        "monthly_performance": monthly_performance,
        "insights": overview["insights"],
    }
