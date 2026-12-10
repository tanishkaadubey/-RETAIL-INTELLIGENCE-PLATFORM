from datetime import timedelta
from decimal import Decimal
import math

from django.db import transaction
from django.db.models import Avg, Count, Q, Sum
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.alerts.models import Alert, AlertAuditLog
from apps.analytics.models import SalesAnomaly
from apps.analytics.services.common import (
    get_scoped_stores,
    parse_date_param,
    parse_store_ids_param,
    to_money,
)
from apps.authentication.permissions import is_admin_user, scope_queryset_by_store
from apps.data_ingestion.models import Sale
from apps.forecasting.models import Forecast

VALID_ALERT_TYPES = {c[0] for c in Alert.AlertType.choices}
VALID_SEVERITIES = {c[0] for c in Alert.Severity.choices}
VALID_STATUSES = {c[0] for c in Alert.Status.choices}


def _map_anomaly_severity(sev: str, dev_pct: float) -> str:
    if abs(dev_pct) >= 150.0:
        return Alert.Severity.CRITICAL
    if sev in {"high", "medium", "low"}:
        return sev
    return Alert.Severity.MEDIUM


def _upsert_alerts(candidates: list[dict]) -> tuple[int, int]:
    """Idempotently persist alerts by fingerprint, preserving read/status/notes."""
    if not candidates:
        return 0, 0

    fps = [c["fingerprint"] for c in candidates]
    existing_map = {a.fingerprint: a for a in Alert.objects.filter(fingerprint__in=fps)}

    to_create = []
    to_update = []
    for item in candidates:
        fp = item["fingerprint"]
        if fp in existing_map:
            obj = existing_map[fp]
            obj.title = item["title"]
            obj.description = item["description"]
            obj.message = item["message"]
            obj.severity = item["severity"]
            obj.actual_value = item["actual_value"]
            obj.expected_value = item["expected_value"]
            obj.deviation_pct = item["deviation_pct"]
            to_update.append(obj)
        else:
            to_create.append(Alert(**item))

    with transaction.atomic():
        if to_create:
            Alert.objects.bulk_create(to_create, ignore_conflicts=True)
        if to_update:
            Alert.objects.bulk_update(
                to_update,
                [
                    "title",
                    "description",
                    "message",
                    "severity",
                    "actual_value",
                    "expected_value",
                    "deviation_pct",
                ],
            )

    return len(to_create), len(to_update)


def generate_business_alerts(user, params) -> dict:
    """Generate real business alerts from anomalies, sales trends, low-performing products, and forecasts."""
    store_ids = parse_store_ids_param(params, user)
    stores = list(get_scoped_stores(user, store_ids))
    candidates: list[dict] = []

    for store in stores:
        # 1. Alerts from SalesAnomaly records
        anomalies = SalesAnomaly.objects.filter(store=store).select_related("product")[:100]
        for anom in anomalies:
            dev_val = float(anom.deviation_pct)
            if anom.anomaly_type == SalesAnomaly.AnomalyType.REVENUE_DROP:
                atype = Alert.AlertType.REVENUE_DROP
                title = f"Revenue drop detected at {store.name}"
            elif anom.anomaly_type == SalesAnomaly.AnomalyType.REVENUE_SPIKE:
                atype = Alert.AlertType.REVENUE_SPIKE
                title = f"Revenue spike detected at {store.name}"
            elif anom.anomaly_type == SalesAnomaly.AnomalyType.STORE_PATTERN and dev_val < 0:
                atype = Alert.AlertType.STORE_PERFORMANCE_DECLINE
                title = f"Store performance decline at {store.name}"
            else:
                atype = Alert.AlertType.UNUSUAL_SALES_PATTERN
                title = f"{anom.get_anomaly_type_display()} at {store.name}"

            candidates.append(
                {
                    "store": store,
                    "title": title,
                    "description": anom.explanation,
                    "message": anom.explanation,
                    "alert_type": atype,
                    "severity": _map_anomaly_severity(anom.severity, dev_val),
                    "detection_date": anom.detection_date,
                    "actual_value": anom.actual_value,
                    "expected_value": anom.expected_value,
                    "deviation_pct": anom.deviation_pct,
                    "related_type": "SalesAnomaly",
                    "related_id": anom.id,
                    "fingerprint": f"alert:anom:{anom.fingerprint}",
                }
            )

        # 2. Low-performing products (bottom products < 40% of store product average in recent 30d)
        store_sales = Sale.objects.filter(store=store)
        latest_sale = store_sales.order_by("-sale_date").values_list("sale_date", flat=True).first()
        if latest_sale:
            window_start = latest_sale - timedelta(days=29)
            prod_revs = list(
                store_sales.filter(sale_date__gte=window_start, sale_date__lte=latest_sale)
                .values("product_id", "product__name")
                .annotate(revenue=Sum("amount"), units=Sum("quantity"))
                .order_by("revenue")
            )
            if len(prod_revs) >= 4:
                avg_prod_rev = sum(float(p["revenue"] or 0) for p in prod_revs) / len(prod_revs)
                if avg_prod_rev > 0:
                    for p in prod_revs[:3]:
                        p_rev = float(p["revenue"] or 0)
                        dev = ((p_rev - avg_prod_rev) / avg_prod_rev) * 100.0
                        if dev <= -60.0:
                            desc = (
                                f"Product '{p['product__name']}' in {store.name} generated ₹{p_rev:,.2f} "
                                f"over the last 30 days, {abs(dev):.1f}% below the store product average of ₹{avg_prod_rev:,.2f}."
                            )
                            candidates.append(
                                {
                                    "store": store,
                                    "title": f"Low-performing product: {p['product__name']}",
                                    "description": desc,
                                    "message": desc,
                                    "alert_type": Alert.AlertType.LOW_PERFORMING_PRODUCT,
                                    "severity": Alert.Severity.MEDIUM if dev > -80 else Alert.Severity.HIGH,
                                    "detection_date": latest_sale,
                                    "actual_value": Decimal(str(round(p_rev, 2))),
                                    "expected_value": Decimal(str(round(avg_prod_rev, 2))),
                                    "deviation_pct": Decimal(str(round(dev, 2))),
                                    "related_type": "Product",
                                    "related_id": p["product_id"],
                                    "fingerprint": f"alert:low_prod:{store.id}:{p['product_id']}:{latest_sale.isoformat()}",
                                }
                            )

            # 3. Forecast demand change (compare latest forecast daily avg vs recent 30d daily avg)
            recent_daily_avg = (
                store_sales.filter(sale_date__gte=window_start, sale_date__lte=latest_sale)
                .values("sale_date")
                .annotate(day_rev=Sum("amount"))
                .aggregate(avg_rev=Avg("day_rev"))["avg_rev"]
            )
            forecasts = list(
                Forecast.objects.filter(store=store).order_by("-generated_at", "forecast_date")[:30]
            )
            if recent_daily_avg and float(recent_daily_avg) > 0 and forecasts:
                hist_avg = float(recent_daily_avg)
                fc_avg = sum(float(f.predicted_revenue) for f in forecasts) / len(forecasts)
                fc_dev = ((fc_avg - hist_avg) / hist_avg) * 100.0
                if abs(fc_dev) >= 20.0:
                    direction = "increase" if fc_dev > 0 else "decline"
                    f_date = forecasts[0].forecast_date
                    desc = (
                        f"Forecasted daily demand for {store.name} indicates a {abs(fc_dev):.1f}% {direction} "
                        f"(₹{fc_avg:,.2f}/day vs recent 30-day average of ₹{hist_avg:,.2f}/day)."
                    )
                    candidates.append(
                        {
                            "store": store,
                            "title": f"Forecast demand {direction} for {store.name}",
                            "description": desc,
                            "message": desc,
                            "alert_type": Alert.AlertType.FORECAST_DEMAND_CHANGE,
                            "severity": Alert.Severity.HIGH if abs(fc_dev) >= 35 else Alert.Severity.MEDIUM,
                            "detection_date": f_date,
                            "actual_value": Decimal(str(round(fc_avg, 2))),
                            "expected_value": Decimal(str(round(hist_avg, 2))),
                            "deviation_pct": Decimal(str(round(fc_dev, 2))),
                            "related_type": "Forecast",
                            "related_id": forecasts[0].id,
                            "fingerprint": f"alert:forecast:{store.id}:{f_date.isoformat()}",
                        }
                    )

    created, updated = _upsert_alerts(candidates)
    return {
        "stores_analyzed": len(stores),
        "alerts_evaluated": len(candidates),
        "created": created,
        "updated": updated,
    }


def _serialize_alert(alert: Alert) -> dict:
    return {
        "id": alert.id,
        "store_id": alert.store_id,
        "store_name": alert.store.name,
        "title": alert.title or alert.get_alert_type_display(),
        "description": alert.description or alert.message,
        "alert_type": alert.alert_type,
        "alert_type_label": alert.get_alert_type_display(),
        "severity": alert.severity,
        "status": alert.status,
        "is_read": alert.is_read,
        "detection_date": (alert.detection_date or alert.alert_date).isoformat(),
        "triggered_at": alert.triggered_at.isoformat(),
        "updated_at": alert.updated_at.isoformat(),
        "actual_value": to_money(alert.actual_value) if alert.actual_value is not None else None,
        "expected_value": to_money(alert.expected_value) if alert.expected_value is not None else None,
        "deviation_pct": float(alert.deviation_pct) if alert.deviation_pct is not None else None,
        "related_type": alert.related_type or None,
        "related_id": alert.related_id,
        "notes": alert.notes,
    }


def list_alerts(user, params) -> dict:
    qs = scope_queryset_by_store(Alert.objects.select_related("store"), user)

    store_ids = parse_store_ids_param(params, user)
    if store_ids is not None:
        qs = qs.filter(store_id__in=store_ids) if store_ids else qs.none()

    alert_type = str(params.get("alert_type") or "").strip()
    if alert_type:
        if alert_type not in VALID_ALERT_TYPES:
            raise ValidationError({"alert_type": "Invalid alert_type filter."})
        qs = qs.filter(alert_type=alert_type)

    severity = str(params.get("severity") or "").strip().lower()
    if severity:
        if severity not in VALID_SEVERITIES:
            raise ValidationError({"severity": "Invalid severity filter."})
        qs = qs.filter(severity=severity)

    status_filter = str(params.get("status") or "").strip().lower()
    if status_filter:
        if status_filter not in VALID_STATUSES:
            raise ValidationError({"status": "Invalid status filter."})
        qs = qs.filter(status=status_filter)

    is_read_param = str(params.get("is_read") or "").strip().lower()
    if is_read_param in {"true", "1"}:
        qs = qs.filter(is_read=True)
    elif is_read_param in {"false", "0"}:
        qs = qs.filter(is_read=False)

    search = str(params.get("search") or "").strip()
    if search:
        qs = qs.filter(
            Q(title__icontains=search)
            | Q(description__icontains=search)
            | Q(message__icontains=search)
            | Q(store__name__icontains=search)
        )

    start_date = parse_date_param(params.get("start_date"), "start_date")
    end_date = parse_date_param(params.get("end_date"), "end_date")
    if start_date and end_date and start_date > end_date:
        raise ValidationError({"start_date": "start_date cannot be after end_date."})
    if start_date:
        qs = qs.filter(Q(detection_date__gte=start_date) | Q(detection_date__isnull=True, alert_date__gte=start_date))
    if end_date:
        qs = qs.filter(Q(detection_date__lte=end_date) | Q(detection_date__isnull=True, alert_date__lte=end_date))

    total_count = qs.count()
    sev_counts = {r["severity"]: r["cnt"] for r in qs.values("severity").annotate(cnt=Count("id"))}
    status_counts = {r["status"]: r["cnt"] for r in qs.values("status").annotate(cnt=Count("id"))}
    unread_count = qs.filter(is_read=False).count()

    try:
        page = max(1, int(params.get("page") or 1))
        page_size = min(100, max(1, int(params.get("page_size") or 15)))
    except ValueError as exc:
        raise ValidationError({"page": "Invalid pagination parameters."}) from exc

    total_pages = max(1, math.ceil(total_count / page_size)) if total_count > 0 else 1
    page = min(page, total_pages)
    offset = (page - 1) * page_size
    page_items = list(qs[offset : offset + page_size])

    return {
        "kpis": {
            "total": total_count,
            "unread_count": unread_count,
            "critical": sev_counts.get("critical", 0),
            "high": sev_counts.get("high", 0),
            "medium": sev_counts.get("medium", 0),
            "low": sev_counts.get("low", 0),
            "open_count": status_counts.get("open", 0),
            "reviewed_count": status_counts.get("reviewed", 0),
            "resolved_count": status_counts.get("resolved", 0),
        },
        "results": [_serialize_alert(a) for a in page_items],
        "count": total_count,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def get_notifications_summary(user, limit: int = 8) -> dict:
    qs = scope_queryset_by_store(Alert.objects.select_related("store"), user)
    unread_count = qs.filter(is_read=False).count()
    recent = [_serialize_alert(a) for a in qs.order_by("is_read", "-triggered_at")[:limit]]
    return {
        "unread_count": unread_count,
        "recent": recent,
    }


def get_alert_detail(user, alert_id: int) -> dict:
    alert = (
        Alert.objects.select_related("store")
        .prefetch_related("audit_logs__changed_by")
        .filter(id=alert_id)
        .first()
    )
    if not alert:
        raise ValidationError({"detail": "Alert not found."})
    if not is_admin_user(user) and user.store_id != alert.store_id:
        raise PermissionDenied("You do not have permission to access this alert.")

    data = _serialize_alert(alert)
    data["audit_logs"] = [
        {
            "id": log.id,
            "previous_status": log.previous_status,
            "new_status": log.new_status,
            "previous_is_read": log.previous_is_read,
            "new_is_read": log.new_is_read,
            "notes": log.notes,
            "changed_by": log.changed_by.email if log.changed_by else "System",
            "changed_at": log.changed_at.isoformat(),
        }
        for log in alert.audit_logs.all()[:20]
    ]
    return data


def update_alert_status(user, alert_id: int, data: dict) -> dict:
    with transaction.atomic():
        alert = Alert.objects.select_for_update().filter(id=alert_id).first()
        if not alert:
            raise ValidationError({"detail": "Alert not found."})
        if not is_admin_user(user) and user.store_id != alert.store_id:
            raise PermissionDenied("You do not have permission to modify this alert.")

        prev_status = alert.status
        prev_is_read = alert.is_read

        new_status = str(data.get("status", prev_status)).strip().lower()
        if new_status not in VALID_STATUSES:
            raise ValidationError({"status": "Invalid status. Choose open, reviewed, or resolved."})

        if "is_read" in data:
            new_is_read = bool(data["is_read"])
        elif new_status in {"reviewed", "resolved"}:
            new_is_read = True
        else:
            new_is_read = prev_is_read

        new_notes = str(data.get("notes", alert.notes) or "").strip()

        alert.status = new_status
        alert.is_read = new_is_read
        alert.notes = new_notes
        alert.save(update_fields=["status", "is_read", "notes", "updated_at"])

        if prev_status != new_status or prev_is_read != new_is_read or "notes" in data:
            AlertAuditLog.objects.create(
                alert=alert,
                changed_by=user,
                previous_status=prev_status,
                new_status=new_status,
                previous_is_read=prev_is_read,
                new_is_read=new_is_read,
                notes=new_notes,
            )

    return get_alert_detail(user, alert_id)


def mark_all_alerts_read(user) -> dict:
    qs = scope_queryset_by_store(Alert.objects.filter(is_read=False), user)
    updated = qs.update(is_read=True)
    return {"marked_read": updated}
