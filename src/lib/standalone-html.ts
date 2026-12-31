import fs from 'node:fs';
import path from 'node:path';
import { EDUCATION_CATEGORIES } from './education.ts';
import { PHONEPE_PAYEE_NAME, PHONEPE_UPI_ID } from './upi.ts';

export interface StandaloneStop {
  serial: number;
  name: string;
  time: string | null;
  dailyFee: number | null;
  monthlyFee: number | null;
  yearlyFee: number | null;
}

export interface StandaloneRoute {
  id: number;
  busNumber: string;
  routeCode: string;
  routeName: string;
  registrationNo: string;
  capacity: number;
  tripStatus: string;
  driverName: string | null;
  driverPhone: string | null;
  stops: StandaloneStop[];
}

function getEmbeddedPhonePeQrDataUri(): string {
  try {
    const qrPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'image_bdfbdc59.png');
    if (fs.existsSync(qrPath)) {
      const b64 = fs.readFileSync(qrPath).toString('base64');
      return `data:image/png;base64,${b64}`;
    }
  } catch {
    // Fallback gracefully to text UPI ID if QR image file is absent
  }
  return '';
}

function safeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

export function buildStandaloneProjectHtml(routesData: StandaloneRoute[]): string {
  const qrDataUri = getEmbeddedPhonePeQrDataUri();
  const payload = {
    routes: routesData,
    education: EDUCATION_CATEGORIES,
    upiId: PHONEPE_UPI_ID,
    payeeName: PHONEPE_PAYEE_NAME,
    qrDataUri,
    generatedAt: new Date().toISOString(),
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Smart College Bus Transport Management System (Standalone HTML)</title>
  <style>
    :root {
      --blue: #1d4ed8;
      --blue-dark: #1e40af;
      --blue-soft: #eff6ff;
      --border: #e2e8f0;
      --bg: #f8fafc;
      --text: #0f172a;
      --muted: #64748b;
      --green: #047857;
      --green-soft: #ecfdf5;
      --red: #b91c1c;
      --red-soft: #fef2f2;
      --amber: #b45309;
      --amber-soft: #fffbeb;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .container { max-width: 1200px; margin: 0 auto; padding: 0 16px; }
    header {
      position: sticky; top: 0; z-index: 30;
      background: #fff; border-bottom: 1px solid var(--border);
    }
    .header-inner {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; min-height: 60px; flex-wrap: wrap; padding: 8px 0;
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; color: #1e3a8a; cursor: pointer; }
    .brand-badge {
      width: 34px; height: 34px; border-radius: 8px;
      background: var(--blue); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 15px;
    }
    .nav { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      padding: 8px 14px; border-radius: 6px; border: 1px solid var(--border);
      background: #fff; color: var(--text); font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none;
    }
    .btn:hover { background: #f1f5f9; }
    .btn-primary { background: var(--blue); border-color: var(--blue); color: #fff; }
    .btn-primary:hover { background: var(--blue-dark); }
    .btn-danger { color: var(--red); border-color: #fecaca; background: #fff; }
    .btn-danger:hover { background: var(--red-soft); }
    .btn-sm { padding: 5px 10px; font-size: 12px; }
    .nav .btn.active { background: var(--blue-soft); border-color: #93c5fd; color: var(--blue-dark); }
    main { padding: 24px 0 64px; }
    .card {
      background: #fff; border: 1px solid var(--border); border-radius: 10px; padding: 20px;
    }
    .grid { display: grid; gap: 16px; }
    .grid-2 { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
    .grid-3 { grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
    .grid-4 { grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); }
    h1 { margin: 0; font-size: 28px; line-height: 1.2; }
    h2 { margin: 0 0 8px; font-size: 20px; }
    h3 { margin: 0 0 8px; font-size: 16px; }
    p.muted { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
    label { display: block; font-size: 12px; font-weight: 600; color: #334155; margin-bottom: 4px; }
    input, select, textarea {
      width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 6px;
      font-size: 13px; background: #fff; color: var(--text);
    }
    input:focus, select:focus { outline: 2px solid rgba(29, 78, 216, 0.2); border-color: var(--blue); }
    .pw-wrap { position: relative; }
    .pw-wrap input { padding-right: 54px; }
    .pw-toggle {
      position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
      border: none; background: transparent; color: var(--blue); font-size: 11px; font-weight: 700; cursor: pointer; padding: 4px 6px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: left; }
    th { background: #f8fafc; font-size: 12px; font-weight: 700; color: #475569; }
    .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 8px; background: #fff; }
    .badge {
      display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700;
      border: 1px solid var(--border); background: #f8fafc; color: #334155;
    }
    .badge-green { background: var(--green-soft); color: var(--green); border-color: #a7f3d0; }
    .badge-amber { background: var(--amber-soft); color: var(--amber); border-color: #fde68a; }
    .badge-red { background: var(--red-soft); color: var(--red); border-color: #fecaca; }
    .badge-blue { background: var(--blue-soft); color: var(--blue-dark); border-color: #bfdbfe; }
    .tabs { display: flex; gap: 6px; flex-wrap: wrap; border-bottom: 1px solid var(--border); padding-bottom: 10px; margin-bottom: 16px; }
    .alert { padding: 10px 12px; border-radius: 8px; font-size: 13px; margin-bottom: 12px; }
    .alert-info { background: var(--blue-soft); border: 1px solid #bfdbfe; color: #1e3a8a; }
    .alert-err { background: var(--red-soft); border: 1px solid #fecaca; color: var(--red); }
    .alert-ok { background: var(--green-soft); border: 1px solid #a7f3d0; color: var(--green); }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55); z-index: 50;
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .modal { width: 100%; max-width: 440px; background: #fff; border-radius: 10px; padding: 20px; border: 1px solid var(--border); }
    .phone-link { color: var(--blue-dark); font-weight: 600; text-decoration: none; }
    .phone-link:hover { text-decoration: underline; }
    .hidden { display: none !important; }
    .stat-val { font-size: 24px; font-weight: 800; color: var(--text); margin-top: 4px; }
    .qr-img { width: 190px; height: 190px; object-fit: contain; border: 1px solid var(--border); border-radius: 8px; background: #fff; padding: 6px; }
  </style>
</head>
<body>
  <header>
    <div class="container header-inner">
      <div class="brand" onclick="setView('home')">
        <div class="brand-badge">SB</div>
        <div>
          <div style="font-size:14px;">Smart College Bus Transport</div>
          <div style="font-size:11px;color:#64748b;font-weight:500;">Standalone HTML Edition · 20 Routes</div>
        </div>
      </div>
      <nav class="nav" id="topNav"></nav>
    </div>
  </header>

  <main class="container" id="appRoot"></main>

  <div id="modalRoot"></div>

  <script>
    const SEED_DATA = ${safeJsonForHtmlScript(payload)};
    const STORAGE_KEY = 'scbt_standalone_v1';

    function esc(val) {
      if (val === null || val === undefined) return '';
      return String(val)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
    }

    function fmtFee(val) {
      if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Unavailable';
      return '₹' + Number(val).toLocaleString('en-IN');
    }

    function loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.routes)) return parsed;
        }
      } catch {}
      return {
        routes: JSON.parse(JSON.stringify(SEED_DATA.routes)),
        students: [
          {
            id: 1,
            studentId: 'STU2026001',
            fullName: 'Demo Student',
            phone: '9876543210',
            email: 'student@college.edu',
            course: 'Engineering',
            department: 'CSE',
            year: 'Third Year',
            routeId: SEED_DATA.routes[11] ? SEED_DATA.routes[11].id : SEED_DATA.routes[0].id,
            stopName: SEED_DATA.routes[11] && SEED_DATA.routes[11].stops[2] ? SEED_DATA.routes[11].stops[2].name : 'Kaulge',
            password: 'User@1234',
            feeStatus: 'pending',
            qrToken: 'SCBT-STU2026001-HTML'
          }
        ],
        drivers: SEED_DATA.routes.filter(r => r.driverName).map((r, idx) => ({
          id: idx + 1,
          driverId: 'DRV' + String(idx + 1).padStart(3, '0'),
          fullName: r.driverName,
          phone: r.driverPhone || '9800000000',
          licenseNumber: 'MH09-2020-' + String(1000 + idx),
          busNumber: r.busNumber,
          password: 'User@1234'
        })),
        payments: [],
        attendance: [],
        adminPassword: ''
      };
    }

    let db = loadState();
    let currentUser = null; // { role: 'admin' | 'student' | 'driver', id: string, name: string }
    let currentView = 'home'; // home | routes | student_auth | driver_auth | admin_auth | portal
    let authTab = 'login';
    let adminTab = 'buses';
    let selectedRouteId = db.routes[0] ? db.routes[0].id : null;
    let routeSearch = '';
    let stuFilters = { search: '', course: 'All', dept: 'All', year: 'All' };
    let flash = null;

    function saveState() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch {}
    }

    function setFlash(type, text) {
      flash = { type, text };
      render();
    }

    function setView(v) {
      flash = null;
      currentView = v;
      render();
    }

    function togglePw(btn) {
      const input = btn.parentElement.querySelector('input');
      if (!input) return;
      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = 'Hide';
      } else {
        input.type = 'password';
        btn.textContent = 'Show';
      }
    }

    function renderNav() {
      const nav = document.getElementById('topNav');
      if (currentUser) {
        nav.innerHTML =
          '<span class="badge badge-blue">' + esc(currentUser.role.toUpperCase()) + ': ' + esc(currentUser.name) + '</span>' +
          '<button class="btn btn-sm" onclick="setView(\\'routes\\')">20 Routes</button>' +
          '<button class="btn btn-sm" onclick="setView(\\'portal\\')">Dashboard</button>' +
          '<button class="btn btn-sm btn-danger" onclick="logout()">Logout</button>';
        return;
      }
      nav.innerHTML =
        '<button class="btn ' + (currentView === 'home' ? 'active' : '') + '" onclick="setView(\\'home\\')">Home</button>' +
        '<button class="btn ' + (currentView === 'routes' ? 'active' : '') + '" onclick="setView(\\'routes\\')">20 Bus Routes</button>' +
        '<button class="btn ' + (currentView === 'student_auth' ? 'active' : '') + '" onclick="authTab=\\'login\\';setView(\\'student_auth\\')">Student</button>' +
        '<button class="btn ' + (currentView === 'driver_auth' ? 'active' : '') + '" onclick="authTab=\\'login\\';setView(\\'driver_auth\\')">Driver</button>' +
        '<button class="btn btn-primary" onclick="setView(\\'admin_auth\\')">Admin</button>';
    }

    function logout() {
      currentUser = null;
      setView('home');
    }

    function getStopFees(route, stopName) {
      if (!route || !stopName) return null;
      const needle = stopName.trim().toLowerCase();
      return route.stops.find(st => st.name.trim().toLowerCase() === needle) || null;
    }

    function renderHome() {
      const totalStops = db.routes.reduce((s, r) => s + r.stops.length, 0);
      return '<div class="grid" style="gap:20px;">' +
        '<div class="card" style="background:linear-gradient(135deg,#ffffff,#eff6ff);">' +
          '<div class="badge badge-blue">Gargoti Campus · Standalone HTML Project</div>' +
          '<h1 style="margin-top:10px;">Smart College Bus Transport Management System</h1>' +
          '<p class="muted" style="max-width:720px;font-size:14px;">All ' + db.routes.length + ' official bus routes (' + totalStops + ' stops), Engineering / Diploma / Nursing / Agriculture registration, free-text boarding stop suggestions, 50% compulsory semester PhonePe UPI QR (' + esc(SEED_DATA.upiId) + '), driver attendance, and admin fleet editing packaged in one standalone HTML file.</p>' +
          '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">' +
            '<button class="btn btn-primary" onclick="setView(\\'routes\\')">Browse All ' + db.routes.length + ' Routes</button>' +
            '<button class="btn" onclick="authTab=\\'register\\';setView(\\'student_auth\\')">Student Registration</button>' +
            '<button class="btn" onclick="authTab=\\'register\\';setView(\\'driver_auth\\')">Driver Registration</button>' +
          '</div>' +
        '</div>' +
        '<div class="grid grid-4">' +
          '<div class="card"><div class="muted">Bus Routes</div><div class="stat-val mono">' + db.routes.length + '</div></div>' +
          '<div class="card"><div class="muted">Total Stops</div><div class="stat-val mono">' + totalStops + '</div></div>' +
          '<div class="card"><div class="muted">Students (Local)</div><div class="stat-val mono">' + db.students.length + '</div></div>' +
          '<div class="card"><div class="muted">PhonePe UPI</div><div class="stat-val mono" style="font-size:16px;color:var(--blue);">' + esc(SEED_DATA.upiId) + '</div></div>' +
        '</div>' +
        '<div class="card">' +
          '<h3>Quick Route Directory Preview</h3>' +
          '<div class="grid grid-4" style="margin-top:12px;">' +
            db.routes.slice(0, 8).map(r =>
              '<button class="card" style="text-align:left;cursor:pointer;padding:12px;" onclick="selectedRouteId=' + r.id + ';setView(\\'routes\\')">' +
                '<div class="mono" style="font-size:12px;color:var(--blue);font-weight:700;">Bus ' + esc(r.busNumber) + '</div>' +
                '<div style="font-weight:700;margin-top:4px;">' + esc(r.routeName) + '</div>' +
                '<div class="muted">' + r.stops.length + ' stops · Cap ' + r.capacity + '</div>' +
              '</button>'
            ).join('') +
          '</div>' +
        '</div>' +
      '</div>';
    }

    function renderRoutes() {
      const q = routeSearch.trim().toLowerCase();
      const filtered = db.routes.filter(r =>
        !q ||
        r.busNumber.toLowerCase().includes(q) ||
        r.routeName.toLowerCase().includes(q) ||
        r.stops.some(st => st.name.toLowerCase().includes(q))
      );
      const active = filtered.find(r => r.id === selectedRouteId) || filtered[0] || null;
      return '<div class="grid" style="gap:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:end;flex-wrap:wrap;gap:12px;">' +
          '<div><h2>Official Bus Routes &amp; Fee Schedule</h2><p class="muted">Bus timings, Daily, 50% One Semester Compulsory, and Yearly fees.</p></div>' +
          '<div style="min-width:260px;"><input type="text" placeholder="Search bus, route, or stop..." value="' + esc(routeSearch) + '" oninput="routeSearch=this.value;render();" /></div>' +
        '</div>' +
        '<div class="grid" style="grid-template-columns:minmax(240px,1fr) minmax(300px,2.2fr);align-items:start;">' +
          '<div class="card" style="max-height:600px;overflow:auto;padding:10px;">' +
            filtered.map(r =>
              '<button class="btn" style="width:100%;justify-content:space-between;margin-bottom:6px;' + (active && active.id === r.id ? 'background:var(--blue-soft);border-color:#93c5fd;color:var(--blue-dark);' : '') + '" onclick="selectedRouteId=' + r.id + ';render();">' +
                '<span><strong class="mono">Bus ' + esc(r.busNumber) + '</strong> – ' + esc(r.routeName) + '</span>' +
                '<span class="muted">' + r.stops.length + '</span>' +
              '</button>'
            ).join('') +
          '</div>' +
          '<div class="card" style="padding:0;overflow:hidden;">' +
            (active ? (
              '<div style="padding:16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
                '<div><h3 style="margin:0;">Bus ' + esc(active.busNumber) + ' – ' + esc(active.routeName) + '</h3>' +
                '<p class="muted mono">' + esc(active.registrationNo) + ' · Cap: ' + active.capacity + ' · Driver: ' + esc(active.driverName || 'Unassigned') + '</p></div>' +
                '<span class="badge badge-blue">' + esc(active.tripStatus) + '</span>' +
              '</div>' +
              '<div class="table-wrap" style="border:none;border-radius:0;"><table><thead><tr><th>#</th><th>Stop Name</th><th>Time</th><th>Daily</th><th>Semester (50%)</th><th>Yearly</th></tr></thead><tbody>' +
                active.stops.map(st => {
                  const sem = st.yearlyFee ? Math.round(st.yearlyFee / 2) : null;
                  return '<tr>' +
                    '<td class="mono">' + st.serial + '</td>' +
                    '<td><strong>' + esc(st.name) + '</strong></td>' +
                    '<td class="mono">' + esc(st.time || '—') + '</td>' +
                    '<td class="mono">' + fmtFee(st.dailyFee) + '</td>' +
                    '<td class="mono" style="color:var(--blue-dark);font-weight:700;">' + fmtFee(sem) + '</td>' +
                    '<td class="mono">' + fmtFee(st.yearlyFee) + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody></table></div>'
            ) : '<div style="padding:20px;" class="muted">No matching routes found.</div>') +
          '</div>' +
        '</div>' +
      '</div>';
    }

    function renderStudentAuth() {
      const cats = Object.keys(SEED_DATA.education);
      return '<div class="card" style="max-width:640px;margin:0 auto;">' +
        '<div class="tabs">' +
          '<button class="btn ' + (authTab === 'login' ? 'btn-primary' : '') + '" onclick="authTab=\\'login\\';render();">Student Login</button>' +
          '<button class="btn ' + (authTab === 'register' ? 'btn-primary' : '') + '" onclick="authTab=\\'register\\';render();">Student Registration</button>' +
        '</div>' +
        (authTab === 'login' ? (
          '<form onsubmit="handleStudentLogin(event)" class="grid">' +
            '<div class="alert alert-info">Demo Student: <strong class="mono">STU2026001</strong> / <strong class="mono">User@1234</strong></div>' +
            '<div><label>Student ID / Mobile</label><input id="stuLoginId" required placeholder="STU2026001 or Mobile No" /></div>' +
            '<div><label>Password</label><div class="pw-wrap"><input id="stuLoginPw" type="password" required placeholder="Enter password" /><button type="button" class="pw-toggle" onclick="togglePw(this)">Show</button></div></div>' +
            '<button class="btn btn-primary" type="submit">Sign In to Student Portal</button>' +
          '</form>'
        ) : (
          '<form onsubmit="handleStudentRegister(event)" class="grid grid-2">' +
            '<div><label>Student ID *</label><input id="srId" required placeholder="e.g. STU2026099" /></div>' +
            '<div><label>Full Name *</label><input id="srName" required placeholder="Student full name" /></div>' +
            '<div><label>Mobile Number *</label><input id="srPhone" required placeholder="10-digit mobile number" /></div>' +
            '<div><label>Email</label><input id="srEmail" type="email" placeholder="Optional" /></div>' +
            '<div><label>1. Select Course *</label><select id="srCourse" required onchange="updateCourseDropdowns()"><option value="">Select Course...</option>' +
              cats.map(c => '<option value="' + esc(c) + '">' + esc(SEED_DATA.education[c].label) + ' – ' + SEED_DATA.education[c].durationYears + ' Years</option>').join('') +
            '</select></div>' +
            '<div><label>2. Select Department *</label><select id="srDept" required disabled><option value="">Select Course first</option></select></div>' +
            '<div><label>3. Select Year *</label><select id="srYear" required disabled><option value="">Select Course first</option></select></div>' +
            '<div><label>4. Select Bus Route *</label><select id="srRoute" required onchange="updateStopDatalist()"><option value="">Select Bus Route...</option>' +
              db.routes.map(r => '<option value="' + r.id + '">Bus ' + esc(r.busNumber) + ' – ' + esc(r.routeName) + '</option>').join('') +
            '</select></div>' +
            '<div style="grid-column:1/-1;"><label>5. Boarding Stop Name (Type Stop Name) *</label><input id="srStop" list="standaloneStopList" required disabled placeholder="Select bus route first, then write stop name" /><datalist id="standaloneStopList"></datalist></div>' +
            '<div style="grid-column:1/-1;"><label>Create Password (min 8 chars, letters + numbers) *</label><div class="pw-wrap"><input id="srPw" type="password" required minlength="8" placeholder="e.g. Student@123" /><button type="button" class="pw-toggle" onclick="togglePw(this)">Show</button></div></div>' +
            '<div style="grid-column:1/-1;"><button class="btn btn-primary" style="width:100%;" type="submit">Register Student Account</button></div>' +
          '</form>'
        )) +
      '</div>';
    }

    function updateCourseDropdowns() {
      const course = document.getElementById('srCourse').value;
      const deptEl = document.getElementById('srDept');
      const yearEl = document.getElementById('srYear');
      if (!course || !SEED_DATA.education[course]) {
        deptEl.innerHTML = '<option value="">Select Course first</option>';
        yearEl.innerHTML = '<option value="">Select Course first</option>';
        deptEl.disabled = true; yearEl.disabled = true;
        return;
      }
      const cfg = SEED_DATA.education[course];
      deptEl.disabled = false; yearEl.disabled = false;
      deptEl.innerHTML = '<option value="">Select Department...</option>' + cfg.departments.map(d => '<option value="' + esc(d) + '">' + esc(d) + '</option>').join('');
      yearEl.innerHTML = '<option value="">Select Year...</option>' + cfg.years.map(y => '<option value="' + esc(y) + '">' + esc(y) + '</option>').join('');
    }

    function updateStopDatalist() {
      const rId = Number(document.getElementById('srRoute').value);
      const stopInput = document.getElementById('srStop');
      const list = document.getElementById('standaloneStopList');
      const route = db.routes.find(r => r.id === rId);
      if (!route) {
        stopInput.value = ''; stopInput.disabled = true; list.innerHTML = '';
        return;
      }
      stopInput.disabled = false;
      stopInput.placeholder = 'Write your boarding stop name...';
      list.innerHTML = route.stops.map(st => '<option value="' + esc(st.name) + '">').join('');
    }

    function handleStudentLogin(e) {
      e.preventDefault();
      const idVal = document.getElementById('stuLoginId').value.trim().toLowerCase();
      const pw = document.getElementById('stuLoginPw').value;
      const found = db.students.find(s => (s.studentId.toLowerCase() === idVal || s.phone === idVal) && s.password === pw);
      if (!found) return setFlash('err', 'Invalid Student ID/Mobile or password.');
      currentUser = { role: 'student', id: found.studentId, name: found.fullName };
      setView('portal');
    }

    function handleStudentRegister(e) {
      e.preventDefault();
      const studentId = document.getElementById('srId').value.trim().toUpperCase();
      const fullName = document.getElementById('srName').value.trim();
      const phone = document.getElementById('srPhone').value.trim();
      const email = document.getElementById('srEmail').value.trim();
      const course = document.getElementById('srCourse').value;
      const department = document.getElementById('srDept').value;
      const year = document.getElementById('srYear').value;
      const routeId = Number(document.getElementById('srRoute').value);
      const stopName = document.getElementById('srStop').value.trim();
      const password = document.getElementById('srPw').value;

      if (!/^(?=.*[A-Za-z])(?=.*\\d).{8,}$/.test(password)) {
        return setFlash('err', 'Password must be at least 8 characters and include letters and numbers.');
      }
      if (db.students.some(s => s.studentId === studentId)) {
        return setFlash('err', 'Student ID already exists.');
      }
      const stu = {
        id: Date.now(), studentId, fullName, phone, email, course, department, year,
        routeId, stopName, password, feeStatus: 'pending', qrToken: 'SCBT-' + studentId + '-HTML'
      };
      db.students.push(stu);
      saveState();
      currentUser = { role: 'student', id: stu.studentId, name: stu.fullName };
      setFlash('ok', 'Student registered successfully!');
      setView('portal');
    }

    function renderDriverAuth() {
      return '<div class="card" style="max-width:540px;margin:0 auto;">' +
        '<div class="tabs">' +
          '<button class="btn ' + (authTab === 'login' ? 'btn-primary' : '') + '" onclick="authTab=\\'login\\';render();">Driver Login</button>' +
          '<button class="btn ' + (authTab === 'register' ? 'btn-primary' : '') + '" onclick="authTab=\\'register\\';render();">Driver Register</button>' +
        '</div>' +
        (authTab === 'login' ? (
          '<form onsubmit="handleDriverLogin(event)" class="grid">' +
            '<div class="alert alert-info">Demo Driver: <strong class="mono">DRV001</strong> / <strong class="mono">User@1234</strong></div>' +
            '<div><label>Driver ID / Mobile</label><input id="dlId" required placeholder="DRV001" /></div>' +
            '<div><label>Password</label><div class="pw-wrap"><input id="dlPw" type="password" required placeholder="Enter password" /><button type="button" class="pw-toggle" onclick="togglePw(this)">Show</button></div></div>' +
            '<button class="btn btn-primary" type="submit">Sign In as Driver</button>' +
          '</form>'
        ) : (
          '<form onsubmit="handleDriverRegister(event)" class="grid grid-2">' +
            '<div><label>Driver ID *</label><input id="drId" required placeholder="DRV025" /></div>' +
            '<div><label>Full Name *</label><input id="drName" required placeholder="Driver name" /></div>' +
            '<div><label>Mobile Number *</label><input id="drPhone" required placeholder="10-digit mobile" /></div>' +
            '<div><label>License No *</label><input id="drLic" required placeholder="MH09-..." /></div>' +
            '<div style="grid-column:1/-1;"><label>Assign Bus</label><select id="drBus"><option value="">Assign later</option>' +
              db.routes.map(r => '<option value="' + esc(r.busNumber) + '">Bus ' + esc(r.busNumber) + ' – ' + esc(r.routeName) + '</option>').join('') +
            '</select></div>' +
            '<div style="grid-column:1/-1;"><label>Create Password (min 8 chars, letters + numbers) *</label><div class="pw-wrap"><input id="drPw" type="password" required minlength="8" placeholder="Min 8 chars + numbers" /><button type="button" class="pw-toggle" onclick="togglePw(this)">Show</button></div></div>' +
            '<div style="grid-column:1/-1;"><button class="btn btn-primary" style="width:100%;" type="submit">Register Driver Account</button></div>' +
          '</form>'
        )) +
      '</div>';
    }

    function handleDriverLogin(e) {
      e.preventDefault();
      const idVal = document.getElementById('dlId').value.trim().toLowerCase();
      const pw = document.getElementById('dlPw').value;
      const found = db.drivers.find(d => (d.driverId.toLowerCase() === idVal || d.phone === idVal) && d.password === pw);
      if (!found) return setFlash('err', 'Invalid Driver ID/Mobile or password.');
      currentUser = { role: 'driver', id: found.driverId, name: found.fullName };
      setView('portal');
    }

    function handleDriverRegister(e) {
      e.preventDefault();
      const driverId = document.getElementById('drId').value.trim().toUpperCase();
      const fullName = document.getElementById('drName').value.trim();
      const phone = document.getElementById('drPhone').value.trim();
      const licenseNumber = document.getElementById('drLic').value.trim();
      const busNumber = document.getElementById('drBus').value;
      const password = document.getElementById('drPw').value;
      if (!/^(?=.*[A-Za-z])(?=.*\\d).{8,}$/.test(password)) {
        return setFlash('err', 'Password must be at least 8 characters with letters and numbers.');
      }
      if (db.drivers.some(d => d.driverId === driverId)) {
        return setFlash('err', 'Driver ID already exists.');
      }
      db.drivers.push({ id: Date.now(), driverId, fullName, phone, licenseNumber, busNumber, password });
      if (busNumber) {
        const route = db.routes.find(r => r.busNumber === busNumber);
        if (route) { route.driverName = fullName; route.driverPhone = phone; }
      }
      saveState();
      currentUser = { role: 'driver', id: driverId, name: fullName };
      setFlash('ok', 'Driver registered successfully!');
      setView('portal');
    }

    function renderAdminAuth() {
      const needsSetup = !db.adminPassword;
      return '<div class="card" style="max-width:440px;margin:0 auto;">' +
        '<h2>' + (needsSetup ? 'Set Local Admin Passcode' : 'Admin Login') + '</h2>' +
        '<p class="muted">Offline standalone admin console for fleet, students, and PhonePe verification.</p>' +
        '<form onsubmit="handleAdminLogin(event)" class="grid" style="margin-top:14px;">' +
          '<div><label>Admin ID</label><input value="ADMIN001" disabled class="mono" /></div>' +
          '<div><label>' + (needsSetup ? 'Create Passcode (min 8 chars + numbers)' : 'Passcode') + '</label><div class="pw-wrap"><input id="admPw" type="password" required minlength="8" placeholder="Enter passcode" /><button type="button" class="pw-toggle" onclick="togglePw(this)">Show</button></div></div>' +
          '<button class="btn btn-primary" type="submit">' + (needsSetup ? 'Save Passcode & Open Admin' : 'Sign In as Admin') + '</button>' +
        '</form>' +
      '</div>';
    }

    function handleAdminLogin(e) {
      e.preventDefault();
      const pw = document.getElementById('admPw').value;
      if (!db.adminPassword) {
        if (!/^(?=.*[A-Za-z])(?=.*\\d).{8,}$/.test(pw)) {
          return setFlash('err', 'Passcode must be at least 8 characters with letters and numbers.');
        }
        db.adminPassword = pw;
        saveState();
      } else if (pw !== db.adminPassword) {
        return setFlash('err', 'Incorrect admin passcode.');
      }
      currentUser = { role: 'admin', id: 'ADMIN001', name: 'Transport Admin' };
      setView('portal');
    }

    function renderStudentPortal() {
      const stu = db.students.find(s => s.studentId === currentUser.id);
      if (!stu) return '';
      const route = db.routes.find(r => r.id === Number(stu.routeId));
      const stopFee = getStopFees(route, stu.stopName);
      const semFee = stopFee && stopFee.yearlyFee ? Math.round(stopFee.yearlyFee / 2) : null;
      const myPays = db.payments.filter(p => p.studentId === stu.studentId);
      const upiUrl = 'upi://pay?pa=' + encodeURIComponent(SEED_DATA.upiId) + '&pn=' + encodeURIComponent(SEED_DATA.payeeName) + '&cu=INR' + (semFee ? '&am=' + semFee : '');

      return '<div class="grid" style="gap:16px;">' +
        '<div class="grid grid-4">' +
          '<div class="card"><div class="muted">Student</div><div style="font-weight:700;margin-top:4px;">' + esc(stu.fullName) + '</div><div class="mono muted">' + esc(stu.studentId) + '</div></div>' +
          '<div class="card"><div class="muted">Course &amp; Year</div><div style="font-weight:700;margin-top:4px;">' + esc(stu.course) + ' · ' + esc(stu.department) + '</div><div class="muted">' + esc(stu.year) + '</div></div>' +
          '<div class="card"><div class="muted">Assigned Bus &amp; Stop</div><div style="font-weight:700;margin-top:4px;">' + (route ? 'Bus ' + esc(route.busNumber) + ' – ' + esc(route.routeName) : 'Unassigned') + '</div><div class="muted">' + esc(stu.stopName) + (stopFee && stopFee.time ? ' (' + esc(stopFee.time) + ')' : '') + '</div></div>' +
          '<div class="card"><div class="muted">Fee Status</div><div style="margin-top:6px;"><span class="badge ' + (stu.feeStatus === 'paid' ? 'badge-green' : stu.feeStatus === 'partial' ? 'badge-blue' : 'badge-amber') + '">' + esc(stu.feeStatus.toUpperCase()) + '</span></div></div>' +
        '</div>' +
        '<div class="grid grid-2">' +
          '<div class="card">' +
            '<h3>PhonePe UPI Bus Fee Payment (50% Semester Compulsory)</h3>' +
            '<p class="muted">Scan QR or pay via PhonePe UPI ID <strong class="mono">' + esc(SEED_DATA.upiId) + '</strong>. Monthly option is disabled; minimum 50% one-semester fee applies.</p>' +
            '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;margin-top:12px;">' +
              (SEED_DATA.qrDataUri ? '<img src="' + SEED_DATA.qrDataUri + '" alt="PhonePe QR" class="qr-img" />' : '') +
              '<div style="flex:1;min-width:200px;">' +
                '<div style="font-size:13px;">UPI ID: <strong class="mono">' + esc(SEED_DATA.upiId) + '</strong></div>' +
                '<div style="font-size:13px;margin-top:4px;">One Semester (50% Compulsory): <strong class="mono" style="color:var(--blue-dark);">' + fmtFee(semFee) + '</strong></div>' +
                '<div style="font-size:13px;margin-top:4px;">Yearly (100%): <strong class="mono">' + fmtFee(stopFee ? stopFee.yearlyFee : null) + '</strong></div>' +
                '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">' +
                  '<a class="btn btn-primary btn-sm" href="' + esc(upiUrl) + '">Open PhonePe / UPI App</a>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<form onsubmit="submitStudentPayment(event)" class="grid grid-2" style="margin-top:14px;">' +
              '<div><label>Payment Plan</label><select id="spPlan"><option value="semester">One Semester (50% Compulsory)</option><option value="yearly">Yearly Full (100%)</option><option value="daily">Daily Pass</option></select></div>' +
              '<div><label>Amount (₹)</label><input id="spAmt" type="number" required value="' + esc(semFee || '') + '" placeholder="Enter fee amount" /></div>' +
              '<div style="grid-column:1/-1;"><label>PhonePe UTR / Transaction Reference (12 digits) *</label><input id="spUtr" required minlength="8" placeholder="Enter UTR reference" /></div>' +
              '<div style="grid-column:1/-1;"><button class="btn btn-primary" type="submit">Submit UTR for Verification</button></div>' +
            '</form>' +
          '</div>' +
          '<div class="card">' +
            '<h3>Student Digital Pass &amp; Payment History</h3>' +
            '<div style="padding:12px;border:1px solid var(--border);border-radius:8px;background:#f8fafc;margin-top:8px;">' +
              '<div class="muted">QR Pass Token</div>' +
              '<div class="mono" style="font-weight:700;font-size:15px;color:var(--blue-dark);">' + esc(stu.qrToken) + '</div>' +
              '<div class="muted" style="margin-top:4px;">Mobile: <a class="phone-link" href="tel:' + esc(stu.phone) + '">' + esc(stu.phone) + '</a></div>' +
            '</div>' +
            '<div class="table-wrap" style="margin-top:12px;"><table><thead><tr><th>Plan</th><th>Amount</th><th>UTR Ref</th><th>Status</th></tr></thead><tbody>' +
              (myPays.length ? myPays.map(p => '<tr><td>' + esc(p.plan) + '</td><td class="mono">' + fmtFee(p.amount) + '</td><td class="mono">' + esc(p.utr) + '</td><td><span class="badge">' + esc(p.status) + '</span></td></tr>').join('') : '<tr><td colspan="4" class="muted">No payments submitted yet.</td></tr>') +
            '</tbody></table></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    function submitStudentPayment(e) {
      e.preventDefault();
      const plan = document.getElementById('spPlan').value;
      const amount = Number(document.getElementById('spAmt').value);
      const utr = document.getElementById('spUtr').value.trim();
      if (!amount || amount <= 0 || utr.length < 8) return setFlash('err', 'Enter valid amount and UTR.');
      db.payments.push({ id: Date.now(), studentId: currentUser.id, plan, amount, utr, status: 'pending' });
      saveState();
      setFlash('ok', 'Payment UTR submitted for Admin verification.');
    }

    function renderDriverPortal() {
      const drv = db.drivers.find(d => d.driverId === currentUser.id);
      const route = drv && drv.busNumber ? db.routes.find(r => r.busNumber === drv.busNumber) : null;
      const assignedStudents = route ? db.students.filter(s => Number(s.routeId) === route.id) : [];
      const today = new Date().toISOString().slice(0, 10);

      return '<div class="grid" style="gap:16px;">' +
        '<div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">' +
          '<div><h2 style="margin:0;">Driver Console · ' + esc(drv ? drv.fullName : currentUser.name) + '</h2>' +
          '<p class="muted">' + (route ? 'Bus ' + esc(route.busNumber) + ' – ' + esc(route.routeName) : 'No bus assigned') + '</p></div>' +
          (route ? '<div><select onchange="updateDriverTripStatus(' + route.id + ', this.value)">' +
            ['idle','on_route','delayed','breakdown','completed'].map(st => '<option value="' + st + '" ' + (route.tripStatus === st ? 'selected' : '') + '>' + st.toUpperCase() + '</option>').join('') +
          '</select></div>' : '') +
        '</div>' +
        '<div class="card">' +
          '<h3>Assigned Students &amp; Attendance (' + esc(today) + ')</h3>' +
          '<div class="table-wrap" style="margin-top:10px;"><table><thead><tr><th>Student ID</th><th>Name</th><th>Mobile No</th><th>Stop</th><th>Today</th><th>Mark</th></tr></thead><tbody>' +
            (assignedStudents.length ? assignedStudents.map(s => {
              const att = db.attendance.find(a => a.studentId === s.studentId && a.date === today);
              return '<tr>' +
                '<td class="mono">' + esc(s.studentId) + '</td>' +
                '<td><strong>' + esc(s.fullName) + '</strong></td>' +
                '<td><a class="phone-link mono" href="tel:' + esc(s.phone) + '">' + esc(s.phone) + '</a></td>' +
                '<td>' + esc(s.stopName) + '</td>' +
                '<td>' + (att ? '<span class="badge ' + (att.status === 'present' ? 'badge-green' : 'badge-red') + '">' + esc(att.status.toUpperCase()) + '</span>' : '<span class="muted">Not Marked</span>') + '</td>' +
                '<td><button class="btn btn-sm" style="background:var(--green-soft);color:var(--green);border-color:#a7f3d0;" onclick="markAtt(\\'' + esc(s.studentId) + '\\',\\'present\\')">Present</button> <button class="btn btn-sm" onclick="markAtt(\\'' + esc(s.studentId) + '\\',\\'absent\\')">Absent</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="muted">No students assigned to this bus yet.</td></tr>') +
          '</tbody></table></div>' +
        '</div>' +
      '</div>';
    }

    function updateDriverTripStatus(routeId, status) {
      const r = db.routes.find(x => x.id === routeId);
      if (r) { r.tripStatus = status; saveState(); setFlash('ok', 'Trip status updated.'); }
    }

    function markAtt(studentId, status) {
      const today = new Date().toISOString().slice(0, 10);
      db.attendance = db.attendance.filter(a => !(a.studentId === studentId && a.date === today));
      db.attendance.push({ studentId, date: today, status });
      saveState();
      render();
    }

    function renderAdminPortal() {
      const tabBtns = [
        ['buses', 'College Buses Fleet'],
        ['students', 'Students (' + db.students.length + ')'],
        ['drivers', 'Drivers (' + db.drivers.length + ')'],
        ['payments', 'PhonePe Payments (' + db.payments.length + ')']
      ].map(([id, label]) => '<button class="btn ' + (adminTab === id ? 'btn-primary' : '') + '" onclick="adminTab=\\'' + id + '\\';render();">' + label + '</button>').join('');

      let body = '';
      if (adminTab === 'buses') {
        body = '<div class="table-wrap"><table><thead><tr><th>Bus No</th><th>Registration</th><th>Route</th><th>Driver</th><th>Capacity</th><th>Trip Status</th><th>Edit</th></tr></thead><tbody>' +
          db.routes.map(r =>
            '<tr>' +
              '<td class="mono" style="color:var(--blue-dark);font-weight:700;">' + esc(r.busNumber) + '</td>' +
              '<td class="mono">' + esc(r.registrationNo) + '</td>' +
              '<td>' + esc(r.routeName) + '</td>' +
              '<td>' + esc(r.driverName || 'Unassigned') + '</td>' +
              '<td class="mono">' + r.capacity + '</td>' +
              '<td>' + esc(r.tripStatus) + '</td>' +
              '<td><button class="btn btn-sm" onclick="openEditBus(' + r.id + ')">Edit</button></td>' +
            '</tr>'
          ).join('') +
        '</tbody></table></div>';
      } else if (adminTab === 'students') {
        const sq = stuFilters.search.trim().toLowerCase();
        const filtered = db.students.filter(s =>
          (stuFilters.course === 'All' || s.course === stuFilters.course) &&
          (stuFilters.dept === 'All' || s.department === stuFilters.dept) &&
          (stuFilters.year === 'All' || s.year === stuFilters.year) &&
          (!sq || (s.studentId + ' ' + s.fullName + ' ' + s.phone).toLowerCase().includes(sq))
        );
        body = '<div class="card" style="margin-bottom:12px;">' +
          '<div class="grid grid-4">' +
            '<input placeholder="Search ID, name, mobile..." value="' + esc(stuFilters.search) + '" oninput="stuFilters.search=this.value;render();" />' +
            '<select onchange="stuFilters.course=this.value;render();"><option value="All">All Courses</option>' + Object.keys(SEED_DATA.education).map(c => '<option value="' + esc(c) + '" ' + (stuFilters.course === c ? 'selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>' +
            '<select onchange="stuFilters.year=this.value;render();"><option value="All">All Years</option><option ' + (stuFilters.year === 'First Year' ? 'selected' : '') + '>First Year</option><option ' + (stuFilters.year === 'Second Year' ? 'selected' : '') + '>Second Year</option><option ' + (stuFilters.year === 'Third Year' ? 'selected' : '') + '>Third Year</option><option ' + (stuFilters.year === 'Fourth Year' ? 'selected' : '') + '>Fourth Year</option></select>' +
          '</div></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Student ID</th><th>Name &amp; Mobile</th><th>Course</th><th>Dept &amp; Year</th><th>Bus &amp; Stop</th><th>Fee Status</th></tr></thead><tbody>' +
            filtered.map(s => {
              const r = db.routes.find(x => x.id === Number(s.routeId));
              return '<tr>' +
                '<td class="mono">' + esc(s.studentId) + '</td>' +
                '<td><strong>' + esc(s.fullName) + '</strong><br/><a class="phone-link mono" style="font-size:12px;" href="tel:' + esc(s.phone) + '">' + esc(s.phone) + '</a></td>' +
                '<td>' + esc(s.course) + '</td>' +
                '<td>' + esc(s.department) + ' · ' + esc(s.year) + '</td>' +
                '<td>' + (r ? 'Bus ' + esc(r.busNumber) + ' (' + esc(s.stopName) + ')' : 'Unassigned') + '</td>' +
                '<td><span class="badge">' + esc(s.feeStatus) + '</span></td>' +
              '</tr>';
            }).join('') +
          '</tbody></table></div>';
      } else if (adminTab === 'drivers') {
        body = '<div class="table-wrap"><table><thead><tr><th>Driver ID</th><th>Name</th><th>Mobile</th><th>License</th><th>Bus</th></tr></thead><tbody>' +
          db.drivers.map(d =>
            '<tr><td class="mono">' + esc(d.driverId) + '</td><td><strong>' + esc(d.fullName) + '</strong></td><td><a class="phone-link mono" href="tel:' + esc(d.phone) + '">' + esc(d.phone) + '</a></td><td class="mono">' + esc(d.licenseNumber) + '</td><td class="mono">' + esc(d.busNumber || 'Unassigned') + '</td></tr>'
          ).join('') +
        '</tbody></table></div>';
      } else {
        body = '<div class="table-wrap"><table><thead><tr><th>Student ID</th><th>Plan</th><th>Amount</th><th>UTR Ref</th><th>Status</th><th>Verify</th></tr></thead><tbody>' +
          (db.payments.length ? db.payments.map(p =>
            '<tr><td class="mono">' + esc(p.studentId) + '</td><td>' + esc(p.plan) + '</td><td class="mono">' + fmtFee(p.amount) + '</td><td class="mono">' + esc(p.utr) + '</td><td><span class="badge">' + esc(p.status) + '</span></td>' +
            '<td><button class="btn btn-sm" onclick="verifyPay(' + p.id + ',\\'paid\\')">Verify</button> <button class="btn btn-sm btn-danger" onclick="verifyPay(' + p.id + ',\\'rejected\\')">Reject</button></td></tr>'
          ).join('') : '<tr><td colspan="6" class="muted">No payment submissions yet.</td></tr>') +
        '</tbody></table></div>';
      }

      return '<div><div class="tabs">' + tabBtns + '</div>' + body + '</div>';
    }

    function verifyPay(payId, status) {
      const p = db.payments.find(x => x.id === payId);
      if (!p) return;
      p.status = status;
      if (status === 'paid') {
        const s = db.students.find(x => x.studentId === p.studentId);
        if (s) s.feeStatus = p.plan === 'semester' ? 'partial' : 'paid';
      }
      saveState();
      setFlash('ok', 'Payment marked as ' + status + '.');
    }

    function openEditBus(routeId) {
      const r = db.routes.find(x => x.id === routeId);
      if (!r) return;
      const modal = document.getElementById('modalRoot');
      modal.innerHTML = '<div class="modal-backdrop"><form class="modal grid" onsubmit="saveEditBus(event, ' + r.id + ')">' +
        '<h3>Edit Bus ' + esc(r.busNumber) + '</h3>' +
        '<div class="grid grid-2">' +
          '<div><label>Bus No</label><input id="ebNo" required value="' + esc(r.busNumber) + '" /></div>' +
          '<div><label>Registration</label><input id="ebReg" required value="' + esc(r.registrationNo) + '" /></div>' +
        '</div>' +
        '<div><label>Route Name</label><input id="ebRoute" required value="' + esc(r.routeName) + '" /></div>' +
        '<div><label>Driver Name</label><input id="ebDriver" value="' + esc(r.driverName || '') + '" /></div>' +
        '<div class="grid grid-2">' +
          '<div><label>Capacity</label><input id="ebCap" type="number" min="1" max="150" required value="' + r.capacity + '" /></div>' +
          '<div><label>Trip Status</label><select id="ebStatus">' +
            ['idle','on_route','delayed','breakdown','completed'].map(st => '<option value="' + st + '" ' + (r.tripStatus === st ? 'selected' : '') + '>' + st + '</option>').join('') +
          '</select></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:end;gap:8px;margin-top:8px;">' +
          '<button type="button" class="btn" onclick="document.getElementById(\\'modalRoot\\').innerHTML=\\'\\'">Cancel</button>' +
          '<button type="submit" class="btn btn-primary">Save Changes</button>' +
        '</div>' +
      '</form></div>';
    }

    function saveEditBus(e, routeId) {
      e.preventDefault();
      const r = db.routes.find(x => x.id === routeId);
      if (!r) return;
      r.busNumber = document.getElementById('ebNo').value.trim();
      r.registrationNo = document.getElementById('ebReg').value.trim();
      r.routeName = document.getElementById('ebRoute').value.trim();
      r.driverName = document.getElementById('ebDriver').value.trim() || null;
      r.capacity = Number(document.getElementById('ebCap').value) || 52;
      r.tripStatus = document.getElementById('ebStatus').value;
      saveState();
      document.getElementById('modalRoot').innerHTML = '';
      setFlash('ok', 'Bus ' + r.busNumber + ' updated.');
    }

    function render() {
      renderNav();
      const root = document.getElementById('appRoot');
      const alertHtml = flash
        ? '<div class="alert ' + (flash.type === 'err' ? 'alert-err' : 'alert-ok') + '">' + esc(flash.text) + '</div>'
        : '';

      let content = '';
      if (currentView === 'routes') content = renderRoutes();
      else if (currentView === 'student_auth') content = renderStudentAuth();
      else if (currentView === 'driver_auth') content = renderDriverAuth();
      else if (currentView === 'admin_auth') content = renderAdminAuth();
      else if (currentView === 'portal' && currentUser) {
        if (currentUser.role === 'student') content = renderStudentPortal();
        else if (currentUser.role === 'driver') content = renderDriverPortal();
        else content = renderAdminPortal();
      } else {
        content = renderHome();
      }
      root.innerHTML = alertHtml + content;
    }

    render();
  </script>
</body>
</html>
`;
}
