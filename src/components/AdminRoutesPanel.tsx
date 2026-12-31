import { useEffect, useState, type FormEvent } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Power,
  Users,
  Check,
  X,
  Download,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import type { RouteStopItem, RouteSummary } from '../types.ts';
import { formatFee } from '../types.ts';

interface DriverLite {
  id: number;
  driverId: string;
  fullName: string;
}

interface RouteStudent {
  id: number;
  studentId: string;
  fullName: string;
  phone: string;
  educationCategory: string;
  courseDurationYears: number;
  department: string;
  yearOfStudy: string;
  feeStatus: string;
  stopName: string | null;
  arrivalTime: string | null;
  monthlyFee: number | null;
  yearlyFee: number | null;
}

export default function AdminRoutesPanel() {
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [drivers, setDrivers] = useState<DriverLite[]>([]);
  const [search, setSearch] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [routeStudents, setRouteStudents] = useState<RouteStudent[]>([]);
  const [subTab, setSubTab] = useState<'stops' | 'students'>('stops');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Add route modal
  const [showAddRoute, setShowAddRoute] = useState(false);
  const [newBusNo, setNewBusNo] = useState('');
  const [newRouteName, setNewRouteName] = useState('');
  const [newRegNo, setNewRegNo] = useState('');
  const [newCapacity, setNewCapacity] = useState('52');

  // Inline stop editing
  const [editingStopId, setEditingStopId] = useState<number | null>(null);
  const [editStopForm, setEditStopForm] = useState({
    stopSerialNo: '',
    stopName: '',
    arrivalTime: '',
    dailyFee: '',
    monthlyFee: '',
    yearlyFee: '',
  });

  // Add stop form
  const [showAddStop, setShowAddStop] = useState(false);
  const [addStopForm, setAddStopForm] = useState({
    stopSerialNo: '',
    stopName: '',
    arrivalTime: '',
    dailyFee: '',
    monthlyFee: '',
    yearlyFee: '',
  });

  async function loadAll(query = search) {
    setLoading(true);
    try {
      const [rRes, dRes] = await Promise.all([
        apiRequest<{ routes: RouteSummary[] }>(`/api/admin/routes?search=${encodeURIComponent(query)}`),
        apiRequest<{ drivers: DriverLite[] }>('/api/admin/drivers'),
      ]);
      setRoutes(rRes.routes);
      setDrivers(dRes.drivers);
      if (!selectedRouteId && rRes.routes.length > 0) {
        setSelectedRouteId(rRes.routes[0].id);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll('');
  }, []);

  useEffect(() => {
    if (!selectedRouteId) {
      setRouteStudents([]);
      return;
    }
    apiRequest<{ students: RouteStudent[] }>(`/api/admin/routes/${selectedRouteId}/students`)
      .then((res) => setRouteStudents(res.students))
      .catch(() => setRouteStudents([]));
  }, [selectedRouteId]);

  const activeRoute = routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  }

  async function handleCreateRoute(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/routes', {
        method: 'POST',
        body: JSON.stringify({
          busNumber: newBusNo,
          routeName: newRouteName,
          registrationNo: newRegNo,
          capacity: Number(newCapacity) || 52,
        }),
      });
      setShowAddRoute(false);
      setNewBusNo('');
      setNewRouteName('');
      setNewRegNo('');
      await loadAll();
      flash('New bus route added.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to add route.');
    }
  }

  async function handleToggleActive(route: RouteSummary) {
    try {
      await apiRequest(`/api/admin/routes/${route.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !route.isActive }),
      });
      await loadAll();
      flash(`Bus ${route.busNumber} route ${route.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to update route status.');
    }
  }

  async function handleAssignDriver(busId: number | null, driverDbId: string) {
    if (!busId || !driverDbId) return;
    try {
      await apiRequest(`/api/admin/drivers/${driverDbId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ busId }),
      });
      await loadAll();
      flash('Driver assigned to bus.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to assign driver.');
    }
  }

  function startEditStop(st: RouteStopItem) {
    setEditingStopId(st.routeStopId);
    setEditStopForm({
      stopSerialNo: String(st.stopSerialNo),
      stopName: st.stopName,
      arrivalTime: st.arrivalTime ?? '',
      dailyFee: st.dailyFee === null ? '' : String(st.dailyFee),
      monthlyFee: st.monthlyFee === null ? '' : String(st.monthlyFee),
      yearlyFee: st.yearlyFee === null ? '' : String(st.yearlyFee),
    });
  }

  async function saveEditStop(routeStopId: number) {
    try {
      await apiRequest(`/api/admin/route-stops/${routeStopId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stopSerialNo: Number(editStopForm.stopSerialNo),
          stopName: editStopForm.stopName,
          arrivalTime: editStopForm.arrivalTime,
          dailyFee: editStopForm.dailyFee === '' ? null : Number(editStopForm.dailyFee),
          monthlyFee: editStopForm.monthlyFee === '' ? null : Number(editStopForm.monthlyFee),
          yearlyFee: editStopForm.yearlyFee === '' ? null : Number(editStopForm.yearlyFee),
        }),
      });
      setEditingStopId(null);
      await loadAll();
      flash('Stop timing and fee details updated.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to update stop.');
    }
  }

  async function handleAddStop(e: FormEvent) {
    e.preventDefault();
    if (!activeRoute) return;
    try {
      await apiRequest(`/api/admin/routes/${activeRoute.id}/stops`, {
        method: 'POST',
        body: JSON.stringify({
          stopSerialNo: Number(addStopForm.stopSerialNo),
          stopName: addStopForm.stopName,
          arrivalTime: addStopForm.arrivalTime || null,
          dailyFee: addStopForm.dailyFee === '' ? null : Number(addStopForm.dailyFee),
          monthlyFee: addStopForm.monthlyFee === '' ? null : Number(addStopForm.monthlyFee),
          yearlyFee: addStopForm.yearlyFee === '' ? null : Number(addStopForm.yearlyFee),
        }),
      });
      setShowAddStop(false);
      setAddStopForm({ stopSerialNo: '', stopName: '', arrivalTime: '', dailyFee: '', monthlyFee: '', yearlyFee: '' });
      await loadAll();
      flash('New bus stop added to route.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to add stop.');
    }
  }

  async function handleDeleteStop(routeStopId: number) {
    try {
      await apiRequest(`/api/admin/route-stops/${routeStopId}`, { method: 'DELETE' });
      await loadAll();
      flash('Bus stop removed.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to remove stop.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">College Bus Route Management (20 Routes)</h2>
          <p className="text-sm text-slate-500">
            Exact stops, timings, and fees imported from PDF. Leave any fee blank to keep it marked Unavailable.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadAuthenticatedFile('/api/admin/reports/routes', 'college-bus-routes.csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddRoute(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Route
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900">
          {notice}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              loadAll(val);
            }}
            placeholder="Search by bus number (01-20), route name, or stop name..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4 max-h-[650px] overflow-y-auto pr-1">
          {loading && routes.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
              Loading routes...
            </div>
          ) : (
            routes.map((r) => {
              const selected = activeRoute?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(r.id);
                    setEditingStopId(null);
                  }}
                  className={`w-full rounded-lg border px-4 py-3 text-left transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50 text-blue-950'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-700">Bus {r.busNumber}</span>
                    <span className={`text-xs font-medium ${r.isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {r.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="mt-0.5 font-semibold">{r.routeName}</p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {r.stopCount} stops · {r.studentCount ?? 0} students · {r.driver?.fullName ?? 'No driver'}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8">
          {activeRoute ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-blue-700">
                      Bus {activeRoute.busNumber} · {activeRoute.registrationNo ?? activeRoute.routeCode}
                    </p>
                    <h3 className="text-xl font-bold text-slate-900">{activeRoute.routeName} Route</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {activeRoute.startPoint} to {activeRoute.endPoint} · Capacity {activeRoute.capacity ?? 52}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Assign Driver"
                      value={activeRoute.driver?.driverDbId ?? ''}
                      onChange={(e) => handleAssignDriver(activeRoute.busId, e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      <option value="">Assign Driver...</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.driverId} – {d.fullName}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => handleToggleActive(activeRoute)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Power className="h-3.5 w-3.5" />
                      {activeRoute.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setSubTab('stops')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                        subTab === 'stops' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Stops & Fees ({activeRoute.stopCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubTab('students')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                        subTab === 'students' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      Assigned Students ({routeStudents.length})
                    </button>
                  </div>

                  {subTab === 'stops' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddStopForm({
                          stopSerialNo: String((activeRoute.stops[activeRoute.stops.length - 1]?.stopSerialNo ?? 0) + 1),
                          stopName: '',
                          arrivalTime: '',
                          dailyFee: '',
                          monthlyFee: '',
                          yearlyFee: '',
                        });
                        setShowAddStop(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Stop
                    </button>
                  )}
                </div>
              </div>

              {showAddStop && subTab === 'stops' && (
                <form onSubmit={handleAddStop} className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-blue-50/50 p-4 sm:grid-cols-6">
                  <input
                    type="number"
                    required
                    placeholder="Sr"
                    value={addStopForm.stopSerialNo}
                    onChange={(e) => setAddStopForm({ ...addStopForm, stopSerialNo: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Stop name"
                    value={addStopForm.stopName}
                    onChange={(e) => setAddStopForm({ ...addStopForm, stopName: e.target.value })}
                    className="col-span-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                  />
                  <input
                    type="text"
                    placeholder="Time (8:30)"
                    value={addStopForm.arrivalTime}
                    onChange={(e) => setAddStopForm({ ...addStopForm, arrivalTime: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Daily ₹"
                    value={addStopForm.dailyFee}
                    onChange={(e) => setAddStopForm({ ...addStopForm, dailyFee: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Monthly ₹"
                    value={addStopForm.monthlyFee}
                    onChange={(e) => setAddStopForm({ ...addStopForm, monthlyFee: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="Yearly ₹"
                    value={addStopForm.yearlyFee}
                    onChange={(e) => setAddStopForm({ ...addStopForm, yearlyFee: e.target.value })}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
                  />
                  <div className="col-span-2 flex justify-end gap-2 sm:col-span-5">
                    <button
                      type="button"
                      onClick={() => setShowAddStop(false)}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Save Stop
                    </button>
                  </div>
                </form>
              )}

              {subTab === 'stops' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Sr.</th>
                        <th className="px-3 py-2.5">Bus Stop Name</th>
                        <th className="px-3 py-2.5">Time</th>
                        <th className="px-3 py-2.5 text-right">Daily</th>
                        <th className="px-3 py-2.5 text-right">Monthly</th>
                        <th className="px-3 py-2.5 text-right">Yearly</th>
                        <th className="px-3 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeRoute.stops.map((st) => {
                        const isEditing = editingStopId === st.routeStopId;
                        return (
                          <tr key={st.routeStopId} className="hover:bg-slate-50">
                            {isEditing ? (
                              <>
                                <td className="px-2 py-2">
                                  <input
                                    type="number"
                                    value={editStopForm.stopSerialNo}
                                    onChange={(e) => setEditStopForm({ ...editStopForm, stopSerialNo: e.target.value })}
                                    className="w-14 rounded border border-slate-300 px-1.5 py-1 text-xs font-mono"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="text"
                                    value={editStopForm.stopName}
                                    onChange={(e) => setEditStopForm({ ...editStopForm, stopName: e.target.value })}
                                    className="w-full min-w-[120px] rounded border border-slate-300 px-2 py-1 text-xs"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="text"
                                    value={editStopForm.arrivalTime}
                                    onChange={(e) => setEditStopForm({ ...editStopForm, arrivalTime: e.target.value })}
                                    className="w-16 rounded border border-slate-300 px-1.5 py-1 text-xs font-mono"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="number"
                                    placeholder="NA"
                                    value={editStopForm.dailyFee}
                                    onChange={(e) => setEditStopForm({ ...editStopForm, dailyFee: e.target.value })}
                                    className="w-16 rounded border border-slate-300 px-1.5 py-1 text-right text-xs font-mono"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="number"
                                    placeholder="NA"
                                    value={editStopForm.monthlyFee}
                                    onChange={(e) => setEditStopForm({ ...editStopForm, monthlyFee: e.target.value })}
                                    className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right text-xs font-mono"
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    type="number"
                                    placeholder="NA"
                                    value={editStopForm.yearlyFee}
                                    onChange={(e) => setEditStopForm({ ...editStopForm, yearlyFee: e.target.value })}
                                    className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right text-xs font-mono"
                                  />
                                </td>
                                <td className="px-2 py-2 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => saveEditStop(st.routeStopId)}
                                    className="mr-1 rounded p-1 text-emerald-700 hover:bg-emerald-50"
                                    title="Save"
                                  >
                                    <Check className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingStopId(null)}
                                    className="rounded p-1 text-slate-500 hover:bg-slate-100"
                                    title="Cancel"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-500">{st.stopSerialNo}</td>
                                <td className="px-3 py-2 font-medium text-slate-900">{st.stopName}</td>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-700">{st.arrivalTime ?? 'NA'}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{formatFee(st.dailyFee)}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{formatFee(st.monthlyFee)}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-slate-900">{formatFee(st.yearlyFee)}</td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => startEditStop(st)}
                                    className="mr-1 rounded p-1 text-blue-700 hover:bg-blue-50"
                                    title="Edit stop"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteStop(st.routeStopId)}
                                    className="rounded p-1 text-red-600 hover:bg-red-50"
                                    title="Delete stop"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5">
                  {routeStudents.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No students assigned to Bus {activeRoute.busNumber} yet. Assign students from the Students tab.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <tr>
                            <th className="px-3 py-2.5">Student ID</th>
                            <th className="px-3 py-2.5">Name</th>
                            <th className="px-3 py-2.5">Course</th>
                            <th className="px-3 py-2.5">Department</th>
                            <th className="px-3 py-2.5">Year</th>
                            <th className="px-3 py-2.5">Boarding Stop</th>
                            <th className="px-3 py-2.5">Time</th>
                            <th className="px-3 py-2.5 text-right">Fee Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {routeStudents.map((s) => (
                            <tr key={s.id}>
                              <td className="px-3 py-2 font-mono text-xs text-slate-700">{s.studentId}</td>
                              <td className="px-3 py-2 font-medium text-slate-900">{s.fullName}</td>
                              <td className="px-3 py-2 text-xs font-medium text-blue-800 whitespace-nowrap">
                                {s.educationCategory} · {s.courseDurationYears} Yrs
                              </td>
                              <td className="px-3 py-2 text-xs text-slate-700 whitespace-nowrap">{s.department}</td>
                              <td className="px-3 py-2 text-xs text-slate-700 whitespace-nowrap">{s.yearOfStudy}</td>
                              <td className="px-3 py-2 text-slate-700">{s.stopName ?? '—'}</td>
                              <td className="px-3 py-2 font-mono tabular-nums text-slate-600">{s.arrivalTime ?? '—'}</td>
                              <td className="px-3 py-2 text-right capitalize text-xs font-medium text-slate-700">{s.feeStatus}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* Add Route Modal */}
      {showAddRoute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateRoute}
            className="w-full max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Add New Bus Route</h3>
              <button type="button" onClick={() => setShowAddRoute(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Bus Number (e.g. 21)</label>
              <input
                type="text"
                required
                value={newBusNo}
                onChange={(e) => setNewBusNo(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Route Name</label>
              <input
                type="text"
                required
                value={newRouteName}
                onChange={(e) => setNewRouteName(e.target.value)}
                placeholder="e.g. Panhala"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Registration No</label>
                <input
                  type="text"
                  value={newRegNo}
                  onChange={(e) => setNewRegNo(e.target.value)}
                  placeholder="MH-09-CL-1021"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Capacity</label>
                <input
                  type="number"
                  value={newCapacity}
                  onChange={(e) => setNewCapacity(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddRoute(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                Create Route
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
