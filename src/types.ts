export type UserRole = 'admin' | 'student' | 'driver';

export interface AuthUser {
  role: UserRole;
  id: number;
  accountId: string;
  fullName: string;
  email: string;
  phone?: string;
}

export interface RouteStopItem {
  routeStopId: number;
  stopId?: number;
  stopSerialNo: number;
  stopName: string;
  arrivalTime: string | null;
  departureTime?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  dailyFee: number | null;
  monthlyFee: number | null;
  yearlyFee: number | null;
}

export interface RouteSummary {
  id: number;
  routeCode: string;
  routeName: string;
  busId: number | null;
  busNumber: string | null;
  registrationNo?: string | null;
  capacity?: number | null;
  model?: string | null;
  busStatus?: string | null;
  tripStatus?: string | null;
  currentLat?: number | null;
  currentLng?: number | null;
  startPoint: string;
  endPoint: string;
  isActive?: boolean;
  stopCount: number;
  studentCount?: number;
  driver?: {
    driverDbId: number;
    driverId: string;
    fullName: string;
    phone: string;
    licenseNumber: string;
    experienceYears: number;
  } | null;
  stops: RouteStopItem[];
}

export interface LiveBusMarker {
  busId: number;
  busNumber: string;
  routeName: string;
  tripStatus: string;
  status: string;
  lat: number;
  lng: number;
  driverName?: string;
  driverPhone?: string;
  studentCount?: number;
  stops?: Array<{ name: string; lat?: number | null; lng?: number | null; time?: string | null }>;
}

export function formatFee(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Unavailable';
  return `₹${val.toLocaleString('en-IN')}`;
}

export function formatTripStatus(status: string | null | undefined): string {
  switch (status) {
    case 'on_route':
      return 'On Route';
    case 'delayed':
      return 'Delayed';
    case 'breakdown':
      return 'Breakdown';
    case 'completed':
      return 'Completed';
    default:
      return 'Standby';
  }
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
