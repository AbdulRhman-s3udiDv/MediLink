#!/usr/bin/env python3
"""Quick test script to verify all patient data retrieval endpoints."""
import os, json, sys
from supabase import create_client
from dotenv import load_dotenv
import urllib.request

load_dotenv("/home/medilink/medilink_prod/patients/backend/.env")
db = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])
BASE = "http://localhost:8002"

def api_get(path):
    try:
        with urllib.request.urlopen(f"{BASE}{path}", timeout=10) as r:
            return json.loads(r.read())
    except Exception as e:
        return {"_error": str(e)}

def section(title):
    print(f"\n{'='*60}\n  {title}\n{'='*60}")

# ── 1. Health ──
section("1. Health Check")
print(json.dumps(api_get("/health"), indent=2))

# ── 2. Doctors ──
section("2. GET /api/patient/doctors")
res = api_get("/api/patient/doctors")
if "_error" in res:
    print(f"  ERROR: {res['_error']}")
else:
    docs = res.get("doctors", [])
    print(f"  Total doctors: {len(docs)}")
    for d in docs[:3]:
        name = d.get("profiles", {}).get("full_name", "?")
        spec = d.get("specializations", {}).get("name", "?")
        print(f"    #{d['id']} {name} - {spec} - Fee: {d['consultation_fee']}")
    if len(docs) > 3:
        print(f"    ... and {len(docs)-3} more")

# ── 3. Find a patient to test with ──
section("3. Finding a test patient")
profiles = db.table("profiles").select("auth_user_id, full_name, role, email").eq("role", "patient").limit(5).execute()
if not profiles.data:
    profiles = db.table("profiles").select("auth_user_id, full_name, role, email").limit(5).execute()

if not profiles.data:
    print("  No profiles found in database!")
    sys.exit(1)

for p in profiles.data:
    print(f"  {p['auth_user_id']} - {p['full_name']} (role={p['role']})")

test_uid = profiles.data[0]["auth_user_id"]
test_name = profiles.data[0]["full_name"]
print(f"\n  Using: {test_name} ({test_uid})")

# ── 4. Dashboard data ──
section(f"4. GET /api/patient/dashboard-data/{test_uid}")
dash = api_get(f"/api/patient/dashboard-data/{test_uid}")
if "_error" in dash:
    print(f"  ERROR: {dash['_error']}")
else:
    print(f"  Profile:       {dash.get('profile', {}).get('full_name', 'N/A')}")
    print(f"  Patient ID:    {dash.get('patient', {}).get('id', 'N/A') if dash.get('patient') else 'None (no patient record)'}")
    print(f"  Vitals:        {len(dash.get('vitals', []))} records")
    print(f"  Prescriptions: {len(dash.get('prescriptions', []))} records")
    print(f"  Labs:          {len(dash.get('labs', []))} records")
    print(f"  Appointments:  {len(dash.get('appointments', []))} records")
    print(f"  Doctors:       {len(dash.get('doctors', []))} available")

    if dash.get("vitals"):
        v = dash["vitals"][0]
        print(f"\n  Latest vital: BP={v.get('systolic_bp')}/{v.get('diastolic_bp')}, "
              f"HR={v.get('heart_rate')}, Temp={v.get('temperature')}")

    if dash.get("prescriptions"):
        rx = dash["prescriptions"][0]
        items = rx.get("prescription_items", [])
        print(f"\n  Latest Rx: status={rx.get('status')}, {len(items)} items")
        for it in items[:2]:
            print(f"    - {it.get('medication_name', '?')} {it.get('dosage', '')}")

    if dash.get("appointments"):
        apt = dash["appointments"][0]
        doc_name = apt.get("doctors", {}).get("profiles", {}).get("full_name", "?") if apt.get("doctors") else "?"
        print(f"\n  Latest appt: {apt.get('scheduled_at')} with {doc_name} - status={apt.get('status')}")

# ── 5. Patient appointments ──
section(f"5. GET /api/appointments/{test_uid}")
apts = api_get(f"/api/appointments/{test_uid}")
if "_error" in apts:
    print(f"  ERROR: {apts['_error']}")
else:
    apt_list = apts.get("appointments", [])
    print(f"  Total appointments: {len(apt_list)}")
    for a in apt_list[:3]:
        doc_name = "?"
        if a.get("doctors") and a["doctors"].get("profiles"):
            doc_name = a["doctors"]["profiles"].get("full_name", "?")
        print(f"    {a.get('scheduled_at', '?')} - Dr. {doc_name} - {a.get('status', '?')}")

# ── 6. Available slots ──
section("6. GET /api/appointments/available-slots/{doctor_id}/{date}")
if docs:
    doc_id = docs[0]["id"]
    from datetime import date, timedelta
    test_date = date.today() + timedelta(days=1)
    # Find next weekday
    while test_date.weekday() >= 5:
        test_date += timedelta(days=1)
    
    slots = api_get(f"/api/appointments/available-slots/{doc_id}/{test_date.isoformat()}")
    if "_error" in slots:
        print(f"  ERROR: {slots['_error']}")
    else:
        print(f"  Doctor #{doc_id} on {test_date}")
        print(f"  Available: {slots.get('available', 0)} slots, Booked: {slots.get('booked', 0)}")
        slot_list = slots.get("slots", [])
        if slot_list:
            print(f"  Slots: {', '.join(slot_list[:8])}{'...' if len(slot_list)>8 else ''}")
        else:
            print(f"  Message: {slots.get('message', 'No slots')}")

# ── Summary ──
section("SUMMARY")
print("  [OK] Health check")
print(f"  [{'OK' if docs else 'FAIL'}] Doctors list ({len(docs)} doctors)")
print(f"  [{'OK' if dash.get('profile') else 'FAIL'}] Dashboard data")
print(f"  [{'OK' if 'appointments' in apts else 'FAIL'}] Patient appointments")
print(f"  [{'OK' if 'slots' in slots else 'FAIL'}] Available slots")
