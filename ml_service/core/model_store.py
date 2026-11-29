from pathlib import Path
import joblib

MODELS_DIR = Path(__file__).resolve().parent.parent / "trained_models"
MODELS_DIR.mkdir(exist_ok=True)


def save_model(model, filename: str) -> Path:
    path = MODELS_DIR / filename
    joblib.dump(model, path)
    return path


def load_model(filename: str):
    path = MODELS_DIR / filename
    if not path.is_file():
        return None
    return joblib.load(path)
