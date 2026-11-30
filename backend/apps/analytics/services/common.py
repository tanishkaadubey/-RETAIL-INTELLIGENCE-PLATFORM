from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.db.models import QuerySet
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.authentication.permissions import (
    get_accessible_stores,
    is_admin_user,
    scope_queryset_by_store,
)
from apps.data_ingestion.models import Sale

TWO_PLACES = Decimal("0.01")
VALID_GRANULARITIES = {"daily", "weekly", "monthly", "quarterly", "yearly"}


@dataclass(frozen=True)
class AnalyticsFilters:
    store_ids: list[int] | None
    start_date: date | None
    end_date: date | None
    prev_start_date: date | None
    prev_end_date: date | None
    category: str | None
    product_id: int | None
    granularity: str


def to_money(value: Decimal | float | int | None) -> float:
    if value is None:
        return 0.0
    dec = Decimal(str(value)) if not isinstance(value, Decimal) else value
    return float(dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def to_pct(value: float | Decimal | None) -> float | None:
    if value is None:
        return None
    dec = Decimal(str(value)) if not isinstance(value, Decimal) else value
    return float(dec.quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def compute_growth_pct(current: float | Decimal, previous: float | Decimal | None) -> float | None:
    """Compute percentage growth; return None when baseline is zero or unavailable."""
    if previous is None:
        return None
    prev_num = float(previous)
    if prev_num <= 0:
        return None
    curr_num = float(current)
    return round(((curr_num - prev_num) / prev_num) * 100.0, 2)


def parse_date_param(raw: str | None, field_name: str) -> date | None:
    if raw is None or str(raw).strip() == "":
        return None
    try:
        return datetime.strptime(str(raw).strip(), "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValidationError({field_name: f"Invalid date '{raw}'. Expected YYYY-MM-DD."}) from exc


def parse_positive_int(raw: str | None, field_name: str) -> int | None:
    if raw is None or str(raw).strip() == "":
        return None
    try:
        value = int(str(raw).strip())
    except ValueError as exc:
        raise ValidationError({field_name: f"'{raw}' is not a valid integer."}) from exc
    if value <= 0:
        raise ValidationError({field_name: f"{field_name} must be greater than 0."})
    return value


def parse_store_ids_param(params, user) -> list[int] | None:
    """Parse store_id or store_ids and enforce StoreManager store isolation."""
    raw_single = params.get("store_id")
    raw_multi = params.get("store_ids")

    requested_ids: list[int] = []
    if raw_single is not None and str(raw_single).strip() != "":
        requested_ids.append(parse_positive_int(raw_single, "store_id"))
    elif raw_multi is not None and str(raw_multi).strip() != "":
        for part in str(raw_multi).split(","):
            cleaned = part.strip()
            if cleaned:
                requested_ids.append(parse_positive_int(cleaned, "store_ids"))

    if not is_admin_user(user):
        if requested_ids:
            for sid in requested_ids:
                if user.store_id != sid:
                    raise PermissionDenied(
                        "You do not have permission to access another store's data."
                    )
        return [user.store_id] if user.store_id else []

    return requested_ids if requested_ids else None


def parse_analytics_filters(params, user) -> AnalyticsFilters:
    """Validate analytics query parameters and compute equivalent previous period."""
    store_ids = parse_store_ids_param(params, user)
    start_date = parse_date_param(params.get("start_date"), "start_date")
    end_date = parse_date_param(params.get("end_date"), "end_date")

    if start_date and end_date and start_date > end_date:
        raise ValidationError({"start_date": "start_date cannot be after end_date."})

    # If only one bound is supplied, compute previous period only when both bounds exist
    prev_start_date = None
    prev_end_date = None
    if start_date and end_date:
        period_days = (end_date - start_date).days + 1
        prev_end_date = start_date - timedelta(days=1)
        prev_start_date = prev_end_date - timedelta(days=period_days - 1)

    raw_category = params.get("category")
    category = str(raw_category).strip() if raw_category and str(raw_category).strip() else None

    product_id = parse_positive_int(params.get("product_id"), "product_id")

    raw_granularity = str(params.get("granularity") or "daily").strip().lower()
    if raw_granularity not in VALID_GRANULARITIES:
        raise ValidationError(
            {"granularity": f"Invalid granularity '{raw_granularity}'. Choose from {sorted(VALID_GRANULARITIES)}."}
        )

    return AnalyticsFilters(
        store_ids=store_ids,
        start_date=start_date,
        end_date=end_date,
        prev_start_date=prev_start_date,
        prev_end_date=prev_end_date,
        category=category,
        product_id=product_id,
        granularity=raw_granularity,
    )


def build_sales_queryset(
    user,
    filters: AnalyticsFilters,
    *,
    use_previous_period: bool = False,
) -> QuerySet[Sale]:
    """Return Sale queryset scoped by user role and validated filters."""
    qs = scope_queryset_by_store(Sale.objects.all(), user)

    if filters.store_ids is not None:
        if len(filters.store_ids) == 0:
            return qs.none()
        qs = qs.filter(store_id__in=filters.store_ids)

    if use_previous_period:
        if not (filters.prev_start_date and filters.prev_end_date):
            return qs.none()
        qs = qs.filter(
            sale_date__gte=filters.prev_start_date,
            sale_date__lte=filters.prev_end_date,
        )
    else:
        if filters.start_date:
            qs = qs.filter(sale_date__gte=filters.start_date)
        if filters.end_date:
            qs = qs.filter(sale_date__lte=filters.end_date)

    if filters.category:
        qs = qs.filter(product__category=filters.category)
    if filters.product_id is not None:
        qs = qs.filter(product_id=filters.product_id)

    return qs


def get_scoped_stores(user, store_ids: list[int] | None):
    qs = get_accessible_stores(user).filter(is_active=True).order_by("name")
    if store_ids is not None:
        qs = qs.filter(id__in=store_ids)
    return qs
