import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  admins,
  buses,
  busFees,
  busStops,
  notifications,
  routes,
  routeStops,
} from './schema.ts';
import { PDF_BUS_ROUTES } from './seed-data.ts';
import { hashPassword } from '../lib/auth-crypto.ts';

let seedPromise: Promise<void> | null = null;

export function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  // 1. Ensure ADMIN001 exists (never overwrite a claimed password unless ADMIN_INITIAL_PASSCODE is set and account is unclaimed)
  const initialEnvPass = (process.env['ADMIN_INITIAL_PASSCODE'] ?? '').trim();
  const existingAdmins = await db
    .select({ id: admins.id, isClaimed: admins.isClaimed, passwordHash: admins.passwordHash })
    .from(admins)
    .where(eq(admins.adminId, 'ADMIN001'))
    .limit(1);

  if (existingAdmins.length === 0) {
    await db
      .insert(admins)
      .values({
        adminId: 'ADMIN001',
        fullName: 'Transport Administrator',
        email: '',
        phone: '+91 2324 220100',
        passwordHash: initialEnvPass ? hashPassword(initialEnvPass) : null,
        isClaimed: Boolean(initialEnvPass),
      })
      .onConflictDoNothing({ target: admins.adminId });
  } else if (!existingAdmins[0].isClaimed && !existingAdmins[0].passwordHash && initialEnvPass) {
    await db
      .update(admins)
      .set({
        passwordHash: hashPassword(initialEnvPass),
        isClaimed: true,
        updatedAt: new Date(),
      })
      .where(eq(admins.adminId, 'ADMIN001'));
  }

  // 2. Check if all 20 PDF routes are already imported
  const routeCountRes = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(routes);
  const currentRouteCount = routeCountRes[0]?.count ?? 0;

  if (currentRouteCount >= PDF_BUS_ROUTES.length) {
    return;
  }

  // 3. Seed unique bus stops first
  const stopCoordMap = new Map<string, { lat: number; lng: number }>();
  for (const r of PDF_BUS_ROUTES) {
    const n = Math.max(r.stops.length - 1, 1);
    r.stops.forEach((st, idx) => {
      if (!stopCoordMap.has(st.name)) {
        const t = idx / n;
        const lat = Number((r.startLat + (r.endLat - r.startLat) * t).toFixed(5));
        const lng = Number((r.startLng + (r.endLng - r.startLng) * t).toFixed(5));
        stopCoordMap.set(st.name, { lat, lng });
      }
    });
  }

  const uniqueStopValues = Array.from(stopCoordMap.entries()).map(([stopName, coords]) => ({
    stopName,
    landmark: null,
    latitude: coords.lat,
    longitude: coords.lng,
  }));

  if (uniqueStopValues.length > 0) {
    await db.insert(busStops).values(uniqueStopValues).onConflictDoNothing({ target: busStops.stopName });
  }

  const allStops = await db.select().from(busStops);
  const stopIdByName = new Map<string, number>();
  for (const row of allStops) {
    stopIdByName.set(row.stopName, row.id);
  }

  // 4. Seed all 20 buses, routes, route_stops, and bus_fees
  for (const item of PDF_BUS_ROUTES) {
    const busExisting = await db
      .select()
      .from(buses)
      .where(eq(buses.busNumber, item.busNumber))
      .limit(1);

    let busId: number;
    if (busExisting.length > 0) {
      busId = busExisting[0].id;
    } else {
      const midIdx = Math.floor(item.stops.length / 2);
      const midRatio = item.stops.length > 1 ? midIdx / (item.stops.length - 1) : 0.5;
      const insertedBus = await db
        .insert(buses)
        .values({
          busNumber: item.busNumber,
          registrationNo: item.registrationNo,
          capacity: item.capacity,
          model: item.model,
          status: 'active',
          tripStatus: 'idle',
          currentLat: Number((item.startLat + (item.endLat - item.startLat) * midRatio).toFixed(5)),
          currentLng: Number((item.startLng + (item.endLng - item.startLng) * midRatio).toFixed(5)),
        })
        .returning({ id: buses.id });
      busId = insertedBus[0].id;
    }

    const routeExisting = await db
      .select()
      .from(routes)
      .where(eq(routes.routeCode, item.routeCode))
      .limit(1);

    let routeId: number;
    if (routeExisting.length > 0) {
      routeId = routeExisting[0].id;
    } else {
      const firstStop = item.stops[0]?.name ?? item.routeName;
      const lastStop = item.stops[item.stops.length - 1]?.name ?? 'Gargoti';
      const insertedRoute = await db
        .insert(routes)
        .values({
          routeCode: item.routeCode,
          routeName: item.routeName,
          busId,
          startPoint: firstStop,
          endPoint: lastStop,
          isActive: true,
        })
        .returning({ id: routes.id });
      routeId = insertedRoute[0].id;
    }

    const existingRouteStops = await db
      .select({ id: routeStops.id })
      .from(routeStops)
      .where(eq(routeStops.routeId, routeId));

    if (existingRouteStops.length === 0) {
      for (const st of item.stops) {
        const stopId = stopIdByName.get(st.name);
        if (!stopId) continue;
        const insertedRs = await db
          .insert(routeStops)
          .values({
            routeId,
            stopId,
            stopSerialNo: st.serial,
            arrivalTime: st.time,
            departureTime: st.time,
          })
          .returning({ id: routeStops.id });

        await db.insert(busFees).values({
          routeStopId: insertedRs[0].id,
          dailyFee: st.dailyFee,
          monthlyFee: st.monthlyFee,
          yearlyFee: st.yearlyFee,
        });
      }
    }
  }

  // 5. Add initial welcome transport notice if empty
  const existingNotices = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications);
  if ((existingNotices[0]?.count ?? 0) === 0) {
    await db.insert(notifications).values({
      title: 'All 20 College Bus Routes Imported',
      message:
        'Official stop sequences, arrival timings, and fee structures for Bus 01 (Aini) through Bus 20 (Chimane) are now live.',
      audience: 'all',
      severity: 'info',
      createdByRole: 'admin',
      createdById: 'ADMIN001',
    });
  }
}
