import { useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  Route as RouteIcon,
  Users,
  History,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Play,
  Square,
  Navigation,
  AlertTriangle,
  QrCode,
  PhoneCall,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { AuthUser, LiveBusMarker } from '../types.ts';
import { formatDateTime, formatTripStatus } from '../types.ts';
import LiveBusMap from './LiveBusMap.tsx';
import ChangePasswordPanel from './ChangePasswordPanel.tsx';

type DriverTab = 'overview' | 'route' | 'students' | 'trips' | 'security';

interface DriverDashboardProps {
  user: AuthUser;
  onLogout: () => void;
}

export default function DriverDashboard({ user, onLogout }: DriverDashboardProps) {
  const [tab, setTab] = useState<DriverTab>('overview');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [qrInput, setQrInput] = useState('');
  const [incidentMsg, setIncidentMsg] = useState('');
  const [sharingGps, setSharingGps] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    try {
      const res = await apiRequest<Record<string, any>>('/api/driver/dashboard');
      setData(res);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to load driver dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function handleStartTrip(tripType: 'morning' | 'evening') {
    try {
      await apiRequest('/api/driver/trips/start', {
        method: 'POST',
        body: JSON.stringify({ tripType }),
      });
      await loadDashboard();
      flash(`${tripType === 'morning' ? 'Morning' : 'Evening'} trip started.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to start trip.');
    }
  }

  async function handleEndTrip() {
    try {
      await apiRequest('/api/driver/trips/end', {
        method: 'POST',
        body: JSON.stringify({ notes: 'Completed safely via Driver Dashboard.' }),
      });
      await loadDashboard();
      flash('Trip marked completed.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to end trip.');
    }
  }

  async function handleStatusChange(tripStatus: string) {
    try {
      await apiRequest('/api/driver/bus-status', {
        method: 'PATCH',
        body: JSON.stringify({ tripStatus }),
      });
      await loadDashboard();
      flash(`Bus status updated to ${formatTripStatus(tripStatus)}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to update status.');
    }
  }

  function handleShareGps() {
    if (!navigator.geolocation) {
      flash('Geolocation is not supported on this browser.');
      return;
    }
    setSharingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiRequest('/api/driver/location', {
            method: 'POST',
            body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          });
          await loadDashboard();
          flash('Live GPS location shared with students and Admin.');
        } catch (err) {
          flash(err instanceof Error ? err.message : 'Failed to send GPS coordinates.');
        } finally {
          setSharingGps(false);
        }
      },
      async () => {
        // If browser denies GPS indoors, inform user clearly
        setSharingGps(false);
        flash('Location permission denied. Allow location access in your browser to broadcast live GPS.');
      },
    );
  }

  async function handleMarkAttendance(studentDbId: number, status: 'present' | 'absent') {
    try {
      await apiRequest('/api/driver/attendance', {
        method: 'POST',
        body: JSON.stringify({ studentDbId, status, method: 'manual' }),
      });
      await loadDashboard();
      flash(`Student marked ${status}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to mark attendance.');
    }
  }

  async function handleQrScan(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ student: { studentId: string; fullName: string } }>('/api/driver/attendance/qr', {
        method: 'POST',
        body: JSON.stringify({ qrToken: qrInput }),
      });
      setQrInput('');
      await loadDashboard();
      flash(`QR Attendance logged for ${res.student.fullName} (${res.student.studentId}).`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'QR token not recognized.');
    }
  }

  async function handleEmergency(severity: 'delay' | 'emergency') {
    try {
      await apiRequest('/api/driver/report-emergency', {
        method: 'POST',
        body: JSON.stringify({
          severity,
          message: incidentMsg || (severity === 'delay' ? 'Bus running behind schedule.' : 'Bus breakdown reported. Assistance needed.'),
        }),
      });
      setIncidentMsg('');
      await loadDashboard();
      flash(severity === 'delay' ? 'Delay notice sent to students and Admin.' : 'Emergency breakdown alert sent to Admin.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to send report.');
    }
  }

  const profile = data?.['profile'];
  const bus = data?.['bus'];
  const route = data?.['route'];
  const stops: Array<Record<string, any>> = data?.['stops'] ?? [];
  const studentsList: Array<Record<string, any>> = data?.['students'] ?? [];
  const todayAttendance: Array<Record<string, any>> = data?.['todayAttendance'] ?? [];
  const trips: Array<Record<string, any>> = data?.['trips'] ?? [];

  const attByStudent = new Map<number, string>();
  for (const a of todayAttendance) {
    attByStudent.set(a['studentId'], a['status']);
  }

  const mapBuses: LiveBusMarker[] = bus && route
    ? [
        {
          busId: bus.id,
          busNumber: bus.busNumber,
          routeName: route.routeName,
          tripStatus: bus.tripStatus,
          status: bus.status,
          lat: bus.currentLat,
          lng: bus.currentLng,
          driverName: profile?.fullName,
          driverPhone: profile?.phone,
          stops: stops.map((st) => ({
            name: st['stopName'],
            lat: st['latitude'],
            lng: st['longitude'],
            time: st['arrivalTime'],
          })),
        },
      ]
    : [];

  const navItems: Array<{ id: DriverTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Trip Control', icon: LayoutDashboard },
    { id: 'route', label: 'Route & Stops', icon: RouteIcon },
    { id: 'students', label: 'Students & QR', icon: Users },
    { id: 'trips', label: 'Trip History', icon: History },
    { id: 'security', label: 'Password Security', icon: ShieldCheck },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <div>
            <p className="text-sm font-bold text-blue-900">SmartBus College</p>
            <p className="text-xs text-slate-500">Driver Portal</p>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap ${
                  tab === item.id ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-4">
          <p className="truncate text-sm font-medium text-slate-900">{user.fullName}</p>
          <p className="font-mono text-xs text-slate-500">{user.accountId}</p>
          <button
            type="button"
            onClick={onLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {mobileMenu && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenu(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-sm font-bold text-blue-900">Driver Portal</span>
              <button type="button" onClick={() => setMobileMenu(false)}><X className="h-5 w-5 text-slate-500" /></button>
            </div>
            <nav className="flex-1 space-y-0.5 p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMenu(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                      tab === item.id ? 'bg-blue-50 text-blue-800' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4">
              <p className="truncate text-sm font-medium text-slate-900">{user.fullName}</p>
              <p className="font-mono text-xs text-slate-500">{user.accountId}</p>
              <button
                type="button"
                onClick={() => {
                  setMobileMenu(false);
                  onLogout();
                }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setMobileMenu(true)} className="rounded-md p-1.5 text-slate-600 lg:hidden" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <p className="truncate text-sm font-medium text-slate-500">
              Driver / <span className="text-slate-900">{navItems.find((n) => n.id === tab)?.label}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden font-mono text-xs text-slate-500 sm:inline">
              {bus ? `Bus ${bus.busNumber} · ${formatTripStatus(bus.tripStatus)}` : 'No bus assigned'}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {toast && (
            <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
              {toast}
            </div>
          )}

          {loading && !data ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading driver panel...</div>
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Welcome, {profile?.fullName}</h1>
                <p className="text-sm text-slate-500">
                  License {profile?.licenseNumber} · Contact {profile?.phone} · Admin Office: +91 2324 220100
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500">Assigned Bus</p>
                  <p className="mt-1 font-mono text-xl font-bold text-blue-700">{bus ? `Bus ${bus.busNumber}` : 'None'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Route</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">{route?.routeName ?? 'Unassigned'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Students Assigned</p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">{studentsList.length}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Trip Status</p>
                  <select
                    value={bus?.tripStatus ?? 'idle'}
                    disabled={!bus}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium"
                  >
                    <option value="idle">Standby</option>
                    <option value="on_route">On Route</option>
                    <option value="delayed">Delayed</option>
                    <option value="breakdown">Breakdown</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={!bus}
                  onClick={() => handleStartTrip('morning')}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Start Morning Trip
                </button>
                <button
                  type="button"
                  disabled={!bus}
                  onClick={() => handleStartTrip('evening')}
                  className="inline-flex items-center gap-2 rounded-md border border-blue-700 bg-white px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  Start Evening Trip
                </button>
                <button
                  type="button"
                  disabled={!bus}
                  onClick={handleEndTrip}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Square className="h-4 w-4" />
                  End Trip
                </button>
                <button
                  type="button"
                  disabled={!bus || sharingGps}
                  onClick={handleShareGps}
                  className="inline-flex items-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Navigation className="h-4 w-4" />
                  {sharingGps ? 'Sharing GPS...' : 'Share Live GPS'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="lg:col-span-8">
                  <LiveBusMap buses={mapBuses} selectedBusId={bus?.id ?? null} heightClass="h-[360px]" />
                </div>
                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-4">
                  <h2 className="text-base font-semibold text-slate-900">Report Delay or Breakdown</h2>
                  <textarea
                    rows={3}
                    placeholder="Optional note (e.g. traffic near Mudal, puncture at Sarwade)..."
                    value={incidentMsg}
                    onChange={(e) => setIncidentMsg(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleEmergency('delay')}
                    className="w-full rounded-md border border-amber-400 bg-amber-50 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Send Delay Alert
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEmergency('emergency')}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-red-600 py-2 text-sm font-medium text-white hover:bg-red-700"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Report Breakdown / Emergency
                  </button>
                </div>
              </div>
            </div>
          ) : tab === 'route' ? (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-slate-900">
                {route ? `Bus ${bus?.busNumber} – ${route.routeName} Stop Sequence` : 'No Route Assigned'}
              </h2>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Sr. No.</th>
                      <th className="px-4 py-3">Stop Name</th>
                      <th className="px-4 py-3">Arrival Timing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stops.map((st) => (
                      <tr key={st['routeStopId']}>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">{st['stopSerialNo']}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{st['stopName']}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">{st['arrivalTime'] ?? 'Unavailable'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'students' ? (
            <div className="space-y-5">
              <form onSubmit={handleQrScan} className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row">
                <div className="relative flex-1">
                  <QrCode className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    required
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="Scan or enter Student QR token (e.g. SCBT-STU2026001-XXXX)"
                    className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 font-mono text-sm"
                  />
                </div>
                <button type="submit" className="rounded-md bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800">
                  Log QR Attendance
                </button>
              </form>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Student ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Mobile No</th>
                      <th className="px-4 py-3">Stop</th>
                      <th className="px-4 py-3">Today Status</th>
                      <th className="px-4 py-3 text-right">Mark Attendance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentsList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No students assigned to your route yet.</td>
                      </tr>
                    ) : (
                      studentsList.map((s) => {
                        const status = attByStudent.get(s['id']);
                        return (
                          <tr key={s['id']}>
                            <td className="px-4 py-2.5 font-mono text-xs">{s['studentId']}</td>
                            <td className="px-4 py-2.5 font-medium text-slate-900">{s['fullName']}</td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              {s['phone'] ? (
                                <a
                                  href={`tel:${String(s['phone']).replace(/[^\d+]/g, '')}`}
                                  className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-blue-700 hover:underline"
                                >
                                  <PhoneCall className="h-3.5 w-3.5 shrink-0" />
                                  {s['phone']}
                                </a>
                              ) : (
                                <span className="text-xs text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">{s['stopName'] ?? '—'}</td>
                            <td className={`px-4 py-2.5 text-xs font-medium capitalize ${status === 'present' ? 'text-emerald-700' : status === 'absent' ? 'text-red-600' : 'text-slate-400'}`}>
                              {status ?? 'Not marked'}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleMarkAttendance(s['id'], 'present')}
                                className="mr-2 rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                              >
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMarkAttendance(s['id'], 'absent')}
                                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Absent
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'trips' ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-3">
                <h2 className="text-base font-semibold text-slate-900">Your Trip History</h2>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Shift</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Started</th>
                    <th className="px-4 py-2.5">Ended</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trips.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No trips recorded yet.</td>
                    </tr>
                  ) : (
                    trips.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2 font-mono text-xs">{t.tripDate}</td>
                        <td className="px-4 py-2 capitalize">{t.tripType}</td>
                        <td className="px-4 py-2 capitalize text-xs font-medium">{t.status}</td>
                        <td className="px-4 py-2 text-xs text-slate-500">{formatDateTime(t.startedAt)}</td>
                        <td className="px-4 py-2 text-xs text-slate-500">{formatDateTime(t.endedAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <ChangePasswordPanel accountId={user.accountId} roleLabel="Driver" />
          )}
        </main>
      </div>
    </div>
  );
}
