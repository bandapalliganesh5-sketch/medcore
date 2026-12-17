"""MedCore - Healthcare Administrative Automation Agent (Flask + SQLite).
Administrative tool only: it does not diagnose or give medical advice."""
import csv, io, os, random, re, secrets, sqlite3, time
from datetime import date, datetime, timedelta
from functools import wraps

from flask import (Flask, Response, g, jsonify, redirect, render_template,
                   request, session)
from werkzeug.security import check_password_hash, generate_password_hash

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE, "hospital.db")
KEY_PATH = os.path.join(BASE, "secret.key")


def _secret():
    if os.environ.get("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    if not os.path.exists(KEY_PATH):
        with open(KEY_PATH, "w") as f:
            f.write(secrets.token_hex(32))
    with open(KEY_PATH) as f:
        return f.read().strip()


app = Flask(__name__)
app.config.update(
    SECRET_KEY=_secret(),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
    JSON_SORT_KEYS=False,
)

DEPARTMENTS = ["Cardiology", "Neurology", "Oncology", "Orthopedics", "Pediatrics",
               "Radiology", "General Medicine", "Emergency"]
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
METHODS = ["Cash", "Card", "UPI", "Insurance", "Bank Transfer"]
MODULES = ["dashboard", "patients", "doctors", "appointments", "billing",
           "assistant", "reports", "settings"]

# r = read, w = create/update, d = delete
PERMS = {
    "admin": {m: "rwd" for m in MODULES},
    "staff": {"dashboard": "r", "patients": "rw", "doctors": "r", "appointments": "rwd",
              "billing": "rw", "assistant": "r", "reports": "r", "settings": "r"},
    "doctor": {"dashboard": "r", "patients": "r", "doctors": "r", "appointments": "rw",
               "billing": "", "assistant": "r", "reports": "r", "settings": "r"},
}
NAV = [("/", "dashboard", "Dashboard", "home"), ("/patients", "patients", "Patients", "users"),
       ("/doctors", "doctors", "Doctors", "user"), ("/appointments", "appointments", "Appointments", "calendar"),
       ("/billing", "billing", "Billing", "file"), ("/assistant", "assistant", "AI Assistant", "spark"),
       ("/reports", "reports", "Reports", "chart"), ("/settings", "settings", "Settings", "sliders")]

# --------------------------------------------------------------------- database
SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, full_name TEXT NOT NULL,
  role TEXT NOT NULL, password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS patients(id INTEGER PRIMARY KEY, code TEXT, name TEXT NOT NULL, age INTEGER NOT NULL,
  gender TEXT NOT NULL, phone TEXT NOT NULL, email TEXT DEFAULT '', blood_group TEXT DEFAULT '', address TEXT DEFAULT '',
  notes TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'Outpatient', department TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS doctors(id INTEGER PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL,
  specialization TEXT DEFAULT '', phone TEXT DEFAULT '', email TEXT DEFAULT '', availability TEXT NOT NULL DEFAULT 'Mon,Tue,Wed,Thu,Fri',
  shift_start TEXT NOT NULL DEFAULT '09:00', shift_end TEXT NOT NULL DEFAULT '17:00',
  status TEXT NOT NULL DEFAULT 'Available', fee REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS appointments(id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
  date TEXT NOT NULL, time TEXT NOT NULL, reason TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'Scheduled',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS bills(id INTEGER PRIMARY KEY, invoice_no TEXT,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE, items TEXT NOT NULL,
  subtotal REAL NOT NULL, tax_pct REAL NOT NULL DEFAULT 0, tax REAL NOT NULL, discount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL, paid REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'Unpaid',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  amount REAL NOT NULL, method TEXT NOT NULL, paid_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, user_name TEXT, action TEXT NOT NULL, detail TEXT DEFAULT '',
  at TEXT NOT NULL DEFAULT (datetime('now','localtime')));
"""


def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db


@app.teardown_appcontext
def close_db(_):
    d = g.pop("db", None)
    if d:
        d.close()


def rows(sql, a=()):
    return [dict(r) for r in db().execute(sql, a).fetchall()]


def row(sql, a=()):
    r = db().execute(sql, a).fetchone()
    return dict(r) if r else None


def val(sql, a=()):
    r = db().execute(sql, a).fetchone()
    return (r[0] or 0) if r else 0


def run(sql, a=()):
    cur = db().execute(sql, a)
    db().commit()
    return cur


def settings():
    s = {r["key"]: r["value"] for r in rows("select * from settings")}
    return {"hospital_name": s.get("hospital_name", "MedCore General Hospital"),
            "total_beds": int(s.get("total_beds", 40)), "currency": s.get("currency", "₹"),
            "tax_default": float(s.get("tax_default", 5))}


def audit(action, detail=""):
    u = current_user()
    run("insert into audit(user_name,action,detail) values(?,?,?)",
        (u["full_name"] if u else "system", action, detail))


# --------------------------------------------------------------------- validation
class ValidationError(Exception):
    def __init__(self, fields):
        self.fields = fields


class Conflict(Exception):
    pass


class Bad(ValueError):
    pass


EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
PHONE = re.compile(r"^\+?[\d\s\-()]{7,18}$")


def clean(data, spec):
    out, errs = {}, {}
    for f, r in spec.items():
        raw = data.get(f)
        if isinstance(raw, str):
            raw = raw.strip()
        t = r["t"]
        if raw in (None, "", []):
            if r.get("req"):
                errs[f] = "This field is required."
            else:
                out[f] = r.get("default", None if t in ("int", "float") else "")
            continue
        try:
            if t in ("str", "email", "phone"):
                raw = str(raw)
                if len(raw) > r.get("max", 120):
                    raise Bad(f"Use {r.get('max', 120)} characters or fewer.")
                if t == "email" and not EMAIL.match(raw):
                    raise Bad("Enter a valid email address.")
                if t == "phone" and not PHONE.match(raw):
                    raise Bad("Enter a valid phone number.")
                out[f] = raw
            elif t in ("int", "float"):
                x = int(raw) if t == "int" else float(raw)
                if "min" in r and x < r["min"]:
                    raise Bad(f"Must be at least {r['min']}.")
                if "max" in r and x > r["max"]:
                    raise Bad(f"Must be at most {r['max']}.")
                out[f] = x
            elif t == "enum":
                if raw not in r["choices"]:
                    raise Bad("Choose a valid option.")
                out[f] = raw
            elif t == "date":
                datetime.strptime(str(raw), "%Y-%m-%d")
                out[f] = str(raw)
            elif t == "time":
                datetime.strptime(str(raw), "%H:%M")
                out[f] = str(raw)
            elif t == "days":
                lst = raw.split(",") if isinstance(raw, str) else raw
                if not lst or any(x not in DAYS for x in lst):
                    raise Bad("Pick at least one valid day.")
                out[f] = ",".join(d for d in DAYS if d in lst)
        except Bad as e:
            errs[f] = str(e)
        except (ValueError, TypeError):
            errs[f] = "Enter a valid value."
    if errs:
        raise ValidationError(errs)
    return out


# --------------------------------------------------------------------- auth helpers
def current_user():
    if "user" in g:
        return g.user
    g.user = None
    uid = session.get("uid")
    if uid:
        g.user = row("select id,username,full_name,role from users where id=? and active=1", (uid,))
    return g.user


def api(module, need="r"):
    def deco(fn):
        @wraps(fn)
        def w(*a, **k):
            u = current_user()
            if not u:
                return jsonify(error="Your session ended. Sign in again."), 401
            if need not in PERMS[u["role"]].get(module, ""):
                return jsonify(error="Your role doesn't allow this action."), 403
            if request.method not in ("GET", "HEAD"):
                if not secrets.compare_digest(request.headers.get("X-CSRF-Token", ""), session.get("csrf", "")):
                    return jsonify(error="Security token expired. Refresh the page."), 400
            try:
                return fn(*a, **k)
            except ValidationError as e:
                return jsonify(error="Please correct the highlighted fields.", fields=e.fields), 400
            except Conflict as e:
                return jsonify(error=str(e)), 409
        return w
    return deco


def body():
    return request.get_json(silent=True) or {}


@app.after_request
def headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "same-origin"
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


FAILS = {}


@app.post("/api/login")
def login():
    d = body()
    uname = str(d.get("username", "")).strip().lower()
    key = (request.remote_addr, uname)
    cnt, until = FAILS.get(key, (0, 0))
    if cnt >= 5 and time.time() < until:
        return jsonify(error="Too many attempts. Try again in a few minutes."), 429
    if time.time() >= until:
        cnt = 0
    user = row("select * from users where username=? and active=1", (uname,))
    if not user or not check_password_hash(user["password_hash"], str(d.get("password", ""))):
        FAILS[key] = (cnt + 1, time.time() + 300)
        return jsonify(error="Incorrect username or password."), 401
    FAILS.pop(key, None)
    session.clear()
    session.permanent = True
    session["uid"] = user["id"]
    session["csrf"] = secrets.token_hex(16)
    audit("Signed in", user["role"])
    return jsonify(ok=True)


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


# --------------------------------------------------------------------- pages
@app.context_processor
def ctx():
    u = current_user()
    if not u:
        return {}
    s = settings()
    perms = PERMS[u["role"]]
    return {"user": u, "nav": [n for n in NAV if "r" in perms.get(n[1], "")], "hospital": s["hospital_name"],
            "app_ctx": {"role": u["role"], "name": u["full_name"], "csrf": session.get("csrf"),
                        "currency": s["currency"], "taxDefault": s["tax_default"], "can": perms,
                        "departments": DEPARTMENTS, "methods": METHODS, "blood": BLOOD, "days": DAYS}}


def page(module, template, title):
    if not current_user():
        return redirect("/login")
    if "r" not in PERMS[current_user()["role"]].get(module, ""):
        return redirect("/")
    return render_template(template, title=title, active=module)


@app.get("/login")
def login_page():
    if current_user():
        return redirect("/")
    return render_template("login.html")


@app.get("/")
def dashboard():
    return page("dashboard", "dashboard.html", "Dashboard")


for _path, _mod, _label, _ in NAV[1:]:
    app.add_url_rule(_path, f"page_{_mod}", (lambda m, l: lambda: page(m, f"{m}.html", l))(_mod, _label))


# --------------------------------------------------------------------- patients
PATIENT = {
    "name": dict(t="str", req=1, max=80), "age": dict(t="int", req=1, min=0, max=120),
    "gender": dict(t="enum", req=1, choices=["Male", "Female", "Other"]),
    "phone": dict(t="phone", req=1), "email": dict(t="email"),
    "blood_group": dict(t="enum", choices=BLOOD), "address": dict(t="str", max=200),
    "notes": dict(t="str", max=300), "status": dict(t="enum", choices=["Outpatient", "Admitted", "Discharged"], default="Outpatient"),
    "department": dict(t="enum", choices=DEPARTMENTS),
}


@app.get("/api/patients")
@api("patients")
def patients_list():
    q, st = request.args.get("q", "").strip(), request.args.get("status", "")
    sql, a = "select * from patients where 1=1", []
    if q:
        sql += " and (name like ? or code like ? or phone like ? or email like ?)"
        a += [f"%{q}%"] * 4
    if st:
        sql += " and status=?"
        a.append(st)
    return jsonify(rows(sql + " order by id desc limit 500", a))


@app.post("/api/patients")
@api("patients", "w")
def patient_add():
    d = clean(body(), PATIENT)
    cur = run("insert into patients(name,age,gender,phone,email,blood_group,address,notes,status,department) values(?,?,?,?,?,?,?,?,?,?)",
              [d[k] for k in ("name", "age", "gender", "phone", "email", "blood_group", "address", "notes", "status", "department")])
    run("update patients set code=? where id=?", (f"PT-{cur.lastrowid:04d}", cur.lastrowid))
    audit("Registered patient", d["name"])
    return jsonify(row("select * from patients where id=?", (cur.lastrowid,))), 201


@app.get("/api/patients/<int:pid>")
@api("patients")
def patient_get(pid):
    p = row("select * from patients where id=?", (pid,))
    if not p:
        return jsonify(error="Patient not found."), 404
    p["appointments"] = rows("""select a.*, d.name doctor_name, d.department from appointments a
        join doctors d on d.id=a.doctor_id where patient_id=? order by date desc, time desc""", (pid,))
    if "r" in PERMS[current_user()["role"]]["billing"]:
        p["bills"] = rows("select id,invoice_no,total,paid,status,created_at from bills where patient_id=? order by id desc", (pid,))
    return jsonify(p)


@app.put("/api/patients/<int:pid>")
@api("patients", "w")
def patient_edit(pid):
    old = row("select * from patients where id=?", (pid,))
    if not old:
        return jsonify(error="Patient not found."), 404
    d = clean({**old, **body()}, PATIENT)
    run("update patients set name=?,age=?,gender=?,phone=?,email=?,blood_group=?,address=?,notes=?,status=?,department=? where id=?",
        [d[k] for k in ("name", "age", "gender", "phone", "email", "blood_group", "address", "notes", "status", "department")] + [pid])
    audit("Updated patient", d["name"])
    return jsonify(row("select * from patients where id=?", (pid,)))


@app.delete("/api/patients/<int:pid>")
@api("patients", "d")
def patient_del(pid):
    p = row("select name from patients where id=?", (pid,))
    if not p:
        return jsonify(error="Patient not found."), 404
    run("delete from patients where id=?", (pid,))
    audit("Deleted patient record", p["name"])
    return jsonify(ok=True)


# --------------------------------------------------------------------- doctors
DOCTOR = {
    "name": dict(t="str", req=1, max=80), "department": dict(t="enum", req=1, choices=DEPARTMENTS),
    "specialization": dict(t="str", max=80), "phone": dict(t="phone"), "email": dict(t="email"),
    "availability": dict(t="days", req=1), "shift_start": dict(t="time", req=1), "shift_end": dict(t="time", req=1),
    "status": dict(t="enum", choices=["Available", "On Leave"], default="Available"),
    "fee": dict(t="float", min=0, max=100000, default=0),
}
DKEYS = ("name", "department", "specialization", "phone", "email", "availability", "shift_start", "shift_end", "status", "fee")


def doctor_check(d):
    if d["shift_end"] <= d["shift_start"]:
        raise ValidationError({"shift_end": "Shift must end after it starts."})


@app.get("/api/doctors")
@api("doctors")
def doctors_list():
    q, dep = request.args.get("q", "").strip(), request.args.get("department", "")
    sql, a = """select d.*, (select count(*) from appointments where doctor_id=d.id and date=? and status!='Cancelled') today_count
                from doctors d where 1=1""", [date.today().isoformat()]
    if q:
        sql += " and (name like ? or specialization like ?)"
        a += [f"%{q}%"] * 2
    if dep:
        sql += " and department=?"
        a.append(dep)
    return jsonify(rows(sql + " order by name", a))


@app.post("/api/doctors")
@api("doctors", "w")
def doctor_add():
    d = clean(body(), DOCTOR)
    doctor_check(d)
    cur = run(f"insert into doctors({','.join(DKEYS)}) values({','.join('?' * len(DKEYS))})", [d["fee"] if k == "fee" and d["fee"] is not None else (d[k] if d[k] is not None else 0) for k in DKEYS])
    audit("Added doctor", d["name"])
    return jsonify(row("select * from doctors where id=?", (cur.lastrowid,))), 201


@app.put("/api/doctors/<int:did>")
@api("doctors", "w")
def doctor_edit(did):
    old = row("select * from doctors where id=?", (did,))
    if not old:
        return jsonify(error="Doctor not found."), 404
    d = clean({**old, **body()}, DOCTOR)
    doctor_check(d)
    run(f"update doctors set {','.join(k + '=?' for k in DKEYS)} where id=?",
        [d[k] if d[k] is not None else 0 for k in DKEYS] + [did])
    audit("Updated doctor", d["name"])
    return jsonify(row("select * from doctors where id=?", (did,)))


@app.delete("/api/doctors/<int:did>")
@api("doctors", "d")
def doctor_del(did):
    doc = row("select name from doctors where id=?", (did,))
    if not doc:
        return jsonify(error="Doctor not found."), 404
    n = val("select count(*) from appointments where doctor_id=? and status='Scheduled' and date>=?", (did, date.today().isoformat()))
    if n:
        raise Conflict(f"{doc['name']} has {n} upcoming appointment(s). Cancel or reassign them first.")
    run("delete from doctors where id=?", (did,))
    audit("Removed doctor", doc["name"])
    return jsonify(ok=True)


def slots(doc):
    s = datetime.strptime(doc["shift_start"], "%H:%M")
    e = datetime.strptime(doc["shift_end"], "%H:%M")
    out = []
    while s < e:
        out.append(s.strftime("%H:%M"))
        s += timedelta(minutes=30)
    return out


@app.get("/api/doctors/<int:did>/availability")
@api("doctors")
def doctor_avail(did):
    doc = row("select * from doctors where id=?", (did,))
    d = request.args.get("date", date.today().isoformat())
    try:
        wd = datetime.strptime(d, "%Y-%m-%d").strftime("%a")
    except ValueError:
        return jsonify(error="Invalid date."), 400
    if not doc:
        return jsonify(error="Doctor not found."), 404
    working = doc["status"] == "Available" and wd in doc["availability"].split(",")
    booked = [r["time"] for r in rows("select time from appointments where doctor_id=? and date=? and status!='Cancelled' and id!=?",
                                      (did, d, int(request.args.get("exclude", 0) or 0)))]
    free = [t for t in slots(doc) if t not in booked] if working else []
    if d == date.today().isoformat():
        now = datetime.now().strftime("%H:%M")
        free = [t for t in free if t > now]
    return jsonify(working=working, weekday=wd, booked=booked, free=free, status=doc["status"])


# --------------------------------------------------------------------- appointments
APPT = {
    "patient_id": dict(t="int", req=1), "doctor_id": dict(t="int", req=1), "date": dict(t="date", req=1),
    "time": dict(t="time", req=1), "reason": dict(t="str", max=200),
    "status": dict(t="enum", choices=["Scheduled", "Completed", "Cancelled"], default="Scheduled"),
}


def check_slot(doc, d, t, exclude=0):
    if doc["status"] != "Available":
        raise Conflict(f"{doc['name']} is on leave.")
    wd = datetime.strptime(d, "%Y-%m-%d").strftime("%a")
    if wd not in doc["availability"].split(","):
        raise Conflict(f"{doc['name']} doesn't see patients on {wd}.")
    if t not in slots(doc):
        raise Conflict(f"Pick a 30-minute slot between {doc['shift_start']} and {doc['shift_end']}.")
    if d < date.today().isoformat() or (d == date.today().isoformat() and t <= datetime.now().strftime("%H:%M")):
        raise Conflict("That time has already passed.")
    if row("select id from appointments where doctor_id=? and date=? and time=? and status!='Cancelled' and id!=?", (doc["id"], d, t, exclude)):
        raise Conflict("That slot is already booked for this doctor.")


def appt_validate(data, exclude=0, old=None):
    d = clean(data, APPT)
    if not row("select id from patients where id=?", (d["patient_id"],)):
        raise ValidationError({"patient_id": "Patient not found."})
    doc = row("select * from doctors where id=?", (d["doctor_id"],))
    if not doc:
        raise ValidationError({"doctor_id": "Doctor not found."})
    moved = not old or any(str(old[k]) != str(d[k]) for k in ("doctor_id", "date", "time")) or old["status"] != "Scheduled"
    if d["status"] == "Scheduled" and moved:
        check_slot(doc, d["date"], d["time"], exclude)
    return d, doc


AKEYS = ("patient_id", "doctor_id", "date", "time", "reason", "status")
ASQL = """select a.*, p.name patient_name, p.code patient_code, d.name doctor_name, d.department
          from appointments a join patients p on p.id=a.patient_id join doctors d on d.id=a.doctor_id"""


@app.get("/api/appointments")
@api("appointments")
def appts_list():
    sql, a = ASQL + " where 1=1", []
    q, st, when, doc = (request.args.get(k, "").strip() for k in ("q", "status", "when", "doctor_id"))
    today = date.today().isoformat()
    if q:
        sql += " and (p.name like ? or d.name like ? or a.reason like ?)"
        a += [f"%{q}%"] * 3
    if st:
        sql += " and a.status=?"
        a.append(st)
    if doc.isdigit():
        sql += " and a.doctor_id=?"
        a.append(int(doc))
    if when == "today":
        sql += " and a.date=?"
        a.append(today)
    elif when == "upcoming":
        sql += " and a.date>=? and a.status='Scheduled'"
        a.append(today)
    elif when == "history":
        sql += " and (a.date<? or a.status!='Scheduled')"
        a.append(today)
    order = " order by a.date asc, a.time asc" if when == "upcoming" else " order by a.date desc, a.time desc"
    return jsonify(rows(sql + order + " limit 500", a))


@app.post("/api/appointments")
@api("appointments", "w")
def appt_add():
    d, doc = appt_validate(body())
    cur = run("insert into appointments(patient_id,doctor_id,date,time,reason,status) values(?,?,?,?,?,?)", [d[k] for k in AKEYS])
    audit("Booked appointment", f"{doc['name']} on {d['date']} {d['time']}")
    return jsonify(row(ASQL + " where a.id=?", (cur.lastrowid,))), 201


@app.put("/api/appointments/<int:aid>")
@api("appointments", "w")
def appt_edit(aid):
    old = row("select * from appointments where id=?", (aid,))
    if not old:
        return jsonify(error="Appointment not found."), 404
    d, doc = appt_validate({**old, **body()}, aid, old)
    run("update appointments set patient_id=?,doctor_id=?,date=?,time=?,reason=?,status=? where id=?", [d[k] for k in AKEYS] + [aid])
    audit(f"Appointment {d['status'].lower()}" if d["status"] != old["status"] else "Updated appointment", f"{doc['name']} on {d['date']} {d['time']}")
    return jsonify(row(ASQL + " where a.id=?", (aid,)))


@app.delete("/api/appointments/<int:aid>")
@api("appointments", "d")
def appt_del(aid):
    if not row("select id from appointments where id=?", (aid,)):
        return jsonify(error="Appointment not found."), 404
    run("delete from appointments where id=?", (aid,))
    audit("Deleted appointment", f"#{aid}")
    return jsonify(ok=True)


# --------------------------------------------------------------------- billing
def money(x):
    return round(float(x) + 1e-9, 2)


@app.get("/api/bills")
@api("billing")
def bills_list():
    sql, a = "select b.*, p.name patient_name, p.code patient_code from bills b join patients p on p.id=b.patient_id where 1=1", []
    q, st = request.args.get("q", "").strip(), request.args.get("status", "")
    if q:
        sql += " and (p.name like ? or b.invoice_no like ?)"
        a += [f"%{q}%"] * 2
    if st:
        sql += " and b.status=?"
        a.append(st)
    return jsonify(rows(sql + " order by b.id desc limit 500", a))


@app.post("/api/bills")
@api("billing", "w")
def bill_add():
    import json
    d = body()
    meta = clean(d, {"patient_id": dict(t="int", req=1), "tax_pct": dict(t="float", min=0, max=40, default=0),
                     "discount": dict(t="float", min=0, default=0)})
    if not row("select id from patients where id=?", (meta["patient_id"],)):
        raise ValidationError({"patient_id": "Patient not found."})
    items, raw = [], d.get("items") or []
    if not isinstance(raw, list) or not raw or len(raw) > 25:
        raise ValidationError({"items": "Add between 1 and 25 line items."})
    for i, it in enumerate(raw):
        try:
            c = clean(it if isinstance(it, dict) else {}, {"desc": dict(t="str", req=1, max=100),
                      "qty": dict(t="int", req=1, min=1, max=999), "price": dict(t="float", req=1, min=0, max=1000000)})
        except ValidationError:
            raise ValidationError({"items": f"Line {i + 1}: enter a description, quantity (1+) and price (0+)."})
        items.append(c)
    sub = money(sum(i["qty"] * i["price"] for i in items))
    disc = money(meta["discount"] or 0)
    if disc > sub:
        raise ValidationError({"discount": "Discount can't exceed the subtotal."})
    pct = meta["tax_pct"] or 0
    tax = money((sub - disc) * pct / 100)
    total = money(sub - disc + tax)
    cur = run("insert into bills(patient_id,items,subtotal,tax_pct,tax,discount,total,status) values(?,?,?,?,?,?,?,'Unpaid')",
              (meta["patient_id"], json.dumps(items), sub, pct, tax, disc, total))
    run("update bills set invoice_no=? where id=?", (f"INV-{date.today().year}-{cur.lastrowid:04d}", cur.lastrowid))
    audit("Generated bill", f"INV #{cur.lastrowid} total {total}")
    return jsonify(bill_detail(cur.lastrowid)), 201


def bill_detail(bid):
    import json
    b = row("select b.*, p.name patient_name, p.code patient_code, p.phone patient_phone from bills b join patients p on p.id=b.patient_id where b.id=?", (bid,))
    if b:
        b["items"] = json.loads(b["items"])
        b["payments"] = rows("select * from payments where bill_id=? order by id", (bid,))
        b["balance"] = money(b["total"] - b["paid"])
    return b


@app.get("/api/bills/<int:bid>")
@api("billing")
def bill_get(bid):
    b = bill_detail(bid)
    return (jsonify(b), 200) if b else (jsonify(error="Bill not found."), 404)


@app.post("/api/bills/<int:bid>/pay")
@api("billing", "w")
def bill_pay(bid):
    b = row("select * from bills where id=?", (bid,))
    if not b:
        return jsonify(error="Bill not found."), 404
    d = clean(body(), {"amount": dict(t="float", req=1, min=0.01), "method": dict(t="enum", req=1, choices=METHODS)})
    balance = money(b["total"] - b["paid"])
    if d["amount"] > balance + 0.001:
        raise ValidationError({"amount": f"Amount exceeds the balance of {balance:,.2f}."})
    paid = money(b["paid"] + d["amount"])
    status = "Paid" if paid >= b["total"] - 0.001 else "Partial"
    run("insert into payments(bill_id,amount,method) values(?,?,?)", (bid, d["amount"], d["method"]))
    run("update bills set paid=?, status=? where id=?", (paid, status, bid))
    audit("Payment received", f"{b['invoice_no']} amount {d['amount']:.2f} via {d['method']}")
    return jsonify(bill_detail(bid))


@app.delete("/api/bills/<int:bid>")
@api("billing", "d")
def bill_del(bid):
    if not row("select id from bills where id=?", (bid,)):
        return jsonify(error="Bill not found."), 404
    run("delete from bills where id=?", (bid,))
    audit("Deleted bill", f"#{bid}")
    return jsonify(ok=True)


@app.get("/api/payments")
@api("billing")
def payments_list():
    return jsonify(rows("""select y.*, b.invoice_no, p.name patient_name from payments y join bills b on b.id=y.bill_id
                           join patients p on p.id=b.patient_id order by y.id desc limit 300"""))


# --------------------------------------------------------------------- analytics
def last_days(n):
    t = date.today()
    return [(t - timedelta(days=i)).isoformat() for i in range(n - 1, -1, -1)]


def insights():
    t = date.today()
    d30, today = (t - timedelta(days=29)).isoformat(), t.isoformat()
    s, out = settings(), []
    done = val("select count(*) from appointments where date between ? and ? and status='Completed'", (d30, today))
    canc = val("select count(*) from appointments where date between ? and ? and status='Cancelled'", (d30, today))
    if done + canc:
        rate = round(canc * 100 / (done + canc))
        out.append(dict(title="Cancellations", tone="warn" if rate > 20 else "ok",
                        text=f"{rate}% of closed appointments in the last 30 days were cancelled ({canc} of {done + canc})."
                             + (" Consider reminder calls the day before." if rate > 20 else " That is within a healthy range.")))
    busy = row("""select d.department dep, count(*) c from appointments a join doctors d on d.id=a.doctor_id
                  where a.date>=? and a.status!='Cancelled' group by d.department order by c desc limit 1""", (d30,))
    if busy:
        out.append(dict(title="Busiest department", tone="info", text=f"{busy['dep']} handled {busy['c']} appointments in the last 30 days."))
    adm = val("select count(*) from patients where status='Admitted'")
    occ = round(adm * 100 / max(s["total_beds"], 1))
    out.append(dict(title="Bed occupancy", tone="warn" if occ >= 85 else "ok", text=f"{adm} of {s['total_beds']} beds are occupied ({occ}%)."))
    due = val("select sum(total-paid) from bills where status!='Paid'")
    n_due = val("select count(*) from bills where status!='Paid'")
    if n_due:
        out.append(dict(title="Outstanding payments", tone="warn", text=f"{n_due} bills are open with {s['currency']}{due:,.2f} still to collect."))
    tom = val("select count(*) from appointments where date=? and status='Scheduled'", ((t + timedelta(days=1)).isoformat(),))
    out.append(dict(title="Tomorrow", tone="info", text=f"{tom} appointment(s) are scheduled for tomorrow."))
    return out


@app.get("/api/stats")
@api("dashboard")
def stats():
    s, today = settings(), date.today()
    t = today.isoformat()
    admitted = val("select count(*) from patients where status='Admitted'")
    months = []
    y, m = today.year, today.month
    for _ in range(6):
        months.append(f"{y}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    months.reverse()
    mp = {r["k"]: r["c"] for r in rows("select substr(created_at,1,7) k, count(*) c from patients group by k")}
    days = last_days(14)
    ap = {}
    for r in rows("select date, status, count(*) c from appointments where date>=? and date<=? group by date,status", (days[0], days[-1])):
        ap.setdefault(r["status"], {})[r["date"]] = r["c"]
    d7 = last_days(7)
    rv = {r["k"]: r["c"] for r in rows("select substr(paid_at,1,10) k, sum(amount) c from payments where substr(paid_at,1,10)>=? group by k", (d7[0],))}
    nxt = rows(ASQL + " where a.date=? and a.status='Scheduled' and a.time>=? order by a.time limit 4", (t, datetime.now().strftime("%H:%M")))
    if not nxt:
        nxt = rows(ASQL + " where a.date>? and a.status='Scheduled' order by a.date, a.time limit 4", (t,))
    return jsonify(
        patients=val("select count(*) from patients"), doctors=val("select count(*) from doctors"),
        doctors_available=val("select count(*) from doctors where status='Available'"),
        appts_today=val("select count(*) from appointments where date=? and status!='Cancelled'", (t,)),
        appts_done=val("select count(*) from appointments where date=? and status='Completed'", (t,)),
        beds_total=s["total_beds"], beds_occupied=admitted, beds_available=max(s["total_beds"] - admitted, 0),
        revenue=money(val("select sum(amount) from payments")),
        revenue_month=money(val("select sum(amount) from payments where substr(paid_at,1,7)=?", (t[:7],))),
        outstanding=money(val("select sum(total-paid) from bills")),
        patients_monthly=dict(labels=months, values=[mp.get(k, 0) for k in months]),
        patients_status={r["status"]: r["c"] for r in rows("select status, count(*) c from patients group by status")},
        appts_series=dict(labels=days, completed=[ap.get("Completed", {}).get(x, 0) for x in days],
                          scheduled=[ap.get("Scheduled", {}).get(x, 0) for x in days],
                          cancelled=[ap.get("Cancelled", {}).get(x, 0) for x in days]),
        revenue_series=dict(labels=d7, values=[money(rv.get(x, 0)) for x in d7]),
        activities=rows("select * from audit order by id desc limit 8"),
        next_appointments=nxt, insights=insights())


def period_range(p):
    t = date.today()
    return {"daily": (t, t), "weekly": (t - timedelta(days=6), t)}.get(p, (t - timedelta(days=29), t))


def report_data(p):
    p = p if p in ("daily", "weekly", "monthly") else "weekly"
    s, e = period_range(p)
    S, E = s.isoformat(), e.isoformat()
    cur = settings()["currency"]
    if p == "daily":
        labels = [f"{h:02d}:00" for h in range(8, 21)]
        ap = {r["k"]: r["c"] for r in rows("select substr(time,1,2)||':00' k, count(*) c from appointments where date=? and status!='Cancelled' group by k", (S,))}
        rv = {r["k"]: r["c"] for r in rows("select substr(paid_at,12,2)||':00' k, sum(amount) c from payments where substr(paid_at,1,10)=? group by k", (S,))}
        pt = {}
    else:
        labels = [(s + timedelta(days=i)).isoformat() for i in range((e - s).days + 1)]
        ap = {r["k"]: r["c"] for r in rows("select date k, count(*) c from appointments where date between ? and ? and status!='Cancelled' group by k", (S, E))}
        rv = {r["k"]: r["c"] for r in rows("select substr(paid_at,1,10) k, sum(amount) c from payments where substr(paid_at,1,10) between ? and ? group by k", (S, E))}
        pt = {r["k"]: r["c"] for r in rows("select substr(created_at,1,10) k, count(*) c from patients where substr(created_at,1,10) between ? and ? group by k", (S, E))}
    by = {r["status"]: r["c"] for r in rows("select status, count(*) c from appointments where date between ? and ? group by status", (S, E))}
    newp = val("select count(*) from patients where substr(created_at,1,10) between ? and ?", (S, E))
    billed = money(val("select sum(total) from bills where substr(created_at,1,10) between ? and ?", (S, E)))
    collected = money(val("select sum(amount) from payments where substr(paid_at,1,10) between ? and ?", (S, E)))
    outstanding = money(val("select sum(total-paid) from bills where substr(created_at,1,10) between ? and ?", (S, E)))
    deps = rows("""select d.department, count(*) appointments from appointments a join doctors d on d.id=a.doctor_id
                   where a.date between ? and ? and a.status!='Cancelled' group by d.department order by appointments desc""", (S, E))
    top = rows("""select d.name, d.department, count(*) appointments from appointments a join doctors d on d.id=a.doctor_id
                  where a.date between ? and ? and a.status!='Cancelled' group by d.id order by appointments desc limit 5""", (S, E))
    total = sum(by.values())
    label = {"daily": "Today", "weekly": "Last 7 days", "monthly": "Last 30 days"}[p]
    text = (f"{label} ({S} to {E}): {total} appointments - {by.get('Completed', 0)} completed, {by.get('Scheduled', 0)} scheduled, "
            f"{by.get('Cancelled', 0)} cancelled. {newp} new patient(s) registered. Billed {cur}{billed:,.2f}, collected {cur}{collected:,.2f}, "
            f"outstanding {cur}{outstanding:,.2f}.")
    if deps:
        text += f" {deps[0]['department']} was the busiest department with {deps[0]['appointments']} appointments."
    if total == 0:
        text += " No activity was recorded in this period."
    return dict(period=p, label=label, start=S, end=E, new_patients=newp, appointments=dict(total=total, **by),
                billed=billed, collected=collected, outstanding=outstanding, departments=deps, top_doctors=top,
                series=dict(labels=labels, appointments=[ap.get(x, 0) for x in labels],
                            revenue=[money(rv.get(x, 0)) for x in labels], patients=[pt.get(x, 0) for x in labels]),
                summary=text, generated_at=datetime.now().strftime("%Y-%m-%d %H:%M"))


@app.get("/api/reports")
@api("reports")
def reports():
    return jsonify(report_data(request.args.get("period", "weekly")))


@app.get("/api/reports/export")
@api("reports")
def reports_export():
    r = report_data(request.args.get("period", "weekly"))
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["MedCore report", r["label"], r["start"], r["end"]])
    w.writerow(["New patients", r["new_patients"]])
    w.writerow(["Appointments", r["appointments"]["total"]])
    w.writerow(["Billed", r["billed"]])
    w.writerow(["Collected", r["collected"]])
    w.writerow(["Outstanding", r["outstanding"]])
    w.writerow([])
    w.writerow(["Period", "Appointments", "Revenue collected", "New patients"])
    for i, l in enumerate(r["series"]["labels"]):
        w.writerow([l, r["series"]["appointments"][i], r["series"]["revenue"][i], r["series"]["patients"][i]])
    audit("Exported report", r["period"])
    return Response(buf.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=medcore-{r['period']}-report.csv"})


# --------------------------------------------------------------------- AI assistant (local, rule-based)
SUGGEST = ["Give me today's overview", "How many appointments are today?", "Which doctors are available today?",
           "Show unpaid bills", "Weekly report", "How many beds are free?"]
MEDICAL = ("diagnos", "symptom", "prescri", "dosage", "dose", "treat my", "cure", "what disease", "medicine for", "medication for")


def assistant_reply(msg):
    m, s, t = msg.lower().strip(), settings(), date.today()
    cur = s["currency"]
    if any(k in m for k in MEDICAL):
        return "I handle hospital administration only, so I can't give diagnoses or medical advice. Please ask a clinician. I can help with schedules, beds, billing and reports."
    if re.search(r"\b(hi|hello|hey|good (morning|afternoon|evening))\b", m) and len(m) < 30:
        return f"Hello! I'm the {s['hospital_name']} admin assistant. Ask me about appointments, doctors, beds, billing or reports."
    if "report" in m:
        p = "daily" if ("daily" in m or "today" in m) else "monthly" if ("month" in m) else "weekly"
        return "**" + p.capitalize() + " report**\n" + report_data(p)["summary"] + "\nOpen the Reports page for charts and CSV export."
    if "bed" in m:
        occ = val("select count(*) from patients where status='Admitted'")
        return f"**Beds:** {max(s['total_beds'] - occ, 0)} available, {occ} occupied, {s['total_beds']} in total ({round(occ * 100 / max(s['total_beds'], 1))}% occupancy)."
    if re.search(r"unpaid|outstanding|pending|due|owe", m):
        b = rows("select b.invoice_no, p.name, b.total-b.paid bal from bills b join patients p on p.id=b.patient_id where b.status!='Paid' order by bal desc limit 5")
        if not b:
            return "All bills are settled. Nothing is outstanding."
        tot = val("select sum(total-paid) from bills where status!='Paid'")
        return f"**Outstanding: {cur}{tot:,.2f}** across open bills. Largest balances:\n" + "\n".join(f"- {x['invoice_no']} - {x['name']}: {cur}{x['bal']:,.2f}" for x in b)
    if re.search(r"revenue|income|earn|collect|money", m):
        a = val("select sum(amount) from payments where substr(paid_at,1,10)=?", (t.isoformat(),))
        w = val("select sum(amount) from payments where substr(paid_at,1,10)>=?", ((t - timedelta(days=6)).isoformat(),))
        mo = val("select sum(amount) from payments where substr(paid_at,1,7)=?", (t.isoformat()[:7],))
        return f"**Revenue collected**\n- Today: {cur}{a:,.2f}\n- Last 7 days: {cur}{w:,.2f}\n- This month: {cur}{mo:,.2f}"
    if "doctor" in m and ("available" in m or "duty" in m or "working" in m or "on" in m.split()):
        wd = t.strftime("%a")
        d = rows("select name, department, shift_start, shift_end from doctors where status='Available' and availability like ? order by department", (f"%{wd}%",))
        if not d:
            return f"No doctors are scheduled for {wd}."
        return f"**{len(d)} doctors available today ({wd}):**\n" + "\n".join(f"- {x['name']} ({x['department']}) {x['shift_start']}-{x['shift_end']}" for x in d)
    if "doctor" in m:
        c = rows("select department, count(*) c from doctors group by department order by c desc")
        return f"**{sum(x['c'] for x in c)} doctors** on staff:\n" + "\n".join(f"- {x['department']}: {x['c']}" for x in c)
    if "appointment" in m or "schedule" in m or "booking" in m:
        day = t + timedelta(days=1) if "tomorrow" in m else t
        a = rows(ASQL + " where a.date=? and a.status!='Cancelled' order by a.time", (day.isoformat(),))
        lab = "tomorrow" if day != t else "today"
        if "month" in m or "week" in m or "statistic" in m or "summar" in m:
            return "**Appointments**\n" + report_data("monthly" if "month" in m else "weekly")["summary"]
        if not a:
            return f"There are no appointments {lab}."
        return f"**{len(a)} appointment(s) {lab}:**\n" + "\n".join(f"- {x['time']} {x['patient_name']} with {x['doctor_name']} ({x['status']})" for x in a[:8]) + ("\n...and more on the Appointments page." if len(a) > 8 else "")
    mm = re.search(r"(?:find|search|lookup|look up|show|who is)\s+(?:patient\s+)?([a-z .'-]{3,})$", m)
    if "patient" in m or mm:
        if mm and "patient" not in mm.group(1):
            f = rows("select code,name,age,status,department from patients where name like ? limit 5", (f"%{mm.group(1).strip()}%",))
            if f:
                return "**Matching patients:**\n" + "\n".join(f"- {x['code']} {x['name']}, {x['age']}, {x['status']}" for x in f)
        c = {r["status"]: r["c"] for r in rows("select status, count(*) c from patients group by status")}
        return f"**{sum(c.values())} patients** on record: " + ", ".join(f"{v} {k.lower()}" for k, v in c.items()) + ". Tip: say \"find Priya\" to look someone up."
    if re.search(r"summary|overview|status|insight|how are we|brief", m):
        return "**Today's overview**\n" + "\n".join(f"- {i['title']}: {i['text']}" for i in insights())
    if "department" in m:
        c = rows("select department, count(*) c from patients where department!='' group by department order by c desc")
        return "**Patients by department:**\n" + "\n".join(f"- {x['department']}: {x['c']}" for x in c)
    return "I can help with appointments, doctor availability, beds, unpaid bills, revenue, patient lookups and reports. Try one of the suggestions below."


@app.post("/api/assistant")
@api("assistant")
def assistant():
    msg = str(body().get("message", "")).strip()
    if not msg or len(msg) > 400:
        raise ValidationError({"message": "Type a question (up to 400 characters)."})
    return jsonify(reply=assistant_reply(msg), suggestions=SUGGEST)


@app.get("/api/assistant/suggestions")
@api("assistant")
def assistant_sugg():
    return jsonify(SUGGEST)


# --------------------------------------------------------------------- settings & users
@app.get("/api/settings")
@api("settings")
def settings_get():
    return jsonify(settings())


@app.put("/api/settings")
@api("settings", "w")
def settings_put():
    d = clean(body(), {"hospital_name": dict(t="str", req=1, max=80), "total_beds": dict(t="int", req=1, min=1, max=5000),
                       "currency": dict(t="str", req=1, max=3), "tax_default": dict(t="float", min=0, max=40, default=0)})
    for k, v in d.items():
        run("insert into settings(key,value) values(?,?) on conflict(key) do update set value=excluded.value", (k, str(v if v is not None else 0)))
    audit("Updated hospital settings")
    return jsonify(settings())


@app.post("/api/password")
@api("settings")
def password():
    d = body()
    u = row("select * from users where id=?", (current_user()["id"],))
    if not check_password_hash(u["password_hash"], str(d.get("current", ""))):
        raise ValidationError({"current": "Current password is incorrect."})
    new = str(d.get("new", ""))
    if len(new) < 8 or not re.search(r"[A-Za-z]", new) or not re.search(r"\d", new):
        raise ValidationError({"new": "Use 8+ characters with letters and numbers."})
    run("update users set password_hash=? where id=?", (generate_password_hash(new), u["id"]))
    audit("Changed own password")
    return jsonify(ok=True)


@app.get("/api/users")
@api("settings", "w")
def users_list():
    return jsonify(rows("select id,username,full_name,role,active from users order by id"))


@app.post("/api/users")
@api("settings", "w")
def users_add():
    d = clean(body(), {"username": dict(t="str", req=1, max=30), "full_name": dict(t="str", req=1, max=80),
                       "role": dict(t="enum", req=1, choices=list(PERMS)), "password": dict(t="str", req=1, max=100)})
    d["username"] = d["username"].lower()
    if not re.match(r"^[a-z0-9_.]{3,30}$", d["username"]):
        raise ValidationError({"username": "3-30 letters, numbers, dots or underscores."})
    if len(d["password"]) < 8 or not re.search(r"\d", d["password"]) or not re.search(r"[A-Za-z]", d["password"]):
        raise ValidationError({"password": "Use 8+ characters with letters and numbers."})
    if row("select id from users where username=?", (d["username"],)):
        raise ValidationError({"username": "That username is taken."})
    run("insert into users(username,full_name,role,password_hash) values(?,?,?,?)",
        (d["username"], d["full_name"], d["role"], generate_password_hash(d["password"])))
    audit("Created user", f"{d['username']} ({d['role']})")
    return jsonify(ok=True), 201


@app.put("/api/users/<int:uid>")
@api("settings", "w")
def users_edit(uid):
    if uid == current_user()["id"]:
        raise Conflict("You can't change your own role or status.")
    u = row("select * from users where id=?", (uid,))
    if not u:
        return jsonify(error="User not found."), 404
    d = body()
    role = d.get("role", u["role"])
    if role not in PERMS:
        raise ValidationError({"role": "Choose a valid role."})
    run("update users set role=?, active=? where id=?", (role, 1 if d.get("active", u["active"]) else 0, uid))
    audit("Updated user", u["username"])
    return jsonify(ok=True)


@app.get("/api/audit")
@api("settings", "w")
def audit_list():
    return jsonify(rows("select * from audit order by id desc limit 60"))


# --------------------------------------------------------------------- seed data
def init_db():
    con = sqlite3.connect(DB_PATH)
    con.executescript(SCHEMA)
    if con.execute("select count(*) from users").fetchone()[0]:
        con.close()
        return
    rnd, now = random.Random(7), datetime.now()
    con.executemany("insert into users(username,full_name,role,password_hash) values(?,?,?,?)", [
        ("admin", "Ishaan Verma", "admin", generate_password_hash("Admin@123")),
        ("staff", "Neha Kapoor", "staff", generate_password_hash("Staff@123")),
        ("doctor", "Dr. Meera Iyer", "doctor", generate_password_hash("Doctor@123"))])
    for k, v in (("hospital_name", "MedCore General Hospital"), ("total_beds", "40"), ("currency", "₹"), ("tax_default", "5")):
        con.execute("insert into settings values(?,?)", (k, v))
    docs = [("Dr. Meera Iyer", "Cardiology", "Interventional Cardiologist", "Mon,Tue,Thu,Fri", "09:00", "16:00", 900, "Available"),
            ("Dr. Arjun Rao", "Neurology", "Neurologist", "Mon,Wed,Fri,Tue", "10:00", "17:00", 1000, "Available"),
            ("Dr. Sofia Hernandez", "Oncology", "Medical Oncologist", "Tue,Wed,Thu", "09:00", "15:00", 1200, "Available"),
            ("Dr. Kabir Malhotra", "Orthopedics", "Orthopedic Surgeon", "Mon,Tue,Wed,Thu,Fri", "08:30", "14:30", 800, "Available"),
            ("Dr. Lena Fischer", "Pediatrics", "Pediatrician", "Mon,Tue,Wed,Thu,Fri,Sat", "09:00", "17:00", 600, "Available"),
            ("Dr. Rohan Das", "Radiology", "Radiologist", "Mon,Tue,Wed,Thu,Fri", "10:00", "18:00", 700, "On Leave"),
            ("Dr. Priya Nair", "General Medicine", "General Physician", "Mon,Tue,Wed,Thu,Fri,Sat", "08:00", "16:00", 500, "Available"),
            ("Dr. Omar Haddad", "Emergency", "Emergency Physician", "Mon,Tue,Wed,Thu,Fri,Sat,Sun", "08:00", "20:00", 750, "Available"),
            ("Dr. Ananya Reddy", "General Medicine", "Family Physician", "Tue,Thu,Sat", "11:00", "18:00", 500, "Available"),
            ("Dr. James Whitfield", "Cardiology", "Cardiac Electrophysiologist", "Wed,Thu,Fri", "09:00", "15:00", 950, "Available")]
    for i, d in enumerate(docs, 1):
        con.execute("insert into doctors(name,department,specialization,availability,shift_start,shift_end,fee,status,phone,email) values(?,?,?,?,?,?,?,?,?,?)",
                    d + (f"+91 98{rnd.randint(10000000, 99999999)}", f"doctor{i}@medcore.example"))
    first = ["Sara", "Aarav", "Diya", "Rahul", "Ananya", "Vikram", "Isha", "Liam", "Noor", "Kavya", "Arjun", "Maya", "Rohit", "Sneha",
             "Daniel", "Fatima", "Karan", "Tara", "Aditya", "Zoya", "Imran", "Pooja", "Nikhil", "Emma", "Harsh", "Riya", "Yusuf", "Meena", "Dev", "Lakshmi", "Omar", "Sana"]
    last = ["Wilson", "Sharma", "Patel", "Menon", "Khan", "Reddy", "Gupta", "Das", "Nair", "Singh", "Iyer", "Joshi", "Bose", "Rao", "Mehta", "Chopra"]
    for i in range(32):
        st = rnd.choices(["Outpatient", "Admitted", "Discharged"], [5, 3, 4])[0]
        created = (now - timedelta(days=rnd.randint(0, 170), hours=rnd.randint(0, 20))).strftime("%Y-%m-%d %H:%M:%S")
        nm = f"{first[i]} {rnd.choice(last)}"
        con.execute("insert into patients(code,name,age,gender,phone,email,blood_group,address,notes,status,department,created_at) values(?,?,?,?,?,?,?,?,?,?,?,?)",
                    (f"PT-{i + 1:04d}", nm, rnd.randint(4, 86), rnd.choice(["Male", "Female"]), f"+91 9{rnd.randint(100000000, 999999999)}",
                     f"{nm.split()[0].lower()}{i}@mail.example", rnd.choice(BLOOD), f"{rnd.randint(10, 99)}, Lake View Road, Rajampet",
                     "Insurance on file" if i % 3 == 0 else "", st, rnd.choice(DEPARTMENTS), created))
    taken, made, tries = set(), 0, 0
    wk = {d: i for i, d in enumerate(DAYS)}
    reasons = ["Follow-up visit", "Routine check-up", "Report review", "Consultation", "Pre-procedure visit", "Imaging appointment"]
    while made < 90 and tries < 4000:
        tries += 1
        off = rnd.randint(-22, 8) if made > 14 else 0
        dt = date.today() + timedelta(days=off)
        di = rnd.randint(1, len(docs))
        doc = docs[di - 1]
        if doc[7] != "Available" or DAYS[dt.weekday()] not in doc[3].split(","):
            continue
        sl, e = datetime.strptime(doc[4], "%H:%M"), datetime.strptime(doc[5], "%H:%M")
        opts = []
        while sl < e:
            opts.append(sl.strftime("%H:%M"))
            sl += timedelta(minutes=30)
        tm = rnd.choice(opts)
        if (di, dt, tm) in taken:
            continue
        taken.add((di, dt, tm))
        past = dt < date.today() or (dt == date.today() and tm < now.strftime("%H:%M"))
        status = ("Cancelled" if rnd.random() < .16 else "Completed") if past else "Scheduled"
        cur = con.execute("insert into appointments(patient_id,doctor_id,date,time,reason,status) values(?,?,?,?,?,?)",
                          (rnd.randint(1, 32), di, dt.isoformat(), tm, rnd.choice(reasons), status))
        made += 1
        if status == "Completed":
            pid = con.execute("select patient_id from appointments where id=?", (cur.lastrowid,)).fetchone()[0]
            items = [{"desc": f"Consultation - {doc[0]}", "qty": 1, "price": doc[6]}]
            if rnd.random() < .5:
                items.append({"desc": rnd.choice(["Lab panel", "X-ray", "ECG", "Ultrasound"]), "qty": 1, "price": rnd.choice([450, 800, 1200, 1800])})
            import json
            sub = float(sum(i["qty"] * i["price"] for i in items))
            tax = round(sub * .05, 2)
            total = round(sub + tax, 2)
            r = rnd.random()
            paid = total if r < .68 else round(total / 2, 2) if r < .84 else 0
            stt = "Paid" if paid >= total else "Partial" if paid else "Unpaid"
            ts = f"{dt.isoformat()} {tm}:00"
            b = con.execute("insert into bills(invoice_no,patient_id,items,subtotal,tax_pct,tax,discount,total,paid,status,created_at) values(?,?,?,?,?,?,?,?,?,?,?)",
                            ("", pid, json.dumps(items), sub, 5, tax, 0, total, paid, stt, ts))
            con.execute("update bills set invoice_no=? where id=?", (f"INV-{dt.year}-{b.lastrowid:04d}", b.lastrowid))
            if paid:
                con.execute("insert into payments(bill_id,amount,method,paid_at) values(?,?,?,?)", (b.lastrowid, paid, rnd.choice(METHODS), ts))
    ev = [("Neha Kapoor", "Registered patient", "Sara Wilson"), ("Dr. Meera Iyer", "Appointment completed", "Cardiology follow-up"),
          ("Neha Kapoor", "Payment received", "INV-2026 via UPI"), ("Ishaan Verma", "Updated doctor", "Dr. Rohan Das set to On Leave"),
          ("Neha Kapoor", "Booked appointment", "Dr. Priya Nair tomorrow 10:30"), ("system", "Daily report generated", "Weekly summary ready")]
    for i, (u, a, dtl) in enumerate(ev):
        con.execute("insert into audit(user_name,action,detail,at) values(?,?,?,?)", (u, a, dtl, (now - timedelta(minutes=35 * (i + 1))).strftime("%Y-%m-%d %H:%M:%S")))
    con.commit()
    con.close()


init_db()

if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG") == "1", host="127.0.0.1", port=5000)
