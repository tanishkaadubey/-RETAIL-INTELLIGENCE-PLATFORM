from pathlib import Path
from urllib.parse import quote_plus

from decouple import Config, RepositoryEnv, config
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

_ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"
_cfg = Config(RepositoryEnv(str(_ROOT_ENV))) if _ROOT_ENV.is_file() else config

DB_NAME = _cfg("DB_NAME", default="retail_dashboard")
DB_USER = _cfg("DB_USER", default="postgres")
DB_PASSWORD = _cfg("DB_PASSWORD", default="")
DB_HOST = _cfg("DB_HOST", default="localhost")
DB_PORT = _cfg("DB_PORT", default="5432")

DATABASE_URL = (
    f"postgresql+psycopg2://{quote_plus(DB_USER)}:{quote_plus(DB_PASSWORD)}"
    f"@{DB_HOST}:{DB_PORT}/{DB_NAME}"
)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_store(db, store_id: int):
    return db.execute(
        text("SELECT id, name FROM stores_store WHERE id = :store_id"),
        {"store_id": store_id},
    ).mappings().first()


def get_product(db, product_id: int):
    return db.execute(
        text("SELECT id, name, store_id FROM stores_product WHERE id = :product_id"),
        {"product_id": product_id},
    ).mappings().first()


def fetch_daily_revenue(db, store_id: int):
    rows = db.execute(
        text(
            """
            SELECT sale_date AS ds, SUM(amount)::float AS y
            FROM data_ingestion_sale
            WHERE store_id = :store_id
            GROUP BY sale_date
            ORDER BY sale_date
            """
        ),
        {"store_id": store_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def fetch_store_baskets(db, store_id: int):
    rows = db.execute(
        text(
            """
            SELECT s.transaction_id, p.id AS product_id, p.name AS product_name
            FROM data_ingestion_sale s
            JOIN stores_product p ON s.product_id = p.id
            WHERE s.store_id = :store_id
            ORDER BY s.transaction_id
            """
        ),
        {"store_id": store_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def fetch_stored_forecasts(db, store_id: int, days: int):
    rows = db.execute(
        text(
            """
            SELECT forecast_date AS date,
                   predicted_revenue::float AS predicted_revenue,
                   lower_bound::float AS lower_bound,
                   upper_bound::float AS upper_bound
            FROM forecasting_forecast
            WHERE store_id = :store_id
            ORDER BY forecast_date
            LIMIT :days
            """
        ),
        {"store_id": store_id, "days": days},
    ).mappings().all()
    return [dict(r) for r in rows]


def save_forecasts(db, store_id: int, records: list[dict]):
    db.execute(
        text("DELETE FROM forecasting_forecast WHERE store_id = :store_id"),
        {"store_id": store_id},
    )
    if records:
        db.execute(
            text(
                """
                INSERT INTO forecasting_forecast
                    (store_id, forecast_date, predicted_revenue, lower_bound, upper_bound, generated_at)
                VALUES
                    (:store_id, :date, :predicted_revenue, :lower_bound, :upper_bound, NOW())
                """
            ),
            [{**r, "store_id": store_id} for r in records],
        )
    db.commit()


def fetch_stored_recommendations(db, store_id: int):
    rows = db.execute(
        text(
            """
            SELECT r.antecedent_product_id AS antecedent_id,
                   pa.name AS antecedent,
                   r.consequent_product_id AS consequent_id,
                   pc.name AS consequent,
                   r.support::float AS support,
                   r.confidence::float AS confidence,
                   r.lift::float AS lift
            FROM recommendations_recommendation r
            JOIN stores_product pa ON r.antecedent_product_id = pa.id
            JOIN stores_product pc ON r.consequent_product_id = pc.id
            WHERE r.store_id = :store_id
            ORDER BY r.lift DESC, r.confidence DESC
            """
        ),
        {"store_id": store_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def fetch_product_recommendations(db, product_id: int):
    rows = db.execute(
        text(
            """
            SELECT r.consequent_product_id AS product_id,
                   pc.name AS name,
                   r.confidence::float AS confidence,
                   r.lift::float AS lift
            FROM recommendations_recommendation r
            JOIN stores_product pc ON r.consequent_product_id = pc.id
            WHERE r.antecedent_product_id = :product_id
            ORDER BY r.lift DESC, r.confidence DESC
            LIMIT 10
            """
        ),
        {"product_id": product_id},
    ).mappings().all()
    return [dict(r) for r in rows]


def save_recommendations(db, store_id: int, rules: list[dict]):
    db.execute(
        text("DELETE FROM recommendations_recommendation WHERE store_id = :store_id"),
        {"store_id": store_id},
    )
    if rules:
        db.execute(
            text(
                """
                INSERT INTO recommendations_recommendation
                    (store_id, antecedent_product_id, consequent_product_id, support, confidence, lift, generated_at)
                VALUES
                    (:store_id, :antecedent_id, :consequent_id, :support, :confidence, :lift, NOW())
                """
            ),
            [{**r, "store_id": store_id} for r in rules],
        )
    db.commit()
