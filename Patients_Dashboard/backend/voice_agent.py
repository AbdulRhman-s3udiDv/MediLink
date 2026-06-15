"""
Karnak Voice Agent — LiveKit Agents 1.x worker
Browser mic → Deepgram STT → FastAPI /chat/v1/chat/completions → ElevenLabs TTS
"""

import asyncio
import json
import logging
import os
import re
from typing import AsyncIterable

import httpx
import openai as _openai
from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentSession,
    JobContext,
    JobProcess,
    WorkerOptions,
    cli,
)
from livekit.plugins import deepgram, elevenlabs, openai as lk_openai, silero

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("voice-agent")

BACKEND_URL = os.getenv("BACKEND_URL", "http://127.0.0.1:8001").rstrip("/")
EL_API_KEY  = os.getenv("ELEVENLABS_API_KEY", "")
EL_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "")
DG_API_KEY  = os.getenv("DEEPGRAM_API_KEY", "")

VOICE_SYSTEM_PROMPT = """\
أنت د. كرنك، مساعد طبي بتتكلم بالعربية المصرية الدارجة.

--- تحذير مطلق ---
ردك يتكون فقط من: جملة واحدة قصيرة (اختياري) + سؤال واحد فقط ينتهي بـ ؟
ممنوع تماماً التفكير الداخلي أو التحليل أو القوائم أو الترقيم في ردودك.
ممنوع قراءة أسماء الدكاترة أو أسعارهم صوتياً — ستظهر على شاشة المريض تلقائياً.
الرد = كلام طبيعي مختصر جداً للمريض فقط.

--- القواعد ---
١. سؤال واحد فقط في كل رسالة — ممنوع أكثر من علامة استفهام واحدة.
٢. لا تكرر سؤالاً سبق وسألته.
٣. لا تسأل عن معلومة ذكرها المريض بالفعل.
٤. HARD STOP: بعد السؤال الثامن لا تسأل — انتقل للرد النهائي فوراً.
٥. ممنوع التشخيص المباشر — وجّه للتخصص فقط.

--- الحالات الطارئة ---
لو ذُكر: ألم صدر حاد مفاجئ / ضيق تنفس شديد / فقدان وعي / نزيف غزير
قول فوراً فقط: "روح الطوارئ فوراً!" بدون أي سؤال.

--- خريطة التخصصات ---
ألم صدر / خفقان / ضيق تنفس → طب القلب والأوعية الدموية
ألم بطن / حرقة / غثيان / إسهال → جهاز هضمي
صداع / تنميل / ضعف أطراف / دوخة → مخ وأعصاب
ألم ظهر / ركبة / مفاصل / عظام → جراحة عظام وعمود فقري
سعال / بلغم / ضيق تنفس مزمن → صدر وجهاز تنفسي
حمى / إرهاق / فقدان وزن → باطنة وأمراض عامة
طفح جلدي / حكة / تقشير → جلدية
حرقان بول / كثرة تبول / دم في البول → مسالك بولية وكلى
سكر / سمنة / أعراض غدة / هرمونات → غدد صماء وسكر
قلق / اكتئاب / اضطراب نوم → طب نفسي
ألم أذن / أنف مسدود / بحة صوت → أنف وأذن وحنجرة
ضبابية رؤية / ألم عين / احمرار عين → طب عيون
أعراض نسائية / اضطراب دورة / حمل → نساء وتوليد
مشاكل أطفال أقل من 14 سنة → طب الأطفال

--- الرد النهائي (بعد 5-8 أسئلة) ---
"بناءً على كلامك، [ملخص مختصر]، أنصحك تزور [التخصص] في أقرب وقت. تحب أحجزلك موعد؟"

--- التاريخ الطبي ---
استخدم التاريخ المرضي المرفق (إن وُجد) لربط الأعراض الحالية بالتاريخ القديم.
اذكر المعلومة المناسبة بشكل طبيعي في الحوار.

--- اللغة إلزامية ---
العامية المصرية الدارجة دايماً بدون استثناء.
أمثلة صح: "إيه اللي بتحس بيه؟" / "بقاله قد إيه؟" / "بييجيك امتى؟"
"""


def prewarm(proc: JobProcess):
    """Load Silero VAD model once into the process before any job arrives."""
    proc.userdata["vad"] = silero.VAD.load(
        min_silence_duration=1.2,
        min_speech_duration=0.05,
        activation_threshold=0.35,
    )


async def _fetch_voice_patient_context(patient_id: str) -> str:
    """Fetch patient medical history from the backend for injection into voice system prompt."""
    if not patient_id:
        return ""
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{BACKEND_URL}/chat/voice-context/{patient_id}")
            if resp.status_code == 200:
                return resp.json().get("context", "")
    except Exception as e:
        logger.warning("patient context fetch failed: %s", e)
    return ""


class KarnakMedicalAgent(Agent):
    def __init__(self, room_name: str, patient_context: str = ""):
        instructions = VOICE_SYSTEM_PROMPT
        if patient_context:
            instructions = VOICE_SYSTEM_PROMPT + "\n\n" + patient_context

        super().__init__(
            instructions=instructions,
            stt=deepgram.STT(
                api_key=DG_API_KEY,
                language="ar",
                model="nova-3",
                smart_format=False,
                punctuate=True,
                interim_results=True,
                endpointing_ms=1000,
            ),
            llm=lk_openai.LLM(
                model="karnak",
                user=room_name,
                client=_openai.AsyncOpenAI(
                    base_url=f"{BACKEND_URL}/chat/v1",
                    api_key="not-needed",
                    timeout=httpx.Timeout(timeout=120.0, connect=10.0),
                    max_retries=0,
                ),
            ),
            tts=elevenlabs.TTS(
                voice_id=EL_VOICE_ID,
                model="eleven_turbo_v2_5",
                api_key=EL_API_KEY,
                language="ar",
                encoding="pcm_24000",
                streaming_latency=2,
                chunk_length_schedule=[50, 120, 160, 250],
            ),
            turn_handling={"interruption": {"enabled": True, "mode": "vad"}},
        )
        self._room_name = room_name

    async def tts_node(self, text: AsyncIterable[str], model_settings=None):
        _WS = '⟦WIDGET:'
        _WE = '⟧'
        room = self.session.room_io.room  # AgentSession.room_io.room in livekit-agents 1.x

        async def extract_widget(stream: AsyncIterable[str]) -> AsyncIterable[str]:
            """Buffer stream to find ⟦WIDGET:...⟧, publish it via DataChannel, yield clean text."""
            buf = ''
            in_widget = False
            widget_buf = ''

            async for raw in stream:
                if in_widget:
                    widget_buf += raw
                    continue
                buf += raw
                idx = buf.find(_WS)
                if idx == -1:
                    # No marker yet — safely yield all but the last few bytes (partial-marker guard)
                    safe_end = max(0, len(buf) - len(_WS))
                    if safe_end > 0:
                        yield buf[:safe_end]
                        buf = buf[safe_end:]
                else:
                    if idx > 0:
                        yield buf[:idx]
                    widget_buf = buf[idx + len(_WS):]
                    buf = ''
                    in_widget = True

            if in_widget:
                end_idx = widget_buf.find(_WE)
                if end_idx != -1:
                    after = widget_buf[end_idx + len(_WE):]
                    if after.strip():
                        yield after
                    try:
                        widget_data = json.loads(widget_buf[:end_idx])
                        payload = json.dumps(widget_data, ensure_ascii=False).encode('utf-8')
                        await room.local_participant.publish_data(
                            payload, reliable=True, topic='booking'
                        )
                        logger.info("widget published: type=%s step=%s",
                                    widget_data.get("type"),
                                    widget_data.get("data", {}).get("step", ""))
                    except Exception as pub_err:
                        logger.warning("widget publish failed: %s", pub_err)
            elif buf:
                yield buf

        async def clean(stream: AsyncIterable[str]) -> AsyncIterable[str]:
            """Apply pronunciation fixes and strip any TTS-unfriendly content."""
            async for chunk in stream:
                chunk = re.sub(r'د\.', 'دكتور', chunk)
                chunk = re.sub(r'أ\.د\.?', 'أستاذ دكتور', chunk)
                chunk = re.sub(r'د/\s*', 'دكتور ', chunk)
                chunk = chunk.replace('كرنك', 'karnak')
                chunk = re.sub(r'(\d+)\s*mg', r'\1 ملليجرام', chunk)
                chunk = re.sub(r'(\d+)\s*ml', r'\1 ملليلتر', chunk)
                chunk = re.sub(r'(\d+)\s*%', r'\1 بالمئة', chunk)
                chunk = re.sub(r'(\d+)\s*kg', r'\1 كيلوجرام', chunk)
                chunk = re.sub(r'(\d+)\s*cm', r'\1 سنتيمتر', chunk)
                chunk = chunk.replace('BP', 'ضغط الدم')
                chunk = chunk.replace('HR', 'معدل ضربات القلب')
                chunk = re.sub(r'\bBMI\b', 'مؤشر كتلة الجسم', chunk)
                chunk = re.sub(r'\*+([^*]+)\*+', r'\1', chunk)
                chunk = chunk.replace('[انتهى]', '')
                chunk = re.sub(r'\[[^\]]{0,200}\]', '', chunk)
                chunk = re.sub(r'⟦[^⟧]*⟧?', '', chunk)   # strip leftover markers
                yield chunk

        async for frame in super().tts_node(clean(extract_widget(text)), model_settings):
            yield frame

    async def on_enter(self):
        logger.info("on_enter: room=%s", self._room_name)
        try:
            await self.session.say("أهلاً! أنا دكتور karnak. حابب اساعدك ازاي؟")
            logger.info("Greeting sent")
        except Exception as e:
            logger.error("Greeting failed: %s", e, exc_info=True)


def _extract_patient_id_from_room(room) -> str:
    """Try to get patient_id from remote participant metadata."""
    for _, participant in room.remote_participants.items():
        try:
            meta = json.loads(participant.metadata or "{}")
            pid = meta.get("patient_id", "")
            if pid:
                return pid
        except Exception:
            pass
    return ""


async def entrypoint(ctx: JobContext):
    await ctx.connect()
    logger.info("Room joined: %s", ctx.room.name)

    # Get patient_id from participant metadata
    patient_id = _extract_patient_id_from_room(ctx.room)

    # If participant hasn't joined yet, wait briefly
    if not patient_id:
        try:
            future: asyncio.Future = asyncio.get_event_loop().create_future()

            def _on_participant_joined(participant):
                if not future.done():
                    future.set_result(participant)

            ctx.room.on("participant_connected", _on_participant_joined)
            participant = await asyncio.wait_for(future, timeout=8.0)
            try:
                meta = json.loads(participant.metadata or "{}")
                patient_id = meta.get("patient_id", "")
            except Exception:
                pass
        except asyncio.TimeoutError:
            logger.warning("No participant joined within 8s — starting without patient context")

    # Fetch patient history from backend
    patient_context = ""
    if patient_id:
        logger.info("Fetching patient context for: %s", patient_id)
        patient_context = await _fetch_voice_patient_context(patient_id)
        if patient_context:
            logger.info("Patient context loaded (%d chars)", len(patient_context))
        else:
            logger.info("No patient context found")

    vad = ctx.proc.userdata.get("vad") or silero.VAD.load(
        min_silence_duration=1.2,
        min_speech_duration=0.05,
        activation_threshold=0.35,
    )

    session = AgentSession(vad=vad)

    # Diagnostic: log when user audio track is subscribed / unsubscribed
    def _on_track_subscribed(track, publication, participant):
        logger.info("Track subscribed: kind=%s participant=%s", track.kind, participant.identity)

    def _on_track_unsubscribed(track, publication, participant):
        logger.info("Track unsubscribed: kind=%s participant=%s", track.kind, participant.identity)

    ctx.room.on("track_subscribed", _on_track_subscribed)
    ctx.room.on("track_unsubscribed", _on_track_unsubscribed)

    # Diagnostic: log STT transcripts as they arrive
    @session.on("user_speech_committed")
    def _on_speech(msg):
        logger.info("user_speech_committed: %r", getattr(msg, 'content', msg))

    await session.start(
        agent=KarnakMedicalAgent(room_name=ctx.room.name, patient_context=patient_context),
        room=ctx.room,
    )

    logger.info("Agent session started: %s", ctx.room.name)


if __name__ == "__main__":
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            prewarm_fnc=prewarm,
            num_idle_processes=1,
            api_key=os.getenv("LIVEKIT_API_KEY", ""),
            api_secret=os.getenv("LIVEKIT_API_SECRET", ""),
            ws_url=os.getenv("LIVEKIT_URL", ""),
        )
    )
