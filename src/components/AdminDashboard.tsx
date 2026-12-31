import { useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  Route as RouteIcon,
  Bus,
  Users,
  IdCard,
  MapPin,
  CreditCard,
  ClipboardCheck,
  MessageSquare,
  Bell,
  FileBarChart2,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Plus,
  Trash2,
  Download,
  Check,
  Copy,
  PhoneCall,
  Pencil,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import { PHONEPE_QR_IMAGE, PHONEPE_UPI_ID } from '../lib/upi.ts';
import {
  ALL_ACADEMIC_YEARS,
  ALL_DEPARTMENTS,
  EDUCATION_CATEGORIES,
  EDUCATION_CATEGORY_LIST,
  type EducationCategory,
} from '../lib/education.ts';
import type { AuthUser, LiveBusMarker, RouteStopItem, RouteSummary } from '../types.ts';
import { formatDateTime, formatFee, formatTripStatus } from '../types.ts';
import AdminRoutesPanel from './AdminRoutesPanel.tsx';
import LiveBusMap from './LiveBusMap.tsx';
import ChangePasswordPanel from './ChangePasswordPanel.tsx';
import PasswordInput from './PasswordInput.tsx';

type AdminTab =
  | 'overview'
  | 'routes'
  | 'buses'
  | 'students'
  | 'drivers'
  | 'map'
  | 'payments'
  | 'attendance'
  | 'complaints'
  | 'notifications'
  | 'reports'
  | 'security';

interface AdminDashboardProps {
  user: AuthUser;
  onLogout: () => void;
}

interface OverviewData {
  stats: {
    totalStudents: number;
    totalDrivers: number;
    totalBuses: number;
    totalRoutes: number;
    totalStops: number;
    activeRoutes: number;
    openComplaints: number;
    todayAttendance: number;
    totalFeeCollected: number;
  };
  categoryCounts?: Record<EducationCategory, number>;
  routeUtilization: Array<{ name: string; routeName: string; stops: number; students: number; capacity: number }>;
  liveBuses: LiveBusMarker[];
  recentNotices: Array<{ id: number; title: string; message: string; severity: string; createdAt: string }>;
  openComplaints: Array<{ id: number; subject: string; category: string; status: string; studentName: string; studentCode: string }>;
}

interface BusRow {
  id: number;
  busNumber: string;
  registrationNo: string;
  capacity: number;
  model: string;
  status: string;
  tripStatus: string;
  route: { id: number; routeName: string } | null;
  driver: { driverId: number; driverCode: string; driverName: string; driverPhone: string } | null;
}

interface StudentRow {
  id: number;
  studentId: string;
  fullName: string;
  email: string | null;
  phone: string;
  educationCategory: EducationCategory;
  courseDurationYears: number;
  department: string;
  yearOfStudy: string;
  feeStatus: string;
  busNumber: string | null;
  routeId: number | null;
  routeName: string | null;
  routeStopId: number | null;
  stopName: string | null;
  arrivalTime: string | null;
  dailyFee: number | null;
  yearlyFee: number | null;
}

interface DriverRow {
  id: number;
  driverId: string;
  fullName: string;
  phone: string;
  licenseNumber: string;
  experienceYears: number;
  email: string | null;
  busId: number | null;
  busNumber: string | null;
  routeName: string | null;
}

export default function AdminDashboard({ user, onLogout }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [busesList, setBusesList] = useState<BusRow[]>([]);
  const [studentsList, setStudentsList] = useState<StudentRow[]>([]);
  const [driversList, setDriversList] = useState<DriverRow[]>([]);
  const [routesList, setRoutesList] = useState<RouteSummary[]>([]);
  const [paymentsList, setPaymentsList] = useState<Array<Record<string, any>>>([]);
  const [attendanceList, setAttendanceList] = useState<Array<Record<string, any>>>([]);
  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [complaintsList, setComplaintsList] = useState<Array<Record<string, any>>>([]);
  const [noticesList, setNoticesList] = useState<Array<Record<string, any>>>([]);
  const [tripsList, setTripsList] = useState<Array<Record<string, any>>>([]);
  const [selectedMapBus, setSelectedMapBus] = useState<number | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentCategoryFilter, setStudentCategoryFilter] = useState<'All' | EducationCategory>('All');
  const [studentDepartmentFilter, setStudentDepartmentFilter] = useState('All');
  const [studentYearFilter, setStudentYearFilter] = useState('All');
  const [reportCategoryFilter, setReportCategoryFilter] = useState<'All' | EducationCategory>('All');
  const [reportDepartmentFilter, setReportDepartmentFilter] = useState('All');
  const [reportYearFilter, setReportYearFilter] = useState('All');
  const [toast, setToast] = useState<string | null>(null);

  // Forms
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [stuForm, setStuForm] = useState({
    studentId: '',
    fullName: '',
    phone: '',
    email: '',
    educationCategory: '' as '' | EducationCategory,
    department: '',
    yearOfStudy: '',
    password: '',
    routeId: '',
    routeStopId: '',
    boardingStopName: '',
  });
  const [stuModalStops, setStuModalStops] = useState<RouteStopItem[]>([]);
  const [stuModalStopsLoading, setStuModalStopsLoading] = useState(false);
  const [stuModalStopsError, setStuModalStopsError] = useState<string | null>(null);

  const [showDriverModal, setShowDriverModal] = useState(false);
  const [drvForm, setDrvForm] = useState({
    driverId: '',
    fullName: '',
    phone: '',
    licenseNumber: '',
    experienceYears: '5',
    email: '',
    password: '',
    busId: '',
  });

  const [showBusModal, setShowBusModal] = useState(false);
  const [busForm, setBusForm] = useState({
    busNumber: '',
    registrationNo: '',
    capacity: '52',
    model: 'Ashok Leyland Lynx',
    status: 'active',
  });
  const [editingBus, setEditingBus] = useState<BusRow | null>(null);
  const [editBusForm, setEditBusForm] = useState({
    busNumber: '',
    registrationNo: '',
    routeId: '',
    driverId: '',
    capacity: '52',
    tripStatus: 'idle',
  });
  const [savingBusEdit, setSavingBusEdit] = useState(false);

  const [noticeForm, setNoticeForm] = useState({
    title: '',
    message: '',
    audience: 'all',
    severity: 'info',
    routeId: '',
  });

  const [payForm, setPayForm] = useState({
    studentDbId: '',
    feeType: 'semester',
    amount: '',
    paymentMethod: 'PhonePe UPI',
  });

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function refreshOverview() {
    const data = await apiRequest<OverviewData>('/api/admin/overview');
    setOverview(data);
  }

  async function refreshTabData(currentTab: AdminTab) {
    try {
      if (currentTab === 'overview' || currentTab === 'map') {
        await refreshOverview();
      } else if (currentTab === 'buses') {
        const [bRes, rRes, dRes] = await Promise.all([
          apiRequest<{ buses: BusRow[] }>('/api/admin/buses'),
          apiRequest<{ routes: RouteSummary[] }>('/api/admin/routes'),
          apiRequest<{ drivers: DriverRow[] }>('/api/admin/drivers'),
        ]);
        setBusesList(bRes.buses);
        setRoutesList(rRes.routes);
        setDriversList(dRes.drivers);
      } else if (currentTab === 'students') {
        const [sRes, rRes] = await Promise.all([
          apiRequest<{ students: StudentRow[] }>('/api/admin/students'),
          apiRequest<{ routes: RouteSummary[] }>('/api/admin/routes'),
        ]);
        setStudentsList(sRes.students);
        setRoutesList(rRes.routes);
      } else if (currentTab === 'drivers') {
        const [dRes, bRes] = await Promise.all([
          apiRequest<{ drivers: DriverRow[] }>('/api/admin/drivers'),
          apiRequest<{ buses: BusRow[] }>('/api/admin/buses'),
        ]);
        setDriversList(dRes.drivers);
        setBusesList(bRes.buses);
      } else if (currentTab === 'payments') {
        const [pRes, sRes] = await Promise.all([
          apiRequest<{ payments: Array<Record<string, any>> }>('/api/admin/payments'),
          apiRequest<{ students: StudentRow[] }>('/api/admin/students'),
        ]);
        setPaymentsList(pRes.payments);
        setStudentsList(sRes.students);
      } else if (currentTab === 'attendance') {
        const res = await apiRequest<{ records: Array<Record<string, any>> }>(
          `/api/admin/attendance?date=${encodeURIComponent(attendanceDate)}`,
        );
        setAttendanceList(res.records);
      } else if (currentTab === 'complaints') {
        const res = await apiRequest<{ complaints: Array<Record<string, any>> }>('/api/admin/complaints');
        setComplaintsList(res.complaints);
      } else if (currentTab === 'notifications') {
        const [nRes, rRes] = await Promise.all([
          apiRequest<{ notifications: Array<Record<string, any>> }>('/api/admin/notifications'),
          apiRequest<{ routes: RouteSummary[] }>('/api/admin/routes'),
        ]);
        setNoticesList(nRes.notifications);
        setRoutesList(rRes.routes);
      } else if (currentTab === 'reports') {
        const tRes = await apiRequest<{ trips: Array<Record<string, any>> }>('/api/admin/trips');
        setTripsList(tRes.trips);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load section data.');
    }
  }

  useEffect(() => {
    refreshTabData(tab);
  }, [tab, attendanceDate]);

  useEffect(() => {
    if (!stuForm.routeId) {
      setStuModalStops([]);
      setStuModalStopsError(null);
      setStuModalStopsLoading(false);
      return;
    }
    const controller = new AbortController();
    setStuModalStopsLoading(true);
    setStuModalStopsError(null);
    setStuModalStops([]);
    fetch(`/api/public/routes/${encodeURIComponent(stuForm.routeId)}/stops`, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Unable to load boarding stops.');
        if (!controller.signal.aborted) {
          setStuModalStops(Array.isArray(data.stops) ? data.stops : []);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setStuModalStopsError(err instanceof Error ? err.message : 'Unable to load boarding stops.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setStuModalStopsLoading(false);
      });
    return () => controller.abort();
  }, [stuForm.routeId]);

  async function handleAddStudent(e: FormEvent) {
    e.preventDefault();
    if (!stuForm.educationCategory || !stuForm.department || !stuForm.yearOfStudy) {
      showToast('Please select Course, Department, and Year.');
      return;
    }
    const matchedStop = stuModalStops.find(
      (st) =>
        (stuForm.routeStopId && String(st.routeStopId) === stuForm.routeStopId) ||
        (stuForm.boardingStopName.trim() !== '' &&
          st.stopName.trim().toLowerCase() === stuForm.boardingStopName.trim().toLowerCase()),
    );
    try {
      await apiRequest('/api/admin/students', {
        method: 'POST',
        body: JSON.stringify({
          ...stuForm,
          routeId: stuForm.routeId ? Number(stuForm.routeId) : null,
          routeStopId: matchedStop ? matchedStop.routeStopId : null,
          boardingStopName: stuForm.boardingStopName.trim() || null,
        }),
      });
      setShowStudentModal(false);
      setStuForm({
        studentId: '',
        fullName: '',
        phone: '',
        email: '',
        educationCategory: '',
        department: '',
        yearOfStudy: '',
        password: '',
        routeId: '',
        routeStopId: '',
        boardingStopName: '',
      });
      await refreshTabData('students');
      showToast('Student added successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add student.');
    }
  }

  async function handleAssignStudentRoute(studentDbId: number, routeId: string, routeStopId?: number | null) {
    if (!routeId) return;
    try {
      await apiRequest(`/api/admin/students/${studentDbId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ routeId: Number(routeId), routeStopId: routeStopId ?? null }),
      });
      await refreshTabData('students');
      showToast('Student route assignment updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to assign route.');
    }
  }

  async function handleAddDriver(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/drivers', {
        method: 'POST',
        body: JSON.stringify({
          ...drvForm,
          experienceYears: Number(drvForm.experienceYears) || 3,
          busId: drvForm.busId ? Number(drvForm.busId) : null,
        }),
      });
      setShowDriverModal(false);
      setDrvForm({
        driverId: '',
        fullName: '',
        phone: '',
        licenseNumber: '',
        experienceYears: '5',
        email: '',
        password: '',
        busId: '',
      });
      await refreshTabData('drivers');
      showToast('Driver added successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add driver.');
    }
  }

  async function handleAddBus(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/buses', {
        method: 'POST',
        body: JSON.stringify({
          ...busForm,
          capacity: Number(busForm.capacity) || 52,
        }),
      });
      setShowBusModal(false);
      setBusForm({ busNumber: '', registrationNo: '', capacity: '52', model: 'Ashok Leyland Lynx', status: 'active' });
      await refreshTabData('buses');
      showToast('Bus added to fleet.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add bus.');
    }
  }

  function openEditBusModal(bus: BusRow) {
    setEditingBus(bus);
    setEditBusForm({
      busNumber: bus.busNumber,
      registrationNo: bus.registrationNo,
      routeId: bus.route?.id ? String(bus.route.id) : '',
      driverId: bus.driver?.driverId ? String(bus.driver.driverId) : '',
      capacity: String(bus.capacity),
      tripStatus: bus.tripStatus || 'idle',
    });
  }

  async function handleSaveBusEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingBus) return;
    const cleanBusNo = editBusForm.busNumber.trim();
    const cleanReg = editBusForm.registrationNo.trim();
    if (!cleanBusNo || !cleanReg) {
      showToast('Bus number and registration number are required.');
      return;
    }
    const cap = Number(editBusForm.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 150) {
      showToast('Capacity must be a whole number between 1 and 150.');
      return;
    }
    setSavingBusEdit(true);
    try {
      await apiRequest(`/api/admin/buses/${editingBus.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          busNumber: cleanBusNo,
          registrationNo: cleanReg,
          routeId: editBusForm.routeId ? Number(editBusForm.routeId) : null,
          driverId: editBusForm.driverId ? Number(editBusForm.driverId) : null,
          capacity: cap,
          tripStatus: editBusForm.tripStatus,
        }),
      });
      setEditingBus(null);
      await refreshTabData('buses');
      showToast(`Bus ${cleanBusNo} updated.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update bus.');
    } finally {
      setSavingBusEdit(false);
    }
  }

  async function handleSendNotice(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/notifications', {
        method: 'POST',
        body: JSON.stringify({
          ...noticeForm,
          routeId: noticeForm.routeId ? Number(noticeForm.routeId) : null,
        }),
      });
      setNoticeForm({ title: '', message: '', audience: 'all', severity: 'info', routeId: '' });
      await refreshTabData('notifications');
      showToast('Announcement sent.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send announcement.');
    }
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentDbId: Number(payForm.studentDbId),
          feeType: payForm.feeType,
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
        }),
      });
      setPayForm({ studentDbId: '', feeType: 'semester', amount: '', paymentMethod: 'PhonePe UPI' });
      await refreshTabData('payments');
      showToast('Payment recorded and receipt generated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to record payment.');
    }
  }

  async function handleVerifyPayment(id: number, status: 'paid' | 'rejected') {
    try {
      await apiRequest(`/api/admin/payments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await refreshTabData('payments');
      showToast(status === 'paid' ? 'Payment verified and marked paid.' : 'Payment marked rejected.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update payment status.');
    }
  }

  async function handleResolveComplaint(id: number, status: string, adminResponse: string) {
    try {
      await apiRequest(`/api/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminResponse }),
      });
      await refreshTabData('complaints');
      showToast('Complaint updated.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update complaint.');
    }
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'routes', label: 'Routes & Stops', icon: RouteIcon },
    { id: 'buses', label: 'Buses', icon: Bus },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'drivers', label: 'Drivers', icon: IdCard },
    { id: 'map', label: 'Live Map', icon: MapPin },
    { id: 'payments', label: 'Fees & Payments', icon: CreditCard },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'complaints', label: 'Complaints', icon: MessageSquare },
    { id: 'notifications', label: 'Announcements', icon: Bell },
    { id: 'reports', label: 'Reports & Backup', icon: FileBarChart2 },
    { id: 'security', label: 'Password Security', icon: ShieldCheck },
  ];

  const selectedStuRoute = routesList.find((r) => String(r.id) === stuForm.routeId) ?? null;

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-slate-200 px-5">
          <div>
            <p className="text-sm font-bold text-blue-900">SmartBus College</p>
            <p className="text-xs text-slate-500">Admin Console</p>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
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

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenu(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-sm font-bold text-blue-900">Admin Console</span>
              <button type="button" onClick={() => setMobileMenu(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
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
                onClick={onLogout}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="truncate text-sm font-medium text-slate-500 whitespace-nowrap">
              Admin / <span className="text-slate-900">{navItems.find((n) => n.id === tab)?.label}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden font-mono text-xs text-slate-500 sm:inline">{user.accountId}</span>
            <button
              type="button"
              onClick={() => setTab('routes')}
              className="hidden rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-800 sm:inline-flex"
            >
              Manage 20 Routes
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

          {tab === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Transport Overview</h1>
                <p className="text-sm text-slate-500">Live summary across all 20 imported engineering college bus routes.</p>
              </div>

              <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="p-5">
                  <p className="text-xs font-medium text-slate-500">Total Students</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {overview?.stats.totalStudents ?? 0}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-slate-500">Total Drivers</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {overview?.stats.totalDrivers ?? 0}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-slate-500">College Buses</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-700">
                    {overview?.stats.totalBuses ?? 20}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-slate-500">Routes & Stops</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {overview?.stats.totalRoutes ?? 20} / {overview?.stats.totalStops ?? 345}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
                  <h2 className="text-sm font-semibold text-slate-900">Students by Education Category</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentCategoryFilter('Agriculture');
                      setTab('students');
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    View Agriculture Students
                  </button>
                </div>
                <div className="grid grid-cols-2 divide-y divide-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  {EDUCATION_CATEGORY_LIST.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setStudentCategoryFilter(cat.id);
                        setTab('students');
                      }}
                      className="p-4 text-left transition-colors hover:bg-slate-50"
                    >
                      <p className="text-xs font-medium text-slate-500">
                        {cat.label} · {cat.durationYears} Yrs
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                        {overview?.categoryCounts?.[cat.id] ?? 0}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
                  <h2 className="text-base font-semibold text-slate-900">Stops Per Bus Route (01 – 20)</h2>
                  <p className="mb-4 text-xs text-slate-500">Route coverage across all active college buses</p>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview?.routeUtilization ?? []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                        <Tooltip />
                        <Bar dataKey="stops" name="Bus Stops" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
                  <h2 className="text-base font-semibold text-slate-900">Key Operations</h2>
                  <dl className="mt-4 divide-y divide-slate-100 text-sm">
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Active Routes</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900">{overview?.stats.activeRoutes ?? 20}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Today Attendance (Present)</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900">{overview?.stats.todayAttendance ?? 0}</dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Fees Collected</dt>
                      <dd className="font-mono font-semibold tabular-nums text-blue-700">
                        {formatFee(overview?.stats.totalFeeCollected ?? 0)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <dt className="text-slate-500">Open Complaints</dt>
                      <dd className="font-mono font-semibold tabular-nums text-slate-900">{overview?.stats.openComplaints ?? 0}</dd>
                    </div>
                  </dl>

                  <h3 className="mt-5 text-sm font-semibold text-slate-900">Recent Notices</h3>
                  <div className="mt-2 space-y-2">
                    {(overview?.recentNotices ?? []).slice(0, 3).map((n) => (
                      <div key={n.id} className="border-b border-slate-100 pb-2 last:border-0">
                        <p className="text-xs font-semibold text-slate-800">{n.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{n.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'routes' && <AdminRoutesPanel />}

          {tab === 'buses' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">College Buses Fleet</h2>
                  <p className="text-sm text-slate-500">Manage vehicle numbers, capacities, models, and operational status.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBusModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Bus
                </button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Bus No</th>
                      <th className="px-4 py-3">Registration</th>
                      <th className="px-4 py-3">Route</th>
                      <th className="px-4 py-3">Driver</th>
                      <th className="px-4 py-3 text-right">Capacity</th>
                      <th className="px-4 py-3">Trip Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {busesList.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono font-semibold text-blue-700">{b.busNumber}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{b.registrationNo}</td>
                        <td className="px-4 py-2.5 text-slate-900">{b.route?.routeName ?? 'Unassigned'}</td>
                        <td className="px-4 py-2.5 text-slate-700">{b.driver?.driverName ?? 'Unassigned'}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">{b.capacity}</td>
                        <td className="px-4 py-2.5 text-xs font-medium text-slate-700">{formatTripStatus(b.tripStatus)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title={`Edit Bus ${b.busNumber} route, driver, and capacity`}
                              aria-label={`Edit Bus ${b.busNumber}`}
                              onClick={() => openEditBusModal(b)}
                              className="rounded p-1.5 text-blue-700 hover:bg-blue-50"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title={`Delete Bus ${b.busNumber}`}
                              aria-label={`Delete Bus ${b.busNumber}`}
                              onClick={async () => {
                                await apiRequest(`/api/admin/buses/${b.id}`, { method: 'DELETE' });
                                await refreshTabData('buses');
                              }}
                              className="rounded p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'students' && (() => {
            const deptOptions =
              studentCategoryFilter === 'All'
                ? ALL_DEPARTMENTS
                : EDUCATION_CATEGORIES[studentCategoryFilter].departments;
            const yearOptions =
              studentCategoryFilter === 'All'
                ? ALL_ACADEMIC_YEARS
                : EDUCATION_CATEGORIES[studentCategoryFilter].years;
            const q = studentSearch.trim().toLowerCase();

            const visibleStudents = studentsList.filter((s) => {
              if (studentCategoryFilter !== 'All' && s.educationCategory !== studentCategoryFilter) {
                return false;
              }
              if (studentDepartmentFilter !== 'All' && s.department !== studentDepartmentFilter) {
                return false;
              }
              if (studentYearFilter !== 'All' && s.yearOfStudy !== studentYearFilter) {
                return false;
              }
              if (q) {
                const hay = `${s.studentId} ${s.fullName} ${s.phone} ${s.educationCategory} ${s.department} ${s.yearOfStudy}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            });

            const params = new URLSearchParams();
            if (studentCategoryFilter !== 'All') params.set('category', studentCategoryFilter);
            if (studentDepartmentFilter !== 'All') params.set('department', studentDepartmentFilter);
            if (studentYearFilter !== 'All') params.set('year', studentYearFilter);
            if (studentSearch.trim()) params.set('search', studentSearch.trim());
            const queryString = params.toString();
            const csvUrl = queryString ? `/api/admin/reports/students?${queryString}` : '/api/admin/reports/students';
            const csvName =
              studentCategoryFilter === 'All'
                ? 'students-list.csv'
                : `students-${studentCategoryFilter.toLowerCase()}.csv`;
            const hasFilters =
              studentCategoryFilter !== 'All' ||
              studentDepartmentFilter !== 'All' ||
              studentYearFilter !== 'All' ||
              studentSearch.trim() !== '';

            return (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">Students Management</h2>
                    <p className="text-sm text-slate-500">
                      Search and filter students by course, department, and academic year.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => downloadAuthenticatedFile(csvUrl, csvName)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV ({visibleStudents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStudentModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Student
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-12">
                  <div className="lg:col-span-4">
                    <label className="mb-1 block text-xs font-medium text-slate-600">Search Students</label>
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="ID, name, phone, course, department, year..."
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div className="lg:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-slate-600">Filter by Course</label>
                    <select
                      value={studentCategoryFilter}
                      onChange={(e) => {
                        setStudentCategoryFilter(e.target.value as 'All' | EducationCategory);
                        setStudentDepartmentFilter('All');
                        setStudentYearFilter('All');
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    >
                      <option value="All">All Courses ({studentsList.length})</option>
                      {EDUCATION_CATEGORY_LIST.map((cat) => {
                        const count = studentsList.filter((s) => s.educationCategory === cat.id).length;
                        return (
                          <option key={cat.id} value={cat.id}>
                            {cat.label} – {cat.durationYears} Years ({count})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-600">Filter by Department</label>
                    <select
                      value={studentDepartmentFilter}
                      onChange={(e) => setStudentDepartmentFilter(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    >
                      <option value="All">All Departments</option>
                      {deptOptions.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-600">Filter by Year</label>
                    <select
                      value={studentYearFilter}
                      onChange={(e) => setStudentYearFilter(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    >
                      <option value="All">All Years</option>
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end lg:col-span-1">
                    <button
                      type="button"
                      disabled={!hasFilters}
                      onClick={() => {
                        setStudentSearch('');
                        setStudentCategoryFilter('All');
                        setStudentDepartmentFilter('All');
                        setStudentYearFilter('All');
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Student ID</th>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Course</th>
                        <th className="px-4 py-3">Department</th>
                        <th className="px-4 py-3">Year</th>
                        <th className="px-4 py-3">Assigned Route</th>
                        <th className="px-4 py-3">Stop</th>
                        <th className="px-4 py-3">Fee Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleStudents.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                            {hasFilters
                              ? 'No students match the selected search or filters.'
                              : 'No students registered yet. Click "Add Student" or let students self-register from the Student Portal.'}
                          </td>
                        </tr>
                      ) : (
                        visibleStudents.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{s.studentId}</td>
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-slate-900">{s.fullName}</div>
                              {s.phone && (
                                <a
                                  href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}
                                  className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-blue-700 hover:underline"
                                >
                                  <PhoneCall className="h-3 w-3 shrink-0" />
                                  {s.phone}
                                </a>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-xs font-medium text-blue-800 whitespace-nowrap">
                              {s.educationCategory} · {s.courseDurationYears} Yrs
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">{s.department}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">{s.yearOfStudy}</td>
                            <td className="px-4 py-2.5">
                              <select
                                value={s.routeId ?? ''}
                                onChange={(e) => handleAssignStudentRoute(s.id, e.target.value)}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                              >
                                <option value="">Unassigned</option>
                                {routesList.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    Bus {r.busNumber} – {r.routeName}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-slate-700">{s.stopName ?? '—'}</td>
                            <td className="px-4 py-2.5 text-xs font-medium capitalize text-slate-700">{s.feeStatus}</td>
                            <td className="px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  title="Log out active sessions"
                                  aria-label={`Log out ${s.fullName}`}
                                  onClick={async () => {
                                    try {
                                      const res = await apiRequest<{ revokedCount: number }>('/api/admin/sessions/logout', {
                                        method: 'POST',
                                        body: JSON.stringify({ role: 'student', accountDbId: s.id }),
                                      });
                                      showToast(
                                        res.revokedCount > 0
                                          ? `Logged out ${s.fullName} (${res.revokedCount} session${res.revokedCount > 1 ? 's' : ''}).`
                                          : `No active login session found for ${s.fullName}.`,
                                      );
                                    } catch (err) {
                                      showToast(err instanceof Error ? err.message : 'Unable to log out student.');
                                    }
                                  }}
                                  className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-blue-700"
                                >
                                  <LogOut className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  title="Delete student"
                                  aria-label={`Delete ${s.fullName}`}
                                  onClick={async () => {
                                    await apiRequest(`/api/admin/students/${s.id}`, { method: 'DELETE' });
                                    await refreshTabData('students');
                                  }}
                                  className="rounded p-1 text-red-600 hover:bg-red-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {tab === 'drivers' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Drivers Management</h2>
                  <p className="text-sm text-slate-500">Create driver login accounts and assign them to college buses.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDriverModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Driver
                </button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Driver ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">License No</th>
                      <th className="px-4 py-3">Assigned Bus</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {driversList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                          No drivers added yet. Add a driver to enable Driver Dashboard login and GPS tracking.
                        </td>
                      </tr>
                    ) : (
                      driversList.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{d.driverId}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{d.fullName}</td>
                          <td className="px-4 py-2.5 text-slate-700">{d.phone}</td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{d.licenseNumber}</td>
                          <td className="px-4 py-2.5">
                            <select
                              value={d.busId ?? ''}
                              onChange={async (e) => {
                                if (!e.target.value) return;
                                await apiRequest(`/api/admin/drivers/${d.id}/assign`, {
                                  method: 'POST',
                                  body: JSON.stringify({ busId: Number(e.target.value) }),
                                });
                                await refreshTabData('drivers');
                                showToast('Driver assigned to bus.');
                              }}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">Unassigned</option>
                              {busesList.map((b) => (
                                <option key={b.id} value={b.id}>
                                  Bus {b.busNumber} – {b.route?.routeName ?? 'No route'}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                title="Log out active sessions"
                                aria-label={`Log out ${d.fullName}`}
                                onClick={async () => {
                                  try {
                                    const res = await apiRequest<{ revokedCount: number }>('/api/admin/sessions/logout', {
                                      method: 'POST',
                                      body: JSON.stringify({ role: 'driver', accountDbId: d.id }),
                                    });
                                    showToast(
                                      res.revokedCount > 0
                                        ? `Logged out ${d.fullName} (${res.revokedCount} session${res.revokedCount > 1 ? 's' : ''}).`
                                        : `No active login session found for ${d.fullName}.`,
                                    );
                                  } catch (err) {
                                    showToast(err instanceof Error ? err.message : 'Unable to log out driver.');
                                  }
                                }}
                                className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-blue-700"
                              >
                                <LogOut className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                title="Delete driver"
                                aria-label={`Delete ${d.fullName}`}
                                onClick={async () => {
                                  await apiRequest(`/api/admin/drivers/${d.id}`, { method: 'DELETE' });
                                  await refreshTabData('drivers');
                                }}
                                className="rounded p-1 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'map' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Live Bus Fleet Map</h2>
                <p className="text-sm text-slate-500">
                  Interactive OpenStreetMap tracking all 20 route corridors into Gargoti Campus.
                </p>
              </div>
              <LiveBusMap
                buses={overview?.liveBuses ?? []}
                selectedBusId={selectedMapBus}
                onSelectBus={(id) => setSelectedMapBus(id)}
                heightClass="h-[520px]"
              />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
                {(overview?.liveBuses ?? []).map((b) => (
                  <button
                    key={b.busId}
                    type="button"
                    onClick={() => setSelectedMapBus(b.busId)}
                    className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                      selectedMapBus === b.busId
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <p className="font-mono font-semibold text-blue-700">Bus {b.busNumber}</p>
                    <p className="truncate font-medium text-slate-900">{b.routeName}</p>
                    <p className="text-slate-500">{formatTripStatus(b.tripStatus)}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Bus Fees & Payments</h2>
                  <p className="text-sm text-slate-500">Record office payments and review student fee receipts.</p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/api/admin/reports/payments', 'fee-payments.csv')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                <div className="flex items-center gap-4">
                  <img
                    src={PHONEPE_QR_IMAGE}
                    alt={`PhonePe QR code for ${PHONEPE_UPI_ID}`}
                    className="h-20 w-20 rounded-md border border-slate-200 bg-white p-1 object-contain"
                  />
                  <div>
                    <p className="text-xs font-medium text-blue-700">Official Receiving PhonePe UPI</p>
                    <p className="mt-0.5 font-mono text-base font-bold text-slate-900">{PHONEPE_UPI_ID}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Match student UTR numbers against PhonePe before clicking Verify.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(PHONEPE_UPI_ID);
                      showToast('PhonePe UPI ID copied.');
                    } catch {
                      showToast(`UPI ID: ${PHONEPE_UPI_ID}`);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy UPI ID
                </button>
              </div>

              <form onSubmit={handleRecordPayment} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-5">
                <select
                  required
                  value={payForm.studentDbId}
                  onChange={(e) => {
                    const nextStuId = e.target.value;
                    const stu = studentsList.find((s) => String(s.id) === nextStuId);
                    let suggested = payForm.amount;
                    if (stu?.yearlyFee && payForm.feeType === 'semester') {
                      suggested = String(Math.round(stu.yearlyFee / 2));
                    } else if (stu?.yearlyFee && payForm.feeType === 'yearly') {
                      suggested = String(stu.yearlyFee);
                    } else if (stu?.dailyFee && payForm.feeType === 'daily') {
                      suggested = String(stu.dailyFee);
                    }
                    setPayForm({ ...payForm, studentDbId: nextStuId, amount: suggested });
                  }}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
                >
                  <option value="">Select Student...</option>
                  {studentsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.studentId} – {s.fullName}
                    </option>
                  ))}
                </select>
                <select
                  value={payForm.feeType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    const stu = studentsList.find((s) => String(s.id) === payForm.studentDbId);
                    let suggested = payForm.amount;
                    if (stu?.yearlyFee && nextType === 'semester') {
                      suggested = String(Math.round(stu.yearlyFee / 2));
                    } else if (stu?.yearlyFee && nextType === 'yearly') {
                      suggested = String(stu.yearlyFee);
                    } else if (stu?.dailyFee && nextType === 'daily') {
                      suggested = String(stu.dailyFee);
                    }
                    setPayForm({ ...payForm, feeType: nextType, amount: suggested });
                  }}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="semester">Semester (50% Compulsory)</option>
                  <option value="yearly">Yearly (100%)</option>
                  <option value="daily">Daily</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Amount (₹)"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                />
                <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
                  Record Payment
                </button>
              </form>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Receipt No</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Method / UTR</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paymentsList.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">No payments recorded yet.</td>
                      </tr>
                    ) : (
                      paymentsList.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-2.5 font-mono text-xs text-blue-700">{p.receiptNo}</td>
                          <td className="px-4 py-2.5">{p.studentName} · {p.studentCode}</td>
                          <td className="px-4 py-2.5 capitalize">
                            {p.feeType === 'semester' ? 'Semester (50%)' : p.feeType}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            <div>{p.paymentMethod}</div>
                            {p.utrRef && <div className="font-mono text-[11px] text-slate-500">UTR: {p.utrRef}</div>}
                          </td>
                          <td className={`px-4 py-2.5 text-xs font-semibold capitalize ${p.status === 'paid' ? 'text-emerald-700' : p.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}`}>
                            {p.status}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">{formatFee(p.amount)}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 tabular-nums">{formatDateTime(p.paidAt)}</td>
                          <td className="px-4 py-2.5 text-right">
                            {p.status === 'pending' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayment(p.id, 'paid')}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                                >
                                  <Check className="h-3 w-3" />
                                  Verify
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayment(p.id, 'rejected')}
                                  className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'attendance' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-slate-900">Daily Bus Attendance</h2>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Student ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Bus / Route</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Marked At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendanceList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No attendance marked on {attendanceDate}.
                        </td>
                      </tr>
                    ) : (
                      attendanceList.map((a) => (
                        <tr key={a.id}>
                          <td className="px-4 py-2.5 font-mono text-xs">{a.studentCode}</td>
                          <td className="px-4 py-2.5 font-medium">{a.studentName}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">Bus {a.busNumber} · {a.routeName}</td>
                          <td className={`px-4 py-2.5 text-xs font-medium capitalize ${a.status === 'present' ? 'text-emerald-700' : 'text-red-600'}`}>
                            {a.status}
                          </td>
                          <td className="px-4 py-2.5 text-xs uppercase text-slate-500">{a.method}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500 tabular-nums">{formatDateTime(a.markedAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'complaints' && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-slate-900">Student Complaints & Feedback</h2>
              <div className="space-y-3">
                {complaintsList.length === 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                    No complaints submitted yet.
                  </div>
                ) : (
                  complaintsList.map((c) => (
                    <div key={c.id} className="rounded-lg border border-slate-200 bg-white p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-slate-500">
                            {c.category} · {c.studentName} ({c.studentCode}) · {formatDateTime(c.createdAt)}
                          </p>
                          <h3 className="mt-0.5 text-base font-semibold text-slate-900">{c.subject}</h3>
                        </div>
                        <span className="text-xs font-medium capitalize text-blue-700">{c.status.replace('_', ' ')}</span>
                      </div>
                      <p className="mt-2 text-sm text-slate-600">{c.description}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleResolveComplaint(c.id, 'in_progress', 'Transport office is reviewing this issue.')}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Mark In Progress
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveComplaint(c.id, 'resolved', 'Resolved by College Transport Admin.')}
                          className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form
                onSubmit={handleSendNotice}
                className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5"
              >
                <h2 className="text-lg font-bold text-slate-900">Send Announcement</h2>
                <input
                  type="text"
                  required
                  placeholder="Title (e.g. Bus 08 Delay Notice)"
                  value={noticeForm.title}
                  onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Write announcement message..."
                  value={noticeForm.message}
                  onChange={(e) => setNoticeForm({ ...noticeForm, message: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={noticeForm.audience}
                    onChange={(e) => setNoticeForm({ ...noticeForm, audience: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="all">All Users</option>
                    <option value="students">Students Only</option>
                    <option value="drivers">Drivers Only</option>
                    <option value="route">Specific Route</option>
                  </select>
                  <select
                    value={noticeForm.severity}
                    onChange={(e) => setNoticeForm({ ...noticeForm, severity: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="info">Info</option>
                    <option value="delay">Delay Alert</option>
                    <option value="emergency">Emergency</option>
                  </select>
                </div>
                {noticeForm.audience === 'route' && (
                  <select
                    value={noticeForm.routeId}
                    onChange={(e) => setNoticeForm({ ...noticeForm, routeId: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select route...</option>
                    {routesList.map((r) => (
                      <option key={r.id} value={r.id}>
                        Bus {r.busNumber} – {r.routeName}
                      </option>
                    ))}
                  </select>
                )}
                <button type="submit" className="w-full rounded-md bg-blue-700 py-2 text-sm font-medium text-white hover:bg-blue-800">
                  Broadcast Notification
                </button>
              </form>

              <div className="space-y-3 lg:col-span-7">
                {noticesList.map((n) => (
                  <div key={n.id} className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-500 capitalize">
                          {n.severity} · Audience: {n.audience} · {formatDateTime(n.createdAt)}
                        </p>
                        <h3 className="mt-0.5 font-semibold text-slate-900">{n.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/notifications/${n.id}`, { method: 'DELETE' });
                          await refreshTabData('notifications');
                        }}
                        className="rounded p-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-600">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'reports' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Reports & Database Backup</h2>
                <p className="text-sm text-slate-500">Download official CSV transport reports and JSON snapshots.</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/api/admin/reports/routes', 'college-bus-routes.csv')}
                  className="rounded-lg border border-slate-200 bg-white p-5 text-left hover:border-blue-300"
                >
                  <p className="font-semibold text-slate-900">Routes & Fees CSV</p>
                  <p className="mt-1 text-xs text-slate-500">All 20 buses, stops, timings & fees</p>
                </button>
                <div className="rounded-lg border border-slate-200 bg-white p-5 text-left sm:col-span-2 lg:col-span-2">
                  <p className="font-semibold text-slate-900">Students Report CSV</p>
                  <p className="mt-1 text-xs text-slate-500">Filter by course, department, and year before exporting</p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-4">
                    <select
                      aria-label="Filter student report by course"
                      value={reportCategoryFilter}
                      onChange={(e) => {
                        setReportCategoryFilter(e.target.value as 'All' | EducationCategory);
                        setReportDepartmentFilter('All');
                        setReportYearFilter('All');
                      }}
                      className="min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="All">All Courses</option>
                      {EDUCATION_CATEGORY_LIST.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label} ({cat.durationYears} Yrs)
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter student report by department"
                      value={reportDepartmentFilter}
                      onChange={(e) => setReportDepartmentFilter(e.target.value)}
                      className="min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="All">All Depts</option>
                      {(reportCategoryFilter === 'All'
                        ? ALL_DEPARTMENTS
                        : EDUCATION_CATEGORIES[reportCategoryFilter].departments
                      ).map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter student report by year"
                      value={reportYearFilter}
                      onChange={(e) => setReportYearFilter(e.target.value)}
                      className="min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="All">All Years</option>
                      {(reportCategoryFilter === 'All'
                        ? ALL_ACADEMIC_YEARS
                        : EDUCATION_CATEGORIES[reportCategoryFilter].years
                      ).map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const p = new URLSearchParams();
                        if (reportCategoryFilter !== 'All') p.set('category', reportCategoryFilter);
                        if (reportDepartmentFilter !== 'All') p.set('department', reportDepartmentFilter);
                        if (reportYearFilter !== 'All') p.set('year', reportYearFilter);
                        const qs = p.toString();
                        const url = qs ? `/api/admin/reports/students?${qs}` : '/api/admin/reports/students';
                        const fname =
                          reportCategoryFilter === 'All'
                            ? 'students-assignments.csv'
                            : `students-${reportCategoryFilter.toLowerCase()}.csv`;
                        downloadAuthenticatedFile(url, fname);
                      }}
                      className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      Export
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/api/admin/reports/payments', 'fee-payments.csv')}
                  className="rounded-lg border border-slate-200 bg-white p-5 text-left hover:border-blue-300"
                >
                  <p className="font-semibold text-slate-900">Payments Report CSV</p>
                  <p className="mt-1 text-xs text-slate-500">Receipts, plans & collected totals</p>
                </button>
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/api/admin/backup', 'transport-db-backup.json')}
                  className="rounded-lg border border-blue-200 bg-blue-50 p-5 text-left hover:border-blue-400"
                >
                  <p className="font-semibold text-blue-900">Database Backup JSON</p>
                  <p className="mt-1 text-xs text-blue-700">Safe export excluding password hashes</p>
                </button>
                <a
                  href="/api/export/html"
                  download="smart-college-bus-transport.html"
                  className="rounded-lg border border-blue-200 bg-white p-5 text-left hover:border-blue-400"
                >
                  <p className="font-semibold text-blue-900">Standalone HTML File</p>
                  <p className="mt-1 text-xs text-slate-500">Single-file offline HTML export with all 20 routes &amp; QR</p>
                </a>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-4 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">Recent Trip History</h3>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Bus / Route</th>
                      <th className="px-4 py-2.5">Driver</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tripsList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No trips logged yet.</td>
                      </tr>
                    ) : (
                      tripsList.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-2 font-mono text-xs">{t.tripDate}</td>
                          <td className="px-4 py-2">Bus {t.busNumber} · {t.routeName}</td>
                          <td className="px-4 py-2 text-slate-600">{t.driverName ?? '—'}</td>
                          <td className="px-4 py-2 capitalize">{t.tripType}</td>
                          <td className="px-4 py-2 capitalize text-xs font-medium">{t.status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'security' && <ChangePasswordPanel accountId={user.accountId} roleLabel="College Admin" />}
        </main>
      </div>

      {/* Add Student Modal */}
      {showStudentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleAddStudent} className="w-full max-w-lg space-y-3 rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Add Student Account</h3>
              <button type="button" onClick={() => setShowStudentModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Student ID (STU2026001)" value={stuForm.studentId} onChange={(e) => setStuForm({ ...stuForm, studentId: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase" />
              <input required placeholder="Full Name" value={stuForm.fullName} onChange={(e) => setStuForm({ ...stuForm, fullName: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <input required placeholder="Phone" value={stuForm.phone} onChange={(e) => setStuForm({ ...stuForm, phone: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <input placeholder="Email" value={stuForm.email} onChange={(e) => setStuForm({ ...stuForm, email: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">Select Course *</label>
                <select
                  required
                  value={stuForm.educationCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as '' | EducationCategory;
                    setStuForm({
                      ...stuForm,
                      educationCategory: nextCat,
                      department: '',
                      yearOfStudy: '',
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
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
                  disabled={!stuForm.educationCategory}
                  value={stuForm.department}
                  onChange={(e) => setStuForm({ ...stuForm, department: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">
                    {stuForm.educationCategory ? 'Select Department' : 'Select Course first'}
                  </option>
                  {stuForm.educationCategory &&
                    EDUCATION_CATEGORIES[stuForm.educationCategory].departments.map((dept) => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Select Year *</label>
                <select
                  required
                  disabled={!stuForm.educationCategory}
                  value={stuForm.yearOfStudy}
                  onChange={(e) => setStuForm({ ...stuForm, yearOfStudy: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">
                    {stuForm.educationCategory ? 'Select Year' : 'Select Course first'}
                  </option>
                  {stuForm.educationCategory &&
                    EDUCATION_CATEGORIES[stuForm.educationCategory].years.map((yr) => (
                      <option key={yr} value={yr}>{yr}</option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Select Bus Route</label>
                <select
                  value={stuForm.routeId}
                  onChange={(e) =>
                    setStuForm({
                      ...stuForm,
                      routeId: e.target.value,
                      routeStopId: '',
                      boardingStopName: '',
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Assign route later</option>
                  {routesList.map((r) => (
                    <option key={r.id} value={r.id}>Bus {r.busNumber} – {r.routeName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="admin-boarding-stop" className="mb-1 block text-xs font-medium text-slate-700">
                  Boarding Stop Name
                </label>
                <input
                  id="admin-boarding-stop"
                  type="text"
                  list="admin-boarding-stop-list"
                  value={stuForm.boardingStopName}
                  disabled={!stuForm.routeId}
                  maxLength={120}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    const exact = stuModalStops.find(
                      (st) => st.stopName.trim().toLowerCase() === nextName.trim().toLowerCase(),
                    );
                    setStuForm({
                      ...stuForm,
                      boardingStopName: nextName,
                      routeStopId: exact ? String(exact.routeStopId) : '',
                    });
                  }}
                  placeholder={!stuForm.routeId ? 'Select Bus Route first' : 'Type boarding stop name'}
                  autoComplete="off"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                />
                <datalist id="admin-boarding-stop-list">
                  {stuModalStops.map((st) => (
                    <option key={st.routeStopId} value={st.stopName}>
                      {st.stopSerialNo}. {st.stopName} ({st.arrivalTime ?? 'NA'})
                    </option>
                  ))}
                </datalist>
                {stuModalStopsLoading && (
                  <p className="mt-1 text-xs text-blue-700">Loading route stop suggestions...</p>
                )}
                {stuModalStopsError && (
                  <p className="mt-1 text-xs text-red-700">{stuModalStopsError}</p>
                )}
                {!stuModalStopsLoading &&
                  !stuModalStopsError &&
                  stuForm.routeId &&
                  stuForm.boardingStopName.trim() !== '' &&
                  !stuModalStops.some(
                    (st) =>
                      st.stopName.trim().toLowerCase() ===
                      stuForm.boardingStopName.trim().toLowerCase(),
                  ) && (
                    <p className="mt-1 text-xs text-slate-600">
                      Custom stop name will be saved for this student.
                    </p>
                  )}
              </div>
              {(() => {
                const pickedStop = stuModalStops.find(
                  (st) =>
                    (stuForm.routeStopId && String(st.routeStopId) === stuForm.routeStopId) ||
                    (stuForm.boardingStopName.trim() !== '' &&
                      st.stopName.trim().toLowerCase() ===
                        stuForm.boardingStopName.trim().toLowerCase()),
                );
                if (!pickedStop || !selectedStuRoute) return null;
                return (
                  <div className="col-span-2 rounded-md border border-blue-200 bg-blue-50/50 p-3 text-xs">
                    <p className="font-semibold text-blue-900">
                      Bus {selectedStuRoute.busNumber} – {selectedStuRoute.routeName} · {pickedStop.stopName}
                    </p>
                    <p className="mt-1 font-mono text-slate-700 tabular-nums">
                      Arrival: {pickedStop.arrivalTime ?? 'Unavailable'} · Daily: {formatFee(pickedStop.dailyFee)} · Monthly: {formatFee(pickedStop.monthlyFee)} · Yearly: {formatFee(pickedStop.yearlyFee)}
                    </p>
                  </div>
                );
              })()}
            </div>
            <PasswordInput
              required
              placeholder="Initial Password (min 8 chars, letters + numbers)"
              value={stuForm.password}
              onChange={(e) => setStuForm({ ...stuForm, password: e.target.value })}
              inputClassName="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowStudentModal(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">Create Student</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Driver Modal */}
      {showDriverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleAddDriver} className="w-full max-w-lg space-y-3 rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Add Driver Account</h3>
              <button type="button" onClick={() => setShowDriverModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Driver ID (DRV001)" value={drvForm.driverId} onChange={(e) => setDrvForm({ ...drvForm, driverId: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase" />
              <input required placeholder="Full Name" value={drvForm.fullName} onChange={(e) => setDrvForm({ ...drvForm, fullName: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <input required placeholder="Phone" value={drvForm.phone} onChange={(e) => setDrvForm({ ...drvForm, phone: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <input required placeholder="License Number" value={drvForm.licenseNumber} onChange={(e) => setDrvForm({ ...drvForm, licenseNumber: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <input type="number" placeholder="Experience (years)" value={drvForm.experienceYears} onChange={(e) => setDrvForm({ ...drvForm, experienceYears: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
              <select value={drvForm.busId} onChange={(e) => setDrvForm({ ...drvForm, busId: e.target.value })} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Assign bus later</option>
                {busesList.map((b) => (
                  <option key={b.id} value={b.id}>Bus {b.busNumber} – {b.route?.routeName ?? 'No route'}</option>
                ))}
              </select>
            </div>
            <PasswordInput
              required
              placeholder="Initial Password (min 8 chars, letters + numbers)"
              value={drvForm.password}
              onChange={(e) => setDrvForm({ ...drvForm, password: e.target.value })}
              inputClassName="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowDriverModal(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">Create Driver</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Bus Modal */}
      {showBusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleAddBus} className="w-full max-w-md space-y-3 rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Add College Bus</h3>
              <button type="button" onClick={() => setShowBusModal(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <input required placeholder="Bus Number (e.g. 21)" value={busForm.busNumber} onChange={(e) => setBusForm({ ...busForm, busNumber: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
            <input required placeholder="Registration No (MH-09-CL-1021)" value={busForm.registrationNo} onChange={(e) => setBusForm({ ...busForm, registrationNo: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input type="number" required placeholder="Capacity" value={busForm.capacity} onChange={(e) => setBusForm({ ...busForm, capacity: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-mono" />
              <input placeholder="Model" value={busForm.model} onChange={(e) => setBusForm({ ...busForm, model: e.target.value })} className="rounded-md border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBusModal(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white">Add Bus</button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Bus Modal (Bus No, Registration, Route, Driver, Capacity, Trip Status) */}
      {editingBus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleSaveBusEdit} className="w-full max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Edit Bus {editingBus.busNumber}</h3>
                <p className="font-mono text-xs text-slate-500">Update fleet details, route, and driver assignment</p>
              </div>
              <button type="button" onClick={() => setEditingBus(null)}>
                <X className="h-5 w-5 text-slate-400 hover:text-slate-600" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Bus No</label>
                  <input
                    type="text"
                    required
                    value={editBusForm.busNumber}
                    onChange={(e) => setEditBusForm({ ...editBusForm, busNumber: e.target.value })}
                    placeholder="e.g. 01"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Registration</label>
                  <input
                    type="text"
                    required
                    value={editBusForm.registrationNo}
                    onChange={(e) => setEditBusForm({ ...editBusForm, registrationNo: e.target.value })}
                    placeholder="MH-09-CL-1001"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Route</label>
                <select
                  value={editBusForm.routeId}
                  onChange={(e) => setEditBusForm({ ...editBusForm, routeId: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {routesList.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.routeName}
                      {r.busId && r.busId !== editingBus.id ? ` (currently Bus ${r.busNumber ?? ''})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Driver</label>
                <select
                  value={editBusForm.driverId}
                  onChange={(e) => setEditBusForm({ ...editBusForm, driverId: e.target.value })}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {driversList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} ({d.driverId})
                      {d.busId && d.busId !== editingBus.id ? ` — Bus ${d.busNumber ?? ''}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Capacity (Seats)</label>
                  <input
                    type="number"
                    min={1}
                    max={150}
                    required
                    value={editBusForm.capacity}
                    onChange={(e) => setEditBusForm({ ...editBusForm, capacity: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Trip Status</label>
                  <select
                    value={editBusForm.tripStatus}
                    onChange={(e) => setEditBusForm({ ...editBusForm, tripStatus: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="idle">Standby</option>
                    <option value="on_route">On Route</option>
                    <option value="delayed">Delayed</option>
                    <option value="breakdown">Breakdown</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingBus(null)}
                disabled={savingBusEdit}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBusEdit}
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingBusEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
