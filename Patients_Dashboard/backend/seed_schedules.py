# -*- coding: utf-8 -*-
"""
seed_schedules.py
Populates doctor_schedules for all doctors with realistic hospital timetables.
- Monday-Friday  : 09:00-17:00, break 13:00-14:00, 30-min slots
- Saturday (every 3rd doctor): 09:00-14:00, no break
Run: python seed_schedules.py
"""
from __future__ import print_function
import os
from supabase import create_client
from dotenv import load_dotenv

load_dotenv()

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_KEY = os.environ.get("SUPABASE_ANON_KEY")

if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError("Missing SUPABASE_URL / SUPABASE_ANON_KEY in .env")

db = create_client(SUPABASE_URL, SUPABASE_KEY)

print("Fetching all doctors...")
doctors_res = db.table("doctors").select("id").execute()
doctor_ids  = [d["id"] for d in (doctors_res.data or [])]
print("Found {} doctors.".format(len(doctor_ids)))

# Wipe existing schedules
print("Clearing existing doctor_schedules...")
if doctor_ids:
    db.table("doctor_schedules").delete().in_("doctor_id", doctor_ids).execute()

# day_of_week: 0=Monday ... 6=Sunday  (Python weekday() convention)
WEEKDAYS = list(range(5))   # Mon-Fri

rows = []
for idx, doc_id in enumerate(doctor_ids):
    # Mon-Fri full day with lunch break
    for day in WEEKDAYS:
        rows.append({
            "doctor_id":             doc_id,
            "day_of_week":           day,
            "start_time":            "09:00:00",
            "end_time":              "17:00:00",
            "slot_duration_minutes": 30,
            "break_start":           "13:00:00",
            "break_end":             "14:00:00",
            "is_active":             True,
        })
    # Every 3rd doctor also works Saturday morning
    if idx % 3 == 0:
        rows.append({
            "doctor_id":             doc_id,
            "day_of_week":           5,
            "start_time":            "09:00:00",
            "end_time":              "14:00:00",
            "slot_duration_minutes": 30,
            "break_start":           None,
            "break_end":             None,
            "is_active":             True,
        })

print("Inserting {} schedule rows...".format(len(rows)))
BATCH = 50
for i in range(0, len(rows), BATCH):
    db.table("doctor_schedules").insert(rows[i:i+BATCH]).execute()
    done = min(i + BATCH, len(rows))
    print("  {} / {}".format(done, len(rows)))

print("\nDone! All doctor schedules seeded.")
