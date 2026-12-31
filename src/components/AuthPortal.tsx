import { useEffect, useState, type FormEvent } from 'react';
import {
  Bus,
  ShieldCheck,
  GraduationCap,
  IdCard,
  Search,
  AlertCircle,
  ArrowRight,
  Clock,
  MapPin,
  Loader2,
  Download,
} from 'lucide-react';
import { apiRequest, setSessionToken } from '../lib/api.ts';
import { EDUCATION_CATEGORIES, EDUCATION_CATEGORY_LIST, type EducationCategory } from '../lib/education.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { AuthUser, RouteStopItem, RouteSummary, UserRole } from '../types.ts';
import { formatFee } from '../types.ts';
import PasswordInput from './PasswordInput.tsx';

interface AuthPortalProps {
  onAuthenticated: (user: AuthUser) => void;
}

export default function AuthPortal({ onAuthenticated }: AuthPortalProps) {
  const [view, setView] = useState<'home' | 'routes' | 'admin' | 'student' | 'driver'>('home');
  const [studentMode, setStudentMode] = useState<'login' | 'register'>('login');
  const [driverMode, setDriverMode] = useState<'login' | 'register'>('login');
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [routesLoading, setRoutesLoading] = useState(true);
  const [routesError, setRoutesError] = useState<string | null>(null);
  const [routeSearch, setRouteSearch] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [adminNeedsSetup, setAdminNeedsSetup] = useState<boolean>(false);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupName, setSetupName] = useState('Transport Administrator');
  const [setupEmail, setSetupEmail] = useState('');

  // Student registration fields
  const [regId, setRegId] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCategory, setRegCategory] = useState<'' | EducationCategory>('');
  const [regDept, setRegDept] = useState('');
  const [regYear, setRegYear] = useState('');
  const [regRoll, setRegRoll] = useState('');
  const [regRouteId, setRegRouteId] = useState<string>('');
  const [regStopId, setRegStopId] = useState<string>('');
  const [regStopName, setRegStopName] = useState<string>('');
  const [regStops, setRegStops] = useState<RouteStopItem[]>([]);
  const [regRouteMeta, setRegRouteMeta] = useState<{
    id: number;
    busId: number | null;
    busNumber: string | null;
    routeName: string;
  } | null>(null);
  const [regStopsLoading, setRegStopsLoading] = useState(false);
  const [regStopsError, setRegStopsError] = useState<string | null>(null);
  const [regPassword, setRegPassword] = useState('');

  // Driver registration fields
  const [drvRegId, setDrvRegId] = useState('');
  const [drvRegName, setDrvRegName] = useState('');
  const [drvRegPhone, setDrvRegPhone] = useState('');
  const [drvRegEmail, setDrvRegEmail] = useState('');
  const [drvRegLicense, setDrvRegLicense] = useState('');
  const [drvRegExp, setDrvRegExp] = useState('3');
  const [drvRegBusId, setDrvRegBusId] = useState('');
  const [drvRegPassword, setDrvRegPassword] = useState('');
  const [drvRegConfirm, setDrvRegConfirm] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadPublicRoutes() {
    setRoutesLoading(true);
    setRoutesError(null);
    try {
      const res = await fetch('/api/public/routes');
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to load bus routes.');
      }
      const list: RouteSummary[] = Array.isArray(data.routes) ? data.routes : [];
      setRoutes(list);
      setSelectedRouteId((prev) => prev ?? (list.length > 0 ? list[0].id : null));
    } catch (err) {
      setRoutesError(err instanceof Error ? err.message : 'Unable to load bus routes.');
    } finally {
      setRoutesLoading(false);
    }
  }

  async function loadStopsForRoute(routeId: string, signal?: AbortSignal) {
    if (!routeId) {
      setRegStops([]);
      setRegRouteMeta(null);
      setRegStopsError(null);
      setRegStopsLoading(false);
      return;
    }

    setRegStopsLoading(true);
    setRegStopsError(null);
    setRegStops([]);
    setRegRouteMeta(null);

    try {
      const res = await fetch(`/api/public/routes/${encodeURIComponent(routeId)}/stops`, { signal });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to fetch boarding stops for the selected route.');
      }
      if (signal?.aborted) return;
      setRegRouteMeta(data.route ?? null);
      setRegStops(Array.isArray(data.stops) ? data.stops : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setRegStopsError(
        err instanceof Error ? err.message : 'Failed to load boarding stops. Please try again.',
      );
    } finally {
      if (!signal?.aborted) {
        setRegStopsLoading(false);
      }
    }
  }

  useEffect(() => {
    apiRequest<{ needsSetup: boolean }>('/api/auth/admin-status')
      .then((res) => setAdminNeedsSetup(res.needsSetup))
      .catch(() => {});

    loadPublicRoutes();
  }, []);

  useEffect(() => {
    if (!regRouteId) {
      setRegStops([]);
      setRegRouteMeta(null);
      setRegStopsError(null);
      setRegStopsLoading(false);
      return;
    }
    const controller = new AbortController();
    loadStopsForRoute(regRouteId, controller.signal);
    return () => controller.abort();
  }, [regRouteId]);

  function switchView(next: 'home' | 'routes' | 'admin' | 'student' | 'driver') {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    if (next === 'admin') setIdentifier('ADMIN001');
    else setIdentifier('');
    setView(next);
  }

  async function handleRoleLogin(e: FormEvent, role: UserRole) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ role, identifier, password }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminSetup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin/setup', {
        method: 'POST',
        body: JSON.stringify({
          password,
          fullName: setupName,
          email: setupEmail,
        }),
      });
      setAdminNeedsSetup(false);
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete Admin setup.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStudentRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!regCategory) {
      setError('Please select a Course.');
      return;
    }
    if (!regDept) {
      setError('Please select a Department.');
      return;
    }
    if (!regYear) {
      setError('Please select a Year.');
      return;
    }
    const matchedStop = regStops.find(
      (st) =>
        (regStopId && String(st.routeStopId) === regStopId) ||
        st.stopName.trim().toLowerCase() === regStopName.trim().toLowerCase(),
    );
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/student/register', {
        method: 'POST',
        body: JSON.stringify({
          studentId: regId,
          fullName: regName,
          email: regEmail,
          phone: regPhone,
          educationCategory: regCategory,
          department: regDept,
          yearOfStudy: regYear,
          rollNo: regRoll,
          password: regPassword,
          routeId: regRouteId ? Number(regRouteId) : null,
          routeStopId: matchedStop ? matchedStop.routeStopId : null,
          boardingStopName: regStopName.trim() || null,
        }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDriverRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (drvRegPassword.length < 8 || !/[A-Za-z]/.test(drvRegPassword) || !/[0-9]/.test(drvRegPassword)) {
      setError('Password must be at least 8 characters with both letters and numbers.');
      return;
    }
    if (drvRegPassword !== drvRegConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/driver/register', {
        method: 'POST',
        body: JSON.stringify({
          driverId: drvRegId,
          fullName: drvRegName,
          phone: drvRegPhone,
          email: drvRegEmail,
          licenseNumber: drvRegLicense,
          experienceYears: drvRegExp ? Number(drvRegExp) : 3,
          busId: drvRegBusId ? Number(drvRegBusId) : null,
          password: drvRegPassword,
        }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Driver registration failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleAuth(preferredRole: 'student' | 'driver') {
    setError(null);
    setBusy(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken, preferredRole }),
      });
      setSessionToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  const filteredRoutes = routes.filter((r) => {
    const q = routeSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.routeName.toLowerCase().includes(q) ||
      (r.busNumber ?? '').toLowerCase().includes(q) ||
      r.stops.some((st) => st.stopName.toLowerCase().includes(q))
    );
  });

  const activeDirectoryRoute =
    routes.find((r) => r.id === selectedRouteId) ?? filteredRoutes[0] ?? null;
  const regSelectedRoute = routes.find((r) => String(r.id) === regRouteId) ?? null;
  const regSelectedStop =
    regStops.find(
      (st) =>
        (regStopId && String(st.routeStopId) === regStopId) ||
        (regStopName.trim() !== '' &&
          st.stopName.trim().toLowerCase() === regStopName.trim().toLowerCase()),
    ) ?? null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => switchView('home')}
            className="text-base font-bold tracking-tight text-blue-900 whitespace-nowrap shrink-0 sm:text-lg"
          >
            SmartBus College
          </button>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <button
              type="button"
              onClick={() => switchView('home')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 ${view === 'home' ? 'text-blue-700' : ''}`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => switchView('routes')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 ${view === 'routes' ? 'text-blue-700' : ''}`}
            >
              20 Bus Routes
            </button>
            <button
              type="button"
              onClick={() => switchView('student')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 ${view === 'student' ? 'text-blue-700' : ''}`}
            >
              Student Portal
            </button>
            <button
              type="button"
              onClick={() => switchView('driver')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-blue-700 ${view === 'driver' ? 'text-blue-700' : ''}`}
            >
              Driver Portal
            </button>
          </nav>

          <button
            type="button"
            onClick={() => switchView('admin')}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800"
          >
            Admin Login
          </button>
        </div>
        {/* Mobile portal quick-access bar */}
        <div className="flex items-center justify-around border-t border-slate-100 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-700 md:hidden">
          <button
            type="button"
            onClick={() => switchView('routes')}
            className={`rounded-md px-3 py-1.5 ${view === 'routes' ? 'bg-blue-100 text-blue-800' : ''}`}
          >
            20 Routes
          </button>
          <button
            type="button"
            onClick={() => {
              setStudentMode('login');
              switchView('student');
            }}
            className={`rounded-md px-3 py-1.5 ${view === 'student' ? 'bg-blue-100 text-blue-800' : ''}`}
          >
            Student Login
          </button>
          <button
            type="button"
            onClick={() => switchView('driver')}
            className={`rounded-md px-3 py-1.5 ${view === 'driver' ? 'bg-blue-100 text-blue-800' : ''}`}
          >
            Driver Login
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        {view === 'home' && (
          <div className="space-y-12">
            {/* Hero Section */}
            <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-7">
                <p className="text-sm font-medium text-blue-700">
                  Engineering College Transport Department · Gargoti Campus
                </p>
                <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                  Smart College Bus Transport Management System
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
                  Centralized operations for all 20 college bus routes from Aini to Chimane. Manage stop timings, daily, monthly, and yearly fee schedules, student QR attendance, live map tracking, and driver trip logs under strict role-based security.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => switchView('routes')}
                    className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
                  >
                    Browse All 20 Routes
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentMode('register');
                      switchView('student');
                    }}
                    className="rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    Student Registration
                  </button>
                  <a
                    href="/api/export/html"
                    download="smart-college-bus-transport.html"
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-800 transition-colors hover:bg-blue-100"
                  >
                    <Download className="h-4 w-4" />
                    Download HTML File
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
                <h2 className="text-base font-semibold text-slate-900">Choose Your Login Portal</h2>
                <button
                  type="button"
                  onClick={() => switchView('admin')}
                  className="group flex items-start gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 group-hover:text-blue-900">College Admin</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Sign in with Admin ID (ADMIN001) to manage buses, routes, fees, students, drivers, and reports.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStudentMode('login');
                    switchView('student');
                  }}
                  className="group flex items-start gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-800">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 group-hover:text-blue-900">Student Dashboard</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      View assigned bus, boarding stop timing, fees, payment receipts, QR pass, and live tracking.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => switchView('driver')}
                  className="group flex items-start gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-800">
                    <IdCard className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 group-hover:text-blue-900">Driver Dashboard</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Start/end trips, share live GPS, scan student QR attendance, and report breakdowns.
                    </p>
                  </div>
                </button>
              </div>
            </section>

            {/* Full-width 4-column summary strip */}
            <section className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="p-6">
                <p className="text-sm text-slate-500">Imported Bus Routes</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{routes.length || 20}</p>
              </div>
              <div className="p-6">
                <p className="text-sm text-slate-500">Total Route Stops</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {routes.reduce((sum, r) => sum + r.stopCount, 0) || 345}
                </p>
              </div>
              <div className="p-6">
                <p className="text-sm text-slate-500">Morning Dispatch</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">07:50 AM</p>
              </div>
              <div className="p-6">
                <p className="text-sm text-slate-500">Role Security</p>
                <p className="mt-1 text-2xl font-bold text-blue-700">3 Portals</p>
              </div>
            </section>

            {/* Quick Route Preview */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Official Bus Routes (01 – 20)</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Imported verbatim from the college route and fee schedule PDF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchView('routes')}
                  className="text-sm font-medium text-blue-700 hover:text-blue-800 hover:underline"
                >
                  Open full stop & fee directory
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {routes.slice(0, 8).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRouteId(r.id);
                      switchView('routes');
                    }}
                    className="rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-300"
                  >
                    <p className="text-xs text-slate-500">
                      Bus {r.busNumber} · {r.stopCount} stops
                    </p>
                    <p className="mt-1 font-semibold text-slate-900">{r.routeName}</p>
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600 tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-blue-700" />
                      {r.stops[0]?.arrivalTime ?? '—'} to {r.stops[r.stops.length - 1]?.arrivalTime ?? '—'}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {view === 'routes' && (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">College Bus Routes & Fee Schedule</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Search any bus number, route name, or boarding stop to view exact timings and fee details.
                </p>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={routeSearch}
                  onChange={(e) => setRouteSearch(e.target.value)}
                  placeholder="Search bus, route, or stop..."
                  className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-4 max-h-[680px] overflow-y-auto pr-1">
                {filteredRoutes.map((r) => {
                  const active = activeDirectoryRoute?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRouteId(r.id)}
                      className={`w-full rounded-lg border px-4 py-3 text-left transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-950'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-700">Bus {r.busNumber}</span>
                        <span className="text-xs text-slate-500 tabular-nums">{r.stopCount} stops</span>
                      </div>
                      <p className="mt-0.5 font-semibold">{r.routeName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {r.startPoint} – {r.endPoint}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-8">
                {activeDirectoryRoute ? (
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div className="border-b border-slate-200 px-6 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-medium text-blue-700">
                            Bus {activeDirectoryRoute.busNumber} · {activeDirectoryRoute.routeCode}
                          </p>
                          <h2 className="text-xl font-bold text-slate-900">{activeDirectoryRoute.routeName} Route</h2>
                        </div>
                        <p className="flex items-center gap-1.5 text-sm text-slate-600">
                          <MapPin className="h-4 w-4 text-blue-700" />
                          {activeDirectoryRoute.startPoint} to {activeDirectoryRoute.endPoint}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <tr>
                            <th className="px-4 py-3">Sr. No.</th>
                            <th className="px-4 py-3">Bus Stop Name</th>
                            <th className="px-4 py-3">Arrival Time</th>
                            <th className="px-4 py-3 text-right">Daily Fee</th>
                            <th className="px-4 py-3 text-right">Monthly Fee</th>
                            <th className="px-4 py-3 text-right">Yearly Fee</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeDirectoryRoute.stops.map((st) => (
                            <tr key={st.routeStopId} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">{st.stopSerialNo}</td>
                              <td className="px-4 py-2.5 font-medium text-slate-900">{st.stopName}</td>
                              <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">
                                {st.arrivalTime ?? 'Unavailable'}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                                {formatFee(st.dailyFee)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                                {formatFee(st.monthlyFee)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                                {formatFee(st.yearlyFee)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                    No matching routes found.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'admin' && (
          <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-700 text-white">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  {adminNeedsSetup ? 'Initialize Admin Security' : 'College Admin Login'}
                </h1>
                <p className="text-xs text-slate-500">Authorized Transport Department access only</p>
              </div>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {adminNeedsSetup ? (
              <form onSubmit={handleAdminSetup} className="space-y-4">
                <p className="rounded-md bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-blue-900">
                  First-run setup: create a strong password for <strong className="font-mono">ADMIN001</strong>. Once saved, it is hashed securely in PostgreSQL and this setup form locks permanently.
                </p>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Admin ID</label>
                  <input
                    type="text"
                    value="ADMIN001"
                    disabled
                    className="w-full rounded-md border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-sm text-slate-700"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Administrator Name</label>
                  <input
                    type="text"
                    required
                    value={setupName}
                    onChange={(e) => setSetupName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Email (optional)</label>
                  <input
                    type="email"
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="transport@college.edu"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Create Admin Password</label>
                  <PasswordInput
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 chars, letters & numbers"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Confirm Password</label>
                  <PasswordInput
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-md bg-blue-700 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {busy ? 'Saving...' : 'Claim ADMIN001 & Open Dashboard'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => handleRoleLogin(e, 'admin')} className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Admin ID</label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="ADMIN001"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
                  <PasswordInput
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter admin password"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-md bg-blue-700 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {busy ? 'Verifying...' : 'Sign In to Admin Dashboard'}
                </button>
              </form>
            )}
            <div className="mt-6 flex items-center justify-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span>Switch portal:</span>
              <button
                type="button"
                onClick={() => {
                  setStudentMode('login');
                  switchView('student');
                }}
                className="font-medium text-blue-700 hover:underline"
              >
                Student Login
              </button>
              <button
                type="button"
                onClick={() => switchView('driver')}
                className="font-medium text-blue-700 hover:underline"
              >
                Driver Login
              </button>
            </div>
          </div>
        )}

        {view === 'student' && (
          <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-8">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-100 text-blue-800">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Student Portal</h1>
                  <p className="text-xs text-slate-500">Use your unique Student ID or register below</p>
                </div>
              </div>
              <div className="flex rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStudentMode('login');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    studentMode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStudentMode('register');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    studentMode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {studentMode === 'login' ? (
              <div className="space-y-4">
                <form onSubmit={(e) => handleRoleLogin(e, 'student')} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">Student ID</label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. STU2026001"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
                    <PasswordInput
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-md bg-blue-700 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {busy ? 'Signing in...' : 'Sign In as Student'}
                  </button>
                </form>

                <div className="relative py-1 text-center text-xs text-slate-400">
                  <span className="bg-white px-2">or</span>
                  <div className="absolute inset-x-0 top-1/2 -z-10 border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleGoogleAuth('student')}
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Continue with Google
                </button>
              </div>
            ) : (
              <form onSubmit={handleStudentRegister} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Unique Student ID *</label>
                  <input
                    type="text"
                    required
                    value={regId}
                    onChange={(e) => setRegId(e.target.value)}
                    placeholder="STU2026001"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Student full name"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="student@college.edu"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Select Course *</label>
                  <select
                    required
                    value={regCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as '' | EducationCategory;
                      setRegCategory(nextCat);
                      setRegDept('');
                      setRegYear('');
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">Select Course</option>
                    {EDUCATION_CATEGORY_LIST.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label} – {cat.durationYears} Years
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Select Department *</label>
                  <select
                    required
                    disabled={!regCategory}
                    value={regDept}
                    onChange={(e) => setRegDept(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">
                      {regCategory ? 'Select Department' : 'Select Course first'}
                    </option>
                    {regCategory &&
                      EDUCATION_CATEGORIES[regCategory].departments.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Select Year *</label>
                  <select
                    required
                    disabled={!regCategory}
                    value={regYear}
                    onChange={(e) => setRegYear(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">
                      {regCategory ? 'Select Year' : 'Select Course first'}
                    </option>
                    {regCategory &&
                      EDUCATION_CATEGORIES[regCategory].years.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Roll Number</label>
                  <input
                    type="text"
                    value={regRoll}
                    onChange={(e) => setRegRoll(e.target.value)}
                    placeholder="Roll No"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-bus-route" className="mb-1 block text-xs font-medium text-slate-700">
                    Select Bus Route
                  </label>
                  <select
                    id="reg-bus-route"
                    value={regRouteId}
                    disabled={routesLoading}
                    onChange={(e) => {
                      const nextRouteId = e.target.value;
                      setRegRouteId(nextRouteId);
                      setRegStopId('');
                      setRegStopName('');
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">
                      {routesLoading ? 'Loading bus routes...' : 'Select Bus Route (or Assign later)'}
                    </option>
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        Bus {r.busNumber} – {r.routeName}
                      </option>
                    ))}
                  </select>
                  {routesError && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-red-700">
                      <span>{routesError}</span>
                      <button
                        type="button"
                        onClick={loadPublicRoutes}
                        className="font-medium underline hover:text-red-800 shrink-0"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="reg-boarding-stop" className="mb-1 block text-xs font-medium text-slate-700">
                    Boarding Stop Name
                  </label>
                  <input
                    id="reg-boarding-stop"
                    type="text"
                    list="reg-boarding-stop-list"
                    value={regStopName}
                    disabled={!regRouteId}
                    maxLength={120}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setRegStopName(nextName);
                      const exact = regStops.find(
                        (st) => st.stopName.trim().toLowerCase() === nextName.trim().toLowerCase(),
                      );
                      setRegStopId(exact ? String(exact.routeStopId) : '');
                    }}
                    placeholder={
                      !regRouteId
                        ? 'Select Bus Route first'
                        : 'Type boarding stop name'
                    }
                    autoComplete="off"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <datalist id="reg-boarding-stop-list">
                    {regStops.map((st) => (
                      <option key={st.routeStopId} value={st.stopName}>
                        {st.stopSerialNo}. {st.stopName} ({st.arrivalTime ?? 'NA'})
                      </option>
                    ))}
                  </datalist>
                  {regStopsLoading && (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-blue-700">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Fetching route stop suggestions...
                    </p>
                  )}
                  {!regStopsLoading && regStopsError && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-red-700">
                      <span>{regStopsError}</span>
                      <button
                        type="button"
                        onClick={() => loadStopsForRoute(regRouteId)}
                        className="font-medium underline hover:text-red-800 shrink-0"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {!regStopsLoading &&
                    !regStopsError &&
                    regRouteId &&
                    regStopName.trim() !== '' &&
                    !regSelectedStop && (
                      <p className="mt-1.5 text-xs text-slate-600">
                        Custom stop name will be saved with your registration for admin review.
                      </p>
                    )}
                </div>

                {regSelectedStop && (regRouteMeta || regSelectedRoute) && (
                  <div className="sm:col-span-2 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/70 pb-2.5">
                      <div>
                        <p className="text-xs font-medium text-blue-700">Selected Boarding Stop Details</p>
                        <p className="text-sm font-semibold text-slate-900">
                          Bus {regRouteMeta?.busNumber ?? regSelectedRoute?.busNumber} –{' '}
                          {regRouteMeta?.routeName ?? regSelectedRoute?.routeName}
                        </p>
                      </div>
                      <p className="text-xs font-medium text-slate-600">
                        Stop #{regSelectedStop.stopSerialNo}
                      </p>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-xs text-slate-500">Bus Number</dt>
                        <dd className="font-mono font-semibold text-slate-900">
                          Bus {regRouteMeta?.busNumber ?? regSelectedRoute?.busNumber ?? '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Route Name</dt>
                        <dd className="font-semibold text-slate-900">
                          {regRouteMeta?.routeName ?? regSelectedRoute?.routeName ?? '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Boarding Stop</dt>
                        <dd className="font-semibold text-slate-900">{regSelectedStop.stopName}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Arrival Time</dt>
                        <dd className="font-mono font-semibold tabular-nums text-slate-900">
                          {regSelectedStop.arrivalTime ?? 'Unavailable'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Daily Fee</dt>
                        <dd className="font-mono font-semibold tabular-nums text-slate-900">
                          {formatFee(regSelectedStop.dailyFee)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Monthly Fee</dt>
                        <dd className="font-mono font-semibold tabular-nums text-slate-900">
                          {formatFee(regSelectedStop.monthlyFee)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Yearly Fee</dt>
                        <dd className="font-mono font-semibold tabular-nums text-blue-800">
                          {formatFee(regSelectedStop.yearlyFee)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Create Password *</label>
                  <PasswordInput
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 8 characters with letters and numbers"
                    inputClassName="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-md bg-blue-700 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {busy ? 'Creating Account...' : 'Register Student Account'}
                  </button>
                </div>
              </form>
            )}
            <div className="mt-6 flex items-center justify-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span>Switch portal:</span>
              <button
                type="button"
                onClick={() => switchView('driver')}
                className="font-medium text-blue-700 hover:underline"
              >
                Driver Login
              </button>
              <button
                type="button"
                onClick={() => switchView('admin')}
                className="font-medium text-blue-700 hover:underline"
              >
                Admin Login
              </button>
            </div>
          </div>
        )}

        {view === 'driver' && (
          <div className={`mx-auto rounded-xl border border-slate-200 bg-white p-8 ${driverMode === 'register' ? 'max-w-xl' : 'max-w-md'}`}>
            <div className="mb-6 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white">
                  <Bus className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Driver Portal</h1>
                  <p className="text-xs text-slate-500">
                    {driverMode === 'login'
                      ? 'Sign in with your Driver ID and password'
                      : 'Create your driver account (8+ chars & numbers)'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setDriverMode('login');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    driverMode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setDriverMode('register');
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    driverMode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {driverMode === 'login' ? (
              <>
                <form onSubmit={(e) => handleRoleLogin(e, 'driver')} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">Driver ID</label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. DRV001"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
                    <PasswordInput
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter driver password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-md bg-blue-700 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {busy ? 'Signing in...' : 'Sign In to Driver Dashboard'}
                  </button>
                </form>

                <div className="relative my-4 text-center text-xs text-slate-400">
                  <span className="bg-white px-2">or</span>
                  <div className="absolute inset-x-0 top-1/2 -z-10 border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleGoogleAuth('driver')}
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Continue with Google
                </button>
              </>
            ) : (
              <form onSubmit={handleDriverRegister} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Driver ID *</label>
                  <input
                    type="text"
                    required
                    value={drvRegId}
                    onChange={(e) => setDrvRegId(e.target.value)}
                    placeholder="e.g. DRV001"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={drvRegName}
                    onChange={(e) => setDrvRegName(e.target.value)}
                    placeholder="Driver full name"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={drvRegPhone}
                    onChange={(e) => setDrvRegPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Email (optional)</label>
                  <input
                    type="email"
                    value={drvRegEmail}
                    onChange={(e) => setDrvRegEmail(e.target.value)}
                    placeholder="driver@college.edu"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">License Number *</label>
                  <input
                    type="text"
                    required
                    value={drvRegLicense}
                    onChange={(e) => setDrvRegLicense(e.target.value)}
                    placeholder="MH09 20200012345"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Experience (Years)</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={drvRegExp}
                    onChange={(e) => setDrvRegExp(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">Assign Bus Route (optional)</label>
                  <select
                    value={drvRegBusId}
                    onChange={(e) => setDrvRegBusId(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">Assign bus later (by Admin)</option>
                    {routes
                      .filter((r) => r.busId !== null)
                      .map((r) => (
                        <option key={r.id} value={r.busId!}>
                          Bus {r.busNumber} – {r.routeName}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Create Password *</label>
                  <PasswordInput
                    required
                    value={drvRegPassword}
                    onChange={(e) => setDrvRegPassword(e.target.value)}
                    placeholder="Min 8 chars, letters & numbers"
                    inputClassName="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Confirm Password *</label>
                  <PasswordInput
                    required
                    value={drvRegConfirm}
                    onChange={(e) => setDrvRegConfirm(e.target.value)}
                    placeholder="Re-enter password"
                    inputClassName="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <p className="sm:col-span-2 text-xs text-slate-500">
                  Password must be at least 8 characters and include both letters and numbers.
                </p>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-md bg-blue-700 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                  >
                    {busy ? 'Creating Account...' : 'Register Driver Account'}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 flex items-center justify-center gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span>Switch portal:</span>
              <button
                type="button"
                onClick={() => {
                  setStudentMode('login');
                  switchView('student');
                }}
                className="font-medium text-blue-700 hover:underline"
              >
                Student Login
              </button>
              <button
                type="button"
                onClick={() => switchView('admin')}
                className="font-medium text-blue-700 hover:underline"
              >
                Admin Login
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
