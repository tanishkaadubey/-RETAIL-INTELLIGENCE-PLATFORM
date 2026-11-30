from collections import defaultdict
from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import TruncMonth

from apps.authentication.permissions import scope_queryset_by_store
from apps.data_ingestion.models import Sale
from apps.stores.models import Product

from .common import (
    AnalyticsFilters,
    build_sales_queryset,
    compute_growth_pct,
    get_scoped_stores,
    to_money,
)


def _aggregate_totals(qs) -> dict:
    agg = qs.aggregate(
        revenue=Sum("amount"),
        orders=Count("transaction_id", distinct=True),
        units_sold=Sum("quantity"),
    )
    rev = agg["revenue"] or Decimal("0.00")
    orders = agg["orders"] or 0
    units = agg["units_sold"] or 0
    atv = (rev / Decimal(orders)) if orders > 0 else Decimal("0.00")
    return {
        "revenue": to_money(rev),
        "orders": orders,
        "atv": to_money(atv),
        "units_sold": units,
    }


def get_sales_comparison_data(user, filters: AnalyticsFilters) -> dict:
    """Compute Phase 4 advanced multi-store sales comparison metrics and charts."""
    stores = list(get_scoped_stores(user, filters.store_ids))
    store_map = {s.id: s for s in stores}

    current_qs = build_sales_queryset(user, filters, use_previous_period=False)
    has_prev = bool(filters.prev_start_date and filters.prev_end_date)
    prev_qs = (
        build_sales_queryset(user, filters, use_previous_period=True)
        if has_prev
        else Sale.objects.none()
    )

    # Overall KPIs
    overall_curr = _aggregate_totals(current_qs)
    overall_prev = _aggregate_totals(prev_qs) if has_prev else None
    has_prev_baseline = bool(has_prev and overall_prev and overall_prev["revenue"] > 0)

    overall_kpis = {
        "total_revenue": overall_curr["revenue"],
        "total_orders": overall_curr["orders"],
        "average_transaction_value": overall_curr["atv"],
        "units_sold": overall_curr["units_sold"],
        "revenue_growth_pct": (
            compute_growth_pct(overall_curr["revenue"], overall_prev["revenue"])
            if has_prev
            else None
        ),
        "orders_growth_pct": (
            compute_growth_pct(overall_curr["orders"], overall_prev["orders"])
            if has_prev
            else None
        ),
        "atv_growth_pct": (
            compute_growth_pct(overall_curr["atv"], overall_prev["atv"])
            if has_prev
            else None
        ),
        "units_growth_pct": (
            compute_growth_pct(overall_curr["units_sold"], overall_prev["units_sold"])
            if has_prev
            else None
        ),
        "has_previous_period": has_prev_baseline,
    }

    # Per-store totals (current & previous)
    curr_by_store = {
        row["store_id"]: row
        for row in current_qs.values("store_id").annotate(
            revenue=Sum("amount"),
            orders=Count("transaction_id", distinct=True),
            units_sold=Sum("quantity"),
        )
    }
    prev_by_store = {}
    if has_prev:
        prev_by_store = {
            row["store_id"]: row
            for row in prev_qs.values("store_id").annotate(
                revenue=Sum("amount"),
                orders=Count("transaction_id", distinct=True),
                units_sold=Sum("quantity"),
            )
        }

    total_rev_all = overall_curr["revenue"]
    store_rankings = []
    for store in stores:
        c = curr_by_store.get(store.id, {})
        p = prev_by_store.get(store.id, {})
        rev = to_money(c.get("revenue"))
        orders = c.get("orders") or 0
        units = c.get("units_sold") or 0
        atv = to_money(Decimal(str(rev)) / Decimal(orders)) if orders > 0 else 0.0
        prev_rev = to_money(p.get("revenue")) if has_prev else None
        prev_orders = (p.get("orders") or 0) if has_prev else None
        contribution = round((rev / total_rev_all) * 100.0, 2) if total_rev_all > 0 else 0.0

        store_rankings.append(
            {
                "store_id": store.id,
                "store_name": store.name,
                "location": store.location,
                "region": store.region,
                "revenue": rev,
                "orders": orders,
                "atv": atv,
                "units_sold": units,
                "revenue_contribution_pct": contribution,
                "revenue_growth_pct": (
                    compute_growth_pct(rev, prev_rev) if has_prev else None
                ),
                "orders_growth_pct": (
                    compute_growth_pct(orders, prev_orders) if has_prev else None
                ),
                "prev_revenue": prev_rev,
                "prev_orders": prev_orders,
            }
        )

    store_rankings.sort(key=lambda r: (-r["revenue"], r["store_name"]))
    for idx, row in enumerate(store_rankings, start=1):
        row["rank"] = idx

    # Daily trend by store (for multi-line chart)
    trend_rows = (
        current_qs.values("sale_date", "store_id")
        .annotate(
            revenue=Sum("amount"),
            orders=Count("transaction_id", distinct=True),
        )
        .order_by("sale_date", "store_id")
    )
    trend_by_date: dict[str, dict] = {}
    for row in trend_rows:
        iso = row["sale_date"].isoformat()
        if iso not in trend_by_date:
            entry = {"date": iso}
            for s in stores:
                entry[f"store_{s.id}"] = 0.0
            trend_by_date[iso] = entry
        trend_by_date[iso][f"store_{row['store_id']}"] = to_money(row["revenue"])

    store_trend = list(trend_by_date.values())

    # Monthly revenue comparison per store
    monthly_rows = (
        current_qs.annotate(month=TruncMonth("sale_date"))
        .values("month", "store_id")
        .annotate(revenue=Sum("amount"), orders=Count("transaction_id", distinct=True))
        .order_by("month", "store_id")
    )
    monthly_map: dict[str, dict] = {}
    for row in monthly_rows:
        if row["month"] is None:
            continue
        m_key = row["month"].strftime("%Y-%m")
        m_label = row["month"].strftime("%b %Y")
        if m_key not in monthly_map:
            entry = {"month": m_key, "label": m_label}
            for s in stores:
                entry[f"store_{s.id}"] = 0.0
            monthly_map[m_key] = entry
        monthly_map[m_key][f"store_{row['store_id']}"] = to_money(row["revenue"])

    monthly_comparison = list(monthly_map.values())

    # Category-wise revenue comparison across stores
    cat_rows = (
        current_qs.values("product__category", "store_id")
        .annotate(revenue=Sum("amount"))
        .order_by("product__category")
    )
    cat_map: dict[str, dict] = {}
    cat_totals: dict[str, float] = defaultdict(float)
    for row in cat_rows:
        cat_name = row["product__category"] or "Uncategorized"
        if cat_name not in cat_map:
            entry = {"category": cat_name, "total_revenue": 0.0}
            for s in stores:
                entry[f"store_{s.id}"] = 0.0
            cat_map[cat_name] = entry
        rev = to_money(row["revenue"])
        cat_map[cat_name][f"store_{row['store_id']}"] = rev
        cat_totals[cat_name] += rev
        cat_map[cat_name]["total_revenue"] = to_money(cat_totals[cat_name])

    category_comparison = sorted(
        cat_map.values(),
        key=lambda c: (-c["total_revenue"], c["category"]),
    )

    # Available filter options (scoped to user's accessible stores, independent of category/product filter)
    scoped_all_sales = scope_queryset_by_store(Sale.objects.all(), user)
    available_categories = list(
        scoped_all_sales.values_list("product__category", flat=True)
        .distinct()
        .order_by("product__category")
    )
    product_qs = Product.objects.filter(
        sales__in=scoped_all_sales,
        is_active=True,
    ).distinct()
    if filters.category:
        product_qs = product_qs.filter(category=filters.category)
    available_products = [
        {"id": p.id, "name": p.name, "category": p.category}
        for p in product_qs.order_by("name")[:200]
    ]

    return {
        "filters_applied": {
            "start_date": filters.start_date.isoformat() if filters.start_date else None,
            "end_date": filters.end_date.isoformat() if filters.end_date else None,
            "prev_start_date": (
                filters.prev_start_date.isoformat() if filters.prev_start_date else None
            ),
            "prev_end_date": (
                filters.prev_end_date.isoformat() if filters.prev_end_date else None
            ),
            "category": filters.category,
            "product_id": filters.product_id,
            "store_ids": [s.id for s in stores],
        },
        "stores": [
            {"id": s.id, "name": s.name, "location": s.location, "region": s.region}
            for s in stores
        ],
        "overall_kpis": overall_kpis,
        "store_rankings": store_rankings,
        "store_trend": store_trend,
        "monthly_comparison": monthly_comparison,
        "category_comparison": category_comparison,
        "available_categories": available_categories,
        "available_products": available_products,
    }
