import { useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  Route as RouteIcon,
  MapPin,
  CreditCard,
  QrCode,
  MessageSquare,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  PhoneCall,
  AlertTriangle,
  Receipt,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { PHONEPE_QR_IMAGE, PHONEPE_UPI_ID, buildPhonePeUpiLink } from '../lib/upi.ts';
import type { AuthUser, LiveBusMarker } from '../types.ts';
import { formatDateTime, formatFee, formatTripStatus } from '../types.ts';
import LiveBusMap from './LiveBusMap.tsx';
import ChangePasswordPanel from './ChangePasswordPanel.tsx';
import ReceiptModal from './ReceiptModal.tsx';

type StudentTab = 'overview' | 'route' | 'map' | 'fees' | 'attendance' | 'complaints' | 'security';

interface StudentDashboardProps {
  user: AuthUser;
  onLogout: () => void;
}

export default function StudentDashboard({ user, onLogout }: StudentDashboardProps) {
  const [tab, setTab] = useState<StudentTab>('overview');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [payPlan, setPayPlan] = useState<'semester' | 'yearly' | 'daily'>('semester');
  const [utrRef, setUtrRef] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [paying, setPaying] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<Record<string, any> | null>(null);

  const [compCategory, setCompCategory] = useState('Bus Timing');
  const [compSubject, setCompSubject] = useState('');
  const [compDesc, setCompDesc] = useState('');

  async function loadDashboard() {
    setLoading(true);
    try {
      const res = await apiRequest<Record<string, any>>('/api/student/dashboard');
      setData(res);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Unable to load student dashboard.');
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

  async function handleCopyUpi() {
    try {
      await navigator.clipboard.writeText(PHONEPE_UPI_ID);
      setCopiedUpi(true);
      flash('PhonePe UPI ID copied.');
      setTimeout(() => setCopiedUpi(false), 2500);
    } catch {
      flash(`Copy this UPI ID: ${PHONEPE_UPI_ID}`);
    }
  }

  async function handlePayFee(e: FormEvent) {
    e.preventDefault();
    const cleanedUtr = utrRef.trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,40}$/.test(cleanedUtr)) {
      flash('Enter a valid PhonePe UTR / UPI Transaction ID (6–40 letters or digits).');
      return;
    }
    setPaying(true);
    try {
      const res = await apiRequest<{ payment: Record<string, any> }>('/api/student/payments', {
        method: 'POST',
        body: JSON.stringify({ feeType: payPlan, utrRef: cleanedUtr }),
      });
      setUtrRef('');
      await loadDashboard();
      setActiveReceipt({
        receiptNo: res.payment['receiptNo'],
        studentName: data?.['profile']?.fullName ?? user.fullName,
        studentId: data?.['profile']?.studentId ?? user.accountId,
        routeName: data?.['route']?.routeName ?? 'College Bus',
        stopName: data?.['boardingStop']?.stopName,
        feeType: res.payment['feeType'],
        amount: res.payment['amount'],
        paymentMethod: res.payment['paymentMethod'],
        utrRef: res.payment['utrRef'],
        status: res.payment['status'],
        paidAt: res.payment['paidAt'],
      });
      flash('Payment proof submitted. Pending Admin verification.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to submit payment proof.');
    } finally {
      setPaying(false);
    }
  }

  async function handleComplaint(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/student/complaints', {
        method: 'POST',
        body: JSON.stringify({ category: compCategory, subject: compSubject, description: compDesc }),
      });
      setCompSubject('');
      setCompDesc('');
      await loadDashboard();
      flash('Complaint submitted to College Transport Admin.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to submit complaint.');
    }
  }

  async function handleEmergency() {
    try {
      await apiRequest('/api/student/emergency', {
        method: 'POST',
        body: JSON.stringify({ message: 'Emergency assistance requested from Student Dashboard.' }),
      });
      flash('Emergency alert sent to the transport control office.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to send alert.');
    }
  }

  const profile = data?.['profile'];
  const bus = data?.['bus'];
  const route = data?.['route'];
  const boardingStop = data?.['boardingStop'];
  const driver = data?.['driver'];
  const stops: Array<Record<string, any>> = data?.['stops'] ?? [];
  const attendanceRows: Array<Record<string, any>> = data?.['attendance'] ?? [];
  const paymentRows: Array<Record<string, any>> = data?.['payments'] ?? [];
  const noticeRows: Array<Record<string, any>> = data?.['notifications'] ?? [];
  const complaintRows: Array<Record<string, any>> = data?.['complaints'] ?? [];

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
          driverName: driver?.fullName ?? 'Unassigned',
          driverPhone: driver?.phone ?? '—',
          stops: stops.map((st) => ({
            name: st['stopName'],
            lat: st['latitude'],
            lng: st['longitude'],
            time: st['arrivalTime'],
          })),
        },
      ]
    : [];

  const navItems: Array<{ id: StudentTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'route', label: 'My Route & Stops', icon: RouteIcon },
    { id: 'map', label: 'Live Bus Tracking', icon: MapPin },
    { id: 'fees', label: 'Fees & Receipts', icon: CreditCard },
    { id: 'attendance', label: 'QR Pass & Attendance', icon: QrCode },
    { id: 'complaints', label: 'Complaints', icon: MessageSquare },
    { id: 'security', label: 'Password Security', icon: ShieldCheck },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <div>
            <p className="text-sm font-bold text-blue-900">SmartBus College</p>
            <p className="text-xs text-slate-500">Student Portal</p>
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
              <span className="text-sm font-bold text-blue-900">Student Portal</span>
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
              Student / <span className="text-slate-900">{navItems.find((n) => n.id === tab)?.label}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden font-mono text-xs text-slate-500 sm:inline">{user.accountId}</span>
            <button
              type="button"
              onClick={handleEmergency}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 sm:px-3"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Emergency Contact</span>
              <span className="sm:hidden">SOS</span>
            </button>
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
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500">Loading your transport pass...</div>
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Welcome, {profile?.fullName}</h1>
                <p className="font-mono text-xs text-slate-500">{profile?.studentId}</p>
              </div>

              <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="p-4">
                  <p className="text-xs text-slate-500">Course</p>
                  <p className="mt-1 text-base font-semibold text-blue-800">
                    {profile?.educationCategory ?? '—'}
                    {profile?.courseDurationYears ? ` (${profile.courseDurationYears} Years)` : ''}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Department</p>
                  <p className="mt-1 text-base font-semibold text-slate-900">{profile?.department ?? '—'}</p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Year</p>
                  <p className="mt-1 text-base font-semibold text-slate-900">{profile?.yearOfStudy ?? '—'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-5">
                  <p className="text-xs text-slate-500">Assigned Bus</p>
                  <p className="mt-1 font-mono text-xl font-bold text-blue-700">
                    {bus ? `Bus ${bus.busNumber}` : 'Not Assigned'}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Boarding Stop</p>
                  <p className="mt-1 text-base font-bold text-slate-900">{boardingStop?.stopName ?? 'Pending'}</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Arrival Time</p>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                    {boardingStop?.arrivalTime ?? '—'}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-slate-500">Bus Status</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">{formatTripStatus(bus?.tripStatus)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
                  <h2 className="text-base font-semibold text-slate-900">Assigned Driver & Fee Summary</h2>
                  <dl className="mt-4 divide-y divide-slate-100 text-sm">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Route</dt>
                      <dd className="font-medium text-slate-900">{route?.routeName ?? 'Unassigned'}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Driver Name</dt>
                      <dd className="font-medium text-slate-900">{driver?.fullName ?? 'To be assigned'}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Driver Contact</dt>
                      <dd className="flex items-center gap-1.5 font-mono text-blue-700">
                        {driver?.phone ? <><PhoneCall className="h-3.5 w-3.5" />{driver.phone}</> : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Daily Fee</dt>
                      <dd className="font-mono tabular-nums text-slate-900">{formatFee(boardingStop?.dailyFee)}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">One Semester (50% Compulsory)</dt>
                      <dd className="font-mono font-semibold tabular-nums text-blue-700">
                        {formatFee(boardingStop?.yearlyFee ? Math.round(boardingStop.yearlyFee / 2) : null)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Yearly Fee (100%)</dt>
                      <dd className="font-mono tabular-nums text-slate-900">{formatFee(boardingStop?.yearlyFee)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
                  <h2 className="text-base font-semibold text-slate-900">Bus Delay & Transport Notifications</h2>
                  <div className="mt-3 space-y-3">
                    {noticeRows.length === 0 ? (
                      <p className="text-sm text-slate-500">No announcements right now.</p>
                    ) : (
                      noticeRows.slice(0, 5).map((n) => (
                        <div key={n.id} className="border-b border-slate-100 pb-3 last:border-0">
                          <p className={`text-xs font-medium capitalize ${n.severity === 'emergency' ? 'text-red-600' : n.severity === 'delay' ? 'text-amber-700' : 'text-blue-700'}`}>
                            {n.severity} · {formatDateTime(n.createdAt)}
                          </p>
                          <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                          <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : tab === 'route' ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {route ? `Bus ${bus?.busNumber} – ${route.routeName} Route` : 'No Route Assigned'}
                </h2>
                <p className="text-sm text-slate-500">Complete stop sequence with official timings and fee schedule.</p>
              </div>
              {stops.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  Contact the College Transport Admin to assign your bus route and boarding stop.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Sr.</th>
                        <th className="px-4 py-3">Stop Name</th>
                        <th className="px-4 py-3">Arrival Time</th>
                        <th className="px-4 py-3 text-right">Daily</th>
                        <th className="px-4 py-3 text-right">Monthly</th>
                        <th className="px-4 py-3 text-right">Yearly</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {stops.map((st) => {
                        const isMine = boardingStop?.routeStopId === st['routeStopId'];
                        return (
                          <tr key={st['routeStopId']} className={isMine ? 'bg-blue-50 font-medium' : ''}>
                            <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">{st['stopSerialNo']}</td>
                            <td className="px-4 py-2.5 text-slate-900">
                              {st['stopName']} {isMine ? <span className="ml-2 text-xs text-blue-700">(Your stop)</span> : null}
                            </td>
                            <td className="px-4 py-2.5 font-mono tabular-nums">{st['arrivalTime'] ?? 'Unavailable'}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatFee(st['dailyFee'])}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatFee(st['monthlyFee'])}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatFee(st['yearlyFee'])}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === 'map' ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Live Bus Location Tracking</h2>
                <p className="text-sm text-slate-500">
                  {bus ? `Bus ${bus.busNumber} status: ${formatTripStatus(bus.tripStatus)}` : 'No bus assigned yet.'}
                </p>
              </div>
              <LiveBusMap buses={mapBuses} selectedBusId={bus?.id ?? null} heightClass="h-[480px]" />
            </div>
          ) : tab === 'fees' ? (() => {
            const semesterFee =
              boardingStop?.yearlyFee && boardingStop.yearlyFee > 0
                ? Math.round(boardingStop.yearlyFee / 2)
                : null;
            const selectedAmount =
              payPlan === 'daily'
                ? boardingStop?.dailyFee
                : payPlan === 'semester'
                  ? semesterFee
                  : boardingStop?.yearlyFee;
            const selectedLabel =
              payPlan === 'semester'
                ? 'One Semester (50% Compulsory)'
                : payPlan === 'yearly'
                  ? 'Yearly Pass (100%)'
                  : 'Daily Pass';
            const upiNote = `Bus Fee ${profile?.studentId ?? user.accountId} ${payPlan}`;
            const upiLink = buildPhonePeUpiLink(selectedAmount, upiNote);
            const hasStopFee = typeof selectedAmount === 'number' && selectedAmount > 0;
            return (
              <div className="space-y-6">
                <div className="rounded-lg border border-slate-200 bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Online Bus Fee Payment (PhonePe UPI)</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        Boarding stop: <strong>{boardingStop?.stopName ?? 'Unassigned'}</strong> · Account status:{' '}
                        <strong className="capitalize text-blue-700">{profile?.feeStatus}</strong>
                      </p>
                      <p className="mt-1 text-xs font-medium text-blue-800">
                        50% of the yearly fee is compulsory per semester (monthly payment option has been removed).
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {([
                      { id: 'semester', label: 'One Semester (50% Compulsory)', amount: semesterFee, hint: 'Minimum required per semester' },
                      { id: 'yearly', label: 'Yearly Pass (100%)', amount: boardingStop?.yearlyFee, hint: 'Full academic year' },
                      { id: 'daily', label: 'Daily Pass', amount: boardingStop?.dailyFee, hint: 'Single day travel' },
                    ] as const).map((plan) => (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setPayPlan(plan.id)}
                        className={`rounded-lg border p-4 text-left transition-colors ${
                          payPlan === plan.id ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-700">{plan.label}</p>
                        <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">{formatFee(plan.amount)}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{plan.hint}</p>
                      </button>
                    ))}
                  </div>

                  <div className="mt-6 grid grid-cols-1 gap-6 border-t border-slate-200 pt-6 lg:grid-cols-12">
                    {/* PhonePe Scan & Pay QR */}
                    <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50 p-5 text-center lg:col-span-5">
                      <p className="text-sm font-semibold text-slate-900">Scan & Pay with PhonePe</p>
                      <p className="mt-0.5 text-xs text-slate-500">Works with PhonePe, Google Pay, Paytm & any UPI app</p>
                      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
                        <img
                          src={PHONEPE_QR_IMAGE}
                          alt={`PhonePe UPI QR code for ${PHONEPE_UPI_ID}`}
                          className="h-56 w-56 object-contain"
                        />
                      </div>

                      <div className="mt-4 w-full max-w-xs space-y-2.5">
                        <div className="flex items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 py-2">
                          <div className="min-w-0 text-left">
                            <p className="text-[11px] font-medium text-slate-500">PhonePe UPI ID</p>
                            <p className="truncate font-mono text-sm font-semibold text-slate-900">{PHONEPE_UPI_ID}</p>
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyUpi}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            {copiedUpi ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                            {copiedUpi ? 'Copied' : 'Copy'}
                          </button>
                        </div>

                        <a
                          href={upiLink}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-blue-700 bg-white px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
                        >
                          <ExternalLink className="h-4 w-4" />
                          Open in PhonePe / UPI App
                        </a>
                      </div>
                    </div>

                    {/* Step 2: Submit UTR proof */}
                    <form onSubmit={handlePayFee} className="flex flex-col justify-between space-y-4 lg:col-span-7">
                      <div className="space-y-4">
                        <h3 className="text-base font-semibold text-slate-900">Confirm Payment Details</h3>
                        <ol className="space-y-1.5 text-sm text-slate-600 list-decimal list-inside">
                          <li>
                            Scan the PhonePe QR code or send fee to <span className="font-mono font-semibold text-slate-900">{PHONEPE_UPI_ID}</span>.
                          </li>
                          <li>
                            Pay <strong className="font-mono text-slate-900 tabular-nums">{hasStopFee ? formatFee(selectedAmount) : 'your assigned fee amount'}</strong> for <strong className="text-slate-900">{selectedLabel}</strong>.
                          </li>
                          <li>Enter the 12-digit UTR / UPI Transaction ID from your PhonePe receipt below.</li>
                        </ol>

                        <div className="rounded-md border border-blue-200 bg-blue-50/50 p-4 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-600">Selected Plan</span>
                            <span className="font-semibold text-slate-900">{selectedLabel}</span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="text-slate-600">Amount Payable</span>
                            <span className="font-mono text-lg font-bold tabular-nums text-blue-800">{formatFee(selectedAmount)}</span>
                          </div>
                        </div>

                        <div>
                          <label htmlFor="student-upi-utr" className="mb-1 block text-xs font-medium text-slate-700">
                            PhonePe UTR / UPI Transaction ID *
                          </label>
                          <input
                            id="student-upi-utr"
                            type="text"
                            required
                            value={utrRef}
                            onChange={(e) => setUtrRef(e.target.value.toUpperCase())}
                            maxLength={40}
                            placeholder="e.g. 436512894510"
                            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                          />
                          <p className="mt-1 text-xs text-slate-500">
                            Your submission will be marked Pending until the College Transport Admin verifies it in PhonePe.
                          </p>
                        </div>

                        {!boardingStop?.routeStopId && (
                          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            Online submission requires an assigned boarding stop with a listed fee. Please ask the Transport Admin to confirm your stop fee first.
                          </p>
                        )}
                      </div>

                      <div className="pt-2">
                        <button
                          type="submit"
                          disabled={paying || !hasStopFee || !boardingStop?.routeStopId}
                          className="w-full rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 sm:w-auto"
                        >
                          {paying ? 'Submitting...' : `Submit ${payPlan === 'semester' ? 'Semester (50%)' : payPlan.charAt(0).toUpperCase() + payPlan.slice(1)} Payment Proof`}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <div className="border-b border-slate-200 px-5 py-3">
                    <h3 className="text-sm font-semibold text-slate-900">Payment History & Receipts</h3>
                  </div>
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Receipt No</th>
                        <th className="px-4 py-2.5">Plan</th>
                        <th className="px-4 py-2.5">Method / UTR</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Amount</th>
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paymentRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-500">No payments submitted yet.</td>
                        </tr>
                      ) : (
                        paymentRows.map((p) => (
                          <tr key={p.id}>
                            <td className="px-4 py-2.5 font-mono text-xs text-blue-700">{p.receiptNo}</td>
                            <td className="px-4 py-2.5 capitalize">
                              {p.feeType === 'semester' ? 'Semester (50%)' : p.feeType}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">
                              <div>{p.paymentMethod}</div>
                              {p.utrRef && <div className="font-mono text-[11px] text-slate-500">UTR: {p.utrRef}</div>}
                            </td>
                            <td className={`px-4 py-2.5 text-xs font-semibold capitalize ${p.status === 'paid' ? 'text-emerald-700' : p.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}`}>
                              {p.status === 'pending' ? 'Pending Verification' : p.status}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">{formatFee(p.amount)}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-500">{formatDateTime(p.paidAt)}</td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveReceipt({
                                    receiptNo: p.receiptNo,
                                    studentName: profile?.fullName,
                                    studentId: profile?.studentId,
                                    routeName: route?.routeName ?? 'College Bus',
                                    stopName: boardingStop?.stopName,
                                    feeType: p.feeType,
                                    amount: p.amount,
                                    paymentMethod: p.paymentMethod,
                                    utrRef: p.utrRef,
                                    status: p.status,
                                    paidAt: p.paidAt,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                View
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })() : tab === 'attendance' ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-lg border border-slate-200 bg-white p-6 text-center lg:col-span-4">
                <h2 className="text-base font-bold text-slate-900">Your Bus QR Pass</h2>
                <p className="mt-1 text-xs text-slate-500">Show this QR code to your bus driver when boarding.</p>
                {profile?.qrDataUrl && (
                  <img
                    src={profile.qrDataUrl}
                    alt="Student bus attendance QR pass"
                    className="mx-auto mt-4 h-48 w-48 rounded-lg border border-slate-200 p-2"
                  />
                )}
                <p className="mt-3 font-mono text-xs font-semibold text-slate-700">{profile?.qrCodeToken}</p>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white lg:col-span-8">
                <div className="border-b border-slate-200 px-5 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">Bus Attendance History</h3>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Method</th>
                      <th className="px-4 py-2.5">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendanceRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-slate-500">No attendance logged yet.</td>
                      </tr>
                    ) : (
                      attendanceRows.map((a) => (
                        <tr key={a.id}>
                          <td className="px-4 py-2 font-mono text-xs">{a.attendanceDate}</td>
                          <td className={`px-4 py-2 text-xs font-medium capitalize ${a.status === 'present' ? 'text-emerald-700' : 'text-red-600'}`}>
                            {a.status}
                          </td>
                          <td className="px-4 py-2 text-xs uppercase text-slate-500">{a.method}</td>
                          <td className="px-4 py-2 text-xs text-slate-500">{formatDateTime(a.markedAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'complaints' ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form onSubmit={handleComplaint} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
                <h2 className="text-lg font-bold text-slate-900">Submit Complaint / Feedback</h2>
                <select value={compCategory} onChange={(e) => setCompCategory(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option>Bus Timing</option>
                  <option>Stop Issue</option>
                  <option>Bus Maintenance</option>
                  <option>Driver Behavior</option>
                  <option>Fee Query</option>
                  <option>General Feedback</option>
                </select>
                <input
                  required
                  placeholder="Subject"
                  value={compSubject}
                  onChange={(e) => setCompSubject(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Describe your issue or feedback..."
                  value={compDesc}
                  onChange={(e) => setCompDesc(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button type="submit" className="w-full rounded-md bg-blue-700 py-2 text-sm font-medium text-white hover:bg-blue-800">
                  Submit Feedback
                </button>
              </form>
              <div className="space-y-3 lg:col-span-7">
                {complaintRows.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                    No complaints submitted yet.
                  </div>
                ) : (
                  complaintRows.map((c) => (
                    <div key={c.id} className="rounded-lg border border-slate-200 bg-white p-4">
                      <div className="flex justify-between gap-2 text-xs text-slate-500">
                        <span>{c.category} · {formatDateTime(c.createdAt)}</span>
                        <span className="font-medium capitalize text-blue-700">{c.status.replace('_', ' ')}</span>
                      </div>
                      <h3 className="mt-1 font-semibold text-slate-900">{c.subject}</h3>
                      <p className="mt-1 text-sm text-slate-600">{c.description}</p>
                      {c.adminResponse && (
                        <p className="mt-2 rounded bg-blue-50 px-3 py-2 text-xs text-blue-900">
                          Admin Response: {c.adminResponse}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <ChangePasswordPanel accountId={user.accountId} roleLabel="Student" />
          )}
        </main>
      </div>

      <ReceiptModal receipt={activeReceipt as any} onClose={() => setActiveReceipt(null)} />
    </div>
  );
}
