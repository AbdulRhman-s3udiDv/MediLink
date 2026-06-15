import os, re, json, logging
from datetime import datetime, timedelta
from fastapi import APIRouter, Request, Depends
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from .doctor_auth import get_current_doctor, _get_db

load_dotenv()
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/doctor/chat", tags=["doctor-chatbot"])

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

import openai as _openai

def _get_gemini_client():
    key = os.getenv("GEMINI_API_KEY", "") or GEMINI_API_KEY
    return _openai.AsyncOpenAI(
        api_key=key or "placeholder",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
    )


_doctor_sessions: dict[str, list[dict]] = {}


def _build_system_prompt(doctor: dict, context: dict) -> str:
    name = doctor.get("name", "الدكتور")
    spec = doctor.get("specialization", "")
    today_str = datetime.now().strftime("%Y-%m-%d")

    today_apts   = context.get("today_appointments", [])
    upcoming_apts = context.get("upcoming_appointments", [])
    patients      = context.get("patients", [])

    def fmt_apt(a):
        t = (a.get("scheduled_at") or "")[:16].replace("T", " ")
        pname = (a.get("patient") or {}).get("name", "")
        reason = a.get("reason", "")
        status = a.get("status", "")
        return f"  • {t} — {pname} ({reason}) [{status}]"

    def fmt_patient(p):
        name = p.get("name", "")
        chronic = p.get("chronic_diseases", "") or "لا يوجد"
        allergies = p.get("allergies", "") or "لا يوجد"
        blood = p.get("blood_type", "") or "غير معروف"
        return f"  • {name} | فصيلة الدم: {blood} | أمراض مزمنة: {chronic} | حساسية: {allergies}"

    today_section = "\n".join(fmt_apt(a) for a in today_apts) if today_apts else "  لا توجد مواعيد اليوم"
    upcoming_section = "\n".join(fmt_apt(a) for a in upcoming_apts[:10]) if upcoming_apts else "  لا توجد مواعيد قادمة"
    patients_section = "\n".join(fmt_patient(p) for p in patients) if patients else "  لا يوجد مرضى مسجلين"

    return f"""أنت مساعد ذكي للدكتور {name}، أخصائي {spec}.
مهمتك مساعدة الدكتور في معرفة مواعيده ومرضاه والاطلاع على تاريخهم الطبي.

--- مواعيد اليوم ({today_str}) ---
{today_section}

--- المواعيد القادمة (7 أيام) ---
{upcoming_section}

--- قائمة المرضى ---
{patients_section}

--- قواعد اللغة (إلزامية) ---
أنت بتكلم الدكتور مباشرةً بضمير المخاطب دايماً بدون استثناء:
✓ "تاخد بالك" — ✗ "ياخد باله"
✓ "عندك" / "مواعيدك" / "مرضاك" — ✗ "عنده" / "مواعيده" / "مرضاه"
✓ "إيه رأيك" / "تقدر تشوف" — ✗ "يمكنه" / "يستطيع"
اتكلم بالعامية المصرية الدارجة دايماً.
الردود مختصرة ومباشرة — جملة أو جملتين فقط، ممنوع القوائم.
لو سُئلت عن مريض مش في القائمة: قول "مش في مواعيدك".

--- تقرير SOAP ---
لو الدكتور طلب تقرير SOAP لمريض، اكتبه بالشكل ده بالظبط (لا تحيد عن التنسيق):
[SOAP_START]
**S — ما ذكره المريض:**
[الأعراض والشكاوي من معلومات المريض وزياراته]
**O — الملاحظات الموضوعية:**
[أي معلومات موضوعية متاحة: فصيلة الدم، أمراض مزمنة، حساسية، إلخ]
**A — التقييم الطبي:**
[التشخيص أو التقييم بناءً على المعلومات المتاحة]
**P — خطة العلاج:**
[التوصيات والخطوات القادمة]
[SOAP_END]"""


async def _fetch_doctor_context(doctor_id: int) -> dict:
    db = _get_db()
    if not db:
        return {}

    today = datetime.now().strftime("%Y-%m-%d")
    week_later = (datetime.now() + timedelta(days=7)).strftime("%Y-%m-%d")

    def fmt(a):
        patient = a.get("patients") or {}
        profile = patient.get("profiles") or {}
        return {
            "scheduled_at": a.get("scheduled_at"),
            "status":       a.get("status", ""),
            "reason":       a.get("reason_for_visit", ""),
            "patient":      {"name": profile.get("full_name", ""), "id": patient.get("id")},
        }

    try:
        today_res = (
            db.table("appointments")
            .select("scheduled_at, status, reason_for_visit, patients(id, profiles(full_name))")
            .eq("doctor_id", doctor_id)
            .gte("scheduled_at", f"{today}T00:00:00")
            .lte("scheduled_at", f"{today}T23:59:59")
            .order("scheduled_at")
            .execute()
        )

        upcoming_res = (
            db.table("appointments")
            .select("scheduled_at, status, reason_for_visit, patients(id, profiles(full_name))")
            .eq("doctor_id", doctor_id)
            .gt("scheduled_at", f"{today}T23:59:59")
            .lte("scheduled_at", f"{week_later}T23:59:59")
            .order("scheduled_at")
            .execute()
        )

        patients_res = (
            db.table("appointments")
            .select("patient_id, patients(id, blood_type, chronic_diseases, allergies, profiles(full_name))")
            .eq("doctor_id", doctor_id)
            .execute()
        )

        seen, patients = set(), []
        for a in patients_res.data:
            p = a.get("patients") or {}
            pid = p.get("id")
            if pid and pid not in seen:
                seen.add(pid)
                profile = p.get("profiles") or {}
                patients.append({
                    "id":               pid,
                    "name":             profile.get("full_name", ""),
                    "blood_type":       p.get("blood_type", ""),
                    "chronic_diseases": p.get("chronic_diseases", ""),
                    "allergies":        p.get("allergies", ""),
                })

        return {
            "today_appointments":    [fmt(a) for a in today_res.data],
            "upcoming_appointments": [fmt(a) for a in upcoming_res.data],
            "patients":              patients,
        }
    except Exception as e:
        logger.warning("fetch_doctor_context error: %s", e)
        return {}


@router.get("/stream")
async def stream_chat(
    query: str,
    session_id: str = "",
    doctor: dict = Depends(get_current_doctor),
):
    async def generate():
        if not GEMINI_API_KEY:
            yield f"data: {json.dumps({'type': 'error', 'data': 'GEMINI_API_KEY غير مضبوط'})}\n\n"
            return

        if session_id:
            hist = _doctor_sessions.setdefault(session_id, [])
        else:
            hist = []

        # Build context on first message in session
        is_first = len(hist) == 0
        if is_first:
            context = await _fetch_doctor_context(doctor["doctor_id"])
            system  = _build_system_prompt(doctor, context)
            hist.append({"role": "_system_", "content": system})
        else:
            system = next((m["content"] for m in hist if m.get("role") == "_system_"), "")

        hist.append({"role": "user", "content": query})

        messages = [{"role": "system", "content": system}] + [
            m for m in hist if m.get("role") in ("user", "assistant")
        ]

        try:
            raw = ""
            stream = await _get_gemini_client().chat.completions.create(
                model="gemini-3.1-flash-lite",
                messages=messages,
                max_tokens=512,
                temperature=0.3,
                stream=True,
            )
            async for chunk in stream:
                delta = (chunk.choices[0].delta.content or "") if chunk.choices else ""
                if delta:
                    raw += delta
                    visible = delta.replace("*", "")
                    if visible:
                        yield f"data: {json.dumps({'type': 'token', 'data': visible})}\n\n"

            response = re.sub(r'\*{1,3}([^*]+)\*{1,3}', r'\1', raw).strip()
            hist.append({"role": "assistant", "content": response})

            yield f"data: {json.dumps({'type': 'arabic', 'data': response})}\n\n"
            yield f"data: {json.dumps({'type': 'done',   'data': None})}\n\n"

        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'data': str(e)})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.delete("/session/{session_id}")
async def clear_session(session_id: str, doctor: dict = Depends(get_current_doctor)):
    _doctor_sessions.pop(session_id, None)
    return {"cleared": True}
