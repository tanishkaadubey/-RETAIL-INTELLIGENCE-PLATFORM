import gradio as gr
import uvicorn
from main import app

with gr.Blocks(title="Retail Intelligence ML Service") as demo:
    gr.Markdown(
        "# Retail Intelligence ML Service\n"
        "FastAPI endpoints are live at `/health`, `/forecast/{store_id}/`, and `/recommend/{store_id}/`."
    )

try:
    app = gr.mount_gradio_app(app, demo, path="/", ssr_mode=False)
except TypeError:
    app = gr.mount_gradio_app(app, demo, path="/")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=7860)
