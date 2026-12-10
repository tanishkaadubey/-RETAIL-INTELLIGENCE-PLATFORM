# ML Service

FastAPI microservice (port 8001) + standalone ML experiment scripts.

## How to run

```bash
cd ml_service
python -m venv venv
venv\Scripts\pip install -r requirements.txt   # Windows
# source venv/bin/activate && pip install -r requirements.txt  # Mac/Linux

# Run ML experiments (CSV only, no database needed)
python data_prep.py              # data summary
python forecast_experiment.py    # Prophet backtest + 30-day forecast → outputs/
python recommend_experiment.py   # FP-Growth rules + bundle check → outputs/

# Start the FastAPI server
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

Outputs are saved to `ml_service/outputs/` (gitignored).
Festival dates in `forecast_experiment.py` are approximate — verify before production use.
Data is synthetic; results do not reflect real store performance.
