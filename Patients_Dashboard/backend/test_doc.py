import os
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv("/home/medilink/medilink_prod/patients/backend/.env")

url = os.environ.get("SUPABASE_URL")
key = os.environ.get("SUPABASE_ANON_KEY")
db = create_client(url, key)

try:
    res = db.table("doctors").select("*").execute()
    print("SUCCESS:")
    print(res.data)
except Exception as e:
    print("ERROR:")
    print(e)
