from fastapi import FastAPI

from routers.forecast import router as forecast_router
from routers.recommendations import router as recommendations_router

app = FastAPI(title="Retail Intelligence ML Service")

app.include_router(forecast_router)
app.include_router(recommendations_router)


@app.get("/")
@app.get("/health")
@app.get("/health/", include_in_schema=False)
def health_check():
    return {"status": "ok"}
