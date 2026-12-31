import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  buses,
  busFees,
  busStops,
  driverBusAssignments,
  drivers,
  routeStops,
  routes,
  studentBusAssignments,
  students,
} from '../db/schema.ts';

export async function getAllRoutesWithSummary(search?: string) {
  const allRoutes = await db
    .select({
      id: routes.id,
      routeCode: routes.routeCode,
      routeName: routes.routeName,
      busId: routes.busId,
      startPoint: routes.startPoint,
      endPoint: routes.endPoint,
      isActive: routes.isActive,
      updatedAt: routes.updatedAt,
      busNumber: buses.busNumber,
      registrationNo: buses.registrationNo,
      capacity: buses.capacity,
      model: buses.model,
      busStatus: buses.status,
      tripStatus: buses.tripStatus,
      currentLat: buses.currentLat,
      currentLng: buses.currentLng,
      lastLocationAt: buses.lastLocationAt,
    })
    .from(routes)
    .leftJoin(buses, eq(routes.busId, buses.id))
    .orderBy(asc(buses.busNumber), asc(routes.routeCode));

  const allStops = await db
    .select({
      routeStopId: routeStops.id,
      routeId: routeStops.routeId,
      stopId: busStops.id,
      stopSerialNo: routeStops.stopSerialNo,
      stopName: busStops.stopName,
      arrivalTime: routeStops.arrivalTime,
      departureTime: routeStops.departureTime,
      latitude: busStops.latitude,
      longitude: busStops.longitude,
      dailyFee: busFees.dailyFee,
      monthlyFee: busFees.monthlyFee,
      yearlyFee: busFees.yearlyFee,
    })
    .from(routeStops)
    .innerJoin(busStops, eq(routeStops.stopId, busStops.id))
    .leftJoin(busFees, eq(busFees.routeStopId, routeStops.id))
    .orderBy(asc(routeStops.stopSerialNo), asc(routeStops.id));

  const allDriverAssignments = await db
    .select({
      busId: driverBusAssignments.busId,
      driverDbId: drivers.id,
      driverId: drivers.driverId,
      fullName: drivers.fullName,
      phone: drivers.phone,
      licenseNumber: drivers.licenseNumber,
      experienceYears: drivers.experienceYears,
    })
    .from(driverBusAssignments)
    .innerJoin(drivers, eq(driverBusAssignments.driverId, drivers.id));

  const allStudentCounts = await db
    .select({
      routeId: studentBusAssignments.routeId,
      studentDbId: students.id,
    })
    .from(studentBusAssignments)
    .innerJoin(students, eq(studentBusAssignments.studentId, students.id));

  const stopsByRoute = new Map<number, typeof allStops>();
  for (const st of allStops) {
    const arr = stopsByRoute.get(st.routeId) ?? [];
    arr.push(st);
    stopsByRoute.set(st.routeId, arr);
  }

  const driverByBus = new Map<number, (typeof allDriverAssignments)[number]>();
  for (const da of allDriverAssignments) {
    driverByBus.set(da.busId, da);
  }

  const countByRoute = new Map<number, number>();
  for (const sc of allStudentCounts) {
    countByRoute.set(sc.routeId, (countByRoute.get(sc.routeId) ?? 0) + 1);
  }

  const needle = (search ?? '').trim().toLowerCase();
  return allRoutes
    .filter((r) => {
      if (!needle) return true;
      return (
        r.routeName.toLowerCase().includes(needle) ||
        r.routeCode.toLowerCase().includes(needle) ||
        (r.busNumber ?? '').toLowerCase().includes(needle) ||
        (stopsByRoute.get(r.id) ?? []).some((st) => st.stopName.toLowerCase().includes(needle))
      );
    })
    .map((r) => {
      const rStops = stopsByRoute.get(r.id) ?? [];
      const driver = r.busId ? driverByBus.get(r.busId) ?? null : null;
      return {
        ...r,
        stopCount: rStops.length,
        studentCount: countByRoute.get(r.id) ?? 0,
        driver,
        stops: rStops,
      };
    });
}
