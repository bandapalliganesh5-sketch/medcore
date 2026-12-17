# MedCore - Healthcare Administrative Automation Agent

Flask + SQLite + Three.js + Chart.js. Administrative tool only: no diagnosis, no medical advice.

## Run it in Visual Studio Code
1. Install Python 3.10+ (python.org) and VS Code with the "Python" extension.
2. VS Code: File > Open Folder > select `medcore`.
3. Terminal > New Terminal, then:

   Windows (PowerShell):
       python -m venv venv
       venv\Scripts\Activate.ps1
       pip install -r requirements.txt
       python app.py

   macOS / Linux:
       python3 -m venv venv
       source venv/bin/activate
       pip install -r requirements.txt
       python3 app.py

   (If PowerShell blocks activation: `Set-ExecutionPolicy -Scope Process Bypass`.)
4. Open http://127.0.0.1:5000. `hospital.db` is created and filled with sample data on first run.
5. Internet is needed once per page load for the CDN scripts (Three.js, Chart.js, Google Font).

## Demo logins
| Role | Username | Password | Can do |
|---|---|---|---|
| Admin | admin | Admin@123 | Everything, users, settings, audit log, deletes |
| Front desk | staff | Staff@123 | Patients, appointments, billing (no patient/bill deletes, no settings admin) |
| Doctor | doctor | Doctor@123 | Read patients/doctors, manage appointments, reports (no billing) |

Change these passwords in Settings and delete the demo-account buttons in `templates/login.html` before real use.

## Reset sample data
Stop the server, delete `hospital.db`, start again.

## Security built in
Password hashing, signed sessions (8 h), CSRF token on every write, role-based permissions enforced on the server,
login lockout after 5 failures, parameterized SQL, output escaping, audit log, security headers.
For production add HTTPS, a real WSGI server (gunicorn/waitress), a fixed SECRET_KEY env var, and encrypted backups.

## Structure
app.py (routes, DB, validation, analytics, assistant) | templates/ (pages) | static/css/style.css |
static/js/app.js, crud.js, three-scenes.js | static/js/pages/*.js (one per page)
