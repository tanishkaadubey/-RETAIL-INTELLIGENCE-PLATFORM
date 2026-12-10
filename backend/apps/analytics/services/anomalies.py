from collections import defaultdict
from datetime import timedelta
from decimal import Decimal
import math
import statistics

from django.db import transaction
from django.db.models import Count, Sum
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.analytics.models import AnomalyAuditLog, SalesAnomaly
from apps.authentication.permissions import is_admin_user, scope_queryset_by_store
from apps.data_ingestion.models import Sale

from .common import get_scoped_stores, parse_date_param, parse_store_ids_param, to_money


def _severity_from_metrics(deviation_pct: float, z_score: float = 0.0) -> str:
    abs_dev = abs(deviation_pct)
    abs_z = abs(z_score)
    if abs_dev >= 100.0 or abs_z >= 3.5:
        return SalesAnomaly.Severity.HIGH
    if abs_dev >= 50.0 or abs_z >= 2.5:
        return SalesAnomaly.Severity.MEDIUM
    return SalesAnomaly.Severity.LOW


def _upsert_anomaly(candidates: list[dict]) -> tuple[int, int]:
    """Persist detected anomalies idempotently while preserving existing status/notes."""
    if not candidates:
        return 0, 0

    fingerprints = [c["fingerprint"] for c in candidates]
    existing_map = {
        a.fingerprint: a
        for a in SalesAnomaly.objects.filter(fingerprint__in=fingerprints)
    }

    created_count = 0
    updated_count = 0
    to_create = []
    to_update = []

    for item in candidates:
        fp = item["fingerprint"]
        if fp in existing_map:
            obj = existing_map[fp]
            obj.actual_value = item["actual_value"]
            obj.expected_value = item["expected_value"]
            obj.deviation_pct = item["deviation_pct"]
            obj.severity = item["severity"]
            obj.detection_method = item["detection_method"]
            obj.explanation = item["explanation"]
            obj.historical_context = item["historical_context"]
            to_update.append(obj)
            updated_count += 1
        else:
            to_create.append(SalesAnomaly(**item))
            created_count += 1

    with transaction.atomic():
        if to_create:
            SalesAnomaly.objects.bulk_create(to_create, ignore_conflicts=True)
        if to_update:
            SalesAnomaly.objects.bulk_update(
                to_update,
                [
                    "actual_value",
                    "expected_value",
                    "deviation_pct",
                    "severity",
                    "detection_method",
                    "explanation",
                    "historical_context",
                ],
            )

    return created_count, updated_count


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    k = (len(sorted_vals) - 1) * pct
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] * (c - k) + sorted_vals[c] * (k - f)


def run_anomaly_detection(user, params) -> dict:
    """Run statistical anomaly detection across accessible stores' real sales data."""
    store_ids = parse_store_ids_param(params, user)
    stores = list(get_scoped_stores(user, store_ids))
    candidates: list[dict] = []

    for store in stores:
        store_sales = Sale.objects.filter(store=store)

        # 1. Transaction-level anomalies (Z-Score + IQR, requires >= 10 distinct transactions)
        txn_rows = list(
            store_sales.values("transaction_id", "sale_date")
            .annotate(txn_amount=Sum("amount"), txn_qty=Sum("quantity"))
            .order_by("sale_date")
        )
        if len(txn_rows) >= 10:
            amounts = [float(r["txn_amount"] or 0) for r in txn_rows]
            mean_amt = statistics.mean(amounts)
            stdev_amt = statistics.stdev(amounts) if len(amounts) > 1 else 0.0
            sorted_amts = sorted(amounts)
            q1 = _percentile(sorted_amts, 0.25)
            q3 = _percentile(sorted_amts, 0.75)
            iqr = q3 - q1
            upper_iqr = q3 + 1.5 * iqr
            lower_iqr = max(0.0, q1 - 1.5 * iqr)

            for row in txn_rows:
                amt = float(row["txn_amount"] or 0)
                if mean_amt <= 0:
                    continue
                z = (amt - mean_amt) / stdev_amt if stdev_amt > 0 else 0.0
                dev_pct = ((amt - mean_amt) / mean_amt) * 100.0

                is_high = (stdev_amt > 0 and z >= 2.5) or (iqr > 0 and amt > upper_iqr and dev_pct >= 50)
                is_low = (stdev_amt > 0 and z <= -2.5) or (iqr > 0 and amt < lower_iqr and dev_pct <= -60)

                if is_high or is_low:
                    atype = (
                        SalesAnomaly.AnomalyType.HIGH_TRANSACTION
                        if is_high
                        else SalesAnomaly.AnomalyType.LOW_TRANSACTION
                    )
                    method = "Z-Score + IQR" if (iqr > 0 and stdev_amt > 0) else "Z-Score"
                    direction = "above" if is_high else "below"
                    candidates.append(
                        {
                            "store": store,
                            "product": None,
                            "transaction_id": row["transaction_id"],
                            "detection_date": row["sale_date"],
                            "anomaly_type": atype,
                            "actual_value": Decimal(str(round(amt, 2))),
                            "expected_value": Decimal(str(round(mean_amt, 2))),
                            "deviation_pct": Decimal(str(round(dev_pct, 2))),
                            "severity": _severity_from_metrics(dev_pct, z),
                            "detection_method": method,
                            "explanation": (
                                f"Transaction {row['transaction_id']} totaled ₹{amt:,.2f}, which is "
                                f"{abs(dev_pct):.1f}% {direction} {store.name}'s historical transaction "
                                f"average of ₹{mean_amt:,.2f} (Z-score: {z:.2f})."
                            ),
                            "historical_context": (
                                f"Evaluated against {len(txn_rows)} transactions in {store.name} "
                                f"(Q1: ₹{q1:,.2f}, Q3: ₹{q3:,.2f}, IQR: ₹{iqr:,.2f})."
                            ),
                            "fingerprint": f"{atype}:{store.id}:{row['sale_date'].isoformat()}:{row['transaction_id']}",
                        }
                    )

        # 2. Daily Store Revenue & Quantity Spikes/Drops (requires >= 7 active days)
        daily_rows = list(
            store_sales.values("sale_date")
            .annotate(
                daily_rev=Sum("amount"),
                daily_qty=Sum("quantity"),
                daily_orders=Count("transaction_id", distinct=True),
            )
            .order_by("sale_date")
        )
        if len(daily_rows) >= 7:
            revs = [float(r["daily_rev"] or 0) for r in daily_rows]
            qtys = [float(r["daily_qty"] or 0) for r in daily_rows]
            overall_rev_mean = statistics.mean(revs)
            overall_rev_std = statistics.stdev(revs) if len(revs) > 1 else 0.0
            overall_qty_mean = statistics.mean(qtys)
            overall_qty_std = statistics.stdev(qtys) if len(qtys) > 1 else 0.0

            # Group by weekday for seasonal baseline when >= 4 occurrences exist
            by_weekday: dict[int, list[float]] = defaultdict(list)
            for r in daily_rows:
                by_weekday[r["sale_date"].weekday()].append(float(r["daily_rev"] or 0))

            for idx, r in enumerate(daily_rows):
                d_date = r["sale_date"]
                d_rev = float(r["daily_rev"] or 0)
                d_qty = float(r["daily_qty"] or 0)

                # Prefer 7-day trailing rolling window when >= 7 prior days exist
                if idx >= 7:
                    window = revs[idx - 7 : idx]
                    baseline_rev = statistics.mean(window)
                    baseline_std = statistics.stdev(window) if len(window) > 1 else overall_rev_std
                    method_label = "Rolling Average (7d)"
                else:
                    baseline_rev = overall_rev_mean
                    baseline_std = overall_rev_std
                    method_label = "Z-Score"

                # Adjust with weekday baseline if sufficient seasonal samples exist
                wd_samples = by_weekday.get(d_date.weekday(), [])
                if len(wd_samples) >= 4:
                    wd_mean = statistics.mean(wd_samples)
                    baseline_rev = (baseline_rev + wd_mean) / 2.0
                    method_label = f"{method_label} + Weekday Baseline"

                if baseline_rev > 0 and baseline_std > 0:
                    z_rev = (d_rev - baseline_rev) / baseline_std
                    dev_rev_pct = ((d_rev - baseline_rev) / baseline_rev) * 100.0
                    if abs(z_rev) >= 2.0 and abs(dev_rev_pct) >= 35.0:
                        is_spike = z_rev > 0
                        atype = (
                            SalesAnomaly.AnomalyType.REVENUE_SPIKE
                            if is_spike
                            else SalesAnomaly.AnomalyType.REVENUE_DROP
                        )
                        word = "surge" if is_spike else "drop"
                        candidates.append(
                            {
                                "store": store,
                                "product": None,
                                "transaction_id": "",
                                "detection_date": d_date,
                                "anomaly_type": atype,
                                "actual_value": Decimal(str(round(d_rev, 2))),
                                "expected_value": Decimal(str(round(baseline_rev, 2))),
                                "deviation_pct": Decimal(str(round(dev_rev_pct, 2))),
                                "severity": _severity_from_metrics(dev_rev_pct, z_rev),
                                "detection_method": method_label,
                                "explanation": (
                                    f"Daily revenue in {store.name} on {d_date.isoformat()} showed an unusual {word} "
                                    f"to ₹{d_rev:,.2f} versus an expected baseline of ₹{baseline_rev:,.2f} "
                                    f"({dev_rev_pct:+.1f}%, Z-score: {z_rev:.2f})."
                                ),
                                "historical_context": (
                                    f"Compared across {len(daily_rows)} active days in {store.name} "
                                    f"(overall daily mean: ₹{overall_rev_mean:,.2f})."
                                ),
                                "fingerprint": f"{atype}:{store.id}:{d_date.isoformat()}",
                            }
                        )

                # Quantity surge check
                if overall_qty_mean > 0 and overall_qty_std > 0:
                    z_qty = (d_qty - overall_qty_mean) / overall_qty_std
                    dev_qty_pct = ((d_qty - overall_qty_mean) / overall_qty_mean) * 100.0
                    if abs(z_qty) >= 2.3 and abs(dev_qty_pct) >= 50.0:
                        candidates.append(
                            {
                                "store": store,
                                "product": None,
                                "transaction_id": "",
                                "detection_date": d_date,
                                "anomaly_type": SalesAnomaly.AnomalyType.QUANTITY_SURGE,
                                "actual_value": Decimal(str(round(d_qty, 2))),
                                "expected_value": Decimal(str(round(overall_qty_mean, 2))),
                                "deviation_pct": Decimal(str(round(dev_qty_pct, 2))),
                                "severity": _severity_from_metrics(dev_qty_pct, z_qty),
                                "detection_method": "Z-Score",
                                "explanation": (
                                    f"Units sold in {store.name} on {d_date.isoformat()} reached {int(d_qty)} units "
                                    f"versus a historical daily average of {overall_qty_mean:.1f} units "
                                    f"({dev_qty_pct:+.1f}%, Z-score: {z_qty:.2f})."
                                ),
                                "historical_context": (
                                    f"Based on {len(daily_rows)} active days in {store.name} "
                                    f"(std dev: {overall_qty_std:.1f} units)."
                                ),
                                "fingerprint": f"{SalesAnomaly.AnomalyType.QUANTITY_SURGE}:{store.id}:{d_date.isoformat()}",
                            }
                        )

        # 3. Product-level daily performance anomalies (requires >= 5 active days per product)
        prod_daily = list(
            store_sales.values("product_id", "product__name", "sale_date")
            .annotate(prod_rev=Sum("amount"))
            .order_by("product_id", "sale_date")
        )
        by_product: dict[int, list[dict]] = defaultdict(list)
        for row in prod_daily:
            by_product[row["product_id"]].append(row)

        for prod_id, rows in by_product.items():
            if len(rows) < 5:
                continue
            p_revs = [float(r["prod_rev"] or 0) for r in rows]
            p_mean = statistics.mean(p_revs)
            p_std = statistics.stdev(p_revs) if len(p_revs) > 1 else 0.0
            if p_mean <= 0 or p_std <= 0:
                continue

            for r in rows:
                val = float(r["prod_rev"] or 0)
                z_p = (val - p_mean) / p_std
                dev_p = ((val - p_mean) / p_mean) * 100.0
                if abs(z_p) >= 2.5 and abs(dev_p) >= 50.0:
                    d_date = r["sale_date"]
                    p_name = r["product__name"]
                    candidates.append(
                        {
                            "store": store,
                            "product_id": prod_id,
                            "transaction_id": "",
                            "detection_date": d_date,
                            "anomaly_type": SalesAnomaly.AnomalyType.PRODUCT_ANOMALY,
                            "actual_value": Decimal(str(round(val, 2))),
                            "expected_value": Decimal(str(round(p_mean, 2))),
                            "deviation_pct": Decimal(str(round(dev_p, 2))),
                            "severity": _severity_from_metrics(dev_p, z_p),
                            "detection_method": "Z-Score",
                            "explanation": (
                                f"Product '{p_name}' in {store.name} generated ₹{val:,.2f} on {d_date.isoformat()} "
                                f"compared to its historical daily average of ₹{p_mean:,.2f} ({dev_p:+.1f}%)."
                            ),
                            "historical_context": (
                                f"Evaluated across {len(rows)} active selling days for '{p_name}' in {store.name}."
                            ),
                            "fingerprint": f"{SalesAnomaly.AnomalyType.PRODUCT_ANOMALY}:{store.id}:{d_date.isoformat()}:{prod_id}",
                        }
                    )

        # 4. Store-level shift pattern (recent 7 days vs prior 30-day baseline, requires >= 14 prior days)
        if len(daily_rows) >= 21:
            latest_date = daily_rows[-1]["sale_date"]
            recent_start = latest_date - timedelta(days=6)
            prior_start = latest_date - timedelta(days=36)
            recent_vals = [
                float(r["daily_rev"] or 0)
                for r in daily_rows
                if r["sale_date"] >= recent_start
            ]
            prior_vals = [
                float(r["daily_rev"] or 0)
                for r in daily_rows
                if prior_start <= r["sale_date"] < recent_start
            ]
            if len(recent_vals) >= 3 and len(prior_vals) >= 10:
                recent_avg = statistics.mean(recent_vals)
                prior_avg = statistics.mean(prior_vals)
                if prior_avg > 0:
                    shift_pct = ((recent_avg - prior_avg) / prior_avg) * 100.0
                    if abs(shift_pct) >= 40.0:
                        candidates.append(
                            {
                                "store": store,
                                "product": None,
                                "transaction_id": "",
                                "detection_date": latest_date,
                                "anomaly_type": SalesAnomaly.AnomalyType.STORE_PATTERN,
                                "actual_value": Decimal(str(round(recent_avg, 2))),
                                "expected_value": Decimal(str(round(prior_avg, 2))),
                                "deviation_pct": Decimal(str(round(shift_pct, 2))),
                                "severity": _severity_from_metrics(shift_pct, 2.5),
                                "detection_method": "Rolling Average (7d vs 30d)",
                                "explanation": (
                                    f"{store.name}'s recent 7-day average daily revenue (₹{recent_avg:,.2f}) shifted "
                                    f"{shift_pct:+.1f}% compared to its prior 30-day baseline (₹{prior_avg:,.2f})."
                                ),
                                "historical_context": (
                                    f"Compared {len(recent_vals)} recent active days against {len(prior_vals)} prior active days."
                                ),
                                "fingerprint": f"{SalesAnomaly.AnomalyType.STORE_PATTERN}:{store.id}:{latest_date.isoformat()}",
                            }
                        )

    created, updated = _upsert_anomaly(candidates)
    return {
        "stores_analyzed": len(stores),
        "anomalies_detected": len(candidates),
        "created": created,
        "updated": updated,
    }


def list_anomalies(user, params) -> dict:
    """Return KPIs, distribution charts, and paginated anomaly records scoped by role."""
    qs = scope_queryset_by_store(
        SalesAnomaly.objects.select_related("store", "product"),
        user,
    )

    store_ids = parse_store_ids_param(params, user)
    if store_ids is not None:
        qs = qs.filter(store_id__in=store_ids) if store_ids else qs.none()

    severity = str(params.get("severity") or "").strip().lower()
    if severity:
        if severity not in {"high", "medium", "low"}:
            raise ValidationError({"severity": "Invalid severity filter."})
        qs = qs.filter(severity=severity)

    anomaly_type = str(params.get("anomaly_type") or "").strip()
    if anomaly_type:
        qs = qs.filter(anomaly_type=anomaly_type)

    status_filter = str(params.get("status") or "").strip().lower()
    if status_filter:
        if status_filter not in {"open", "reviewed", "investigating", "resolved"}:
            raise ValidationError({"status": "Invalid status filter."})
        qs = qs.filter(status=status_filter)

    start_date = parse_date_param(params.get("start_date"), "start_date")
    end_date = parse_date_param(params.get("end_date"), "end_date")
    if start_date and end_date and start_date > end_date:
        raise ValidationError({"start_date": "start_date cannot be after end_date."})
    if start_date:
        qs = qs.filter(detection_date__gte=start_date)
    if end_date:
        qs = qs.filter(detection_date__lte=end_date)

    # KPIs & Distributions on filtered queryset
    total_count = qs.count()
    sev_counts = {
        r["severity"]: r["cnt"]
        for r in qs.values("severity").annotate(cnt=Count("id"))
    }
    status_counts = {
        r["status"]: r["cnt"]
        for r in qs.values("status").annotate(cnt=Count("id"))
    }
    stores_affected = qs.values("store_id").distinct().count()

    trend = [
        {"date": r["detection_date"].isoformat(), "count": r["cnt"]}
        for r in qs.values("detection_date")
        .annotate(cnt=Count("id"))
        .order_by("detection_date")
    ]

    by_store = [
        {"store_id": r["store_id"], "store_name": r["store__name"], "count": r["cnt"]}
        for r in qs.values("store_id", "store__name")
        .annotate(cnt=Count("id"))
        .order_by("-cnt", "store__name")
    ]

    type_labels = dict(SalesAnomaly.AnomalyType.choices)
    by_type = [
        {
            "anomaly_type": r["anomaly_type"],
            "label": type_labels.get(r["anomaly_type"], r["anomaly_type"]),
            "count": r["cnt"],
        }
        for r in qs.values("anomaly_type")
        .annotate(cnt=Count("id"))
        .order_by("-cnt")
    ]

    # Pagination
    try:
        page = max(1, int(params.get("page") or 1))
        page_size = min(100, max(1, int(params.get("page_size") or 15)))
    except ValueError as exc:
        raise ValidationError({"page": "Invalid pagination parameters."}) from exc

    total_pages = max(1, math.ceil(total_count / page_size)) if total_count > 0 else 1
    page = min(page, total_pages)
    offset = (page - 1) * page_size
    page_items = list(qs[offset : offset + page_size])

    results = [
        {
            "id": item.id,
            "detection_date": item.detection_date.isoformat(),
            "store_id": item.store_id,
            "store_name": item.store.name,
            "product_id": item.product_id,
            "product_name": item.product.name if item.product else None,
            "transaction_id": item.transaction_id or None,
            "anomaly_type": item.anomaly_type,
            "anomaly_type_label": item.get_anomaly_type_display(),
            "actual_value": to_money(item.actual_value),
            "expected_value": to_money(item.expected_value),
            "deviation_pct": float(item.deviation_pct),
            "severity": item.severity,
            "detection_method": item.detection_method,
            "explanation": item.explanation,
            "historical_context": item.historical_context,
            "status": item.status,
            "notes": item.notes,
            "updated_at": item.updated_at.isoformat(),
        }
        for item in page_items
    ]

    return {
        "kpis": {
            "total": total_count,
            "high": sev_counts.get("high", 0),
            "medium": sev_counts.get("medium", 0),
            "low": sev_counts.get("low", 0),
            "stores_affected": stores_affected,
            "open_count": status_counts.get("open", 0),
            "resolved_count": status_counts.get("resolved", 0),
        },
        "trend": trend,
        "by_severity": [
            {"severity": s, "label": s.title(), "count": sev_counts.get(s, 0)}
            for s in ["high", "medium", "low"]
        ],
        "by_store": by_store,
        "by_type": by_type,
        "results": results,
        "count": total_count,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def get_anomaly_detail(user, anomaly_id: int) -> dict:
    anomaly = (
        SalesAnomaly.objects.select_related("store", "product")
        .prefetch_related("audit_logs__changed_by")
        .filter(id=anomaly_id)
        .first()
    )
    if not anomaly:
        raise ValidationError({"detail": "Anomaly not found."})
    if not is_admin_user(user) and user.store_id != anomaly.store_id:
        raise PermissionDenied("You do not have permission to access this anomaly.")

    return {
        "id": anomaly.id,
        "detection_date": anomaly.detection_date.isoformat(),
        "store_id": anomaly.store_id,
        "store_name": anomaly.store.name,
        "product_id": anomaly.product_id,
        "product_name": anomaly.product.name if anomaly.product else None,
        "transaction_id": anomaly.transaction_id or None,
        "anomaly_type": anomaly.anomaly_type,
        "anomaly_type_label": anomaly.get_anomaly_type_display(),
        "actual_value": to_money(anomaly.actual_value),
        "expected_value": to_money(anomaly.expected_value),
        "deviation_pct": float(anomaly.deviation_pct),
        "severity": anomaly.severity,
        "detection_method": anomaly.detection_method,
        "explanation": anomaly.explanation,
        "historical_context": anomaly.historical_context,
        "status": anomaly.status,
        "notes": anomaly.notes,
        "audit_logs": [
            {
                "id": log.id,
                "previous_status": log.previous_status,
                "new_status": log.new_status,
                "notes": log.notes,
                "changed_by": log.changed_by.email if log.changed_by else "System",
                "changed_at": log.changed_at.isoformat(),
            }
            for log in anomaly.audit_logs.all()[:20]
        ],
    }


def update_anomaly_workflow(user, anomaly_id: int, data: dict) -> dict:
    """Update anomaly status and investigation notes (Admin only) with audit logging."""
    if not is_admin_user(user):
        raise PermissionDenied("Only Admin users can update anomaly investigation status.")

    with transaction.atomic():
        anomaly = SalesAnomaly.objects.select_for_update().filter(id=anomaly_id).first()
        if not anomaly:
            raise ValidationError({"detail": "Anomaly not found."})

        prev_status = anomaly.status
        new_status = str(data.get("status", prev_status)).strip().lower()
        if new_status not in {"open", "reviewed", "investigating", "resolved"}:
            raise ValidationError({"status": "Invalid status. Choose open, reviewed, investigating, or resolved."})

        new_notes = data.get("notes", anomaly.notes)
        if new_notes is None:
            new_notes = ""
        new_notes = str(new_notes).strip()

        anomaly.status = new_status
        anomaly.notes = new_notes
        anomaly.save(update_fields=["status", "notes", "updated_at"])

        AnomalyAuditLog.objects.create(
            anomaly=anomaly,
            changed_by=user,
            previous_status=prev_status,
            new_status=new_status,
            notes=new_notes,
        )

    return get_anomaly_detail(user, anomaly_id)
