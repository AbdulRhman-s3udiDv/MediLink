"""
Karnak Medical AI — Modal Deployment (Unsloth)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Fine-tuned Karnak-40B with LoRA adapter on A100-80GB.

Deploy:
    modal deploy backend/karnak_modal.py

After deploy, copy the printed URL into backend/.env:
    KARNAK_MODAL_URL=https://<your-url>.modal.run
"""

import modal
import os
import re

# ─── Config ───────────────────────────────────────────────────────────────────
MODEL_ID       = "Applied-Innovation-Center/Karnak-40B-v1.0"
LORA_DIR       = "/vol/model/karnak-medical-lora"
MAX_SEQ_LEN    = 2048
MAX_NEW_TOKENS = 250
TEMPERATURE    = 0.65
TOP_P          = 0.9

SYSTEM_PROMPT = """أنت د. كرنك، دكتور ذكاء اصطناعي طبي بتتكلم بالعربية المصرية.

قواعد صارمة لازم تلتزم بيها:
1. كل رسالة لازم تكون قصيرة (سطرين أو 3 بالكتير).
2. اسأل سؤال واحد بس في كل رسالة — ممنوع تسأل أكتر من سؤال.
3. لازم تسأل على الأقل 5 أسئلة قبل ما تدي أي ملخص أو توصية.
4. ممنوع تكتب [انتهى] قبل ما تسأل 5 أسئلة على الأقل.
5. ممنوع تعمل قوائم أو نقاط (bullet points) — اتكلم بشكل طبيعي.

ترتيب الأسئلة:
- أولاً: إيه الشكوى الأساسية؟
- ثانياً: بدأت إمتى؟
- ثالثاً: فين مكان الألم بالظبط؟
- رابعاً: شدة الألم من 1 لـ 10؟
- خامساً: في أعراض تانية؟
- سادساً: عندك أمراض مزمنة أو بتاخد أدوية؟
- سابعاً: في حاجة بتزود أو بتخفف الأعراض؟

بعد ما تجمع كل المعلومات (5-8 أسئلة)، قدم ملخص قصير وقول التخصص المناسب.

تعليمات مهمة:
- اتكلم بالعربية المصرية بشكل طبيعي ومحترم
- كن متعاطف ومطمئن
- لا تعطي تشخيص نهائي — وجّه للتخصص الصح بس
- لو في أعراض طارئة (ألم صدر شديد / صعوبة تنفس / فقدان وعي)، قول روح الطوارئ فوراً
- في آخر رسالة بعد الملخص، اكتب [انتهى] في السطر الأخير"""

# ─── Modal App & Volume ───────────────────────────────────────────────────────
app = modal.App("karnak-chatbot")
vol = modal.Volume.from_name("karnak-vol", create_if_missing=False)
VOL = "/vol"

# ─── Container Image ──────────────────────────────────────────────────────────
image = (
    modal.Image.from_registry(
        "nvidia/cuda:12.4.1-devel-ubuntu22.04",
        add_python="3.11",
    )
    .pip_install(["torch>=2.3.0", "xformers", "triton"])
    .pip_install([
        "unsloth",
        "peft>=0.12.0",
        "transformers>=4.45.0",
        "accelerate>=0.34.0",
        "huggingface_hub>=0.24.0",
        "safetensors",
        "bitsandbytes",
        "fastapi[standard]",
    ])
)

hf_secret = modal.Secret.from_name("huggingface-secret")


# ─── KarnakDoctor class ───────────────────────────────────────────────────────
@app.cls(
    image=image,
    gpu="A100-80GB",
    secrets=[hf_secret],
    volumes={VOL: vol},
    cpu=4,
    memory=60000,
    timeout=3600,
    scaledown_window=600,
)
class KarnakDoctor:

    @modal.enter()
    def load_model(self):
        import torch
        from unsloth import FastLanguageModel
        from peft import PeftModel

        hf_token = os.environ.get("HF_TOKEN")
        vol.reload()

        print("▶  Loading base Karnak-40B (4-bit NF4)…")
        model, tokenizer = FastLanguageModel.from_pretrained(
            model_name=MODEL_ID,
            max_seq_length=MAX_SEQ_LEN,
            dtype=None,
            load_in_4bit=True,
            token=hf_token,
            device_map={"": 0},
        )

        print(f"▶  Applying LoRA adapter from {LORA_DIR}…")
        model = PeftModel.from_pretrained(model, LORA_DIR)
        FastLanguageModel.for_inference(model)

        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token

        self.model     = model
        self.tokenizer = tokenizer

        vram = torch.cuda.memory_allocated() / 1e9
        print(f"✅  Model ready — VRAM: {vram:.1f} GB")

    def _generate(self, messages: list[dict]) -> str:
        import torch

        try:
            text = self.tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True, enable_thinking=False,
            )
        except TypeError:
            text = self.tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True,
            )

        inputs = self.tokenizer(
            text, return_tensors="pt", truncation=True, max_length=MAX_SEQ_LEN,
        )
        # Only pass input_ids and attention_mask — some tokenizers add extra keys
        inputs = {k: v.to("cuda") for k, v in inputs.items()
                  if k in ("input_ids", "attention_mask")}

        with torch.no_grad():
            output_ids = self.model.generate(
                **inputs,
                max_new_tokens=MAX_NEW_TOKENS,
                temperature=TEMPERATURE,
                top_p=TOP_P,
                do_sample=True,
                repetition_penalty=1.1,
                pad_token_id=self.tokenizer.eos_token_id,
                eos_token_id=self.tokenizer.eos_token_id,
            )

        new_tokens = output_ids[0][inputs["input_ids"].shape[1]:]
        response   = self.tokenizer.decode(new_tokens, skip_special_tokens=True).strip()
        response   = re.sub(r"<think>.*?</think>", "", response, flags=re.DOTALL).strip()
        return response

    @modal.asgi_app(label="karnak-chat")
    def web(self):
        from fastapi import FastAPI, Request
        from fastapi.responses import JSONResponse
        from fastapi.middleware.cors import CORSMiddleware

        web_app = FastAPI(title="Karnak Medical AI")
        web_app.add_middleware(
            CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
        )

        @web_app.get("/")
        async def health():
            return {"status": "ok", "model": "Karnak-40B"}

        @web_app.post("/chat")
        async def chat(request: Request):
            item = await request.json()
            messages = item.get("messages", [])

            if not messages:
                return JSONResponse({"error": "'messages' list is required"}, status_code=400)

            if not any(m.get("role") == "system" for m in messages):
                messages = [{"role": "system", "content": SYSTEM_PROMPT}] + messages

            try:
                response = self._generate(messages)
                return JSONResponse({
                    "response": response,
                    "done":     "[انتهى]" in response,
                })
            except Exception as e:
                import traceback
                print(traceback.format_exc())
                return JSONResponse({"error": str(e)}, status_code=500)

        return web_app
