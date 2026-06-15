"""
Karnak-40B GGUF — Modal + llama-cpp-python Deployment
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Serves mradermacher/Karnak-GGUF (Q8_0, 43.4 GB) via llama-cpp-python.
Karnak is a Qwen3-MoE model — vLLM's GGUF loader does not support MoE
expert weight mapping, so llama-cpp-python is the correct backend here.

GPU : A100-80GB (80 GB VRAM) — Q8_0 (43.4 GB) + KV cache fits comfortably.

Deploy:
    modal deploy backend/chatbot_gguf.py

Then update backend/.env:
    KARNAK_MODAL_URL=https://<username>--karnak-gguf-karnak-web.modal.run
"""

import os
import modal

MODEL_REPO  = "mradermacher/Karnak-GGUF"
MODEL_FILE  = "Karnak.Q8_0.gguf"    # 43.4 GB — best quality 8-bit
N_CTX       = 4096
MAX_TOKENS  = 350
TEMPERATURE = 0.45   # lower = less hallucination, more focused answers
TOP_P       = 0.85

app = modal.App("karnak-gguf")
vol = modal.Volume.from_name("karnak-gguf-vol", create_if_missing=True)

image = (
    # Runtime image (not devel) — much smaller, no compilation needed
    modal.Image.from_registry(
        "nvidia/cuda:12.2.0-runtime-ubuntu22.04",
        add_python="3.11",
    )
    .apt_install(["libgomp1"])   # OpenMP required by llama-cpp-python
    .run_commands(
        "pip install --upgrade pip",
        # Pre-built CUDA wheel — avoids 20-min compilation, same performance
        "pip install llama-cpp-python --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cu122 --no-cache-dir",
        "pip install 'huggingface_hub>=0.24.0' fastapi uvicorn python-multipart",
    )
)

hf_secret = modal.Secret.from_name("huggingface-secret")


@app.cls(
    image=image,
    gpu="A100-80GB",             # 80 GB — Q8_0 (43.4 GB) + KV cache
    secrets=[hf_secret],
    volumes={"/vol": vol},
    timeout=3600,
    scaledown_window=600,
    min_containers=1,            # always warm — no cold start
)
class KarnakGGUF:

    @modal.enter()
    def load_model(self):
        from huggingface_hub import hf_hub_download
        from llama_cpp import Llama

        hf_token  = os.environ.get("HF_TOKEN")
        model_path = f"/vol/{MODEL_FILE}"

        if not os.path.exists(model_path):
            print(f"⬇  Downloading {MODEL_FILE} (43.4 GB) — first run only…")
            hf_hub_download(
                repo_id=MODEL_REPO,
                filename=MODEL_FILE,
                local_dir="/vol",
                token=hf_token,
            )
            vol.commit()
            print("✅ Download complete")

        print("🔧 Loading model into GPU…")
        self.llm = Llama(
            model_path=model_path,
            n_gpu_layers=-1,     # all layers on GPU
            n_ctx=N_CTX,
            verbose=False,
        )
        print("✅ Karnak-40B Q8_0 ready!")

    @modal.asgi_app(label="karnak-web")
    def web(self):
        import re
        from fastapi import FastAPI, Request
        from fastapi.responses import JSONResponse, HTMLResponse
        from fastapi.middleware.cors import CORSMiddleware

        web_app = FastAPI(title="Karnak GGUF")
        web_app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
        )

        @web_app.get("/", response_class=HTMLResponse)
        async def root():
            return HTMLResponse("<h2>Karnak-40B Q8_0 is running ✅</h2>")

        @web_app.post("/chat")
        async def chat(request: Request):
            item     = await request.json()
            messages = item.get("messages", [])

            if not messages:
                return JSONResponse({"error": "'messages' list is required"}, status_code=400)

            result = self.llm.create_chat_completion(
                messages=messages,
                max_tokens=MAX_TOKENS,
                temperature=TEMPERATURE,
                top_p=TOP_P,
                repeat_penalty=1.1,
            )

            response = result["choices"][0]["message"]["content"].strip()

            # Check done BEFORE stripping so the signal is not lost
            done = "[انتهى]" in response

            # Strip all internal tokens / artifacts
            response = re.sub(r"<think>.*?</think>", "", response, flags=re.DOTALL).strip()
            response = response.replace("[انتهى]", "").strip()   # remove marker from displayed text
            response = re.sub(r"\[[^\]]{0,200}\]", "", response).strip()
            response = re.sub(r"\([^)]{20,}\)", "", response).strip()
            response = response.replace("*", "").strip()

            return JSONResponse({
                "response": response,
                "done": done,
            })

        return web_app
