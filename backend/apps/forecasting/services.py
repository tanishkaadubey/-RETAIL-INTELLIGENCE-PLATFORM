import httpx
from django.conf import settings


def _base_url() -> str:
    return settings.ML_SERVICE_URL.rstrip("/")


def fetch_forecast(store_id: int, days: int = 30) -> tuple[int, dict]:
    with httpx.Client(timeout=120.0) as client:
        resp = client.get(f"{_base_url()}/forecast/{store_id}/", params={"days": days})
    return resp.status_code, resp.json()


def generate_forecast(store_id: int, days: int = 30) -> tuple[int, dict]:
    with httpx.Client(timeout=180.0) as client:
        resp = client.post(f"{_base_url()}/forecast/{store_id}/generate/", params={"days": days})
    return resp.status_code, resp.json()
