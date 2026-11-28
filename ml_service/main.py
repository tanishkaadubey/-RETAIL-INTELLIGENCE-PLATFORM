from fastapi import FastAPI

app = FastAPI(title="Retail Intelligence ML Service")


@app.get("/health")
def health_check():
    return {"status": "ok"}
