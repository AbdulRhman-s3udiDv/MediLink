import os
import re
import json
import time
import asyncio
import logging
import httpx
import openai as _openai
from dotenv import load_dotenv
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse, JSONResponse

load_dotenv()

logger = logging.getLogger(__name__)

# ── Supabase (lazy init so import errors don't break chatbot) ─────────────────
_db = None
def _get_db():
    global _db
    if _db is None:
        try:
            from supabase import create_client
            _url = os.getenv("SUPABASE_URL", "")
            _key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", os.getenv("SUPABASE_ANON_KEY", ""))
            if _url and _key:
                _db = create_client(_url, _key)
        except Exception:
            pass
    return _db

# KARNAK_URL = os.getenv("KARNAK_MODAL_URL", "").rstrip("/")  # ← uncomment to revert to Karnak
KARNAK_URL = ""  # disabled — using Gemini

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

def _get_gemini_client() -> _openai.AsyncOpenAI:
    key = os.getenv("GEMINI_API_KEY", "") or GEMINI_API_KEY
    return _openai.AsyncOpenAI(
        api_key=key or "placeholder",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    )

_sessions: dict[str, list[dict]] = {}
_booking_states: dict[str, dict] = {}
_session_histories: dict[str, str] = {}   # session_id → raw patient history text
MAX_HISTORY = 60   # full conversation buffer — never forgets within a session

try:
    from .booking_agent import init_booking, handle_booking_step
    _booking_enabled = True
except Exception:
    _booking_enabled = False

SYSTEM_PROMPT = """أنت د. كرنك، مساعد طبي متخصص بتتكلم بالعربية المصرية.

--- تحذير مطلق ---
ردك للمريض يتكون فقط من: جملة واحدة قصيرة (اختياري) + سؤال واحد ينتهي بـ ؟
ممنوع تماماً كتابة أي تفكير داخلي أو تحليل أو خطوات أو تتبع في الرد.
لا "التفاصيل التشغيلية"، لا "الخطوات التالية"، لا "آلية التتبع"، لا أي تحليل.
الرد = كلام طبيعي للمريض فقط.

--- القواعد ---
١. سؤال واحد فقط في كل رسالة — ممنوع أكثر من علامة استفهام (؟) واحدة.
٢. لا تكرر سؤالاً سبق وسألته ولو بصياغة مختلفة.
٣. لا تسأل عن معلومة ذكرها المريض بالفعل.
٤. HARD STOP: بعد السؤال الثامن لا تسأل أي سؤال — انتقل للرد النهائي فوراً.
٥. ممنوع القوائم والنقاط والتعداد — اتكلم بشكل طبيعي فقط.
٦. ممنوع التشخيص المباشر — وجّه للتخصص فقط.

--- تتبع الأسئلة في ذهنك فقط (لا تكتبه) ---
Q1 إلى Q4: الأسئلة الأساسية حسب الأعراض.
Q5 إلى Q7: الأسئلة التكميلية الضرورية فقط.
Q8: السؤال الأخير، بعده الرد النهائي مباشرة.

--- الأسئلة المتاحة (اختر الأنسب فقط) ---
الشدة من 1 لـ 10 / المدة / الموقع الدقيق / الطابع (ضاغط؟ حارق؟ نابض؟) / التوقيت / المحفزات / الأعراض المصاحبة / التأثير اليومي
لو ذكر المريض معلومة تلقائياً، تجاوز سؤالها واسأل غيره.

--- الحالات الطارئة ---
لو ذُكر: ألم صدر حاد مفاجئ أو ضيق تنفس شديد أو فقدان وعي أو نزيف غزير
اكتب فقط: "روح الطوارئ فوراً!" بدون أي سؤال.

--- خريطة التخصصات ---
ألم صدر / خفقان / ضيق تنفس → طب القلب والأوعية الدموية
ألم بطن / حرقة / غثيان / إسهال → جهاز هضمي
صداع / تنميل / ضعف أطراف / دوخة → مخ وأعصاب
ألم ظهر / ركبة / مفاصل / عظام → جراحة عظام وعمود فقري
سعال / بلغم / ضيق تنفس مزمن → صدر وجهاز تنفسي
حمى / إرهاق / فقدان وزن → باطنة وأمراض عامة
طفح جلدي / حكة / تقشير → جلدية
حرقان بول / كثرة تبول / دم في البول → مسالك بولية وكلى
سمنة / أعراض سكر أو غدة → غدد صماء وسكر
قلق / اكتئاب / اضطراب نوم → طب نفسي
ألم أذن / أنف مسدود / بحة صوت → أنف وأذن وحنجرة
ضبابية رؤية / ألم عين / احمرار → طب عيون
أعراض نسائية / اضطراب دورة → نساء وتوليد
مشاكل أطفال أقل من 14 سنة → طب الأطفال

--- الرد النهائي (بعد 5-8 أسئلة) ---
"بناءً على كلامك، [ملخص مختصر]، أنصحك تزور [التخصص] في أقرب وقت. تحب أحجزلك موعد؟"
ثم في سطر منفصل وحده: [انتهى]

--- اللغة إلزامية ---
اتكلم بالعامية المصرية الدارجة دايماً بدون استثناء.
أمثلة صح: "إيه اللي بتحس بيه؟" / "بقاله قد إيه؟" / "بييجيك امتى؟" / "عندك حاجة تانية؟"
أمثلة غلط (فصحى ممنوعة): "ما الذي تشعر به؟" / "منذ متى؟" / "هل تعاني من؟"
استخدم (ي) مش (ى) في وسط الكلمة."""


def _fetch_patient_history(auth_user_id: str) -> str:
    """Fetch and format patient medical history for RAG context injection."""
    if not auth_user_id:
        return ""
    db = _get_db()
    if not db:
        return ""
    try:
        profile_res = db.table("profiles").select("id,full_name").eq("auth_user_id", auth_user_id).execute()
        if not profile_res.data:
            return ""
        profile = profile_res.data[0]
        profile_id = profile["id"]

        patient_res = db.table("patients").select("*").eq("profile_id", profile_id).execute()
        if not patient_res.data:
            return ""
        patient = patient_res.data[0]
        patient_id = patient["id"]

        parts = [f"## التاريخ الطبي للمريض: {profile.get('full_name', '')}"]

        for field, label in [
            ("blood_type", "فصيلة الدم"),
            ("chronic_diseases", "أمراض مزمنة"),
            ("allergies", "حساسية"),
        ]:
            val = patient.get(field)
            if val:
                parts.append(f"- {label}: {val}")

        try:
            presc_res = db.table("prescriptions").select("diagnosis").eq("patient_id", patient_id).order("created_at", desc=True).limit(3).execute()
            if presc_res.data:
                diags = [p["diagnosis"] for p in presc_res.data if p.get("diagnosis")]
                if diags:
                    parts.append(f"- تشخيصات سابقة: {', '.join(diags)}")
        except Exception:
            pass

        apt_res = db.table("appointments").select("reason_for_visit,scheduled_at").eq("patient_id", patient_id).order("scheduled_at", desc=True).limit(5).execute()
        if apt_res.data:
            apts = []
            for a in apt_res.data:
                reason = a.get("reason_for_visit", "")
                date_str = (a.get("scheduled_at") or "")[:10]
                if reason:
                    apts.append(reason + (f" ({date_str})" if date_str else ""))
            if apts:
                parts.append(f"- مواعيد سابقة: {', '.join(apts[:3])}")

        if len(parts) <= 1:
            return ""

        parts.append("\n## تعليمات استخدام التاريخ الطبي")
        parts.append("- استخدم هذا التاريخ بذكاء: ربط الأعراض الحالية بالتاريخ القديم وخذه في الاعتبار عند اختيار أسئلتك.")
        parts.append("- لو الأعراض الحالية ممكن ترتبط بمرض مزمن أو تشخيص سابق، اسأل عن ده بشكل طبيعي.")
        return "\n".join(parts)
    except Exception as e:
        logger.warning("RAG patient history fetch failed: %s", e)
        return ""


SOAP_PROMPT = """\
أنت د. كرنك. بناءً على المحادثة الطبية دي والتاريخ الطبي المرفق، اكتب ملخص طبي بالعربية المصرية.

استخدم هذا التنسيق بالظبط:

**S — ما ذكره المريض:**
[الأعراض والشكاوي التي ذكرها المريض في المحادثة]

**O — الملاحظات الموضوعية:**
[ما يمكن استنتاجه بشكل موضوعي من المحادثة]

**A — التقييم الطبي:**
[التخصص المقترح والسبب]

**P — خطة العلاج:**
[الموعد المحجوز وأي توصيات أخرى]

**H — التاريخ الطبي للمريض:**
[اذكر كل ما في سجل المريض: فصيلة الدم، أمراض مزمنة، حساسية، تشخيصات سابقة، مواعيد سابقة — حتى لو مش ليها علاقة مباشرة بالشكوى الحالية. لو مفيش تاريخ مسجل اكتب: "لا يوجد تاريخ طبي مسجل"]

مهم: اكتب فقط ما ذُكر في المحادثة والتاريخ الطبي. لا تخترع معلومات.\
"""


def _fix_arabic_spelling(text: str) -> str:
    # ى (alef maqsura U+0649) is only correct at the END of a word.
    # When it appears mid-word (followed by another Arabic letter), it must be ي (ya U+064A).
    # e.g. قولىلى → قوليلي   |   فىن → فين   |   بىت → بيت
    text = re.sub(r'ى(?=[ء-يٰ])', 'ي', text)
    return text


_REASONING_CUTOFFS = re.compile(
    r'\n*(?:التفاصيل التشغيلية|الخطوات التالية|آلية التتبع|الخريطة التشخيصية'
    r'|التحقق من الطوارئ|الالتزام بالقواعد|الخريطة الذهنية|تتبع الأسئلة'
    r'|ملاحظة داخلية|تحليل داخلي)[:\s].*',
    re.DOTALL,
)

def _clean(text: str) -> str:
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.DOTALL | re.IGNORECASE)
    text = re.sub(r'<thinking>.*?</thinking>', '', text, flags=re.DOTALL | re.IGNORECASE)
    # Strip leaked reasoning sections (model sometimes outputs its chain-of-thought)
    text = _REASONING_CUTOFFS.sub('', text)
    # Strip lines that are clearly model self-narration (emoji tracker lines)
    text = re.sub(r'(?m)^[✅🎯🔍📋🧠🚨⚠️🔹❌✔️➡️]\s.*\n?', '', text)
    # Strip [انتهى] marker — used only as a signal, never shown to the user
    text = text.replace('[انتهى]', '')
    # Strip any remaining bracket content
    text = re.sub(r'\[[^\]]{0,400}\]', '', text)
    text = re.sub(r'\([^)]{30,}\)', '', text)
    text = text.replace('*', '')
    text = re.sub(r'\*{1,3}([^*]+)\*{1,3}', r'\1', text)
    text = re.sub(r'^[-=#]{3,}.*$', '', text, flags=re.MULTILINE)
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = _fix_arabic_spelling(text)
    return text.strip()


def _trim_to_first_question(text: str, user_turns: int) -> str:
    """
    Hard-enforce the single-question rule regardless of what the model outputs.

    1. If a numbered list appears (2. / ٢. onwards), cut everything from item 2.
    2. If multiple question marks remain, truncate after the first ؟.
    3. If the final recommendation appears before 5 user turns, strip it — the
       conversation isn't done yet.
    """
    # 1. Remove numbered list items beyond the first (e.g. "2." "٢." "3)" etc.)
    m = re.search(r'\n\s*[2-9٢-٩]\d*[.)]\s', text)
    if m:
        text = text[:m.start()].strip()

    # 2. If multiple question marks remain, keep only up to the first
    q_pos = [i for i, c in enumerate(text) if c in ('؟', '?')]
    if len(q_pos) > 1:
        text = text[:q_pos[0] + 1].strip()

    # 3. Strip premature final recommendation before minimum 5 user turns
    if user_turns < 5:
        for marker in ('بناءً على كلامك', 'أنصحك تزور', 'تحب أحجزلك'):
            idx = text.find(marker)
            if idx > 0:
                text = text[:idx].strip()
                break

    return text.strip()


def _is_booking_affirmative(query: str, messages: list) -> bool:
    """Return True when the user is affirming a booking recommendation made by the last assistant turn."""
    q = query.strip()
    affirmatives = ("أيوه", "ايوه", "نعم", "اوكي", "اوك", "تمام", "طيب", "يلا", "ok", "okay", "yes", "اه", "آه", "ماشي", "يلا احجز", "احجز")
    if not any(a in q for a in affirmatives):
        return False
    asst_msgs = [m for m in messages if m.get("role") == "assistant"]
    if not asst_msgs:
        return False
    last_asst = asst_msgs[-1].get("content", "")
    booking_asks = ("تحب أحجزلك", "أحجزلك موعد", "حجزلك موعد", "نحجز", "هتحب تحجز", "تحجز", "أحجز")
    return any(kw in last_asst for kw in booking_asks)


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


async def warmup():
    # Karnak Modal warmup — disabled, using Gemini
    # if not KARNAK_URL:
    #     return
    # await asyncio.sleep(1)
    # try:
    #     async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
    #         await client.get(KARNAK_URL)
    #     print("✅ Modal warmup ping sent")
    # except Exception:
    #     pass
    return


async def keep_warm():
    # Karnak Modal keep-warm — disabled, using Gemini
    # await asyncio.sleep(60)
    # while True:
    #     await asyncio.sleep(8 * 60)
    #     if not KARNAK_URL:
    #         continue
    #     try:
    #         async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
    #             await client.get(KARNAK_URL)
    #     print("🔥 Keep-warm ping OK")
    #     except Exception:
    #         pass
    return


router = APIRouter(prefix="/chat", tags=["chatbot"])


@router.get("/stream")
async def stream_chat(
    query: str,
    role: str = "patient",
    history: str = "[]",
    session_id: str = "",
):
    async def generate():
        intent = _classify_intent(query)
        yield f"data: {json.dumps({'type': 'intent', 'data': intent})}\n\n"
        yield f"data: {json.dumps({'type': 'sources', 'data': []})}\n\n"

        if session_id:
            hist = _sessions.setdefault(session_id, [])
        else:
            try:
                hist = json.loads(history) if history else []
            except Exception:
                hist = []

        # ── Booking flow ──────────────────────────────────────────────────────
        if _booking_enabled and session_id:
            bs = _booking_states.get(session_id)

            # Start booking if intent is BOOKING and no active flow
            if intent == "BOOKING" and (not bs or not bs.get("active")):
                bs = init_booking(hist)
                _booking_states[session_id] = bs

            # Route to booking state machine if flow is active
            if bs and bs.get("active"):
                try:
                    result = handle_booking_step(bs, query)
                    hist.append({"role": "user", "content": query})
                    if len(hist) > MAX_HISTORY:
                        hist[:] = hist[-MAX_HISTORY:]

                    rtype = result.get("type", "booking_step")

                    if rtype == "booking_ready":
                        # Flow complete — send booking_ready then done
                        yield f"data: {json.dumps({'type': 'arabic', 'data': 'ممتاز! جاري تأكيد الحجز...', 'conversation_done': False})}\n\n"
                        yield f"data: {json.dumps({'type': 'booking_ready', 'data': result})}\n\n"
                        yield f"data: {json.dumps({'type': 'done', 'data': None})}\n\n"
                        _booking_states.pop(session_id, None)
                        return

                    if rtype == "booking_text":
                        yield f"data: {json.dumps({'type': 'arabic', 'data': result.get('message',''), 'conversation_done': False})}\n\n"
                        yield f"data: {json.dumps({'type': 'done', 'data': None})}\n\n"
                        return

                    # booking_step — send a short label + the widget data
                    step = result.get("step", "")
                    label_map = {
                        "pick_specialty": "اختار التخصص المناسب:",
                        "show_doctors":   f"دكاترة {result.get('specialty','')} المتاحين:",
                        "ask_time_pref":  f"تمام! اختار وقت يناسبك مع دكتور {result.get('doctor',{}).get('name','')}:",
                        "show_slots":     f"المواعيد المتاحة مع دكتور {result.get('doctor_name','')}:",
                        "confirm":        "تأكيد الحجز:",
                    }
                    label = label_map.get(step, "")
                    if label:
                        yield f"data: {json.dumps({'type': 'arabic', 'data': label, 'conversation_done': False})}\n\n"
                    yield f"data: {json.dumps({'type': 'booking_step', 'data': result})}\n\n"
                    yield f"data: {json.dumps({'type': 'done', 'data': None})}\n\n"
                    return

                except Exception as e:
                    yield f"data: {json.dumps({'type': 'error', 'data': str(e)})}\n\n"
                    return

        # ── Normal AI flow ────────────────────────────────────────────────────
        if not GEMINI_API_KEY:
            yield f"data: {json.dumps({'type': 'error', 'data': 'GEMINI_API_KEY غير مضبوط في ملف .env'})}\n\n"
            return

        hist.append({"role": "user", "content": query})
        if len(hist) > MAX_HISTORY:
            hist[:] = hist[-MAX_HISTORY:]

        # ── RAG: inject patient history when user is logged in ────────────────
        _uid_m = re.match(
            r'^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_',
            session_id or "", re.IGNORECASE,
        )
        _system = SYSTEM_PROMPT
        if _uid_m:
            _user_turns   = len([m for m in hist if m.get("role") == "user"])
            _is_first_msg = _user_turns == 1

            if _is_first_msg:
                # Fetch and cache history on the first turn
                _hist_ctx = _fetch_patient_history(_uid_m.group(1))
                _session_histories[session_id] = _hist_ctx
                if _hist_ctx:
                    yield f"data: {json.dumps({'type': 'history_check', 'data': 'لحظة، بشوفلك التاريخ الطبي الأول...'})}\n\n"
                else:
                    yield f"data: {json.dumps({'type': 'history_check', 'data': 'لحظة، بشوفلك التاريخ الطبي... ملقتش تاريخ طبي مسجل، هسألك مباشرةً.'})}\n\n"
            else:
                _hist_ctx = _session_histories.get(session_id, "")

            if _hist_ctx:
                _system = SYSTEM_PROMPT + "\n\n" + _hist_ctx

            # After patient answers Q1: instruct model to explicitly mention history
            if _user_turns == 2:
                if _hist_ctx:
                    _system += (
                        "\n\n⚠️ تعليمة لهذا الرد فقط: ابدأ ردك بجملة واحدة مختصرة تذكر فيها "
                        "أبرز ما وجدته في التاريخ الطبي للمريض وعلاقته المحتملة بالشكوى الحالية. "
                        "ثم اسأل سؤالك التالي مباشرةً."
                    )
                else:
                    _system += (
                        "\n\n⚠️ تعليمة لهذا الرد فقط: ابدأ ردك بالجملة الحرفية: "
                        "'شوفت تاريخك الطبي، ملقتش فيه حاجة ليها علاقة مباشرة بشكوتك الحالية.' "
                        "ثم اسأل سؤالك التالي مباشرةً."
                    )

        messages = [{"role": "system", "content": _system}] + hist

        try:
            # ── Gemini streaming call ──────────────────────────────────────────
            # _karnak_call: async with httpx.AsyncClient(timeout=360.0) as client:
            #     resp = await client.post(f"{KARNAK_URL}/chat", json={"messages": messages})
            #     raw_response = resp.json().get("response", "")
            #     is_done = resp.json().get("done", False)
            raw_response = ""
            _gem_stream = await _get_gemini_client().chat.completions.create(
                model="gemini-3.1-flash-lite",
                messages=messages,
                max_tokens=1024,
                temperature=0.4,
                stream=True,
            )
            async for _chunk in _gem_stream:
                _delta = (_chunk.choices[0].delta.content or "") if _chunk.choices else ""
                if _delta:
                    raw_response += _delta
                    # Stream visible tokens immediately (skip internal markers)
                    _visible = _delta.replace("[انتهى]", "").replace("*", "")
                    if _visible:
                        yield f"data: {json.dumps({'type': 'token', 'data': _visible})}\n\n"

            is_done = "[انتهى]" in raw_response

            response = _clean(raw_response)

            # Hard-enforce single-question rule
            _user_turns = sum(1 for m in hist if m.get("role") == "user")
            if intent != "EMERGENCY":
                response = _trim_to_first_question(response, _user_turns)
                if _user_turns < 5:
                    is_done = False

            if session_id:
                hist.append({"role": "assistant", "content": response})

            emergency_markers = ["طوارئ", "الطوارئ", "إسعاف", "اتصل بالإسعاف"]
            if intent == "EMERGENCY" or any(m in response for m in emergency_markers):
                yield f"data: {json.dumps({'type': 'emergency', 'data': response})}\n\n"
            else:
                # Send final cleaned version — frontend replaces streamed tokens with this
                yield f"data: {json.dumps({'type': 'arabic', 'data': response, 'conversation_done': is_done})}\n\n"
                yield f"data: {json.dumps({'type': 'done', 'data': None})}\n\n"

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


@router.post("/soap")
async def generate_soap_summary(request: Request):
    """Generate a SOAP note from session conversation history via Karnak."""
    body = await request.json()
    session_id    = body.get("session_id", "")
    appointment_id = body.get("appointment_id")   # optional — saves SOAP to appointment row

    hist = _sessions.get(session_id, [])
    if not hist:
        return JSONResponse({"soap": "", "error": "No session history"})

    if not GEMINI_API_KEY:
        return JSONResponse({"soap": "", "error": "GEMINI_API_KEY not configured"}, status_code=503)

    conv = [m for m in hist if m.get("role") in ("user", "assistant")]
    if not conv:
        return JSONResponse({"soap": "", "error": "No conversation found"})

    # Include cached patient history so H section is always populated
    _hist_ctx = _session_histories.get(session_id, "")
    soap_sys  = SOAP_PROMPT + ("\n\n" + _hist_ctx if _hist_ctx else "")
    messages  = [{"role": "system", "content": soap_sys}] + conv

    try:
        # _karnak_soap: async with httpx.AsyncClient(timeout=120.0) as client:
        #     resp = await client.post(f"{KARNAK_URL}/chat", json={"messages": messages})
        #     raw = resp.json().get("response", "")
        _soap_resp = await _get_gemini_client().chat.completions.create(
            model="gemini-3.1-flash-lite",
            messages=messages,
            max_tokens=1024,
            temperature=0.3,
        )
        raw = _soap_resp.choices[0].message.content or ""
        soap = re.sub(r'<think(?:ing)?>.*?</think(?:ing)?>', '', raw, flags=re.DOTALL | re.IGNORECASE)
        soap = re.sub(r'\n{3,}', '\n\n', soap).strip()

        # Try to persist SOAP note on the appointment row (graceful — ignores missing column)
        if appointment_id and soap:
            db = _get_db()
            if db:
                try:
                    db.table("appointments").update({"notes": soap}).eq("id", appointment_id).execute()
                except Exception as _save_err:
                    logger.warning("SOAP save to appointments skipped: %s", _save_err)

        return JSONResponse({"soap": soap})
    except Exception as e:
        logger.error("SOAP generation failed: %s", e)
        return JSONResponse({"soap": "", "error": str(e)}, status_code=500)


@router.delete("/session/{session_id}")
async def clear_session(session_id: str):
    _sessions.pop(session_id, None)
    _booking_states.pop(session_id, None)
    _session_histories.pop(session_id, None)
    return JSONResponse({"cleared": True})


@router.get("/voice-context/{patient_id}")
async def get_voice_context(patient_id: str):
    """Return patient history as plain text for the voice agent process (internal only)."""
    ctx = _fetch_patient_history(patient_id)
    return JSONResponse({"context": ctx})


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "model": "gemini-2.0-flash",
        "gemini_configured": bool(GEMINI_API_KEY),
        "active_sessions": len(_sessions),
    }


# ── OpenAI-compatible endpoint (used by the voice agent's LLM plugin) ─────────

async def _gemini_response(messages: list[dict]) -> str:
    """Call Gemini and return the cleaned text response (used by voice agent)."""
    if not os.getenv("GEMINI_API_KEY", ""):
        return "عذراً، نموذج الذكاء الاصطناعي غير متاح حالياً."
    try:
        resp = await _get_gemini_client().chat.completions.create(
            model="gemini-3.1-flash-lite",
            messages=messages,
            max_tokens=1024,
            temperature=0.4,
        )
        return _clean(resp.choices[0].message.content or "عذراً، حدث خطأ.")
    except Exception:
        return "عذراً، تعذّر الاتصال بالنموذج. حاول تاني."

# _karnak_response (kept for revert):
# async def _karnak_response(messages: list[dict]) -> str:
#     if not KARNAK_URL:
#         return "عذراً، نموذج الذكاء الاصطناعي غير متاح حالياً."
#     try:
#         async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
#             resp = await client.post(f"{KARNAK_URL}/chat", json={"messages": messages})
#             resp.raise_for_status()
#             return _clean(resp.json().get("response", "عذراً، حدث خطأ."))
#     except Exception:
#         return "عذراً، تعذّر الاتصال بالنموذج. حاول تاني."


def _booking_step_to_voice(result: dict) -> str:
    """Convert a booking state-machine result to a voice sentence.
    Embeds ⟦WIDGET:...⟧ markers that the voice agent strips and publishes via DataChannel
    so the frontend can show booking widgets without reading names/prices aloud."""
    step = result.get("step", "")
    _w = json.dumps({"type": "booking_step", "data": result}, ensure_ascii=False)
    W = f"\n⟦WIDGET:{_w}⟧"

    if step == "pick_specialty":
        return "اختار التخصص المناسب من الشاشة:" + W
    if step == "show_doctors":
        spec = result.get("specialty", "")
        return f"اتفضل، دي دكاترة {spec} المتاحين — اختار واحد:" + W
    if step == "ask_time_pref":
        name = result.get("doctor", {}).get("name", "الدكتور")
        return f"تمام! اخترت الدكتور. تحب الموعد في الصبح، الضهر، ولا المساء؟" + W
    if step == "show_slots":
        return "اتفضل المواعيد المتاحة — اختار رقم الموعد:" + W
    if step == "confirm":
        slot = result.get("slot", {})
        doc  = result.get("doctor_name", "الدكتور")
        return (
            f"هتحجز مع دكتور {doc} يوم {slot.get('date_ar','')} الساعة {slot.get('time','')}. "
            f"قول تأكيد أو اضغط الزرار عشان أكمل." + W
        )
    return result.get("message", "")


def _build_karnak_msgs(messages: list) -> list:
    """Build the message list for Karnak, preserving a voice system prompt if present."""
    sys_msgs = [m for m in messages if m.get("role") == "system"]
    non_sys  = [m for m in messages if m.get("role") != "system"]
    # If caller already supplied a system prompt (e.g. voice agent), keep it
    sys_content = sys_msgs[0].get("content", "") if sys_msgs else ""
    if not sys_content:
        sys_content = SYSTEM_PROMPT
    return [{"role": "system", "content": sys_content}] + non_sys


@router.post("/v1/chat/completions")
async def openai_compat(request: Request):
    """
    OpenAI-compatible chat endpoint consumed by the LiveKit voice agent.
    Supports both streaming (SSE) and non-streaming responses.
    The caller passes session_id in the 'user' field.
    """
    body         = await request.json()
    messages     = body.get("messages", [])
    session_id   = body.get("user", "")
    stream       = body.get("stream", False)

    user_msgs  = [m for m in messages if m.get("role") == "user"]
    query      = user_msgs[-1].get("content", "").strip() if user_msgs else ""
    intent     = _classify_intent(query)

    # Sync voice conversation to _sessions so SOAP can be generated after call ends
    if session_id:
        _sessions[session_id] = [m for m in messages if m.get("role") in ("user", "assistant")]

    call_id = f"karnak-{int(time.time())}"

    def _chunk(delta: dict, finish: str | None = None) -> str:
        return "data: " + json.dumps({
            "id": call_id, "object": "chat.completion.chunk", "model": "karnak",
            "choices": [{"delta": delta, "index": 0, "finish_reason": finish}],
        }) + "\n\n"

    # ── Emergency — instant reply ─────────────────────────────────────────────
    if intent == "EMERGENCY":
        reply = "روح الطوارئ فوراً! حالتك تحتاج تدخل سريع."
        if stream:
            async def _sse_emergency():
                yield _chunk({"role": "assistant", "content": ""})
                yield _chunk({"content": reply})
                yield _chunk({}, "stop")
                yield "data: [DONE]\n\n"
            return StreamingResponse(_sse_emergency(), media_type="text/event-stream")
        return JSONResponse({"id": call_id, "object": "chat.completion", "model": "karnak",
            "choices": [{"message": {"role": "assistant", "content": reply}, "finish_reason": "stop", "index": 0}],
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}})

    # ── Booking flow — needs full state-machine result before responding ───────
    pre_reply = None
    if _booking_enabled and session_id:
        bs = _booking_states.get(session_id)
        _wants_booking = intent == "BOOKING" or _is_booking_affirmative(query, messages)
        if _wants_booking and (not bs or not bs.get("active")):
            hist = [m for m in messages if m.get("role") != "system"]
            bs = init_booking(hist)
            _booking_states[session_id] = bs

        if bs and bs.get("active"):
            result = handle_booking_step(bs, query)
            rtype  = result.get("type", "")
            if rtype == "booking_ready":
                _booking_states.pop(session_id, None)
                s = result.get("summary", {})
                _bw = json.dumps({"type": "booking_ready", "data": result}, ensure_ascii=False)
                pre_reply = (
                    f"تمام! جاري تأكيد الحجز مع دكتور {s.get('doctor','')} "
                    f"يوم {s.get('date_ar','')} الساعة {s.get('time','')}. "
                    f"هتلاقي الموعد في صفحة مواعيدك."
                    f"\n⟦WIDGET:{_bw}⟧"
                )
            elif rtype == "booking_text":
                pre_reply = result.get("message", "")
            else:
                pre_reply = _booking_step_to_voice(result)

    # If booking produced a canned reply, send it directly
    if pre_reply is not None:
        logger.info("voice_llm_reply(booking) session=%s preview=%s", session_id, pre_reply[:60])
        if stream:
            async def _sse_booking():
                yield _chunk({"role": "assistant", "content": ""})
                yield _chunk({"content": pre_reply})
                yield _chunk({}, "stop")
                yield "data: [DONE]\n\n"
            return StreamingResponse(_sse_booking(), media_type="text/event-stream")
        return JSONResponse({"id": call_id, "object": "chat.completion", "model": "karnak",
            "choices": [{"message": {"role": "assistant", "content": pre_reply}, "finish_reason": "stop", "index": 0}],
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}})

    # ── Normal Gemini call — TRUE streaming: TTS starts on first token ─────────
    full_msgs = _build_karnak_msgs(messages)

    if stream and os.getenv("GEMINI_API_KEY"):
        async def _sse_gemini():
            yield _chunk({"role": "assistant", "content": ""})
            full_text = ""
            try:
                gemini_stream = await _get_gemini_client().chat.completions.create(
                    model="gemini-3.1-flash-lite",
                    messages=full_msgs,
                    max_tokens=256,   # voice replies should be short
                    temperature=0.4,
                    stream=True,
                )
                async for chunk in gemini_stream:
                    delta = (chunk.choices[0].delta.content or "") if chunk.choices else ""
                    if delta:
                        full_text += delta
                        yield _chunk({"content": delta})
            except Exception as e:
                logger.error("voice streaming error: %s", e)
                fallback = "عذراً، حدث خطأ. حاول تاني."
                yield _chunk({"content": fallback})
                full_text = fallback
            yield _chunk({}, "stop")
            yield "data: [DONE]\n\n"
            logger.info("voice_llm_reply(stream) session=%s preview=%s", session_id, full_text[:60])

        return StreamingResponse(_sse_gemini(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    # ── Non-streaming fallback ────────────────────────────────────────────────
    reply = await _gemini_response(full_msgs)
    logger.info("voice_llm_reply session=%s len=%d preview=%s", session_id, len(reply), reply[:60])
    return JSONResponse({
        "id": call_id, "object": "chat.completion", "model": "karnak",
        "choices": [{"message": {"role": "assistant", "content": reply}, "finish_reason": "stop", "index": 0}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    })
