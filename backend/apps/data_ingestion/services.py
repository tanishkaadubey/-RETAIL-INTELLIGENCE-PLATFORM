import csv
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import TextIO

from django.db import transaction

from apps.stores.models import Product, Store
from .models import Sale

REQUIRED_COLUMNS = (
    "transaction_id",
    "store",
    "product",
    "category",
    "quantity",
    "amount",
    "sale_date",
)
OUTLIER_AMOUNT_THRESHOLD = Decimal("100000")


def _normalize_store_name(
    raw_store: str,
    existing_stores: dict[str, Store],
    seen_store_casings: dict[str, str],
) -> tuple[str, bool]:
    """Return canonical store name and whether casing was normalized."""
    key = raw_store.lower()
    if key in existing_stores:
        canonical = existing_stores[key].name
    elif key in seen_store_casings:
        canonical = seen_store_casings[key]
    else:
        canonical = raw_store.title()
        seen_store_casings[key] = canonical
    return canonical, raw_store != canonical


def _validate_row(
    row: dict[str, str | None],
    row_num: int,
    effective_today: date,
    existing_stores: dict[str, Store],
    seen_store_casings: dict[str, str],
    seen_pairs: set[tuple[str, str]],
) -> tuple[dict | None, list[dict], list[dict]]:
    """Validate and normalize one CSV row, returning (cleaned_row, errors, warnings)."""
    errors: list[dict] = []
    warnings: list[dict] = []

    transaction_id = (row.get("transaction_id") or "").strip()
    raw_store = (row.get("store") or "").strip()
    product_name = (row.get("product") or "").strip()
    category = (row.get("category") or "").strip()
    raw_quantity = (row.get("quantity") or "").strip()
    raw_amount = (row.get("amount") or "").strip()
    raw_date = (row.get("sale_date") or "").strip()

    if not transaction_id:
        errors.append({"row": row_num, "field": "transaction_id", "message": "Missing transaction_id."})
    if not raw_store:
        errors.append({"row": row_num, "field": "store", "message": "Missing store."})
    if not product_name:
        errors.append({"row": row_num, "field": "product", "message": "Missing product."})
    if not category:
        errors.append({"row": row_num, "field": "category", "message": "Missing category."})

    store_name = ""
    if raw_store:
        store_name, was_normalized = _normalize_store_name(
            raw_store, existing_stores, seen_store_casings
        )
        if was_normalized:
            warnings.append(
                {
                    "row": row_num,
                    "field": "store",
                    "message": f"Inconsistent store casing '{raw_store}', normalized to '{store_name}'.",
                }
            )

    quantity = None
    try:
        quantity = int(raw_quantity)
        if quantity <= 0:
            errors.append({"row": row_num, "field": "quantity", "message": "Quantity must be greater than 0."})
    except ValueError:
        errors.append({"row": row_num, "field": "quantity", "message": f"Invalid integer quantity '{raw_quantity}'."})

    amount = None
    try:
        amount = Decimal(raw_amount)
        if not amount.is_finite() or amount <= 0:
            errors.append({"row": row_num, "field": "amount", "message": "Amount must be greater than 0."})
        elif amount > OUTLIER_AMOUNT_THRESHOLD:
            warnings.append(
                {
                    "row": row_num,
                    "field": "amount",
                    "message": f"Extreme outlier amount '{amount}' exceeds {OUTLIER_AMOUNT_THRESHOLD}.",
                }
            )
    except InvalidOperation:
        errors.append({"row": row_num, "field": "amount", "message": f"Invalid decimal amount '{raw_amount}'."})

    sale_date = None
    try:
        sale_date = datetime.strptime(raw_date, "%Y-%m-%d").date()
        if sale_date > effective_today:
            errors.append({"row": row_num, "field": "sale_date", "message": "Sale date cannot be in the future."})
    except ValueError:
        errors.append(
            {
                "row": row_num,
                "field": "sale_date",
                "message": f"Invalid date '{raw_date}' (expected YYYY-MM-DD).",
            }
        )

    if transaction_id and product_name:
        pair = (transaction_id, product_name)
        if pair in seen_pairs:
            errors.append(
                {
                    "row": row_num,
                    "field": "transaction_id",
                    "message": f"Duplicate line for transaction '{transaction_id}' and product '{product_name}'.",
                }
            )
        else:
            seen_pairs.add(pair)

    if errors:
        return None, errors, warnings

    return (
        {
            "transaction_id": transaction_id,
            "store_name": store_name,
            "product_name": product_name,
            "category": category,
            "quantity": quantity,
            "amount": amount,
            "sale_date": sale_date,
        },
        errors,
        warnings,
    )


def import_sales(
    file_obj: TextIO,
    *,
    batch_size: int = 1000,
    today: date | None = None,
) -> dict:
    """Validate and atomically batch-import sales from a CSV text stream."""
    reader = csv.DictReader(file_obj)
    if not reader.fieldnames:
        return {
            "rows_read": 0,
            "inserted": 0,
            "skipped_duplicates": 0,
            "errors": [{"row": 1, "field": "header", "message": "CSV file is empty or missing header row."}],
            "warnings": [],
        }

    cleaned_fields = [col.strip().lstrip("\ufeff") if col else "" for col in reader.fieldnames]
    reader.fieldnames = cleaned_fields
    missing_cols = [col for col in REQUIRED_COLUMNS if col not in cleaned_fields]
    if missing_cols:
        return {
            "rows_read": 0,
            "inserted": 0,
            "skipped_duplicates": 0,
            "errors": [
                {
                    "row": 1,
                    "field": "header",
                    "message": f"Missing required columns: {', '.join(missing_cols)}",
                }
            ],
            "warnings": [],
        }

    effective_today = today or date.today()
    existing_stores = {s.name.lower(): s for s in Store.objects.all()}
    seen_store_casings: dict[str, str] = {}
    seen_pairs: set[tuple[str, str]] = set()

    rows_read = 0
    valid_rows: list[dict] = []
    errors: list[dict] = []
    warnings: list[dict] = []

    for row in reader:
        rows_read += 1
        cleaned, row_errors, row_warnings = _validate_row(
            row=row,
            row_num=reader.line_num,
            effective_today=effective_today,
            existing_stores=existing_stores,
            seen_store_casings=seen_store_casings,
            seen_pairs=seen_pairs,
        )
        errors.extend(row_errors)
        warnings.extend(row_warnings)
        if cleaned is not None:
            valid_rows.append(cleaned)

    if errors:
        return {
            "rows_read": rows_read,
            "inserted": 0,
            "skipped_duplicates": 0,
            "errors": errors,
            "warnings": warnings,
        }

    with transaction.atomic():
        count_before = Sale.objects.count()
        store_cache: dict[str, Store] = {s.name: s for s in Store.objects.all()}
        product_cache: dict[str, Product] = {p.name: p for p in Product.objects.all()}

        sales_to_create: list[Sale] = []
        for item in valid_rows:
            store_name = item["store_name"]
            if store_name not in store_cache:
                store_obj, _ = Store.objects.get_or_create(name=store_name)
                store_cache[store_name] = store_obj

            product_name = item["product_name"]
            if product_name not in product_cache:
                product_obj, _ = Product.objects.get_or_create(
                    name=product_name,
                    defaults={"category": item["category"]},
                )
                product_cache[product_name] = product_obj

            sales_to_create.append(
                Sale(
                    transaction_id=item["transaction_id"],
                    store=store_cache[store_name],
                    product=product_cache[product_name],
                    quantity=item["quantity"],
                    amount=item["amount"],
                    sale_date=item["sale_date"],
                )
            )

        for start in range(0, len(sales_to_create), batch_size):
            Sale.objects.bulk_create(
                sales_to_create[start : start + batch_size],
                batch_size=batch_size,
                ignore_conflicts=True,
            )

        count_after = Sale.objects.count()

    inserted = count_after - count_before
    skipped_duplicates = len(valid_rows) - inserted

    return {
        "rows_read": rows_read,
        "inserted": inserted,
        "skipped_duplicates": skipped_duplicates,
        "errors": [],
        "warnings": warnings,
    }
