# sample_data

Demo data for the Retail Dashboard. **The data is synthetic**, built on the real Kaggle dataset
"Transactional Retail Dataset of Electronics Store" (files in `raw/`).

| Part | Source |
|---|---|
| 3 stores, 10 product names, exact unit prices, store volume shares | Real (Kaggle `warehouses.csv`, `missing_data.csv`) |
| ~30 extra products, 24 months of orders, weekly/festival/trend patterns, bundles | Synthetic (`generate_sales.py`, fixed seed 42) |

Store names are mapped from the Kaggle warehouses (Thompson -> Indore, Nickolson -> Bhopal,
Bakers -> Jabalpur). Change `STORE_NAMES` in `generate_sales.py` and re-run to rename them.

## Files
- `sales.csv` - valid data (19.7k orders, 43.6k lines, Dec 2024 - Nov 2026). Columns: transaction_id, store, product, category, quantity, amount, sale_date.
- `sales_invalid.csv` + `sales_invalid_errors.txt` - broken rows for testing CSV validation.
- `bundles_ground_truth.txt` - bundle rules FP-Growth should rediscover.
- `generate_sales.py` - regenerates everything (`python generate_sales.py`).
- `check_data.py` - prints sanity checks (`python check_data.py`).
- `raw/` - original Kaggle files. `dirty_data.csv` is not used by the generator.

The app reads data from PostgreSQL; these CSVs are only used to load it.
