"""
Smart Booking Agent — utility functions + state machine for the chatbot booking flow.
State is stored in chatbot._booking_states[session_id], not here.
"""

import os
import re
from datetime import date, datetime, timedelta
from typing import Optional
from dotenv import load_dotenv

load_dotenv()

_url = os.environ.get("SUPABASE_URL", "")
_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", os.environ.get("SUPABASE_ANON_KEY", ""))

db = None
if _url and _key:
    try:
        from supabase import create_client
        db = create_client(_url, _key)
    except Exception:
        pass

# ── Arabic helpers ────────────────────────────────────────────────────────────

_DAYS_AR = {0:"الاثنين",1:"الثلاثاء",2:"الأربعاء",3:"الخميس",4:"الجمعة",5:"السبت",6:"الأحد"}
_MONTHS_AR = {1:"يناير",2:"فبراير",3:"مارس",4:"أبريل",5:"مايو",6:"يونيو",
              7:"يوليو",8:"أغسطس",9:"سبتمبر",10:"أكتوبر",11:"نوفمبر",12:"ديسمبر"}


def fmt_date_ar(d: date) -> str:
    diff  = (d - date.today()).days
    label = f"{_DAYS_AR[d.weekday()]} {d.day} {_MONTHS_AR[d.month]}"
    if diff == 0: return f"اليوم — {label}"
    if diff == 1: return f"بكرة — {label}"
    if diff == 2: return f"بعد بكرة — {label}"
    return label


def parse_date_intent(text: str) -> date:
    today = date.today()
    if any(k in text for k in ("أقرب","أسرع","أول","عاجل","فوري","دلوقتي")):
        return today
    if any(k in text for k in ("بكرة","غدا","غداً","غد")):
        return today + timedelta(days=1)
    if any(k in text for k in ("بعد بكرة","بعد غد")):
        return today + timedelta(days=2)
    if any(k in text for k in ("الأسبوع الجاي","الأسبوع القادم","الجاي")):
        return today + timedelta(days=7)
    for name, wd in (("الاثنين",0),("الثلاثاء",1),("الأربعاء",2),
                     ("الخميس",3),("الجمعة",4),("السبت",5),("الأحد",6)):
        if name in text:
            ahead = (wd - today.weekday()) % 7 or 7
            return today + timedelta(days=ahead)
    return today


def parse_time_pref(text: str) -> Optional[str]:
    if any(k in text for k in ("صبح","الصبح","بكير","صباح","الصباح")):
        return "morning"
    if any(k in text for k in ("ضهر","ظهر","بعد الضهر","بعد الظهر")):
        return "noon"
    if any(k in text for k in ("مساء","المساء","عصر","ليل","بالليل")):
        return "evening"
    return None


def _filter_by_pref(slots: list[str], pref: Optional[str]) -> list[str]:
    if not pref:
        return slots
    ranges = {"morning":(7,12), "noon":(12,17), "evening":(17,22)}
    lo, hi = ranges.get(pref, (0,24))
    filtered = [s for s in slots if lo <= int(s.split(":")[0]) < hi]
    return filtered or slots


# ── Specialty name translations (English DB names → Arabic display names) ─────

_SPEC_AR: dict[str, str] = {
    "Cardiology":       "القلب والأوعية الدموية",
    "Dermatology":      "الجلدية",
    "Neurology":        "المخ والأعصاب",
    "Orthopedics":      "جراحة العظام وعمود الفقري",
    "Pediatrics":       "طب الأطفال",
    "Gynecology":       "النساء والتوليد",
    "ENT":              "الأنف والأذن والحنجرة",
    "Ophthalmology":    "طب العيون",
    "Psychiatry":       "الطب النفسي",
    "Gastroenterology": "الجهاز الهضمي",
    "Urology":          "المسالك البولية والكلى",
    "Endocrinology":    "الغدد الصماء والسكر",
    "Pulmonology":      "الصدر والجهاز التنفسي",
    "General Surgery":  "الجراحة العامة",
    "Internal Medicine":"الباطنة والأمراض العامة",
}


def _translate_spec(name: str) -> str:
    """Return Arabic display name for a specialty; falls back to original."""
    return _SPEC_AR.get(name, name)


# ── DB queries ────────────────────────────────────────────────────────────────

def get_specialties() -> list[dict]:
    if not db: return []
    res = db.table("specializations").select("id, name").execute()
    return [
        {"id": r["id"], "name": _translate_spec(r["name"]), "name_en": r["name"]}
        for r in (res.data or [])
    ]


def get_doctors_by_specialty(specialty_id: int) -> list[dict]:
    if not db: return []
    docs = db.table("doctors").select("id,profile_id,consultation_fee,rating") \
        .eq("specialization_id", specialty_id).execute()
    if not docs.data: return []

    pids = [d["profile_id"] for d in docs.data if d.get("profile_id")]
    profiles = {}
    if pids:
        pr = db.table("profiles").select("id,full_name,avatar_url").in_("id", pids).execute()
        if pr.data:
            profiles = {p["id"]: p for p in pr.data}

    return [{
        "id":     d["id"],
        "name":   profiles.get(d.get("profile_id"), {}).get("full_name", "دكتور"),
        "fee":    d.get("consultation_fee"),
        "rating": d.get("rating"),
    } for d in docs.data]


def get_doctor_by_id(doctor_id: int) -> Optional[dict]:
    if not db: return None
    res = db.table("doctors").select("id,profile_id,consultation_fee,rating,specialization_id") \
        .eq("id", doctor_id).execute()
    if not res.data: return None
    d = res.data[0]
    name, spec_name = "دكتور", ""
    if d.get("profile_id"):
        pr = db.table("profiles").select("full_name").eq("id", d["profile_id"]).execute()
        if pr.data: name = pr.data[0].get("full_name", name)
    if d.get("specialization_id"):
        sr = db.table("specializations").select("name").eq("id", d["specialization_id"]).execute()
        if sr.data: spec_name = _translate_spec(sr.data[0].get("name", ""))
    return {"id": d["id"], "name": name, "fee": d.get("consultation_fee"),
            "rating": d.get("rating"), "specialty_name": spec_name}


def find_nearest_slots(
    doctor_id: int,
    from_date: date,
    time_pref: Optional[str] = None,
    max_days: int = 21,
    max_slots: int = 6,
) -> list[dict]:
    """Scan ahead from from_date — returns up to max_slots, ≤3 per day."""
    if not db: return []
    results, current = [], from_date

    for _ in range(max_days):
        if len(results) >= max_slots: break
        dow, date_str = current.weekday(), current.strftime("%Y-%m-%d")

        sched = db.table("doctor_schedules").select("*") \
            .eq("doctor_id", doctor_id).eq("day_of_week", dow).eq("is_active", True).execute()
        if not sched.data:
            current += timedelta(days=1); continue

        s = sched.data[0]
        def pt(ts):
            if not ts: return None
            p = str(ts).split(":")
            return datetime(current.year, current.month, current.day, int(p[0]), int(p[1]))

        s_dt, e_dt = pt(s["start_time"]), pt(s["end_time"])
        bks, bke   = pt(s.get("break_start")), pt(s.get("break_end"))
        slot_m     = int(s.get("slot_duration_minutes") or 30)

        if not s_dt or not e_dt:
            current += timedelta(days=1); continue

        all_slots, cur = [], s_dt
        while cur + timedelta(minutes=slot_m) <= e_dt:
            t = cur.time()
            if bks and bke and bks.time() <= t < bke.time():
                cur += timedelta(minutes=slot_m); continue
            if current == date.today() and cur <= datetime.now():
                cur += timedelta(minutes=slot_m); continue
            all_slots.append(cur.strftime("%H:%M"))
            cur += timedelta(minutes=slot_m)

        booked = db.table("appointments").select("scheduled_at,status") \
            .eq("doctor_id", doctor_id) \
            .gte("scheduled_at", f"{date_str}T00:00:00") \
            .lte("scheduled_at", f"{date_str}T23:59:59").execute()

        taken = set()
        for apt in (booked.data or []):
            if (apt.get("status") or "").lower() in ("cancelled","no_show"): continue
            try:
                dt_obj = datetime.fromisoformat(apt["scheduled_at"].replace("Z","+00:00"))
                taken.add(f"{dt_obj.hour:02d}:{dt_obj.minute:02d}")
            except Exception: pass

        available = _filter_by_pref([s for s in all_slots if s not in taken], time_pref)
        date_ar = fmt_date_ar(current)

        for slot_t in available[:3]:
            if len(results) >= max_slots: break
            results.append({
                "date":         date_str,
                "date_ar":      date_ar,
                "time":         slot_t,
                "display":      f"{date_ar}  •  {slot_t}",
                "datetime_iso": f"{date_str}T{slot_t}:00",
            })
        current += timedelta(days=1)

    return results


# ── Specialty matching ────────────────────────────────────────────────────────

_SPEC_KWS = {
    "قلب":    ["قلب","خفقان","قلبي","أوعية"],
    "هضمي":   ["هضمي","معدة","أمعاء","كبد","هضم"],
    "أعصاب":  ["أعصاب","مخ","عصبي","نيورو"],
    "عظام":   ["عظام","عظم","مفاصل","ظهر","ركبة","عمود فقري"],
    "صدر":    ["صدر","رئة","تنفسي","رئوي"],
    "باطنة":  ["باطنة","داخلية","باطن"],
    "جلدية":  ["جلد","جلدي","بشرة"],
    "بولية":  ["مسالك","كلى","بولي"],
    "غدد":    ["غدد","سكر","درقية","هرمون"],
    "نفسية":  ["نفسي","نفسية","قلق","اكتئاب"],
    "أذن":    ["أذن","أنف","حنجرة"],
    "عيون":   ["عين","عيون","بصر"],
    "نساء":   ["نساء","توليد","نسائي","حمل"],
    "أطفال":  ["أطفال","طفل"],
}


def match_specialty(text: str, specialties: list[dict]) -> Optional[dict]:
    text_lower = text.lower()
    for sp in specialties:
        # Check Arabic display name
        ar_name = sp.get("name", "").lower()
        if ar_name in text_lower or any(len(w) > 2 and w in text_lower for w in ar_name.split()):
            return sp
        # Check English name
        en_name = sp.get("name_en", "").lower()
        if en_name and (en_name in text_lower or any(len(w) > 3 and w in text_lower for w in en_name.split())):
            return sp
    for key, kws in _SPEC_KWS.items():
        if any(kw in text for kw in kws):
            for sp in specialties:
                ar_name = sp.get("name", "").lower()
                en_name = sp.get("name_en", "").lower()
                if key in ar_name or any(kw in ar_name for kw in kws):
                    return sp
                if any(kw in en_name for kw in kws):
                    return sp
    return None


def extract_specialty_from_ai(text: str) -> Optional[str]:
    for pat in (
        r'أنصحك تزور\s+([^.،\n]{3,50}?)\s+في',
        r'تزور\s+([^.،\n]{3,50}?)\s+في أقرب',
        r'تخصص\s+([^.،\n]{3,50}?)[\.\n،]',
    ):
        m = re.search(pat, text)
        if m: return m.group(1).strip()
    return None


# ── State machine handler ─────────────────────────────────────────────────────

def init_booking(session_history: list[dict]) -> dict:
    """Create a fresh booking state, pre-filling specialty if AI already recommended one."""
    state = {
        "active": True,
        "step": "pick_specialty",
        "specialty_id": None, "specialty_name": None,
        "specialty_doctors": [],
        "doctor_id": None, "doctor_name": None, "doctor_fee": None,
        "available_slots": [],
        "selected_slot": None,
        "reason": "",
    }
    # Try to extract specialty from the last assistant message
    for msg in reversed(session_history):
        if msg.get("role") == "assistant":
            spec_text = extract_specialty_from_ai(msg.get("content",""))
            if spec_text:
                specs = get_specialties()
                matched = match_specialty(spec_text, specs)
                if matched:
                    state["specialty_id"]   = matched["id"]
                    state["specialty_name"] = matched["name"]
                    state["step"]           = "pick_doctor"
                    state["specialty_doctors"] = get_doctors_by_specialty(matched["id"])
            break
    return state


def handle_booking_step(bs: dict, query: str) -> dict:
    """
    Advance the booking state machine one step based on user input.
    Returns a response dict: {type, ...data}
    """
    step = bs["step"]
    q = query.strip()

    # ── PICK SPECIALTY ────────────────────────────────────────────────────────
    if step == "pick_specialty":
        specs = get_specialties()
        matched = match_specialty(q, specs)
        if matched:
            bs["specialty_id"]      = matched["id"]
            bs["specialty_name"]    = matched["name"]
            bs["specialty_doctors"] = get_doctors_by_specialty(matched["id"])
            bs["step"]              = "pick_doctor"
            return {"type":"booking_step","step":"show_doctors",
                    "specialty": matched["name"], "doctors": bs["specialty_doctors"]}
        return {"type":"booking_step","step":"pick_specialty",
                "specialties": specs,
                "message": "مش عارفت أفهم التخصص، اختار من القايمة دي:"}

    # ── PICK DOCTOR ───────────────────────────────────────────────────────────
    if step == "pick_doctor":
        doctors = bs.get("specialty_doctors") or []
        doc = None

        # Try to match by number "1", "2" … or by name
        m = re.search(r'\b(\d+)\b', q)
        if m:
            idx = int(m.group(1)) - 1
            if 0 <= idx < len(doctors):
                doc = doctors[idx]

        if not doc:
            q_lower = q.lower()
            for d in doctors:
                if any(w in q_lower for w in d["name"].lower().split() if len(w) > 2):
                    doc = d; break

        if doc:
            bs["doctor_id"]   = doc["id"]
            bs["doctor_name"] = doc["name"]
            bs["doctor_fee"]  = doc.get("fee")
            bs["step"]        = "ask_time"
            return {"type":"booking_step","step":"ask_time_pref",
                    "doctor": doc, "specialty": bs["specialty_name"]}

        # No match — re-show the doctor list widget instead of plain text
        return {"type":"booking_step","step":"show_doctors",
                "specialty": bs.get("specialty_name",""),
                "doctors":   bs.get("specialty_doctors",[])}

    # ── ASK TIME ─────────────────────────────────────────────────────────────
    if step == "ask_time":
        from_date = parse_date_intent(q)
        time_pref = parse_time_pref(q)
        slots = find_nearest_slots(bs["doctor_id"], from_date, time_pref)
        bs["available_slots"] = slots
        bs["step"] = "pick_slot"

        if not slots:
            return {"type":"booking_text",
                    "message": "مفيش مواعيد متاحة في الفترة دي، جرب تقول وقت تاني."}
        return {"type":"booking_step","step":"show_slots", "slots": slots,
                "doctor_name": bs["doctor_name"], "specialty": bs["specialty_name"]}

    # ── PICK SLOT ─────────────────────────────────────────────────────────────
    if step == "pick_slot":
        slots = bs.get("available_slots", [])
        slot  = None

        m = re.search(r'\b(\d+)\b', q)
        if m:
            idx = int(m.group(1)) - 1
            if 0 <= idx < len(slots):
                slot = slots[idx]

        if not slot:
            # match by time string in the query
            for s in slots:
                if s["time"] in q or s["date_ar"].split("—")[0].strip() in q:
                    slot = s; break

        if slot:
            bs["selected_slot"] = slot
            bs["step"]          = "confirm"
            return {"type":"booking_step","step":"confirm",
                    "doctor_name": bs["doctor_name"], "doctor_fee": bs["doctor_fee"],
                    "specialty": bs["specialty_name"], "slot": slot}

        # No match — re-show the slots widget instead of plain text
        return {"type":"booking_step","step":"show_slots",
                "slots":       bs.get("available_slots",[]),
                "doctor_name": bs.get("doctor_name",""),
                "specialty":   bs.get("specialty_name","")}

    # ── CONFIRM ───────────────────────────────────────────────────────────────
    if step == "confirm":
        yes_kws = ("تأكيد","تأكد","نعم","أيوه","اوكي","ok","OK","تمام","احجز","اتفقنا","يلا")
        no_kws  = ("لا","تغيير","غير","رجوع","مش","الغ")

        if any(k in q for k in no_kws):
            bs["step"] = "pick_slot"
            return {"type":"booking_step","step":"show_slots",
                    "slots": bs["available_slots"],
                    "doctor_name": bs["doctor_name"], "specialty": bs["specialty_name"]}

        if any(k in q for k in yes_kws) or len(q) < 8:
            slot = bs["selected_slot"]
            bs["active"] = False   # close booking flow
            return {"type":"booking_ready",
                    "doctor_id":    bs["doctor_id"],
                    "scheduled_at": slot["datetime_iso"],
                    "reason":       f"استشارة {bs['specialty_name']}",
                    "summary": {
                        "doctor":   bs["doctor_name"],
                        "specialty":bs["specialty_name"],
                        "date_ar":  slot["date_ar"],
                        "time":     slot["time"],
                        "fee":      bs["doctor_fee"],
                    }}

        return {"type":"booking_text",
                "message": 'اكتب "تأكيد" لتأكيد الحجز أو "تغيير" لاختيار موعد تاني.'}

    return {"type":"booking_text","message":"حدث خطأ في الحجز، ابدأ من أول."}
