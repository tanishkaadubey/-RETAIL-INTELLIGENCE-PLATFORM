from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP

from django.db.models import Count, QuerySet, Sum
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.authentication.permissions import is_admin_user, scope_queryset_by_store
from apps.data_ingestion.models import Sale

DEFAULT_LIMIT = 10
MAX_LIMIT = 50
TWO_PLACES = Decimal("0.01")


@dataclass(frozen=True)
class DashboardFilters:
    """Validated query parameters for dashboard analytics endpoints."""

    store_id: int | None
    start_date: date | None
    end_date: date | None
    limit: int


def _to_money(value: Decimal | None) -> float:
    """Quantize a Decimal monetary value to 2 places and return as a JSON number."""
    dec = value if value is not None else Decimal("0.00")
    return float(dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def _parse_date(raw: str | None, field_name: str) -> date | None:
    if raw is None or raw == "":
        return None
    try:
        return datetime.strptime(raw.strip(), "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValidationError({field_name: f"Invalid date '{raw}'. Expected YYYY-MM-DD."}) from exc


def _parse_positive_int(raw: str | None, field_name: str) -> int | None:
    if raw is None or raw == "":
        return None
    try:
        value = int(raw.strip())
    except ValueError as exc:
        raise ValidationError({field_name: f"'{raw}' is not a valid integer."}) from exc
    if value <= 0:
        raise ValidationError({field_name: f"{field_name} must be greater than 0."})
    return value


def parse_dashboard_filters(params, user) -> DashboardFilters:
    """Parse and validate dashboard query parameters and enforce store-level access."""
    store_id = _parse_positive_int(params.get("store_id"), "store_id")
    start_date = _parse_date(params.get("start_date"), "start_date")
    end_date = _parse_date(params.get("end_date"), "end_date")

    if start_date and end_date and start_date > end_date:
        raise ValidationError({"start_date": "start_date cannot be after end_date."})

    raw_limit = params.get("limit")
    if raw_limit is None or raw_limit == "":
        limit = DEFAULT_LIMIT
    else:
        limit = _parse_positive_int(raw_limit, "limit")
        if limit > MAX_LIMIT:
            raise ValidationError({"limit": f"limit cannot exceed {MAX_LIMIT}."})

    if store_id is not None and not is_admin_user(user):
        if user.store_id != store_id:
            raise PermissionDenied("You do not have permission to view another store's data.")

    return DashboardFilters(
        store_id=store_id,
        start_date=start_date,
        end_date=end_date,
        limit=limit,
    )


def get_filtered_sales(user, filters: DashboardFilters) -> QuerySet[Sale]:
    """Return Sale queryset scoped by user role and validated dashboard filters."""
    qs = scope_queryset_by_store(Sale.objects.select_related("store", "product"), user)
    if filters.store_id is not None:
        qs = qs.filter(store_id=filters.store_id)
    if filters.start_date is not None:
        qs = qs.filter(sale_date__gte=filters.start_date)
    if filters.end_date is not None:
        qs = qs.filter(sale_date__lte=filters.end_date)
    return qs


def get_summary(qs: QuerySet[Sale]) -> dict:
    """Compute total sales, distinct order count, average transaction value, and items sold."""
    agg = qs.aggregate(
        total_sales=Sum("amount"),
        order_count=Count("transaction_id", distinct=True),
        total_items_sold=Sum("quantity"),
    )
    total_dec = agg["total_sales"] or Decimal("0.00")
    order_count = agg["order_count"] or 0
    total_items = agg["total_items_sold"] or 0

    if order_count > 0:
        atv_dec = (total_dec / Decimal(order_count)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    else:
        atv_dec = Decimal("0.00")

    return {
        "total_sales": _to_money(total_dec),
        "order_count": order_count,
        "average_transaction_value": _to_money(atv_dec),
        "total_items_sold": total_items,
    }


def get_daily_sales(qs: QuerySet[Sale]) -> list[dict]:
    """Return daily sales series ordered by date ascending."""
    rows = (
        qs.values("sale_date")
        .annotate(
            total_sales=Sum("amount"),
            order_count=Count("transaction_id", distinct=True),
            items_sold=Sum("quantity"),
        )
        .order_by("sale_date")
    )
    return [
        {
            "date": row["sale_date"].isoformat(),
            "total_sales": _to_money(row["total_sales"]),
            "order_count": row["order_count"] or 0,
            "items_sold": row["items_sold"] or 0,
        }
        for row in rows
    ]


def get_top_products(qs: QuerySet[Sale], limit: int) -> list[dict]:
    """Return top products ordered by total_sales desc, then product name asc."""
    rows = (
        qs.values("product_id", "product__name", "product__category")
        .annotate(
            total_sales=Sum("amount"),
            quantity_sold=Sum("quantity"),
            order_count=Count("transaction_id", distinct=True),
        )
        .order_by("-total_sales", "product__name")[:limit]
    )
    return [
        {
            "product_id": row["product_id"],
            "product_name": row["product__name"],
            "category": row["product__category"],
            "total_sales": _to_money(row["total_sales"]),
            "quantity_sold": row["quantity_sold"] or 0,
            "order_count": row["order_count"] or 0,
        }
        for row in rows
    ]


def get_top_categories(qs: QuerySet[Sale], limit: int) -> list[dict]:
    """Return top categories ordered by total_sales desc, then category asc."""
    rows = (
        qs.values("product__category")
        .annotate(
            total_sales=Sum("amount"),
            quantity_sold=Sum("quantity"),
            order_count=Count("transaction_id", distinct=True),
        )
        .order_by("-total_sales", "product__category")[:limit]
    )
    return [
        {
            "category": row["product__category"],
            "total_sales": _to_money(row["total_sales"]),
            "quantity_sold": row["quantity_sold"] or 0,
            "order_count": row["order_count"] or 0,
        }
        for row in rows
    ]


def get_dashboard_overview(user, params) -> dict:
    """Return combined summary, daily_sales, top_products, and top_categories."""
    filters = parse_dashboard_filters(params, user)
    qs = get_filtered_sales(user, filters)
    return {
        "summary": get_summary(qs),
        "daily_sales": get_daily_sales(qs),
        "top_products": get_top_products(qs, filters.limit),
        "top_categories": get_top_categories(qs, filters.limit),
    }
