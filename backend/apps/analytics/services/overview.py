from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import (
    ExtractIsoWeekDay,
    TruncDay,
    TruncMonth,
    TruncQuarter,
    TruncWeek,
    TruncYear,
)
from rest_framework.exceptions import ValidationError

from apps.stores.models import Product

from .common import (
    AnalyticsFilters,
    build_sales_queryset,
    compute_growth_pct,
    get_scoped_stores,
    to_money,
)

WEEKDAY_NAMES = {
    1: "Monday",
    2: "Tuesday",
    3: "Wednesday",
    4: "Thursday",
    5: "Friday",
    6: "Saturday",
    7: "Sunday",
}


def _build_time_series(qs, granularity: str, fill_daily_gaps: bool = True) -> list[dict]:
    trunc_map = {
        "daily": TruncDay("sale_date"),
        "weekly": TruncWeek("sale_date"),
        "monthly": TruncMonth("sale_date"),
        "quarterly": TruncQuarter("sale_date"),
        "yearly": TruncYear("sale_date"),
    }
    trunc_expr = trunc_map[granularity]

    rows = (
        qs.annotate(period=trunc_expr)
        .values("period")
        .annotate(
            revenue=Sum("amount"),
            orders=Count("transaction_id", distinct=True),
            units_sold=Sum("quantity"),
        )
        .order_by("period")
    )

    series = []
    for row in rows:
        period_val = row["period"]
        if period_val is None:
            continue
        p_date = period_val.date() if hasattr(period_val, "date") else period_val
        if granularity == "daily":
            label = p_date.strftime("%d %b")
        elif granularity == "weekly":
            label = f"Wk {p_date.strftime('%d %b')}"
        elif granularity == "monthly":
            label = p_date.strftime("%b %Y")
        elif granularity == "quarterly":
            q = ((p_date.month - 1) // 3) + 1
            label = f"Q{q} {p_date.year}"
        else:
            label = str(p_date.year)

        series.append(
            {
                "period": p_date.isoformat(),
                "label": label,
                "revenue": to_money(row["revenue"]),
                "orders": row["orders"] or 0,
                "units_sold": row["units_sold"] or 0,
            }
        )

    # Fill missing calendar days for daily granularity when series span <= 366 days
    if granularity == "daily" and fill_daily_gaps and len(series) >= 2:
        start_d = rows.first()["period"]
        end_d = rows.last()["period"]
        start_d = start_d.date() if hasattr(start_d, "date") else start_d
        end_d = end_d.date() if hasattr(end_d, "date") else end_d
        if (end_d - start_d).days <= 366:
            by_iso = {item["period"]: item for item in series}
            filled = []
            cursor = start_d
            while cursor <= end_d:
                iso = cursor.isoformat()
                if iso in by_iso:
                    filled.append(by_iso[iso])
                else:
                    filled.append(
                        {
                            "period": iso,
                            "label": cursor.strftime("%d %b"),
                            "revenue": 0.0,
                            "orders": 0,
                            "units_sold": 0,
                        }
                    )
                cursor += timedelta(days=1)
            return filled

    return series


def _generate_insights(
    *,
    store_rows: list[dict],
    categories: list[dict],
    top_products: list[dict],
    day_of_week: list[dict],
    overall_growth: float | None,
) -> list[dict]:
    """Generate factual, metric-backed observations directly from query results."""
    insights = []

    if len(store_rows) > 1:
        top_store = max(store_rows, key=lambda s: s["revenue"])
        if top_store["revenue"] > 0:
            insights.append(
                {
                    "id": "top_store",
                    "type": "positive",
                    "title": "Highest Revenue Store",
                    "detail": (
                        f"{top_store['store_name']} leads with "
                        f"₹{top_store['revenue']:,.2f} ({top_store['contribution_pct']}% of total revenue)."
                    ),
                }
            )

    if categories:
        best_cat = categories[0]
        if best_cat["revenue"] > 0:
            insights.append(
                {
                    "id": "top_category",
                    "type": "positive",
                    "title": "Best-Performing Category",
                    "detail": (
                        f"{best_cat['category']} generated ₹{best_cat['revenue']:,.2f} "
                        f"({best_cat['revenue_contribution_pct']}% share) across {best_cat['order_count']} orders."
                    ),
                }
            )

        declining = [
            c for c in categories if c["growth_pct"] is not None and c["growth_pct"] < 0
        ]
        if declining:
            worst_cat = min(declining, key=lambda c: c["growth_pct"])
            insights.append(
                {
                    "id": "declining_category",
                    "type": "warning",
                    "title": "Category with Declining Sales",
                    "detail": (
                        f"{worst_cat['category']} declined by {abs(worst_cat['growth_pct']):.1f}% "
                        f"compared to the previous equivalent period."
                    ),
                }
            )

    if top_products:
        top_prod = top_products[0]
        insights.append(
            {
                "id": "top_product",
                "type": "info",
                "title": "Top Revenue-Generating Product",
                "detail": (
                    f"{top_prod['product_name']} ({top_prod['category']}) led product sales "
                    f"with ₹{top_prod['revenue']:,.2f} across {top_prod['units_sold']} units."
                ),
            }
        )

    active_weekdays = [d for d in day_of_week if d["revenue"] > 0]
    if active_weekdays:
        best_wd = max(active_weekdays, key=lambda d: d["revenue"])
        insights.append(
            {
                "id": "best_weekday",
                "type": "info",
                "title": "Best Sales Weekday",
                "detail": (
                    f"{best_wd['weekday']} recorded the highest cumulative revenue "
                    f"(₹{best_wd['revenue']:,.2f}, {best_wd['orders']} orders)."
                ),
            }
        )

    if overall_growth is not None:
        direction = "grew" if overall_growth >= 0 else "declined"
        insights.append(
            {
                "id": "period_growth",
                "type": "positive" if overall_growth >= 0 else "warning",
                "title": "Period-over-Period Trend",
                "detail": (
                    f"Overall revenue {direction} by {abs(overall_growth):.1f}% "
                    f"compared to the previous equivalent period."
                ),
            }
        )

    return insights


def get_advanced_analytics_overview(user, filters: AnalyticsFilters) -> dict:
    """Compute Phase 5 advanced analytics: KPIs, time series, weekday, category & product analytics."""
    stores = list(get_scoped_stores(user, filters.store_ids))
    current_qs = build_sales_queryset(user, filters, use_previous_period=False)
    has_prev = bool(filters.prev_start_date and filters.prev_end_date)
    prev_qs = (
        build_sales_queryset(user, filters, use_previous_period=True)
        if has_prev
        else current_qs.none()
    )

    agg = current_qs.aggregate(
        total_revenue=Sum("amount"),
        total_orders=Count("transaction_id", distinct=True),
        total_units=Sum("quantity"),
    )
    total_rev_dec = agg["total_revenue"] or Decimal("0.00")
    total_revenue = to_money(total_rev_dec)
    total_orders = agg["total_orders"] or 0
    total_units = agg["total_units"] or 0

    # Daily totals (without gap-fill) for active days, best day, lowest day
    daily_actuals = list(
        current_qs.values("sale_date")
        .annotate(revenue=Sum("amount"), orders=Count("transaction_id", distinct=True))
        .order_by("sale_date")
    )
    active_days = len(daily_actuals)
    avg_daily_revenue = (
        to_money(total_rev_dec / Decimal(active_days)) if active_days > 0 else 0.0
    )
    aov = to_money(total_rev_dec / Decimal(total_orders)) if total_orders > 0 else 0.0
    units_per_txn = round(total_units / total_orders, 2) if total_orders > 0 else 0.0

    best_day = None
    lowest_day = None
    if daily_actuals:
        b = max(daily_actuals, key=lambda d: d["revenue"] or Decimal("0.00"))
        l = min(daily_actuals, key=lambda d: d["revenue"] or Decimal("0.00"))
        best_day = {"date": b["sale_date"].isoformat(), "revenue": to_money(b["revenue"])}
        lowest_day = {"date": l["sale_date"].isoformat(), "revenue": to_money(l["revenue"])}

    prev_rev = None
    if has_prev:
        prev_rev = to_money(prev_qs.aggregate(total=Sum("amount"))["total"])
    overall_growth = compute_growth_pct(total_revenue, prev_rev) if has_prev else None

    kpis = {
        "total_revenue": total_revenue,
        "average_daily_revenue": avg_daily_revenue,
        "average_order_value": aov,
        "units_per_transaction": units_per_txn,
        "total_orders": total_orders,
        "total_units": total_units,
        "active_days": active_days,
        "revenue_growth_pct": overall_growth,
        "best_day": best_day,
        "lowest_day": lowest_day,
    }

    # Time series with requested granularity
    time_series = _build_time_series(current_qs, filters.granularity)

    # Day of week + Weekday vs Weekend
    dow_rows = (
        current_qs.annotate(iso_wd=ExtractIsoWeekDay("sale_date"))
        .values("iso_wd")
        .annotate(
            revenue=Sum("amount"),
            orders=Count("transaction_id", distinct=True),
            units_sold=Sum("quantity"),
            day_count=Count("sale_date", distinct=True),
        )
    )
    dow_map = {row["iso_wd"]: row for row in dow_rows}
    day_of_week = []
    weekday_rev = 0.0
    weekday_orders = 0
    weekday_days = 0
    weekend_rev = 0.0
    weekend_orders = 0
    weekend_days = 0

    for wd_num in range(1, 8):
        r = dow_map.get(wd_num, {})
        rev = to_money(r.get("revenue"))
        orders = r.get("orders") or 0
        days = r.get("day_count") or 0
        is_weekend = wd_num >= 6
        if is_weekend:
            weekend_rev += rev
            weekend_orders += orders
            weekend_days += days
        else:
            weekday_rev += rev
            weekday_orders += orders
            weekday_days += days

        day_of_week.append(
            {
                "weekday": WEEKDAY_NAMES[wd_num],
                "short": WEEKDAY_NAMES[wd_num][:3],
                "revenue": rev,
                "orders": orders,
                "avg_daily_revenue": round(rev / days, 2) if days > 0 else 0.0,
                "is_weekend": is_weekend,
            }
        )

    weekday_vs_weekend = {
        "weekday_revenue": to_money(weekday_rev),
        "weekday_orders": weekday_orders,
        "weekday_avg_daily": round(weekday_rev / weekday_days, 2) if weekday_days > 0 else 0.0,
        "weekend_revenue": to_money(weekend_rev),
        "weekend_orders": weekend_orders,
        "weekend_avg_daily": round(weekend_rev / weekend_days, 2) if weekend_days > 0 else 0.0,
    }

    # Category analytics + previous period growth + top product per category
    cat_curr_rows = list(
        current_qs.values("product__category")
        .annotate(
            revenue=Sum("amount"),
            units_sold=Sum("quantity"),
            order_count=Count("transaction_id", distinct=True),
        )
        .order_by("-revenue", "product__category")
    )
    cat_prev_map = {}
    if has_prev:
        cat_prev_map = {
            row["product__category"]: to_money(row["revenue"])
            for row in prev_qs.values("product__category").annotate(revenue=Sum("amount"))
        }

    # Find top product per category in a single grouped query
    prod_cat_rows = (
        current_qs.values("product__category", "product_id", "product__name")
        .annotate(revenue=Sum("amount"))
        .order_by("product__category", "-revenue", "product__name")
    )
    top_prod_by_cat = {}
    for pr in prod_cat_rows:
        c_name = pr["product__category"]
        if c_name not in top_prod_by_cat:
            top_prod_by_cat[c_name] = {
                "product_id": pr["product_id"],
                "product_name": pr["product__name"],
                "revenue": to_money(pr["revenue"]),
            }

    categories = []
    for row in cat_curr_rows:
        c_name = row["product__category"]
        rev = to_money(row["revenue"])
        orders = row["order_count"] or 0
        units = row["units_sold"] or 0
        atv_cat = to_money(Decimal(str(rev)) / Decimal(orders)) if orders > 0 else 0.0
        contrib = round((rev / total_revenue) * 100.0, 2) if total_revenue > 0 else 0.0
        prev_c_rev = cat_prev_map.get(c_name) if has_prev else None
        categories.append(
            {
                "category": c_name,
                "revenue": rev,
                "units_sold": units,
                "order_count": orders,
                "atv": atv_cat,
                "revenue_contribution_pct": contrib,
                "growth_pct": compute_growth_pct(rev, prev_c_rev) if has_prev else None,
                "top_product": top_prod_by_cat.get(c_name),
            }
        )

    # Product analytics (top 15 & lowest 10)
    all_products_qs = current_qs.values(
        "product_id", "product__name", "product__category"
    ).annotate(
        revenue=Sum("amount"),
        units_sold=Sum("quantity"),
        order_count=Count("transaction_id", distinct=True),
    )

    def _serialize_product(row, rank_num):
        rev = to_money(row["revenue"])
        orders = row["order_count"] or 0
        units = row["units_sold"] or 0
        contrib = round((rev / total_revenue) * 100.0, 2) if total_revenue > 0 else 0.0
        return {
            "rank": rank_num,
            "product_id": row["product_id"],
            "product_name": row["product__name"],
            "category": row["product__category"],
            "revenue": rev,
            "units_sold": units,
            "order_count": orders,
            "atv": to_money(Decimal(str(rev)) / Decimal(orders)) if orders > 0 else 0.0,
            "revenue_contribution_pct": contrib,
        }

    top_products = [
        _serialize_product(r, idx)
        for idx, r in enumerate(all_products_qs.order_by("-revenue", "product__name")[:15], start=1)
    ]
    lowest_products = [
        _serialize_product(r, idx)
        for idx, r in enumerate(all_products_qs.order_by("revenue", "product__name")[:10], start=1)
    ]

    # Store summary for insights & store-level drill-down
    store_curr_map = {
        r["store_id"]: r
        for r in current_qs.values("store_id").annotate(
            revenue=Sum("amount"),
            orders=Count("transaction_id", distinct=True),
            units_sold=Sum("quantity"),
        )
    }
    store_rows = []
    for s in stores:
        sc = store_curr_map.get(s.id, {})
        rev = to_money(sc.get("revenue"))
        orders = sc.get("orders") or 0
        units = sc.get("units_sold") or 0
        store_rows.append(
            {
                "store_id": s.id,
                "store_name": s.name,
                "location": s.location,
                "revenue": rev,
                "orders": orders,
                "units_sold": units,
                "atv": to_money(Decimal(str(rev)) / Decimal(orders)) if orders > 0 else 0.0,
                "contribution_pct": round((rev / total_revenue) * 100.0, 2) if total_revenue > 0 else 0.0,
            }
        )
    store_rows.sort(key=lambda r: (-r["revenue"], r["store_name"]))

    insights = _generate_insights(
        store_rows=store_rows,
        categories=categories,
        top_products=top_products,
        day_of_week=day_of_week,
        overall_growth=overall_growth,
    )

    return {
        "kpis": kpis,
        "time_series": time_series,
        "day_of_week": day_of_week,
        "weekday_vs_weekend": weekday_vs_weekend,
        "categories": categories,
        "top_products": top_products,
        "lowest_products": lowest_products,
        "stores": store_rows,
        "insights": insights,
    }


def get_drilldown_data(user, filters: AnalyticsFilters, level: str) -> dict:
    """Return drill-down data for Store -> Category -> Product hierarchy."""
    clean_level = (level or "store").strip().lower()
    if clean_level not in {"store", "category", "product"}:
        raise ValidationError({"level": "Invalid drilldown level. Choose store, category, or product."})

    base_qs = build_sales_queryset(user, filters, use_previous_period=False)
    has_prev = bool(filters.prev_start_date and filters.prev_end_date)
    prev_qs = (
        build_sales_queryset(user, filters, use_previous_period=True)
        if has_prev
        else base_qs.none()
    )

    if clean_level == "product":
        if not filters.product_id:
            raise ValidationError({"product_id": "product_id is required for product drill-down."})

        product = Product.objects.filter(id=filters.product_id).first()
        if not product:
            raise ValidationError({"product_id": "Product not found."})

        prod_qs = base_qs.filter(product_id=product.id)
        prod_prev_qs = prev_qs.filter(product_id=product.id)

        agg = prod_qs.aggregate(
            revenue=Sum("amount"),
            units_sold=Sum("quantity"),
            orders=Count("transaction_id", distinct=True),
        )
        rev = to_money(agg["revenue"])
        units = agg["units_sold"] or 0
        orders = agg["orders"] or 0
        avg_unit_price = round(rev / units, 2) if units > 0 else 0.0
        atv = round(rev / orders, 2) if orders > 0 else 0.0

        prev_rev = to_money(prod_prev_qs.aggregate(total=Sum("amount"))["total"]) if has_prev else None
        growth_pct = compute_growth_pct(rev, prev_rev) if has_prev else None

        # Contribution to total scoped sales (without product_id filter)
        scope_filters = AnalyticsFilters(
            store_ids=filters.store_ids,
            start_date=filters.start_date,
            end_date=filters.end_date,
            prev_start_date=filters.prev_start_date,
            prev_end_date=filters.prev_end_date,
            category=None,
            product_id=None,
            granularity=filters.granularity,
        )
        scope_total = to_money(
            build_sales_queryset(user, scope_filters).aggregate(total=Sum("amount"))["total"]
        )
        contribution_pct = round((rev / scope_total) * 100.0, 2) if scope_total > 0 else 0.0

        store_breakdown = [
            {
                "store_id": r["store_id"],
                "store_name": r["store__name"],
                "revenue": to_money(r["revenue"]),
                "units_sold": r["units_sold"] or 0,
                "orders": r["orders"] or 0,
            }
            for r in prod_qs.values("store_id", "store__name")
            .annotate(
                revenue=Sum("amount"),
                units_sold=Sum("quantity"),
                orders=Count("transaction_id", distinct=True),
            )
            .order_by("-revenue")
        ]

        return {
            "level": "product",
            "product": {
                "product_id": product.id,
                "product_name": product.name,
                "category": product.category,
                "catalog_price": to_money(product.price),
                "revenue": rev,
                "units_sold": units,
                "orders": orders,
                "avg_unit_price": avg_unit_price,
                "atv": atv,
                "contribution_pct": contribution_pct,
                "growth_pct": growth_pct,
            },
            "time_series": _build_time_series(prod_qs, filters.granularity),
            "store_breakdown": store_breakdown,
        }

    if clean_level == "category":
        if not filters.category:
            raise ValidationError({"category": "category is required for category drill-down."})

        cat_qs = base_qs
        agg = cat_qs.aggregate(
            revenue=Sum("amount"),
            units_sold=Sum("quantity"),
            orders=Count("transaction_id", distinct=True),
        )
        rev = to_money(agg["revenue"])
        units = agg["units_sold"] or 0
        orders = agg["orders"] or 0
        atv = round(rev / orders, 2) if orders > 0 else 0.0
        prev_rev = to_money(prev_qs.aggregate(total=Sum("amount"))["total"]) if has_prev else None

        products = []
        for idx, row in enumerate(
            cat_qs.values("product_id", "product__name", "product__category")
            .annotate(
                revenue=Sum("amount"),
                units_sold=Sum("quantity"),
                order_count=Count("transaction_id", distinct=True),
            )
            .order_by("-revenue", "product__name"),
            start=1,
        ):
            p_rev = to_money(row["revenue"])
            p_orders = row["order_count"] or 0
            products.append(
                {
                    "rank": idx,
                    "product_id": row["product_id"],
                    "product_name": row["product__name"],
                    "category": row["product__category"],
                    "revenue": p_rev,
                    "units_sold": row["units_sold"] or 0,
                    "order_count": p_orders,
                    "atv": round(p_rev / p_orders, 2) if p_orders > 0 else 0.0,
                    "revenue_contribution_pct": round((p_rev / rev) * 100.0, 2) if rev > 0 else 0.0,
                }
            )

        return {
            "level": "category",
            "category": {
                "name": filters.category,
                "revenue": rev,
                "units_sold": units,
                "orders": orders,
                "atv": atv,
                "growth_pct": compute_growth_pct(rev, prev_rev) if has_prev else None,
            },
            "time_series": _build_time_series(cat_qs, filters.granularity),
            "products": products,
        }

    # level == "store"
    overview = get_advanced_analytics_overview(user, filters)
    return {
        "level": "store",
        "stores": overview["stores"],
        "categories": overview["categories"],
    }
