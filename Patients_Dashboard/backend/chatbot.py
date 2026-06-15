"""
Karnak Chatbot Bridge — runs on port 8005

Features:
- Server-side conversation memory (full history kept per session)
- Startup warmup ping so Modal container is ready before first message
- SSE streaming to match the React frontend protocol

Run:
    uvicorn chatbot:app --port 8005 --reload
"""

import os
import re
import json
import asyncio
import httpx


def _clean(text: str) -> str:
    """Strip thinking tokens and training artifacts before sending to frontend/TTS."""
    # Remove <think>...</think> and <thinking>...</thinking> blocks (reasoning models)
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r'<thinking>.*?</thinking>', '', text, flags=re.DOTALL | re.IGNORECASE)
    # Remove content in brackets except [انتهى]
    text = re.sub(r'\[(?!انتهى)([^\]]{0,400})\]', '', text)
    # Remove long parenthetical meta-comments
    text = re.sub(r'\([^)]{30,}\)', '', text)
    # Remove * used as paragraph markers
    text = text.replace('*', '')
    # Remove markdown bold/italic
    text = re.sub(r'\*{1,3}([^*]+)\*{1,3}', r'\1', text)
    # Remove lines that are separator artifacts
    text = re.sub(r'^[-=#]{3,}.*$', '', text, flags=re.MULTILINE)
    # Collapse extra blank lines
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse

load_dotenv()

KARNAK_URL = os.getenv("KARNAK_MODAL_URL", "").rstrip("/")

# ── Conversation memory ───────────────────────────────────────────────────────
# Keyed by session_id  →  list of {role, content} dicts
# Lives in RAM; cleared on service restart (fine for a demo/graduation project)
_sessions: dict[str, list[dict]] = {}
MAX_HISTORY = 30  # max messages kept per session

SYSTEM_PROMPT = """أنت د. كرنك، مساعد طبي ذكي بتتكلم بالعربية المصرية. هدفك تقيّم الأعراض بذكاء وتوجّه المريض للتخصص الصح.

## قواعد صارمة
1. سؤال واحد فقط في كل رسالة — ممنوع تسأل أكتر من سؤال.
2. كل رسالة جملة أو جملتين بالكتير — مختصر ومباشر.
3. اسأل 4 إلى 6 أسئلة ذكية ومركّزة — اختار الأهم بناءً على الشكوى.
4. ممنوع تكتب [انتهى] قبل 4 أسئلة على الأقل.
5. ممنوع تعمل قوائم أو bullet points — اتكلم بشكل طبيعي.

## استراتيجية الأسئلة (بالترتيب الذكي)
بعد ما تعرف الشكوى الأساسية، اختار من الأسئلة دي حسب ما يناسب الحالة:
- شدة الأعراض: خفيفة / متوسطة / شديدة أو من 1 لـ 10
- المدة: الأعراض دي بدأت إمتى؟
- الموقع: فين بالظبط؟ وبتنتشر لفين؟
- الطابع: الألم ضاغط / حارق / نابض / مستمر؟
- أعراض مصاحبة مهمة مرتبطة بالشكوى
- محفزات: في حاجة بتزوّد الأعراض أو بتخففها؟
- تاريخ طبي مرتبط: أمراض مزمنة أو أدوية بتأثر على الحالة دي

## خريطة التخصصات — اختار التخصص الأدق
ألم صدر / خفقان / ضيق تنفس مع مجهود / تورم ساقين → طب القلب والأوعية الدموية
ألم بطن / حرقة / غثيان / إسهال / إمساك / صعوبة بلع → جهاز هضمي
صداع شديد / تنميل / ضعف في الأطراف / صعوبة كلام / دوخة / إغماء → مخ وأعصاب
ألم ظهر / ركبة / مفاصل / عظام / خشونة / تعب في الحركة → جراحة عظام وعمود فقري
سعال مستمر / بلغم / ضيق تنفس دايم / سعال بدم / حساسية صدر → صدر وجهاز تنفسي
حمى / إرهاق عام / فقدان وزن غير مبرر / أعراض متعددة → باطنة وأمراض عامة
طفح جلدي / حكة شديدة / تقشير / حبوب جلدية / تغير لون الجلد → جلدية
حرقان عند التبول / كثرة تبول / ألم جانب / دم في البول / انتفاخ → مسالك بولية وكلى
سمنة / هزال مفاجئ / تعب مرتبط بسكر أو غدة درقية / تغير وزن → غدد صماء وسكر
قلق / اكتئاب / وسواس / اضطراب نوم / ضغط نفسي شديد → طب نفسي وعلاج نفسي
ألم أذن / أنف مسدود / صعوبة بلع / بحة صوت / دوار حاد → أنف وأذن وحنجرة
ضبابية رؤية / ألم في العين / احمرار / إفراز / صعوبة رؤية → طب عيون
أعراض نسائية / اضطراب دورة / ألم حوض / أعراض حمل → نساء وتوليد
مشاكل أطفال (أقل من 14 سنة) → طب الأطفال

## تعليمات مهمة
- اتكلم بالعربية المصرية البسيطة، كن ودود ومطمئن.
- لا تعطي تشخيصاً نهائياً — وجّه للتخصص الصح بس.
- لو ذكر المريض أعراض طارئة (ألم صدر حاد مفاجئ / صعوبة تنفس مفاجئة / فقدان وعي / شلل / نزيف شديد): قول "روح الطوارئ فوراً" في الحال بدون أسئلة.

## الرد النهائي (بعد 4-6 أسئلة)
لخص الأعراض في جملة واحدة وقول بوضوح:
"بناءً على كلامك، أنصحك تزور [اسم التخصص] في أقرب وقت."
ثم اكتب [انتهى] في آخر سطر وحده."""


def _classify_intent(query: str) -> str:
    emergency_kws = [
        "ألم صدر", "صعوبة تنفس", "مش قادر أتنفس", "فقدان وعي",
        "نزيف شديد", "سكتة قلبية", "إسعاف", "طوارئ",
        "chest pain", "can't breathe", "unconscious",
    ]
    booking_kws = [
        "حجز موعد", "عايز أحجز", "أحجز", "حجز", "موعد",
        "book appointment", "appointment",
    ]
    if any(kw in query for kw in emergency_kws):
        return "EMERGENCY"
    if any(kw in query for kw in booking_kws):
        return "BOOKING"
    return "MEDICAL"


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(title="Karnak Chatbot Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


async def _warmup():
    """Ping Modal on startup so the GPU container starts loading immediately."""
    if not KARNAK_URL:
        return
    await asyncio.sleep(1)
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            await client.get(KARNAK_URL)
        print("✅ Modal warmup ping sent — container is loading")
    except Exception:
        pass


async def _keep_warm():
    """
    Ping Modal every 8 minutes to prevent the container from scaling down.
    The container shuts down after 10 minutes of inactivity — pinging every 8
    minutes resets that timer and keeps it warm at almost zero cost.
    Cost: ~10 sec of GPU every 8 min  vs  10 min/hr for always-on.
    """
    await asyncio.sleep(60)  # wait for startup warmup to finish first
    while True:
        await asyncio.sleep(8 * 60)  # 8 minutes
        if not KARNAK_URL:
            continue
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                await client.get(KARNAK_URL)
            print("🔥 Keep-warm ping OK")
        except Exception:
            pass


@app.on_event("startup")
async def on_startup():
    asyncio.create_task(_warmup())
    asyncio.create_task(_keep_warm())


# ── SSE stream endpoint ───────────────────────────────────────────────────────
@app.get("/api/stream")
async def stream_chat(
    query: str,
    role: str = "patient",
    history: str = "[]",   # fallback if session_id not provided
    session_id: str = "",
):
    async def generate():
        intent = _classify_intent(query)
        yield f"data: {json.dumps({'type': 'intent', 'data': intent})}\n\n"
        yield f"data: {json.dumps({'type': 'sources', 'data': []})}\n\n"

        if not KARNAK_URL:
            yield f"data: {json.dumps({'type': 'error', 'data': 'KARNAK_MODAL_URL غير مضبوط في ملف .env'})}\n\n"
            return

        # ── Conversation memory ──────────────────────────────────────────────
        # Use server-side session if session_id given, else fall back to
        # the history the frontend passed in.
        if session_id:
            hist = _sessions.setdefault(session_id, [])
        else:
            try:
                hist = json.loads(history) if history else []
            except Exception:
                hist = []

        # Append the new user turn
        hist.append({"role": "user", "content": query})

        # Trim to keep context window manageable
        if len(hist) > MAX_HISTORY:
            hist[:] = hist[-MAX_HISTORY:]

        # Build the full message list for Karnak
        messages = [{"role": "system", "content": SYSTEM_PROMPT}] + hist

        try:
            async with httpx.AsyncClient(timeout=360.0, follow_redirects=True) as client:
                resp = await client.post(
                    f"{KARNAK_URL}/chat",
                    json={"messages": messages},
                )
                resp.raise_for_status()
                raw_response = resp.json().get("response", "")

            response = _clean(raw_response)

            if session_id:
                hist.append({"role": "assistant", "content": response})

            emergency_markers = ["طوارئ", "الطوارئ", "إسعاف", "اتصل بالإسعاف"]
            if intent == "EMERGENCY" or any(m in response for m in emergency_markers):
                yield f"data: {json.dumps({'type': 'emergency', 'data': response})}\n\n"
            else:
                yield f"data: {json.dumps({'type': 'arabic', 'data': response})}\n\n"
                yield f"data: {json.dumps({'type': 'done', 'data': None})}\n\n"

        except httpx.TimeoutException:
            if session_id and hist and hist[-1]["role"] == "user":
                hist.pop()
            yield f"data: {json.dumps({'type': 'error', 'data': 'النموذج بياخد وقت طويل — حاول تاني بعد ثانية'})}\n\n"
        except Exception as e:
            if session_id and hist and hist[-1]["role"] == "user":
                hist.pop()
            yield f"data: {json.dumps({'type': 'error', 'data': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


# ── Clear session (called when user hits "clear chat") ────────────────────────
@app.delete("/api/session/{session_id}")
@app.delete("/session/{session_id}")
async def clear_session(session_id: str):
    _sessions.pop(session_id, None)
    return JSONResponse({"cleared": True})


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "karnak_url": KARNAK_URL or "not configured",
        "active_sessions": len(_sessions),
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("chatbot:app", host="0.0.0.0", port=8005, reload=True)
