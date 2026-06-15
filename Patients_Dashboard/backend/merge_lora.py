"""
One-time LoRA merge script.
Loads Karnak-40B + LoRA adapter, merges them, saves merged model to the volume.
Run ONCE before deploying karnak_modal.py:

    modal run backend/merge_lora.py

Takes ~10-15 minutes. After it finishes, deploy karnak_modal.py normally.
"""

import modal
import os

app = modal.App("karnak-merge")
vol = modal.Volume.from_name("karnak-vol", create_if_missing=False)
VOL = "/vol"

MODEL_ID   = "Applied-Innovation-Center/Karnak-40B-v1.0"
LORA_DIR   = "/vol/model/karnak-medical-lora"
MERGED_DIR = "/vol/model/karnak-merged"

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
    ])
)

hf_secret = modal.Secret.from_name("huggingface-secret")


@app.function(
    image=image,
    gpu="A100-80GB",
    secrets=[hf_secret],
    volumes={VOL: vol},
    timeout=7200,
    memory=60000,
)
def merge_lora():
    from unsloth import FastLanguageModel
    from peft import PeftModel

    hf_token = os.environ.get("HF_TOKEN")
    vol.reload()

    print("▶  Loading base Karnak-40B in 4-bit…")
    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=MODEL_ID,
        max_seq_length=2048,
        dtype=None,
        load_in_4bit=True,
        token=hf_token,
        device_map={"": 0},
    )

    print(f"▶  Applying LoRA from {LORA_DIR}…")
    model = PeftModel.from_pretrained(model, LORA_DIR)

    print(f"▶  Merging and saving to {MERGED_DIR} (16-bit safetensors)…")
    model.save_pretrained_merged(MERGED_DIR, tokenizer, save_method="merged_16bit")

    vol.commit()
    print(f"✅  Merged model saved to {MERGED_DIR}")


@app.local_entrypoint()
def main():
    merge_lora.remote()
