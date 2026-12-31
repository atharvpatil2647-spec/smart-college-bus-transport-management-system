import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { and, desc, eq, ilike, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  admins,
  attendance,
  buses,
  busFees,
  busStops,
  complaints,
  driverBusAssignments,
  drivers,
  notifications,
  payments,
  routeStops,
  routes,
  sessions,
  studentBusAssignments,
  students,
  tripHistory,
  users,
} from './src/db/schema.ts';
import { ensureDatabaseSeeded } from './src/db/seed.ts';
import {
  generateQrToken,
  generateReceiptNo,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  validatePasswordStrength,
  verifyPassword,
} from './src/lib/auth-crypto.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { getAllRoutesWithSummary } from './src/lib/transport-queries.ts';
import { isEducationCategory, validateStudentEducation } from './src/lib/education.ts';
import { formatGeminiError, getChatModelName, getGeminiClient } from './src/lib/gemini.ts';
import { buildStandaloneProjectHtml } from './src/lib/standalone-html.ts';
import {
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
  type UserRole,
} from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));
app.disable('x-powered-by');

const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

function parseOptionalInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || String(value).toUpperCase() === 'NA') {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

async function createSession(role: UserRole, accountDbId: number, accountCode: string): Promise<string> {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({
    tokenHash,
    role,
    accountDbId,
    accountCode,
    expiresAt,
  });
  return rawToken;
}

// Lazy seed guard middleware for all /api/* requests
app.use('/api', async (_req, res, next) => {
  try {
    await ensureDatabaseSeeded();
    next();
  } catch (err) {
    console.error('Database initialization failed:', err);
    res.status(503).json({ error: 'Database is starting up. Please retry in a moment.' });
  }
});

// ========================
// PUBLIC & AUTH ENDPOINTS
// ========================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/auth/admin-status', async (_req, res) => {
  try {
    const initialEnvPass = (process.env['ADMIN_INITIAL_PASSCODE'] ?? '').trim();
    if (initialEnvPass) {
      res.json({ needsSetup: false, adminIdHint: 'ADMIN001' });
      return;
    }
    const existing = await db
      .select({ isClaimed: admins.isClaimed, passwordHash: admins.passwordHash })
      .from(admins)
      .where(eq(admins.adminId, 'ADMIN001'))
      .limit(1);
    const needsSetup = existing.length === 0 || (!existing[0].isClaimed && !existing[0].passwordHash);
    res.json({ needsSetup, adminIdHint: 'ADMIN001' });
  } catch (err) {
    console.error('Admin status check error:', err);
    res.status(500).json({ error: 'Unable to check admin status.' });
  }
});

app.get('/api/public/routes', async (req, res) => {
  try {
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';
    const rows = await getAllRoutesWithSummary(search);
    res.json({
      routes: rows.filter((r) => r.isActive).map((r) => ({
        id: r.id,
        busId: r.busId,
        busNumber: r.busNumber,
        routeCode: r.routeCode,
        routeName: r.routeName,
        startPoint: r.startPoint,
        endPoint: r.endPoint,
        stopCount: r.stopCount,
        stops: r.stops.map((st) => ({
          routeStopId: st.routeStopId,
          stopSerialNo: st.stopSerialNo,
          stopName: st.stopName,
          arrivalTime: st.arrivalTime,
          dailyFee: st.dailyFee,
          monthlyFee: st.monthlyFee,
          yearlyFee: st.yearlyFee,
        })),
      })),
    });
  } catch (err) {
    console.error('Failed to fetch public routes:', err);
    res.status(500).json({ error: 'Unable to load bus routes.' });
  }
});

app.get('/api/public/routes/:routeId/stops', async (req, res) => {
  try {
    const routeId = Number(req.params['routeId']);
    if (!Number.isInteger(routeId) || routeId <= 0) {
      res.status(400).json({ error: 'Invalid bus route ID.' });
      return;
    }

    const routeRows = await db
      .select({
        id: routes.id,
        busId: routes.busId,
        busNumber: buses.busNumber,
        routeCode: routes.routeCode,
        routeName: routes.routeName,
        startPoint: routes.startPoint,
        endPoint: routes.endPoint,
        isActive: routes.isActive,
      })
      .from(routes)
      .leftJoin(buses, eq(routes.busId, buses.id))
      .where(eq(routes.id, routeId))
      .limit(1);

    if (routeRows.length === 0 || !routeRows[0].isActive) {
      res.status(404).json({ error: 'Selected bus route was not found or is inactive.' });
      return;
    }

    const stopRows = await db
      .select({
        routeStopId: routeStops.id,
        stopId: busStops.id,
        stopSerialNo: routeStops.stopSerialNo,
        stopName: busStops.stopName,
        arrivalTime: routeStops.arrivalTime,
        departureTime: routeStops.departureTime,
        dailyFee: busFees.dailyFee,
        monthlyFee: busFees.monthlyFee,
        yearlyFee: busFees.yearlyFee,
      })
      .from(routeStops)
      .innerJoin(busStops, eq(routeStops.stopId, busStops.id))
      .leftJoin(busFees, eq(busFees.routeStopId, routeStops.id))
      .where(eq(routeStops.routeId, routeId))
      .orderBy(routeStops.stopSerialNo, routeStops.id);

    res.json({
      route: routeRows[0],
      stops: stopRows,
    });
  } catch (err) {
    console.error('Failed to fetch route stops:', err);
    res.status(500).json({ error: 'Unable to load boarding stops for the selected route.' });
  }
});

app.post('/api/auth/admin/setup', async (req, res) => {
  try {
    const initialEnvPass = (process.env['ADMIN_INITIAL_PASSCODE'] ?? '').trim();
    if (initialEnvPass) {
      res.status(403).json({ error: 'Admin password is already configured via server environment.' });
      return;
    }

    const { password, fullName, email } = req.body ?? {};
    const pwError = validatePasswordStrength(password);
    if (pwError) {
      res.status(400).json({ error: pwError });
      return;
    }

    const hash = hashPassword(password);
    const updated = await db
      .update(admins)
      .set({
        passwordHash: hash,
        isClaimed: true,
        fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : 'Transport Administrator',
        email: typeof email === 'string' ? email.trim() : '',
        updatedAt: new Date(),
      })
      .where(and(eq(admins.adminId, 'ADMIN001'), eq(admins.isClaimed, false), isNull(admins.passwordHash)))
      .returning({ id: admins.id, adminId: admins.adminId, fullName: admins.fullName, email: admins.email });

    if (updated.length === 0) {
      res.status(403).json({ error: 'ADMIN001 has already been claimed. Please sign in with your password.' });
      return;
    }

    const admin = updated[0];
    const token = await createSession('admin', admin.id, admin.adminId);
    res.status(201).json({
      token,
      user: {
        role: 'admin',
        id: admin.id,
        accountId: admin.adminId,
        fullName: admin.fullName,
        email: admin.email ?? '',
      },
    });
  } catch (err) {
    console.error('Admin setup failed:', err);
    res.status(500).json({ error: 'Unable to complete admin setup.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { role, identifier, password } = req.body ?? {};
    if (!role || !identifier || !password) {
      res.status(400).json({ error: 'Role, ID, and password are required.' });
      return;
    }

    const cleanId = String(identifier).trim().toUpperCase();
    const cleanPassword = String(password);

    if (role === 'admin') {
      const found = await db.select().from(admins).where(eq(admins.adminId, cleanId)).limit(1);
      if (found.length === 0 || !found[0].passwordHash) {
        res.status(401).json({ error: 'Invalid Admin ID or password.' });
        return;
      }
      const envOverride = (process.env['ADMIN_INITIAL_PASSCODE'] ?? '').trim();
      const passwordOk =
        (envOverride && cleanId === 'ADMIN001' && cleanPassword === envOverride) ||
        verifyPassword(cleanPassword, found[0].passwordHash);

      if (!passwordOk) {
        res.status(401).json({ error: 'Invalid Admin ID or password.' });
        return;
      }
      const token = await createSession('admin', found[0].id, found[0].adminId);
      res.json({
        token,
        user: {
          role: 'admin',
          id: found[0].id,
          accountId: found[0].adminId,
          fullName: found[0].fullName,
          email: found[0].email ?? '',
        },
      });
      return;
    }

    if (role === 'student') {
      const found = await db.select().from(students).where(eq(students.studentId, cleanId)).limit(1);
      if (found.length === 0 || !verifyPassword(cleanPassword, found[0].passwordHash)) {
        res.status(401).json({ error: 'Invalid Student ID or password.' });
        return;
      }
      const token = await createSession('student', found[0].id, found[0].studentId);
      res.json({
        token,
        user: {
          role: 'student',
          id: found[0].id,
          accountId: found[0].studentId,
          fullName: found[0].fullName,
          email: found[0].email ?? '',
        },
      });
      return;
    }

    if (role === 'driver') {
      const found = await db.select().from(drivers).where(eq(drivers.driverId, cleanId)).limit(1);
      if (found.length === 0 || !verifyPassword(cleanPassword, found[0].passwordHash)) {
        res.status(401).json({ error: 'Invalid Driver ID or password.' });
        return;
      }
      const token = await createSession('driver', found[0].id, found[0].driverId);
      res.json({
        token,
        user: {
          role: 'driver',
          id: found[0].id,
          accountId: found[0].driverId,
          fullName: found[0].fullName,
          email: found[0].email ?? '',
        },
      });
      return;
    }

    res.status(400).json({ error: 'Invalid login role.' });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

async function resolveBoardingStop(
  routeId: number,
  rawRouteStopId: unknown,
  rawBoardingStopName: unknown,
): Promise<
  | { ok: true; routeStopId: number | null; customStopName: string | null }
  | { ok: false; error: string }
> {
  if (rawRouteStopId !== null && rawRouteStopId !== undefined && rawRouteStopId !== '') {
    const rsId = Number(rawRouteStopId);
    if (!Number.isInteger(rsId) || rsId <= 0) {
      return { ok: false, error: 'Invalid boarding stop selected.' };
    }
    const matchedStop = await db
      .select({ id: routeStops.id })
      .from(routeStops)
      .where(and(eq(routeStops.id, rsId), eq(routeStops.routeId, routeId)))
      .limit(1);
    if (matchedStop.length === 0) {
      return {
        ok: false,
        error: 'Selected boarding stop does not belong to the chosen bus route.',
      };
    }
    return { ok: true, routeStopId: rsId, customStopName: null };
  }

  const cleanName =
    typeof rawBoardingStopName === 'string'
      ? rawBoardingStopName.trim().slice(0, 120)
      : '';
  if (!cleanName) {
    return { ok: true, routeStopId: null, customStopName: null };
  }

  const matchedByName = await db
    .select({ id: routeStops.id })
    .from(routeStops)
    .innerJoin(busStops, eq(routeStops.stopId, busStops.id))
    .where(
      and(
        eq(routeStops.routeId, routeId),
        sql`LOWER(${busStops.stopName}) = LOWER(${cleanName})`,
      ),
    )
    .limit(1);

  if (matchedByName.length > 0) {
    return { ok: true, routeStopId: matchedByName[0].id, customStopName: null };
  }

  return { ok: true, routeStopId: null, customStopName: cleanName };
}

app.post('/api/auth/student/register', async (req, res) => {
  try {
    const {
      studentId,
      fullName,
      email,
      phone,
      educationCategory,
      department,
      yearOfStudy,
      rollNo,
      address,
      password,
      routeId,
      routeStopId,
      boardingStopName,
    } = req.body ?? {};

    const cleanId = String(studentId ?? '').trim().toUpperCase();
    if (!cleanId || cleanId.length < 4) {
      res.status(400).json({ error: 'Student ID must be at least 4 characters.' });
      return;
    }
    if (!fullName || !phone) {
      res.status(400).json({ error: 'Full name and mobile number are required.' });
      return;
    }
    const eduCheck = validateStudentEducation(educationCategory, department, yearOfStudy);
    if (!eduCheck.valid) {
      res.status(400).json({ error: eduCheck.error });
      return;
    }
    const pwError = validatePasswordStrength(password);
    if (pwError) {
      res.status(400).json({ error: pwError });
      return;
    }

    const exists = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.studentId, cleanId))
      .limit(1);
    if (exists.length > 0) {
      res.status(409).json({ error: 'A student with this Student ID already exists.' });
      return;
    }

    let validatedBusId: number | null = null;
    let validatedRouteId: number | null = null;
    let validatedRouteStopId: number | null = null;
    let validatedCustomStopName: string | null = null;

    if (routeId !== null && routeId !== undefined && routeId !== '') {
      const rId = Number(routeId);
      if (!Number.isInteger(rId) || rId <= 0) {
        res.status(400).json({ error: 'Invalid bus route selected.' });
        return;
      }
      const foundRoute = await db.select().from(routes).where(eq(routes.id, rId)).limit(1);
      if (foundRoute.length === 0 || !foundRoute[0].isActive || !foundRoute[0].busId) {
        res.status(400).json({ error: 'Selected bus route is not available.' });
        return;
      }
      validatedRouteId = rId;
      validatedBusId = foundRoute[0].busId;

      const resolved = await resolveBoardingStop(rId, routeStopId, boardingStopName);
      if (!resolved.ok) {
        res.status(400).json({ error: resolved.error });
        return;
      }
      validatedRouteStopId = resolved.routeStopId;
      validatedCustomStopName = resolved.customStopName;
    }

    const created = await db
      .insert(students)
      .values({
        studentId: cleanId,
        fullName: String(fullName).trim(),
        email: email ? String(email).trim() : null,
        phone: String(phone).trim(),
        educationCategory: eduCheck.educationCategory!,
        courseDurationYears: eduCheck.courseDurationYears!,
        department: eduCheck.department!,
        yearOfStudy: eduCheck.yearOfStudy!,
        rollNo: rollNo ? String(rollNo).trim() : null,
        address: address ? String(address).trim() : null,
        passwordHash: hashPassword(String(password)),
        qrCodeToken: generateQrToken(cleanId),
        feeStatus: 'pending',
      })
      .returning();

    const student = created[0];

    if (validatedRouteId && validatedBusId) {
      await db.insert(studentBusAssignments).values({
        studentId: student.id,
        busId: validatedBusId,
        routeId: validatedRouteId,
        routeStopId: validatedRouteStopId,
        customStopName: validatedCustomStopName,
      });
    }

    const token = await createSession('student', student.id, student.studentId);
    res.status(201).json({
      token,
      user: {
        role: 'student',
        id: student.id,
        accountId: student.studentId,
        fullName: student.fullName,
        email: student.email ?? '',
      },
    });
  } catch (err) {
    console.error('Student registration error:', err);
    res.status(500).json({ error: 'Unable to register student account.' });
  }
});

app.post('/api/auth/driver/register', async (req, res) => {
  try {
    const {
      driverId,
      fullName,
      phone,
      email,
      licenseNumber,
      experienceYears,
      busId,
      password,
    } = req.body ?? {};

    const cleanId = String(driverId ?? '').trim().toUpperCase();
    if (!cleanId || cleanId.length < 4) {
      res.status(400).json({ error: 'Driver ID must be at least 4 characters.' });
      return;
    }
    if (!fullName || !phone || !licenseNumber) {
      res.status(400).json({ error: 'Full name, mobile number, and license number are required.' });
      return;
    }
    const pwError = validatePasswordStrength(password);
    if (pwError) {
      res.status(400).json({ error: pwError });
      return;
    }

    const exists = await db
      .select({ id: drivers.id })
      .from(drivers)
      .where(eq(drivers.driverId, cleanId))
      .limit(1);
    if (exists.length > 0) {
      res.status(409).json({ error: 'A driver with this Driver ID already exists.' });
      return;
    }

    let validBusId: number | null = null;
    let validRouteId: number | null = null;
    if (busId !== null && busId !== undefined && busId !== '') {
      const bId = Number(busId);
      if (!Number.isInteger(bId) || bId <= 0) {
        res.status(400).json({ error: 'Invalid bus selected.' });
        return;
      }
      const busRow = await db.select().from(buses).where(eq(buses.id, bId)).limit(1);
      if (busRow.length === 0) {
        res.status(400).json({ error: 'Selected bus was not found.' });
        return;
      }
      const alreadyAssigned = await db
        .select({ id: driverBusAssignments.id })
        .from(driverBusAssignments)
        .where(eq(driverBusAssignments.busId, bId))
        .limit(1);
      if (alreadyAssigned.length > 0) {
        res.status(409).json({
          error: 'This bus already has an assigned driver. Leave bus unassigned or choose another bus.',
        });
        return;
      }
      validBusId = bId;
      const routeRow = await db
        .select({ id: routes.id })
        .from(routes)
        .where(eq(routes.busId, bId))
        .limit(1);
      validRouteId = routeRow[0]?.id ?? null;
    }

    const parsedExp = parseOptionalInt(experienceYears);
    const safeExp = parsedExp !== null && parsedExp >= 0 && parsedExp <= 60 ? parsedExp : 3;

    const created = await db
      .insert(drivers)
      .values({
        driverId: cleanId,
        fullName: String(fullName).trim().slice(0, 120),
        phone: String(phone).trim().slice(0, 30),
        email: email ? String(email).trim().slice(0, 120) : null,
        licenseNumber: String(licenseNumber).trim().toUpperCase().slice(0, 50),
        experienceYears: safeExp,
        passwordHash: hashPassword(String(password)),
      })
      .returning();

    const driver = created[0];
    if (validBusId) {
      await db.insert(driverBusAssignments).values({
        driverId: driver.id,
        busId: validBusId,
        routeId: validRouteId,
      });
    }

    const token = await createSession('driver', driver.id, driver.driverId);
    res.status(201).json({
      token,
      user: {
        role: 'driver',
        id: driver.id,
        accountId: driver.driverId,
        fullName: driver.fullName,
        email: driver.email ?? '',
      },
    });
  } catch (err) {
    console.error('Driver registration error:', err);
    res.status(500).json({ error: 'Unable to register driver account.' });
  }
});

app.post('/api/auth/firebase', async (req, res) => {
  try {
    const { idToken, preferredRole } = req.body ?? {};
    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;
    const email = (decoded.email ?? '').trim().toLowerCase();
    const displayName = decoded.name ?? email.split('@')[0] ?? 'User';

    await db
      .insert(users)
      .values({ uid, email, displayName, role: preferredRole === 'driver' ? 'driver' : 'student' })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      });

    // Check linked student account
    const matchedStudent = await db
      .select()
      .from(students)
      .where(eq(students.firebaseUid, uid))
      .limit(1);

    if (matchedStudent.length > 0) {
      const token = await createSession('student', matchedStudent[0].id, matchedStudent[0].studentId);
      res.json({
        token,
        user: {
          role: 'student',
          id: matchedStudent[0].id,
          accountId: matchedStudent[0].studentId,
          fullName: matchedStudent[0].fullName,
          email: matchedStudent[0].email ?? email,
        },
      });
      return;
    }

    // Check linked driver account
    const matchedDriver = await db
      .select()
      .from(drivers)
      .where(eq(drivers.firebaseUid, uid))
      .limit(1);

    if (matchedDriver.length > 0) {
      const token = await createSession('driver', matchedDriver[0].id, matchedDriver[0].driverId);
      res.json({
        token,
        user: {
          role: 'driver',
          id: matchedDriver[0].id,
          accountId: matchedDriver[0].driverId,
          fullName: matchedDriver[0].fullName,
          email: matchedDriver[0].email ?? email,
        },
      });
      return;
    }

    // Auto-provision student account only if signing in under Student portal
    if (preferredRole === 'student' && email) {
      const autoCode = `STU-${uid.slice(0, 6).toUpperCase()}`;
      const existingById = await db
        .select()
        .from(students)
        .where(eq(students.studentId, autoCode))
        .limit(1);
      if (existingById.length === 0) {
        const created = await db
          .insert(students)
          .values({
            studentId: autoCode,
            fullName: displayName,
            email,
            phone: 'Not provided',
            educationCategory: 'Engineering',
            courseDurationYears: 4,
            department: 'CSE',
            yearOfStudy: 'First Year',
            passwordHash: hashPassword(generateSessionToken()),
            firebaseUid: uid,
            qrCodeToken: generateQrToken(autoCode),
            feeStatus: 'pending',
          })
          .returning();
        const token = await createSession('student', created[0].id, created[0].studentId);
        res.json({
          token,
          user: {
            role: 'student',
            id: created[0].id,
            accountId: created[0].studentId,
            fullName: created[0].fullName,
            email,
          },
        });
        return;
      }
    }

    res.status(403).json({
      error:
        preferredRole === 'admin'
          ? 'Admin access requires your unique Admin ID (ADMIN001) and password.'
          : 'No driver account is linked to this Google account yet. Ask your Admin to register your Driver ID.',
    });
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'Google sign-in could not be verified.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const auth = req.auth!;
    if (auth.role === 'admin') {
      const row = await db.select().from(admins).where(eq(admins.id, auth.accountDbId)).limit(1);
      if (row.length === 0) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      res.json({
        user: {
          role: 'admin',
          id: row[0].id,
          accountId: row[0].adminId,
          fullName: row[0].fullName,
          email: row[0].email ?? '',
          phone: row[0].phone ?? '',
        },
      });
      return;
    }

    if (auth.role === 'student') {
      const row = await db.select().from(students).where(eq(students.id, auth.accountDbId)).limit(1);
      if (row.length === 0) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      res.json({
        user: {
          role: 'student',
          id: row[0].id,
          accountId: row[0].studentId,
          fullName: row[0].fullName,
          email: row[0].email ?? '',
          phone: row[0].phone,
        },
      });
      return;
    }

    const row = await db.select().from(drivers).where(eq(drivers.id, auth.accountDbId)).limit(1);
    if (row.length === 0) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    res.json({
      user: {
        role: 'driver',
        id: row[0].id,
        accountId: row[0].driverId,
        fullName: row[0].fullName,
        email: row[0].email ?? '',
        phone: row[0].phone,
      },
    });
  } catch (err) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Unable to fetch user profile.' });
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await db.delete(sessions).where(eq(sessions.id, req.auth!.sessionId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Unable to log out cleanly.' });
  }
});

app.post('/api/admin/sessions/logout', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const role = String(req.body?.role ?? '').trim().toLowerCase();
    const accountDbId = Number(req.body?.accountDbId);
    if (!['student', 'driver'].includes(role) || !Number.isInteger(accountDbId) || accountDbId <= 0) {
      res.status(400).json({ error: 'Valid role (student or driver) and accountDbId are required.' });
      return;
    }

    const deleted = await db
      .delete(sessions)
      .where(and(eq(sessions.role, role), eq(sessions.accountDbId, accountDbId)))
      .returning({ id: sessions.id });

    res.json({ ok: true, revokedCount: deleted.length });
  } catch (err) {
    console.error('Admin force logout failed:', err);
    res.status(500).json({ error: 'Unable to log out this account.' });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};
    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    if (!currentPassword) {
      res.status(400).json({ error: 'Current password is required.' });
      return;
    }

    const auth = req.auth!;
    const newHash = hashPassword(String(newPassword));

    if (auth.role === 'admin') {
      const found = await db.select().from(admins).where(eq(admins.id, auth.accountDbId)).limit(1);
      if (found.length === 0 || !found[0].passwordHash || !verifyPassword(String(currentPassword), found[0].passwordHash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      await db
        .update(admins)
        .set({ passwordHash: newHash, isClaimed: true, updatedAt: new Date() })
        .where(eq(admins.id, auth.accountDbId));
    } else if (auth.role === 'student') {
      const found = await db.select().from(students).where(eq(students.id, auth.accountDbId)).limit(1);
      if (found.length === 0 || !verifyPassword(String(currentPassword), found[0].passwordHash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      await db.update(students).set({ passwordHash: newHash }).where(eq(students.id, auth.accountDbId));
    } else {
      const found = await db.select().from(drivers).where(eq(drivers.id, auth.accountDbId)).limit(1);
      if (found.length === 0 || !verifyPassword(String(currentPassword), found[0].passwordHash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      await db.update(drivers).set({ passwordHash: newHash }).where(eq(drivers.id, auth.accountDbId));
    }

    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Unable to update password.' });
  }
});

// ========================
// ADMIN ENDPOINTS
// ========================

app.get('/api/admin/overview', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const [
      studentCountRes,
      categoryCountRows,
      driverCountRes,
      busCountRes,
      routeCountRes,
      stopCountRes,
      paymentRows,
      complaintOpenRes,
      attendanceTodayRows,
      routeSummary,
      recentNotices,
      openComplaints,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(students),
      db
        .select({
          category: students.educationCategory,
          count: sql<number>`count(*)::int`,
        })
        .from(students)
        .groupBy(students.educationCategory),
      db.select({ count: sql<number>`count(*)::int` }).from(drivers),
      db.select({ count: sql<number>`count(*)::int` }).from(buses),
      db.select({ count: sql<number>`count(*)::int` }).from(routes),
      db.select({ count: sql<number>`count(*)::int` }).from(routeStops),
      db.select().from(payments).orderBy(desc(payments.paidAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(complaints)
        .where(eq(complaints.status, 'open')),
      db
        .select()
        .from(attendance)
        .where(eq(attendance.attendanceDate, new Date().toISOString().slice(0, 10))),
      getAllRoutesWithSummary(),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(6),
      db
        .select({
          id: complaints.id,
          subject: complaints.subject,
          category: complaints.category,
          status: complaints.status,
          createdAt: complaints.createdAt,
          studentName: students.fullName,
          studentCode: students.studentId,
        })
        .from(complaints)
        .innerJoin(students, eq(complaints.studentId, students.id))
        .orderBy(desc(complaints.createdAt))
        .limit(5),
    ]);

    const categoryCounts = {
      Engineering: 0,
      Diploma: 0,
      Nursing: 0,
      Agriculture: 0,
    };
    for (const row of categoryCountRows) {
      if (isEducationCategory(row.category)) {
        categoryCounts[row.category] = row.count;
      }
    }

    const totalRevenue = paymentRows
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount, 0);

    const routeUtilization = routeSummary.map((r) => ({
      name: `${r.busNumber ?? r.routeCode}`,
      routeName: r.routeName,
      stops: r.stopCount,
      students: r.studentCount,
      capacity: r.capacity ?? 52,
    }));

    const liveBuses = routeSummary
      .filter((r) => r.busId !== null)
      .map((r) => ({
        busId: r.busId!,
        busNumber: r.busNumber ?? r.routeCode,
        routeName: r.routeName,
        tripStatus: r.tripStatus ?? 'idle',
        status: r.busStatus ?? 'active',
        lat: r.currentLat ?? 16.3228,
        lng: r.currentLng ?? 74.1422,
        driverName: r.driver?.fullName ?? 'Unassigned',
        driverPhone: r.driver?.phone ?? '—',
        studentCount: r.studentCount,
        stops: r.stops.map((st) => ({
          name: st.stopName,
          lat: st.latitude,
          lng: st.longitude,
          time: st.arrivalTime,
        })),
      }));

    res.json({
      stats: {
        totalStudents: studentCountRes[0]?.count ?? 0,
        totalDrivers: driverCountRes[0]?.count ?? 0,
        totalBuses: busCountRes[0]?.count ?? 0,
        totalRoutes: routeCountRes[0]?.count ?? 0,
        totalStops: stopCountRes[0]?.count ?? 0,
        activeRoutes: routeSummary.filter((r) => r.isActive).length,
        openComplaints: complaintOpenRes[0]?.count ?? 0,
        todayAttendance: attendanceTodayRows.filter((a) => a.status === 'present').length,
        totalFeeCollected: totalRevenue,
      },
      categoryCounts,
      routeUtilization,
      liveBuses,
      recentNotices,
      openComplaints,
    });
  } catch (err) {
    console.error('Admin overview failed:', err);
    res.status(500).json({ error: 'Unable to load dashboard overview.' });
  }
});

// Routes & Stops CRUD
app.get('/api/admin/routes', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const search = typeof req.query['search'] === 'string' ? req.query['search'] : '';
    const rows = await getAllRoutesWithSummary(search);
    res.json({ routes: rows });
  } catch (err) {
    console.error('Admin routes fetch failed:', err);
    res.status(500).json({ error: 'Unable to load routes.' });
  }
});

app.post('/api/admin/routes', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { busNumber, routeName, registrationNo, capacity, model, startPoint, endPoint } = req.body ?? {};
    const cleanNum = String(busNumber ?? '').trim().padStart(2, '0');
    const cleanName = String(routeName ?? '').trim();
    if (!cleanNum || !cleanName) {
      res.status(400).json({ error: 'Bus number and route name are required.' });
      return;
    }

    const existingBus = await db.select().from(buses).where(eq(buses.busNumber, cleanNum)).limit(1);
    let busId: number;
    if (existingBus.length > 0) {
      busId = existingBus[0].id;
    } else {
      const insertedBus = await db
        .insert(buses)
        .values({
          busNumber: cleanNum,
          registrationNo: registrationNo ? String(registrationNo).trim() : `MH-09-CL-10${cleanNum}`,
          capacity: parseOptionalInt(capacity) ?? 52,
          model: model ? String(model).trim() : 'Ashok Leyland Lynx',
          status: 'active',
          tripStatus: 'idle',
        })
        .returning({ id: buses.id });
      busId = insertedBus[0].id;
    }

    const routeCode = `BUS-${cleanNum}`;
    const insertedRoute = await db
      .insert(routes)
      .values({
        routeCode,
        routeName: cleanName,
        busId,
        startPoint: startPoint ? String(startPoint).trim() : cleanName,
        endPoint: endPoint ? String(endPoint).trim() : 'Gargoti',
        isActive: true,
      })
      .returning();

    res.status(201).json({ route: insertedRoute[0] });
  } catch (err) {
    console.error('Create route failed:', err);
    res.status(500).json({ error: 'Unable to create route. Check if bus number already exists.' });
  }
});

app.patch('/api/admin/routes/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const { routeName, startPoint, endPoint, isActive } = req.body ?? {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof routeName === 'string' && routeName.trim()) updates['routeName'] = routeName.trim();
    if (typeof startPoint === 'string' && startPoint.trim()) updates['startPoint'] = startPoint.trim();
    if (typeof endPoint === 'string' && endPoint.trim()) updates['endPoint'] = endPoint.trim();
    if (typeof isActive === 'boolean') updates['isActive'] = isActive;

    const updated = await db.update(routes).set(updates).where(eq(routes.id, id)).returning();
    if (updated.length === 0) {
      res.status(404).json({ error: 'Route not found.' });
      return;
    }
    res.json({ route: updated[0] });
  } catch (err) {
    console.error('Update route failed:', err);
    res.status(500).json({ error: 'Unable to update route.' });
  }
});

app.delete('/api/admin/routes/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    await db.delete(routes).where(eq(routes.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete route failed:', err);
    res.status(500).json({ error: 'Unable to delete route.' });
  }
});

app.post('/api/admin/routes/:id/stops', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const routeId = Number(req.params['id']);
    const { stopSerialNo, stopName, arrivalTime, dailyFee, monthlyFee, yearlyFee } = req.body ?? {};
    const cleanName = String(stopName ?? '').trim();
    if (!cleanName || !stopSerialNo) {
      res.status(400).json({ error: 'Stop serial number and stop name are required.' });
      return;
    }

    await db.insert(busStops).values({ stopName: cleanName }).onConflictDoNothing({ target: busStops.stopName });
    const stopRow = await db.select().from(busStops).where(eq(busStops.stopName, cleanName)).limit(1);
    const stopId = stopRow[0].id;

    const insertedRs = await db
      .insert(routeStops)
      .values({
        routeId,
        stopId,
        stopSerialNo: Number(stopSerialNo),
        arrivalTime: arrivalTime ? String(arrivalTime).trim() : null,
        departureTime: arrivalTime ? String(arrivalTime).trim() : null,
      })
      .returning();

    await db.insert(busFees).values({
      routeStopId: insertedRs[0].id,
      dailyFee: parseOptionalInt(dailyFee),
      monthlyFee: parseOptionalInt(monthlyFee),
      yearlyFee: parseOptionalInt(yearlyFee),
    });

    res.status(201).json({ ok: true, routeStopId: insertedRs[0].id });
  } catch (err) {
    console.error('Add stop failed:', err);
    res.status(500).json({ error: 'Unable to add bus stop.' });
  }
});

app.patch('/api/admin/route-stops/:routeStopId', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const routeStopId = Number(req.params['routeStopId']);
    const { stopSerialNo, stopName, arrivalTime, dailyFee, monthlyFee, yearlyFee } = req.body ?? {};

    const existing = await db.select().from(routeStops).where(eq(routeStops.id, routeStopId)).limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Stop not found on route.' });
      return;
    }

    let stopId = existing[0].stopId;
    if (typeof stopName === 'string' && stopName.trim()) {
      const cleanName = stopName.trim();
      await db.insert(busStops).values({ stopName: cleanName }).onConflictDoNothing({ target: busStops.stopName });
      const st = await db.select().from(busStops).where(eq(busStops.stopName, cleanName)).limit(1);
      stopId = st[0].id;
    }

    await db
      .update(routeStops)
      .set({
        stopId,
        stopSerialNo: stopSerialNo !== undefined ? Number(stopSerialNo) : existing[0].stopSerialNo,
        arrivalTime: arrivalTime !== undefined ? (String(arrivalTime).trim() || null) : existing[0].arrivalTime,
        departureTime: arrivalTime !== undefined ? (String(arrivalTime).trim() || null) : existing[0].departureTime,
      })
      .where(eq(routeStops.id, routeStopId));

    const existingFee = await db
      .select()
      .from(busFees)
      .where(eq(busFees.routeStopId, routeStopId))
      .limit(1);

    const nextDaily = dailyFee !== undefined ? parseOptionalInt(dailyFee) : existingFee[0]?.dailyFee ?? null;
    const nextMonthly = monthlyFee !== undefined ? parseOptionalInt(monthlyFee) : existingFee[0]?.monthlyFee ?? null;
    const nextYearly = yearlyFee !== undefined ? parseOptionalInt(yearlyFee) : existingFee[0]?.yearlyFee ?? null;

    if (existingFee.length === 0) {
      await db.insert(busFees).values({
        routeStopId,
        dailyFee: nextDaily,
        monthlyFee: nextMonthly,
        yearlyFee: nextYearly,
      });
    } else {
      await db
        .update(busFees)
        .set({ dailyFee: nextDaily, monthlyFee: nextMonthly, yearlyFee: nextYearly, updatedAt: new Date() })
        .where(eq(busFees.routeStopId, routeStopId));
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Update route stop failed:', err);
    res.status(500).json({ error: 'Unable to update bus stop details.' });
  }
});

app.delete('/api/admin/route-stops/:routeStopId', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const routeStopId = Number(req.params['routeStopId']);
    await db.delete(routeStops).where(eq(routeStops.id, routeStopId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete route stop failed:', err);
    res.status(500).json({ error: 'Unable to remove bus stop.' });
  }
});

app.get('/api/admin/routes/:id/students', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const routeId = Number(req.params['id']);
    const list = await db
      .select({
        id: students.id,
        studentId: students.studentId,
        fullName: students.fullName,
        phone: students.phone,
        educationCategory: students.educationCategory,
        courseDurationYears: students.courseDurationYears,
        department: students.department,
        yearOfStudy: students.yearOfStudy,
        feeStatus: students.feeStatus,
        stopName: sql<string | null>`COALESCE(${busStops.stopName}, ${studentBusAssignments.customStopName})`,
        arrivalTime: routeStops.arrivalTime,
        dailyFee: busFees.dailyFee,
        monthlyFee: busFees.monthlyFee,
        yearlyFee: busFees.yearlyFee,
      })
      .from(studentBusAssignments)
      .innerJoin(students, eq(studentBusAssignments.studentId, students.id))
      .leftJoin(routeStops, eq(studentBusAssignments.routeStopId, routeStops.id))
      .leftJoin(busStops, eq(routeStops.stopId, busStops.id))
      .leftJoin(busFees, eq(busFees.routeStopId, routeStops.id))
      .where(eq(studentBusAssignments.routeId, routeId));

    res.json({ students: list });
  } catch (err) {
    console.error('Route students fetch failed:', err);
    res.status(500).json({ error: 'Unable to load students for this route.' });
  }
});

// Buses CRUD
app.get('/api/admin/buses', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const allBuses = await db.select().from(buses).orderBy(buses.busNumber);
    const allRoutes = await db.select().from(routes);
    const allDriverAssign = await db
      .select({
        busId: driverBusAssignments.busId,
        driverId: drivers.id,
        driverCode: drivers.driverId,
        driverName: drivers.fullName,
        driverPhone: drivers.phone,
      })
      .from(driverBusAssignments)
      .innerJoin(drivers, eq(driverBusAssignments.driverId, drivers.id));

    const routeByBus = new Map(allRoutes.filter((r) => r.busId !== null).map((r) => [r.busId!, r]));
    const driverByBus = new Map(allDriverAssign.map((d) => [d.busId, d]));

    res.json({
      buses: allBuses.map((b) => ({
        ...b,
        route: routeByBus.get(b.id) ?? null,
        driver: driverByBus.get(b.id) ?? null,
      })),
    });
  } catch (err) {
    console.error('Fetch buses failed:', err);
    res.status(500).json({ error: 'Unable to load buses.' });
  }
});

app.post('/api/admin/buses', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { busNumber, registrationNo, capacity, model, status } = req.body ?? {};
    const cleanNum = String(busNumber ?? '').trim().padStart(2, '0');
    if (!cleanNum || !registrationNo) {
      res.status(400).json({ error: 'Bus number and registration number are required.' });
      return;
    }
    const created = await db
      .insert(buses)
      .values({
        busNumber: cleanNum,
        registrationNo: String(registrationNo).trim(),
        capacity: parseOptionalInt(capacity) ?? 52,
        model: model ? String(model).trim() : 'Ashok Leyland Lynx',
        status: status === 'maintenance' || status === 'inactive' ? status : 'active',
      })
      .returning();
    res.status(201).json({ bus: created[0] });
  } catch (err) {
    console.error('Create bus failed:', err);
    res.status(500).json({ error: 'Unable to add bus. Bus number may already exist.' });
  }
});

app.patch('/api/admin/buses/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid bus ID.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const { busNumber, registrationNo, capacity, model, status, tripStatus, routeId, driverId } = body;

    const existingBus = await db.select().from(buses).where(eq(buses.id, id)).limit(1);
    if (existingBus.length === 0) {
      res.status(404).json({ error: 'Bus not found.' });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (Object.prototype.hasOwnProperty.call(body, 'busNumber')) {
      const rawBusNum = String(busNumber ?? '').trim();
      if (!rawBusNum) {
        res.status(400).json({ error: 'Bus number is required.' });
        return;
      }
      const cleanBusNum = /^\d+$/.test(rawBusNum) ? rawBusNum.padStart(2, '0') : rawBusNum;
      const dupBus = await db
        .select({ id: buses.id })
        .from(buses)
        .where(and(eq(buses.busNumber, cleanBusNum), ne(buses.id, id)))
        .limit(1);
      if (dupBus.length > 0) {
        res.status(409).json({ error: `Bus number ${cleanBusNum} already exists.` });
        return;
      }
      updates['busNumber'] = cleanBusNum;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'registrationNo')) {
      const cleanReg = String(registrationNo ?? '').trim();
      if (!cleanReg) {
        res.status(400).json({ error: 'Registration number is required.' });
        return;
      }
      updates['registrationNo'] = cleanReg;
    }
    if (capacity !== undefined && capacity !== '') {
      const parsedCap = Number(capacity);
      if (!Number.isInteger(parsedCap) || parsedCap < 1 || parsedCap > 150) {
        res.status(400).json({ error: 'Capacity must be a whole number between 1 and 150.' });
        return;
      }
      updates['capacity'] = parsedCap;
    }
    if (typeof model === 'string' && model.trim()) updates['model'] = model.trim();
    if (typeof status === 'string' && ['active', 'maintenance', 'inactive'].includes(status)) updates['status'] = status;
    if (typeof tripStatus === 'string' && ['idle', 'on_route', 'delayed', 'breakdown', 'completed'].includes(tripStatus)) {
      updates['tripStatus'] = tripStatus;
    }

    const hasRouteId = Object.prototype.hasOwnProperty.call(body, 'routeId');
    let nextRouteId: number | null = null;
    let targetRouteOldBusId: number | null = null;
    if (hasRouteId) {
      if (routeId === null || routeId === '') {
        nextRouteId = null;
      } else {
        const parsedRouteId = Number(routeId);
        if (!Number.isInteger(parsedRouteId) || parsedRouteId <= 0) {
          res.status(400).json({ error: 'Invalid route selection.' });
          return;
        }
        const routeRow = await db.select().from(routes).where(eq(routes.id, parsedRouteId)).limit(1);
        if (routeRow.length === 0) {
          res.status(404).json({ error: 'Selected route not found.' });
          return;
        }
        nextRouteId = parsedRouteId;
        targetRouteOldBusId = routeRow[0].busId;
      }
    }

    const hasDriverId = Object.prototype.hasOwnProperty.call(body, 'driverId');
    let nextDriverId: number | null = null;
    if (hasDriverId) {
      if (driverId === null || driverId === '') {
        nextDriverId = null;
      } else {
        const parsedDriverId = Number(driverId);
        if (!Number.isInteger(parsedDriverId) || parsedDriverId <= 0) {
          res.status(400).json({ error: 'Invalid driver selection.' });
          return;
        }
        const driverRow = await db.select({ id: drivers.id }).from(drivers).where(eq(drivers.id, parsedDriverId)).limit(1);
        if (driverRow.length === 0) {
          res.status(404).json({ error: 'Selected driver not found.' });
          return;
        }
        nextDriverId = parsedDriverId;
      }
    }

    const updatedBus = await db.transaction(async (tx) => {
      let busRow = existingBus[0];
      if (Object.keys(updates).length > 0) {
        const resRows = await tx.update(buses).set(updates).where(eq(buses.id, id)).returning();
        if (resRows.length > 0) busRow = resRows[0];
      }

      if (hasRouteId) {
        // Unassign any route currently attached to this bus (except the one we are assigning)
        if (nextRouteId === null) {
          await tx.update(routes).set({ busId: null, updatedAt: new Date() }).where(eq(routes.busId, id));
          await tx.update(driverBusAssignments).set({ routeId: null }).where(eq(driverBusAssignments.busId, id));
        } else {
          await tx
            .update(routes)
            .set({ busId: null, updatedAt: new Date() })
            .where(and(eq(routes.busId, id), ne(routes.id, nextRouteId)));
          await tx.update(routes).set({ busId: id, updatedAt: new Date() }).where(eq(routes.id, nextRouteId));
          if (targetRouteOldBusId !== null && targetRouteOldBusId !== id) {
            await tx
              .update(driverBusAssignments)
              .set({ routeId: null })
              .where(and(eq(driverBusAssignments.busId, targetRouteOldBusId), eq(driverBusAssignments.routeId, nextRouteId)));
          }
          await tx.update(driverBusAssignments).set({ routeId: nextRouteId }).where(eq(driverBusAssignments.busId, id));
        }
      }

      if (hasDriverId) {
        if (nextDriverId === null) {
          await tx.delete(driverBusAssignments).where(eq(driverBusAssignments.busId, id));
        } else {
          const activeRoute = hasRouteId
            ? nextRouteId
            : (await tx.select({ id: routes.id }).from(routes).where(eq(routes.busId, id)).limit(1))[0]?.id ?? null;
          await tx.delete(driverBusAssignments).where(eq(driverBusAssignments.busId, id));
          await tx.delete(driverBusAssignments).where(eq(driverBusAssignments.driverId, nextDriverId));
          await tx.insert(driverBusAssignments).values({
            driverId: nextDriverId,
            busId: id,
            routeId: activeRoute,
          });
        }
      }

      return busRow;
    });

    res.json({ bus: updatedBus });
  } catch (err) {
    console.error('Update bus failed:', err);
    res.status(500).json({ error: 'Unable to update bus.' });
  }
});

app.delete('/api/admin/buses/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    await db.delete(buses).where(eq(buses.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete bus failed:', err);
    res.status(500).json({ error: 'Unable to delete bus.' });
  }
});

// Students CRUD
app.get('/api/admin/students', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const categoryParam = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const departmentParam = typeof req.query['department'] === 'string' ? req.query['department'].trim() : '';
    const yearParam = typeof req.query['year'] === 'string' ? req.query['year'].trim() : '';
    const searchParam = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';

    const conditions = [];
    if (categoryParam && isEducationCategory(categoryParam)) {
      conditions.push(eq(students.educationCategory, categoryParam));
    }
    if (departmentParam) {
      conditions.push(eq(students.department, departmentParam));
    }
    if (yearParam) {
      conditions.push(eq(students.yearOfStudy, yearParam));
    }
    if (searchParam) {
      const pattern = `%${searchParam}%`;
      conditions.push(
        or(
          ilike(students.studentId, pattern),
          ilike(students.fullName, pattern),
          ilike(students.phone, pattern),
          ilike(students.educationCategory, pattern),
          ilike(students.department, pattern),
          ilike(students.yearOfStudy, pattern),
        ),
      );
    }

    const baseQuery = db
      .select({
        id: students.id,
        studentId: students.studentId,
        fullName: students.fullName,
        email: students.email,
        phone: students.phone,
        educationCategory: students.educationCategory,
        courseDurationYears: students.courseDurationYears,
        department: students.department,
        yearOfStudy: students.yearOfStudy,
        rollNo: students.rollNo,
        address: students.address,
        feeStatus: students.feeStatus,
        qrCodeToken: students.qrCodeToken,
        createdAt: students.createdAt,
        assignmentId: studentBusAssignments.id,
        busId: studentBusAssignments.busId,
        busNumber: buses.busNumber,
        routeId: studentBusAssignments.routeId,
        routeName: routes.routeName,
        routeStopId: studentBusAssignments.routeStopId,
        stopName: sql<string | null>`COALESCE(${busStops.stopName}, ${studentBusAssignments.customStopName})`,
        arrivalTime: routeStops.arrivalTime,
        dailyFee: busFees.dailyFee,
        monthlyFee: busFees.monthlyFee,
        yearlyFee: busFees.yearlyFee,
      })
      .from(students)
      .leftJoin(studentBusAssignments, eq(studentBusAssignments.studentId, students.id))
      .leftJoin(buses, eq(studentBusAssignments.busId, buses.id))
      .leftJoin(routes, eq(studentBusAssignments.routeId, routes.id))
      .leftJoin(routeStops, eq(studentBusAssignments.routeStopId, routeStops.id))
      .leftJoin(busStops, eq(routeStops.stopId, busStops.id))
      .leftJoin(busFees, eq(busFees.routeStopId, routeStops.id));

    const rows =
      conditions.length > 0
        ? await baseQuery.where(and(...conditions)).orderBy(desc(students.createdAt))
        : await baseQuery.orderBy(desc(students.createdAt));

    res.json({ students: rows });
  } catch (err) {
    console.error('Fetch students failed:', err);
    res.status(500).json({ error: 'Unable to load students.' });
  }
});

app.post('/api/admin/students', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const {
      studentId,
      fullName,
      email,
      phone,
      educationCategory,
      department,
      yearOfStudy,
      rollNo,
      address,
      password,
      routeId,
      routeStopId,
      boardingStopName,
    } = req.body ?? {};
    const cleanId = String(studentId ?? '').trim().toUpperCase();
    if (!cleanId || !fullName || !phone) {
      res.status(400).json({ error: 'Student ID, name, and phone are required.' });
      return;
    }
    const eduCheck = validateStudentEducation(educationCategory, department, yearOfStudy);
    if (!eduCheck.valid) {
      res.status(400).json({ error: eduCheck.error });
      return;
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }

    let validatedBusId: number | null = null;
    let validatedRouteId: number | null = null;
    let validatedRouteStopId: number | null = null;
    let validatedCustomStopName: string | null = null;

    if (routeId !== null && routeId !== undefined && routeId !== '') {
      const rId = Number(routeId);
      if (!Number.isInteger(rId) || rId <= 0) {
        res.status(400).json({ error: 'Invalid bus route selected.' });
        return;
      }
      const foundRoute = await db.select().from(routes).where(eq(routes.id, rId)).limit(1);
      if (foundRoute.length === 0 || !foundRoute[0].busId) {
        res.status(400).json({ error: 'Selected bus route is not available.' });
        return;
      }
      validatedRouteId = rId;
      validatedBusId = foundRoute[0].busId;

      const resolved = await resolveBoardingStop(rId, routeStopId, boardingStopName);
      if (!resolved.ok) {
        res.status(400).json({ error: resolved.error });
        return;
      }
      validatedRouteStopId = resolved.routeStopId;
      validatedCustomStopName = resolved.customStopName;
    }

    const created = await db
      .insert(students)
      .values({
        studentId: cleanId,
        fullName: String(fullName).trim(),
        email: email ? String(email).trim() : null,
        phone: String(phone).trim(),
        educationCategory: eduCheck.educationCategory!,
        courseDurationYears: eduCheck.courseDurationYears!,
        department: eduCheck.department!,
        yearOfStudy: eduCheck.yearOfStudy!,
        rollNo: rollNo ? String(rollNo).trim() : null,
        address: address ? String(address).trim() : null,
        passwordHash: hashPassword(String(password)),
        qrCodeToken: generateQrToken(cleanId),
        feeStatus: 'pending',
      })
      .returning({ id: students.id, studentId: students.studentId, fullName: students.fullName });

    if (validatedRouteId && validatedBusId) {
      await db.insert(studentBusAssignments).values({
        studentId: created[0].id,
        busId: validatedBusId,
        routeId: validatedRouteId,
        routeStopId: validatedRouteStopId,
        customStopName: validatedCustomStopName,
      });
    }

    res.status(201).json({ student: created[0] });
  } catch (err) {
    console.error('Create student failed:', err);
    res.status(500).json({ error: 'Unable to add student. Check if Student ID already exists.' });
  }
});

app.patch('/api/admin/students/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const {
      fullName,
      email,
      phone,
      educationCategory,
      department,
      yearOfStudy,
      rollNo,
      address,
      feeStatus,
      newPassword,
    } = req.body ?? {};
    const updates: Record<string, unknown> = {};
    if (typeof fullName === 'string' && fullName.trim()) updates['fullName'] = fullName.trim();
    if (typeof email === 'string') updates['email'] = email.trim() || null;
    if (typeof phone === 'string' && phone.trim()) updates['phone'] = phone.trim();

    if (educationCategory !== undefined || department !== undefined || yearOfStudy !== undefined) {
      const existing = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const nextCat = educationCategory !== undefined ? educationCategory : existing[0].educationCategory;
      const nextDept = department !== undefined ? department : existing[0].department;
      const nextYear = yearOfStudy !== undefined ? yearOfStudy : existing[0].yearOfStudy;
      const eduCheck = validateStudentEducation(nextCat, nextDept, nextYear);
      if (!eduCheck.valid) {
        res.status(400).json({ error: eduCheck.error });
        return;
      }
      updates['educationCategory'] = eduCheck.educationCategory!;
      updates['courseDurationYears'] = eduCheck.courseDurationYears!;
      updates['department'] = eduCheck.department!;
      updates['yearOfStudy'] = eduCheck.yearOfStudy!;
    }

    if (typeof rollNo === 'string') updates['rollNo'] = rollNo.trim() || null;
    if (typeof address === 'string') updates['address'] = address.trim() || null;
    if (['paid', 'partial', 'pending'].includes(feeStatus)) updates['feeStatus'] = feeStatus;
    if (typeof newPassword === 'string' && newPassword.trim()) {
      const pwErr = validatePasswordStrength(newPassword);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      updates['passwordHash'] = hashPassword(newPassword.trim());
    }

    await db.update(students).set(updates).where(eq(students.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Update student failed:', err);
    res.status(500).json({ error: 'Unable to update student.' });
  }
});

app.delete('/api/admin/students/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    await db.delete(students).where(eq(students.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete student failed:', err);
    res.status(500).json({ error: 'Unable to delete student.' });
  }
});

app.post('/api/admin/students/:id/assign', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const studentId = Number(req.params['id']);
    const { routeId, routeStopId, boardingStopName } = req.body ?? {};
    const rId = Number(routeId);
    const foundRoute = await db.select().from(routes).where(eq(routes.id, rId)).limit(1);
    if (foundRoute.length === 0 || !foundRoute[0].busId) {
      res.status(400).json({ error: 'Selected route does not have an assigned bus.' });
      return;
    }

    const resolved = await resolveBoardingStop(rId, routeStopId, boardingStopName);
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }

    await db
      .insert(studentBusAssignments)
      .values({
        studentId,
        busId: foundRoute[0].busId,
        routeId: rId,
        routeStopId: resolved.routeStopId,
        customStopName: resolved.customStopName,
      })
      .onConflictDoUpdate({
        target: studentBusAssignments.studentId,
        set: {
          busId: foundRoute[0].busId,
          routeId: rId,
          routeStopId: resolved.routeStopId,
          customStopName: resolved.customStopName,
          assignedAt: new Date(),
        },
      });

    res.json({ ok: true });
  } catch (err) {
    console.error('Assign student failed:', err);
    res.status(500).json({ error: 'Unable to assign student to route.' });
  }
});

// Drivers CRUD
app.get('/api/admin/drivers', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: drivers.id,
        driverId: drivers.driverId,
        fullName: drivers.fullName,
        phone: drivers.phone,
        licenseNumber: drivers.licenseNumber,
        experienceYears: drivers.experienceYears,
        email: drivers.email,
        createdAt: drivers.createdAt,
        busId: driverBusAssignments.busId,
        busNumber: buses.busNumber,
        routeId: driverBusAssignments.routeId,
        routeName: routes.routeName,
      })
      .from(drivers)
      .leftJoin(driverBusAssignments, eq(driverBusAssignments.driverId, drivers.id))
      .leftJoin(buses, eq(driverBusAssignments.busId, buses.id))
      .leftJoin(routes, eq(driverBusAssignments.routeId, routes.id))
      .orderBy(desc(drivers.createdAt));

    res.json({ drivers: rows });
  } catch (err) {
    console.error('Fetch drivers failed:', err);
    res.status(500).json({ error: 'Unable to load drivers.' });
  }
});

app.post('/api/admin/drivers', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { driverId, fullName, phone, licenseNumber, experienceYears, email, password, busId } = req.body ?? {};
    const cleanId = String(driverId ?? '').trim().toUpperCase();
    if (!cleanId || !fullName || !phone || !licenseNumber) {
      res.status(400).json({ error: 'Driver ID, name, phone, and license number are required.' });
      return;
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }

    const created = await db
      .insert(drivers)
      .values({
        driverId: cleanId,
        fullName: String(fullName).trim(),
        phone: String(phone).trim(),
        licenseNumber: String(licenseNumber).trim(),
        experienceYears: parseOptionalInt(experienceYears) ?? 3,
        email: email ? String(email).trim() : null,
        passwordHash: hashPassword(String(password)),
      })
      .returning({ id: drivers.id, driverId: drivers.driverId, fullName: drivers.fullName });

    if (busId) {
      const bId = Number(busId);
      const busRoute = await db.select().from(routes).where(eq(routes.busId, bId)).limit(1);
      await db.delete(driverBusAssignments).where(eq(driverBusAssignments.busId, bId));
      await db.insert(driverBusAssignments).values({
        driverId: created[0].id,
        busId: bId,
        routeId: busRoute[0]?.id ?? null,
      });
    }

    res.status(201).json({ driver: created[0] });
  } catch (err) {
    console.error('Create driver failed:', err);
    res.status(500).json({ error: 'Unable to add driver. Check if Driver ID already exists.' });
  }
});

app.patch('/api/admin/drivers/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const { fullName, phone, licenseNumber, experienceYears, email, newPassword } = req.body ?? {};
    const updates: Record<string, unknown> = {};
    if (typeof fullName === 'string' && fullName.trim()) updates['fullName'] = fullName.trim();
    if (typeof phone === 'string' && phone.trim()) updates['phone'] = phone.trim();
    if (typeof licenseNumber === 'string' && licenseNumber.trim()) updates['licenseNumber'] = licenseNumber.trim();
    if (experienceYears !== undefined) updates['experienceYears'] = parseOptionalInt(experienceYears) ?? 0;
    if (typeof email === 'string') updates['email'] = email.trim() || null;
    if (typeof newPassword === 'string' && newPassword.trim()) {
      const pwErr = validatePasswordStrength(newPassword);
      if (pwErr) {
        res.status(400).json({ error: pwErr });
        return;
      }
      updates['passwordHash'] = hashPassword(newPassword.trim());
    }

    await db.update(drivers).set(updates).where(eq(drivers.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Update driver failed:', err);
    res.status(500).json({ error: 'Unable to update driver.' });
  }
});

app.delete('/api/admin/drivers/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    await db.delete(drivers).where(eq(drivers.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete driver failed:', err);
    res.status(500).json({ error: 'Unable to delete driver.' });
  }
});

app.post('/api/admin/drivers/:id/assign', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const driverId = Number(req.params['id']);
    const { busId } = req.body ?? {};
    const bId = Number(busId);
    const busRoute = await db.select().from(routes).where(eq(routes.busId, bId)).limit(1);

    await db.delete(driverBusAssignments).where(eq(driverBusAssignments.driverId, driverId));
    await db.delete(driverBusAssignments).where(eq(driverBusAssignments.busId, bId));

    await db.insert(driverBusAssignments).values({
      driverId,
      busId: bId,
      routeId: busRoute[0]?.id ?? null,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Assign driver failed:', err);
    res.status(500).json({ error: 'Unable to assign driver to bus.' });
  }
});

// Attendance, Payments, Notifications, Complaints, Trips
app.get('/api/admin/attendance', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const dateFilter =
      typeof req.query['date'] === 'string' && req.query['date']
        ? req.query['date']
        : new Date().toISOString().slice(0, 10);

    const rows = await db
      .select({
        id: attendance.id,
        attendanceDate: attendance.attendanceDate,
        status: attendance.status,
        method: attendance.method,
        markedAt: attendance.markedAt,
        studentCode: students.studentId,
        studentName: students.fullName,
        busNumber: buses.busNumber,
        routeName: routes.routeName,
      })
      .from(attendance)
      .innerJoin(students, eq(attendance.studentId, students.id))
      .innerJoin(buses, eq(attendance.busId, buses.id))
      .innerJoin(routes, eq(attendance.routeId, routes.id))
      .where(eq(attendance.attendanceDate, dateFilter))
      .orderBy(desc(attendance.markedAt));

    res.json({ records: rows, date: dateFilter });
  } catch (err) {
    console.error('Admin attendance failed:', err);
    res.status(500).json({ error: 'Unable to load attendance.' });
  }
});

app.get('/api/admin/payments', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: payments.id,
        receiptNo: payments.receiptNo,
        feeType: payments.feeType,
        amount: payments.amount,
        paymentMethod: payments.paymentMethod,
        utrRef: payments.utrRef,
        status: payments.status,
        paidAt: payments.paidAt,
        studentCode: students.studentId,
        studentName: students.fullName,
        routeName: routes.routeName,
      })
      .from(payments)
      .innerJoin(students, eq(payments.studentId, students.id))
      .leftJoin(routes, eq(payments.routeId, routes.id))
      .orderBy(desc(payments.paidAt));

    res.json({ payments: rows });
  } catch (err) {
    console.error('Admin payments failed:', err);
    res.status(500).json({ error: 'Unable to load payments.' });
  }
});

app.post('/api/admin/payments', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { studentDbId, feeType, amount, paymentMethod, utrRef } = req.body ?? {};
    const sId = Number(studentDbId);
    const amt = parseOptionalInt(amount);
    if (!sId || !amt || amt <= 0) {
      res.status(400).json({ error: 'Valid student and positive fee amount are required.' });
      return;
    }

    const cleanUtr =
      typeof utrRef === 'string' && utrRef.trim() ? utrRef.trim().slice(0, 60) : null;

    const assign = await db
      .select()
      .from(studentBusAssignments)
      .where(eq(studentBusAssignments.studentId, sId))
      .limit(1);

    if (!['daily', 'semester', 'yearly'].includes(feeType)) {
      res.status(400).json({
        error: 'Monthly payment option has been removed. Select Semester (50% compulsory), Yearly, or Daily.',
      });
      return;
    }
    const validType = feeType as 'daily' | 'semester' | 'yearly';
    const receiptNo = generateReceiptNo();
    const inserted = await db
      .insert(payments)
      .values({
        studentId: sId,
        routeId: assign[0]?.routeId ?? null,
        receiptNo,
        feeType: validType,
        amount: amt,
        paymentMethod: paymentMethod ? String(paymentMethod).trim().slice(0, 80) : 'Cash / Office',
        utrRef: cleanUtr,
        status: 'paid',
      })
      .returning();

    const paidSemesters = await db
      .select({ id: payments.id })
      .from(payments)
      .where(and(eq(payments.studentId, sId), eq(payments.feeType, 'semester'), eq(payments.status, 'paid')));
    const nextFeeStatus =
      validType === 'yearly' || paidSemesters.length >= 2 ? 'paid' : 'partial';

    await db
      .update(students)
      .set({ feeStatus: nextFeeStatus })
      .where(eq(students.id, sId));

    res.status(201).json({ payment: inserted[0] });
  } catch (err) {
    console.error('Record payment failed:', err);
    res.status(500).json({ error: 'Unable to record payment.' });
  }
});

app.patch('/api/admin/payments/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const paymentId = Number(req.params['id']);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }
    const nextStatus = String(req.body?.status ?? '').trim().toLowerCase();
    if (!['paid', 'rejected'].includes(nextStatus)) {
      res.status(400).json({ error: 'Status must be paid or rejected.' });
      return;
    }

    const existing = await db
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const updated = await db
      .update(payments)
      .set({ status: nextStatus })
      .where(eq(payments.id, paymentId))
      .returning();

    const pay = existing[0];
    if (nextStatus === 'paid') {
      const stuRow = await db
        .select({ feeStatus: students.feeStatus })
        .from(students)
        .where(eq(students.id, pay.studentId))
        .limit(1);
      const currentStatus = stuRow[0]?.feeStatus ?? 'pending';
      const paidSemesters = await db
        .select({ id: payments.id })
        .from(payments)
        .where(
          and(
            eq(payments.studentId, pay.studentId),
            eq(payments.feeType, 'semester'),
            eq(payments.status, 'paid'),
          ),
        );
      const nextFeeStatus =
        pay.feeType === 'yearly' || currentStatus === 'paid' || paidSemesters.length >= 2
          ? 'paid'
          : 'partial';
      await db
        .update(students)
        .set({ feeStatus: nextFeeStatus })
        .where(eq(students.id, pay.studentId));
    }

    res.json({ payment: updated[0] });
  } catch (err) {
    console.error('Verify payment failed:', err);
    res.status(500).json({ error: 'Unable to update payment status.' });
  }
});

app.get('/api/admin/notifications', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: notifications.id,
        title: notifications.title,
        message: notifications.message,
        audience: notifications.audience,
        severity: notifications.severity,
        routeName: routes.routeName,
        createdByRole: notifications.createdByRole,
        createdById: notifications.createdById,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .leftJoin(routes, eq(notifications.routeId, routes.id))
      .orderBy(desc(notifications.createdAt));

    res.json({ notifications: rows });
  } catch (err) {
    console.error('Fetch notifications failed:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

app.post('/api/admin/notifications', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
  try {
    const { title, message, audience, severity, routeId } = req.body ?? {};
    if (!title || !message) {
      res.status(400).json({ error: 'Title and message are required.' });
      return;
    }
    const created = await db
      .insert(notifications)
      .values({
        title: String(title).trim(),
        message: String(message).trim(),
        audience: ['all', 'students', 'drivers', 'route'].includes(audience) ? audience : 'all',
        severity: ['info', 'delay', 'emergency'].includes(severity) ? severity : 'info',
        routeId: routeId ? Number(routeId) : null,
        createdByRole: 'admin',
        createdById: req.auth!.accountCode,
      })
      .returning();

    res.status(201).json({ notification: created[0] });
  } catch (err) {
    console.error('Create notification failed:', err);
    res.status(500).json({ error: 'Unable to send notification.' });
  }
});

app.delete('/api/admin/notifications/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    await db.delete(notifications).where(eq(notifications.id, Number(req.params['id'])));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete notification failed:', err);
    res.status(500).json({ error: 'Unable to delete notification.' });
  }
});

app.get('/api/admin/complaints', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: complaints.id,
        category: complaints.category,
        subject: complaints.subject,
        description: complaints.description,
        status: complaints.status,
        adminResponse: complaints.adminResponse,
        createdAt: complaints.createdAt,
        studentCode: students.studentId,
        studentName: students.fullName,
        busNumber: buses.busNumber,
      })
      .from(complaints)
      .innerJoin(students, eq(complaints.studentId, students.id))
      .leftJoin(buses, eq(complaints.busId, buses.id))
      .orderBy(desc(complaints.createdAt));

    res.json({ complaints: rows });
  } catch (err) {
    console.error('Admin complaints failed:', err);
    res.status(500).json({ error: 'Unable to load complaints.' });
  }
});

app.patch('/api/admin/complaints/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params['id']);
    const { status, adminResponse } = req.body ?? {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (['open', 'in_progress', 'resolved'].includes(status)) updates['status'] = status;
    if (typeof adminResponse === 'string') updates['adminResponse'] = adminResponse.trim();

    await db.update(complaints).set(updates).where(eq(complaints.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Update complaint failed:', err);
    res.status(500).json({ error: 'Unable to update complaint.' });
  }
});

app.get('/api/admin/trips', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: tripHistory.id,
        tripDate: tripHistory.tripDate,
        tripType: tripHistory.tripType,
        status: tripHistory.status,
        notes: tripHistory.notes,
        startedAt: tripHistory.startedAt,
        endedAt: tripHistory.endedAt,
        busNumber: buses.busNumber,
        routeName: routes.routeName,
        driverName: drivers.fullName,
      })
      .from(tripHistory)
      .innerJoin(buses, eq(tripHistory.busId, buses.id))
      .innerJoin(routes, eq(tripHistory.routeId, routes.id))
      .leftJoin(drivers, eq(tripHistory.driverId, drivers.id))
      .orderBy(desc(tripHistory.startedAt))
      .limit(100);

    res.json({ trips: rows });
  } catch (err) {
    console.error('Admin trips failed:', err);
    res.status(500).json({ error: 'Unable to load trip history.' });
  }
});

app.get('/api/admin/reports/:type', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const type = req.params['type'];
    let csv = '';

    if (type === 'routes') {
      const data = await getAllRoutesWithSummary();
      const lines = ['Bus No,Route Name,Stop Sr No,Stop Name,Arrival Time,Daily Fee,Monthly Fee,Yearly Fee,Status'];
      for (const r of data) {
        for (const st of r.stops) {
          lines.push(
            [
              r.busNumber ?? r.routeCode,
              r.routeName,
              st.stopSerialNo,
              st.stopName,
              st.arrivalTime ?? 'NA',
              st.dailyFee ?? 'NA',
              st.monthlyFee ?? 'NA',
              st.yearlyFee ?? 'NA',
              r.isActive ? 'Active' : 'Inactive',
            ]
              .map(csvEscape)
              .join(','),
          );
        }
      }
      csv = lines.join('\n');
    } else if (type === 'students') {
      const categoryParam = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
      const departmentParam = typeof req.query['department'] === 'string' ? req.query['department'].trim() : '';
      const yearParam = typeof req.query['year'] === 'string' ? req.query['year'].trim() : '';
      const searchParam = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';

      const conditions = [];
      if (categoryParam && isEducationCategory(categoryParam)) {
        conditions.push(eq(students.educationCategory, categoryParam));
      }
      if (departmentParam) {
        conditions.push(eq(students.department, departmentParam));
      }
      if (yearParam) {
        conditions.push(eq(students.yearOfStudy, yearParam));
      }
      if (searchParam) {
        const pattern = `%${searchParam}%`;
        conditions.push(
          or(
            ilike(students.studentId, pattern),
            ilike(students.fullName, pattern),
            ilike(students.phone, pattern),
            ilike(students.educationCategory, pattern),
            ilike(students.department, pattern),
            ilike(students.yearOfStudy, pattern),
          ),
        );
      }

      const baseQuery = db
        .select({
          studentId: students.studentId,
          fullName: students.fullName,
          educationCategory: students.educationCategory,
          courseDurationYears: students.courseDurationYears,
          department: students.department,
          yearOfStudy: students.yearOfStudy,
          phone: students.phone,
          feeStatus: students.feeStatus,
          busNumber: buses.busNumber,
          routeName: routes.routeName,
          stopName: sql<string | null>`COALESCE(${busStops.stopName}, ${studentBusAssignments.customStopName})`,
        })
        .from(students)
        .leftJoin(studentBusAssignments, eq(studentBusAssignments.studentId, students.id))
        .leftJoin(buses, eq(studentBusAssignments.busId, buses.id))
        .leftJoin(routes, eq(studentBusAssignments.routeId, routes.id))
        .leftJoin(routeStops, eq(studentBusAssignments.routeStopId, routeStops.id))
        .leftJoin(busStops, eq(routeStops.stopId, busStops.id));
      const rows =
        conditions.length > 0
          ? await baseQuery.where(and(...conditions))
          : await baseQuery;
      csv = [
        'Student ID,Full Name,Course,Duration (Years),Department,Year,Phone,Fee Status,Bus No,Route,Stop',
        ...rows.map((r) =>
          [
            r.studentId,
            r.fullName,
            r.educationCategory,
            r.courseDurationYears,
            r.department,
            r.yearOfStudy,
            r.phone,
            r.feeStatus,
            r.busNumber,
            r.routeName,
            r.stopName,
          ]
            .map(csvEscape)
            .join(','),
        ),
      ].join('\n');
    } else if (type === 'payments') {
      const rows = await db
        .select({
          receiptNo: payments.receiptNo,
          studentId: students.studentId,
          studentName: students.fullName,
          feeType: payments.feeType,
          amount: payments.amount,
          paymentMethod: payments.paymentMethod,
          utrRef: payments.utrRef,
          status: payments.status,
          paidAt: payments.paidAt,
        })
        .from(payments)
        .innerJoin(students, eq(payments.studentId, students.id));
      csv = [
        'Receipt No,Student ID,Student Name,Fee Type,Amount,Method,UTR Ref,Status,Paid At',
        ...rows.map((r) =>
          [
            r.receiptNo,
            r.studentId,
            r.studentName,
            r.feeType,
            r.amount,
            r.paymentMethod,
            r.utrRef ?? '',
            r.status,
            r.paidAt.toISOString(),
          ]
            .map(csvEscape)
            .join(','),
        ),
      ].join('\n');
    } else {
      res.status(400).json({ error: 'Unknown report type.' });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="transport-${type}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('Report export failed:', err);
    res.status(500).json({ error: 'Unable to generate CSV report.' });
  }
});

app.get('/api/admin/backup', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const [routeData, busData, studentData, driverData, paymentData, attendanceData, complaintData] =
      await Promise.all([
        getAllRoutesWithSummary(),
        db.select().from(buses),
        db
          .select({
            id: students.id,
            studentId: students.studentId,
            fullName: students.fullName,
            email: students.email,
            phone: students.phone,
            educationCategory: students.educationCategory,
            courseDurationYears: students.courseDurationYears,
            department: students.department,
            yearOfStudy: students.yearOfStudy,
            feeStatus: students.feeStatus,
          })
          .from(students),
        db
          .select({
            id: drivers.id,
            driverId: drivers.driverId,
            fullName: drivers.fullName,
            phone: drivers.phone,
            licenseNumber: drivers.licenseNumber,
            experienceYears: drivers.experienceYears,
          })
          .from(drivers),
        db.select().from(payments),
        db.select().from(attendance),
        db.select().from(complaints),
      ]);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="transport-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          routes: routeData,
          buses: busData,
          students: studentData,
          drivers: driverData,
          payments: paymentData,
          attendance: attendanceData,
          complaints: complaintData,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    console.error('Backup export failed:', err);
    res.status(500).json({ error: 'Unable to generate database backup.' });
  }
});

// ========================
// STUDENT ENDPOINTS
// ========================

app.get('/api/student/dashboard', requireAuth, requireRole('student'), async (req: AuthenticatedRequest, res) => {
  try {
    const sDbId = req.auth!.accountDbId;
    const studentRows = await db.select().from(students).where(eq(students.id, sDbId)).limit(1);
    if (studentRows.length === 0) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    const st = studentRows[0];

    const assignRows = await db
      .select()
      .from(studentBusAssignments)
      .where(eq(studentBusAssignments.studentId, sDbId))
      .limit(1);

    let assignedBus: Record<string, unknown> | null = null;
    let assignedRoute: Record<string, unknown> | null = null;
    let boardingStop: Record<string, unknown> | null = null;
    let assignedDriver: Record<string, unknown> | null = null;
    let routeStopList: Array<Record<string, unknown>> = [];

    if (assignRows.length > 0) {
      const a = assignRows[0];
      const [busRows, routeRows, rsRows, driverAssignRows] = await Promise.all([
        db.select().from(buses).where(eq(buses.id, a.busId)).limit(1),
        db.select().from(routes).where(eq(routes.id, a.routeId)).limit(1),
        db
          .select({
            routeStopId: routeStops.id,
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
          .where(eq(routeStops.routeId, a.routeId))
          .orderBy(routeStops.stopSerialNo),
        db
          .select({
            driverId: drivers.driverId,
            fullName: drivers.fullName,
            phone: drivers.phone,
            licenseNumber: drivers.licenseNumber,
            experienceYears: drivers.experienceYears,
          })
          .from(driverBusAssignments)
          .innerJoin(drivers, eq(driverBusAssignments.driverId, drivers.id))
          .where(eq(driverBusAssignments.busId, a.busId))
          .limit(1),
      ]);

      assignedBus = busRows[0] ?? null;
      assignedRoute = routeRows[0] ?? null;
      routeStopList = rsRows;
      if (a.routeStopId) {
        boardingStop = rsRows.find((r) => r.routeStopId === a.routeStopId) ?? null;
      } else if (a.customStopName) {
        boardingStop = {
          routeStopId: null,
          stopSerialNo: null,
          stopName: a.customStopName,
          arrivalTime: null,
          departureTime: null,
          latitude: null,
          longitude: null,
          dailyFee: null,
          monthlyFee: null,
          yearlyFee: null,
        };
      } else {
        boardingStop = rsRows[0] ?? null;
      }
      assignedDriver = driverAssignRows[0] ?? null;
    }

    const [attendanceRows, paymentRows, noticeRows, complaintRows, qrDataUrl] = await Promise.all([
      db
        .select({
          id: attendance.id,
          attendanceDate: attendance.attendanceDate,
          status: attendance.status,
          method: attendance.method,
          markedAt: attendance.markedAt,
        })
        .from(attendance)
        .where(eq(attendance.studentId, sDbId))
        .orderBy(desc(attendance.attendanceDate), desc(attendance.markedAt))
        .limit(30),
      db
        .select()
        .from(payments)
        .where(eq(payments.studentId, sDbId))
        .orderBy(desc(payments.paidAt)),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(15),
      db.select().from(complaints).where(eq(complaints.studentId, sDbId)).orderBy(desc(complaints.createdAt)),
      QRCode.toDataURL(st.qrCodeToken, { width: 220, margin: 1 }),
    ]);

    res.json({
      profile: {
        id: st.id,
        studentId: st.studentId,
        fullName: st.fullName,
        email: st.email ?? '',
        phone: st.phone,
        educationCategory: st.educationCategory,
        courseDurationYears: st.courseDurationYears,
        department: st.department,
        yearOfStudy: st.yearOfStudy,
        rollNo: st.rollNo ?? '',
        address: st.address ?? '',
        feeStatus: st.feeStatus,
        qrCodeToken: st.qrCodeToken,
        qrDataUrl,
      },
      bus: assignedBus,
      route: assignedRoute,
      boardingStop,
      stops: routeStopList,
      driver: assignedDriver,
      attendance: attendanceRows,
      payments: paymentRows,
      notifications: noticeRows.filter(
        (n) =>
          n.audience === 'all' ||
          n.audience === 'students' ||
          (n.audience === 'route' && assignedRoute && n.routeId === assignedRoute['id']),
      ),
      complaints: complaintRows,
    });
  } catch (err) {
    console.error('Student dashboard error:', err);
    res.status(500).json({ error: 'Unable to load student dashboard.' });
  }
});

app.post('/api/student/payments', requireAuth, requireRole('student'), async (req: AuthenticatedRequest, res) => {
  try {
    const sDbId = req.auth!.accountDbId;
    const { feeType, utrRef } = req.body ?? {};
    const requestedType = String(feeType ?? 'semester').trim().toLowerCase();
    if (!['daily', 'semester', 'yearly'].includes(requestedType)) {
      res.status(400).json({
        error: 'Monthly payment option has been removed. Please pay the compulsory 50% One Semester fee or Yearly fee.',
      });
      return;
    }
    const validType = requestedType as 'daily' | 'semester' | 'yearly';
    const cleanUtr = typeof utrRef === 'string' ? utrRef.trim().toUpperCase() : '';
    if (!/^[A-Z0-9-]{6,40}$/.test(cleanUtr)) {
      res.status(400).json({
        error: 'Please enter a valid PhonePe UTR / UPI Transaction ID (6 to 40 letters or digits).',
      });
      return;
    }

    const assign = await db
      .select()
      .from(studentBusAssignments)
      .where(eq(studentBusAssignments.studentId, sDbId))
      .limit(1);

    if (assign.length === 0 || !assign[0].routeStopId) {
      res.status(400).json({
        error: 'No listed boarding stop with fee schedule is assigned yet. Please contact the Admin office.',
      });
      return;
    }

    const feeRow = await db
      .select()
      .from(busFees)
      .where(eq(busFees.routeStopId, assign[0].routeStopId))
      .limit(1);

    const amount =
      validType === 'daily'
        ? feeRow[0]?.dailyFee
        : validType === 'semester'
          ? feeRow[0]?.yearlyFee && feeRow[0].yearlyFee > 0
            ? Math.round(feeRow[0].yearlyFee / 2)
            : null
          : feeRow[0]?.yearlyFee;

    if (!amount || amount <= 0) {
      res.status(400).json({
        error: `The ${validType === 'semester' ? '50% semester' : validType} fee for your boarding stop is currently marked NA / unavailable. Please choose another plan or ask Admin to update it.`,
      });
      return;
    }

    const dupUtr = await db
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.utrRef, cleanUtr))
      .limit(1);
    if (dupUtr.length > 0) {
      res.status(409).json({
        error: 'This UTR / Transaction ID has already been submitted.',
      });
      return;
    }

    const receiptNo = generateReceiptNo();
    const inserted = await db
      .insert(payments)
      .values({
        studentId: sDbId,
        routeId: assign[0].routeId,
        receiptNo,
        feeType: validType,
        amount,
        paymentMethod: 'PhonePe UPI (9860328309@ybl)',
        utrRef: cleanUtr,
        status: 'pending',
      })
      .returning();

    res.status(201).json({ payment: inserted[0] });
  } catch (err) {
    console.error('Student payment failed:', err);
    res.status(500).json({ error: 'Payment proof could not be submitted.' });
  }
});

app.post('/api/student/complaints', requireAuth, requireRole('student'), async (req: AuthenticatedRequest, res) => {
  try {
    const sDbId = req.auth!.accountDbId;
    const { category, subject, description } = req.body ?? {};
    if (!subject || !description) {
      res.status(400).json({ error: 'Subject and description are required.' });
      return;
    }
    const assign = await db
      .select({ busId: studentBusAssignments.busId })
      .from(studentBusAssignments)
      .where(eq(studentBusAssignments.studentId, sDbId))
      .limit(1);

    const inserted = await db
      .insert(complaints)
      .values({
        studentId: sDbId,
        busId: assign[0]?.busId ?? null,
        category: category ? String(category).trim() : 'General',
        subject: String(subject).trim(),
        description: String(description).trim(),
        status: 'open',
      })
      .returning();

    res.status(201).json({ complaint: inserted[0] });
  } catch (err) {
    console.error('Student complaint failed:', err);
    res.status(500).json({ error: 'Unable to submit complaint.' });
  }
});

app.post('/api/student/emergency', requireAuth, requireRole('student'), async (req: AuthenticatedRequest, res) => {
  try {
    const sDbId = req.auth!.accountDbId;
    const { message } = req.body ?? {};
    const st = await db.select().from(students).where(eq(students.id, sDbId)).limit(1);
    const assign = await db
      .select({ routeId: studentBusAssignments.routeId, busNumber: buses.busNumber })
      .from(studentBusAssignments)
      .innerJoin(buses, eq(studentBusAssignments.busId, buses.id))
      .where(eq(studentBusAssignments.studentId, sDbId))
      .limit(1);

    await db.insert(notifications).values({
      title: `Emergency Alert · ${st[0]?.studentId ?? 'Student'}`,
      message: `${st[0]?.fullName ?? 'A student'} (${assign[0]?.busNumber ? `Bus ${assign[0].busNumber}` : 'Unassigned'}) triggered an emergency contact alert. ${message ? String(message).trim() : 'Immediate transport assistance requested.'}`,
      audience: 'all',
      routeId: assign[0]?.routeId ?? null,
      severity: 'emergency',
      createdByRole: 'student',
      createdById: req.auth!.accountCode,
    });

    res.status(201).json({ ok: true, message: 'Emergency alert sent to the transport office.' });
  } catch (err) {
    console.error('Student emergency alert failed:', err);
    res.status(500).json({ error: 'Unable to send emergency alert.' });
  }
});

// ========================
// DRIVER ENDPOINTS
// ========================

app.get('/api/driver/dashboard', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const driverRows = await db.select().from(drivers).where(eq(drivers.id, dDbId)).limit(1);
    if (driverRows.length === 0) {
      res.status(404).json({ error: 'Driver account not found.' });
      return;
    }
    const dr = driverRows[0];

    const assignRows = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);

    let assignedBus: Record<string, unknown> | null = null;
    let assignedRoute: Record<string, unknown> | null = null;
    let stopList: Array<Record<string, unknown>> = [];
    let studentList: Array<Record<string, unknown>> = [];
    let todayAttendance: Array<Record<string, unknown>> = [];
    const today = new Date().toISOString().slice(0, 10);

    if (assignRows.length > 0) {
      const a = assignRows[0];
      const [busRows, routeRows] = await Promise.all([
        db.select().from(buses).where(eq(buses.id, a.busId)).limit(1),
        a.routeId
          ? db.select().from(routes).where(eq(routes.id, a.routeId)).limit(1)
          : db.select().from(routes).where(eq(routes.busId, a.busId)).limit(1),
      ]);
      assignedBus = busRows[0] ?? null;
      assignedRoute = routeRows[0] ?? null;

      if (assignedRoute) {
        const routeId = Number(assignedRoute['id']);
        const [rsRows, stRows, attRows] = await Promise.all([
          db
            .select({
              routeStopId: routeStops.id,
              stopSerialNo: routeStops.stopSerialNo,
              stopName: busStops.stopName,
              arrivalTime: routeStops.arrivalTime,
              departureTime: routeStops.departureTime,
              latitude: busStops.latitude,
              longitude: busStops.longitude,
            })
            .from(routeStops)
            .innerJoin(busStops, eq(routeStops.stopId, busStops.id))
            .where(eq(routeStops.routeId, routeId))
            .orderBy(routeStops.stopSerialNo),
          db
            .select({
              id: students.id,
              studentId: students.studentId,
              fullName: students.fullName,
              phone: students.phone,
              educationCategory: students.educationCategory,
              courseDurationYears: students.courseDurationYears,
              department: students.department,
              yearOfStudy: students.yearOfStudy,
              qrCodeToken: students.qrCodeToken,
              stopName: sql<string | null>`COALESCE(${busStops.stopName}, ${studentBusAssignments.customStopName})`,
              arrivalTime: routeStops.arrivalTime,
            })
            .from(studentBusAssignments)
            .innerJoin(students, eq(studentBusAssignments.studentId, students.id))
            .leftJoin(routeStops, eq(studentBusAssignments.routeStopId, routeStops.id))
            .leftJoin(busStops, eq(routeStops.stopId, busStops.id))
            .where(eq(studentBusAssignments.routeId, routeId)),
          db
            .select()
            .from(attendance)
            .where(and(eq(attendance.busId, a.busId), eq(attendance.attendanceDate, today))),
        ]);
        stopList = rsRows;
        studentList = stRows;
        todayAttendance = attRows;
      }
    }

    const [trips, noticeRows] = await Promise.all([
      db
        .select()
        .from(tripHistory)
        .where(eq(tripHistory.driverId, dDbId))
        .orderBy(desc(tripHistory.startedAt))
        .limit(20),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(15),
    ]);

    res.json({
      profile: {
        id: dr.id,
        driverId: dr.driverId,
        fullName: dr.fullName,
        phone: dr.phone,
        licenseNumber: dr.licenseNumber,
        experienceYears: dr.experienceYears,
        email: dr.email ?? '',
      },
      bus: assignedBus,
      route: assignedRoute,
      stops: stopList,
      students: studentList,
      todayAttendance,
      trips,
      notifications: noticeRows.filter((n) => n.audience === 'all' || n.audience === 'drivers'),
    });
  } catch (err) {
    console.error('Driver dashboard failed:', err);
    res.status(500).json({ error: 'Unable to load driver dashboard.' });
  }
});

app.post('/api/driver/trips/start', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { tripType } = req.body ?? {};
    const assign = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);
    if (assign.length === 0) {
      res.status(400).json({ error: 'No bus is assigned to your account.' });
      return;
    }

    const routeRows = await db.select().from(routes).where(eq(routes.busId, assign[0].busId)).limit(1);
    if (routeRows.length === 0) {
      res.status(400).json({ error: 'No route linked to your assigned bus.' });
      return;
    }

    await db.update(buses).set({ tripStatus: 'on_route' }).where(eq(buses.id, assign[0].busId));

    const inserted = await db
      .insert(tripHistory)
      .values({
        busId: assign[0].busId,
        routeId: routeRows[0].id,
        driverId: dDbId,
        tripDate: new Date().toISOString().slice(0, 10),
        tripType: tripType === 'evening' ? 'evening' : 'morning',
        status: 'active',
      })
      .returning();

    res.status(201).json({ trip: inserted[0] });
  } catch (err) {
    console.error('Start trip failed:', err);
    res.status(500).json({ error: 'Unable to start trip.' });
  }
});

app.post('/api/driver/trips/end', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { notes } = req.body ?? {};
    const assign = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);
    if (assign.length === 0) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }

    await db.update(buses).set({ tripStatus: 'completed' }).where(eq(buses.id, assign[0].busId));

    const activeTrips = await db
      .select()
      .from(tripHistory)
      .where(and(eq(tripHistory.driverId, dDbId), eq(tripHistory.status, 'active')))
      .orderBy(desc(tripHistory.startedAt))
      .limit(1);

    if (activeTrips.length > 0) {
      await db
        .update(tripHistory)
        .set({ status: 'completed', endedAt: new Date(), notes: notes ? String(notes).trim() : null })
        .where(eq(tripHistory.id, activeTrips[0].id));
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('End trip failed:', err);
    res.status(500).json({ error: 'Unable to end trip.' });
  }
});

app.patch('/api/driver/bus-status', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { tripStatus } = req.body ?? {};
    if (!['idle', 'on_route', 'delayed', 'breakdown', 'completed'].includes(tripStatus)) {
      res.status(400).json({ error: 'Invalid trip status.' });
      return;
    }
    const assign = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);
    if (assign.length === 0) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }
    await db.update(buses).set({ tripStatus }).where(eq(buses.id, assign[0].busId));
    res.json({ ok: true, tripStatus });
  } catch (err) {
    console.error('Update bus status failed:', err);
    res.status(500).json({ error: 'Unable to update bus status.' });
  }
});

app.post('/api/driver/location', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { lat, lng } = req.body ?? {};
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      res.status(400).json({ error: 'Valid latitude and longitude are required.' });
      return;
    }
    const assign = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);
    if (assign.length === 0) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }
    await db
      .update(buses)
      .set({ currentLat: latitude, currentLng: longitude, lastLocationAt: new Date() })
      .where(eq(buses.id, assign[0].busId));

    res.json({ ok: true, lat: latitude, lng: longitude });
  } catch (err) {
    console.error('Update location failed:', err);
    res.status(500).json({ error: 'Unable to update live location.' });
  }
});

app.post('/api/driver/attendance', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { studentDbId, status, method } = req.body ?? {};
    const assign = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);
    if (assign.length === 0) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }
    const routeRow = await db.select().from(routes).where(eq(routes.busId, assign[0].busId)).limit(1);
    if (routeRow.length === 0) {
      res.status(400).json({ error: 'No route assigned.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const sId = Number(studentDbId);
    const existing = await db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.studentId, sId),
          eq(attendance.busId, assign[0].busId),
          eq(attendance.attendanceDate, today),
        ),
      )
      .limit(1);

    const nextStatus = status === 'absent' ? 'absent' : 'present';
    const nextMethod = method === 'qr' ? 'qr' : 'manual';

    if (existing.length > 0) {
      await db
        .update(attendance)
        .set({ status: nextStatus, method: nextMethod, markedAt: new Date() })
        .where(eq(attendance.id, existing[0].id));
    } else {
      await db.insert(attendance).values({
        studentId: sId,
        busId: assign[0].busId,
        routeId: routeRow[0].id,
        driverId: dDbId,
        attendanceDate: today,
        status: nextStatus,
        method: nextMethod,
      });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Mark attendance failed:', err);
    res.status(500).json({ error: 'Unable to record attendance.' });
  }
});

app.post('/api/driver/attendance/qr', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { qrToken } = req.body ?? {};
    const cleanToken = String(qrToken ?? '').trim();
    if (!cleanToken) {
      res.status(400).json({ error: 'Enter or scan a valid student QR code token.' });
      return;
    }

    const stRows = await db.select().from(students).where(eq(students.qrCodeToken, cleanToken)).limit(1);
    if (stRows.length === 0) {
      res.status(404).json({ error: 'No student matched this QR token.' });
      return;
    }

    const assign = await db
      .select()
      .from(driverBusAssignments)
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);
    if (assign.length === 0) {
      res.status(400).json({ error: 'No bus assigned.' });
      return;
    }

    const routeRow = await db.select().from(routes).where(eq(routes.busId, assign[0].busId)).limit(1);
    if (routeRow.length === 0) {
      res.status(400).json({ error: 'No route assigned.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    await db.insert(attendance).values({
      studentId: stRows[0].id,
      busId: assign[0].busId,
      routeId: routeRow[0].id,
      driverId: dDbId,
      attendanceDate: today,
      status: 'present',
      method: 'qr',
    });

    res.status(201).json({
      ok: true,
      student: {
        studentId: stRows[0].studentId,
        fullName: stRows[0].fullName,
      },
    });
  } catch (err) {
    console.error('QR attendance failed:', err);
    res.status(500).json({ error: 'Unable to record QR attendance.' });
  }
});

app.post('/api/driver/report-emergency', requireAuth, requireRole('driver'), async (req: AuthenticatedRequest, res) => {
  try {
    const dDbId = req.auth!.accountDbId;
    const { message, severity } = req.body ?? {};
    const assign = await db
      .select({ busId: driverBusAssignments.busId, busNumber: buses.busNumber })
      .from(driverBusAssignments)
      .innerJoin(buses, eq(driverBusAssignments.busId, buses.id))
      .where(eq(driverBusAssignments.driverId, dDbId))
      .limit(1);

    const busLabel = assign[0]?.busNumber ? `Bus ${assign[0].busNumber}` : 'Unassigned Bus';
    const routeRow = assign[0]
      ? await db.select().from(routes).where(eq(routes.busId, assign[0].busId)).limit(1)
      : [];

    if (assign[0]) {
      await db
        .update(buses)
        .set({ tripStatus: severity === 'delay' ? 'delayed' : 'breakdown' })
        .where(eq(buses.id, assign[0].busId));
    }

    await db.insert(notifications).values({
      title: severity === 'delay' ? `Bus Delay Alert · ${busLabel}` : `Breakdown / Emergency · ${busLabel}`,
      message: message ? String(message).trim() : `${busLabel} reported an operational incident requiring transport office support.`,
      audience: 'all',
      routeId: routeRow[0]?.id ?? null,
      severity: severity === 'delay' ? 'delay' : 'emergency',
      createdByRole: 'driver',
      createdById: req.auth!.accountCode,
    });

    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Driver emergency report failed:', err);
    res.status(500).json({ error: 'Unable to submit report.' });
  }
});

// ========================
// STANDALONE HTML EXPORT
// ========================

app.get('/api/export/html', async (_req, res) => {
  try {
    const allRoutes = await getAllRoutesWithSummary();
    const html = buildStandaloneProjectHtml(
      allRoutes.map((r) => ({
        id: r.id,
        busNumber: r.busNumber ?? r.routeCode,
        routeCode: r.routeCode,
        routeName: r.routeName,
        registrationNo: r.registrationNo ?? '',
        capacity: r.capacity ?? 52,
        tripStatus: r.tripStatus ?? 'idle',
        driverName: r.driver?.fullName ?? null,
        driverPhone: r.driver?.phone ?? null,
        stops: r.stops.map((st) => ({
          serial: st.stopSerialNo,
          name: st.stopName,
          time: st.arrivalTime,
          dailyFee: st.dailyFee,
          monthlyFee: st.monthlyFee,
          yearlyFee: st.yearlyFee,
        })),
      })),
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="smart-college-bus-transport.html"');
    res.send(html);
  } catch (err) {
    console.error('Standalone HTML export failed:', err);
    res.status(500).json({ error: 'Unable to generate HTML file.' });
  }
});

// ========================
// GEMINI TRANSPORT CHATBOT
// ========================

interface ChatThreadEntry {
  ownerKey: string;
  interactionId: string;
  updatedAt: number;
}

const chatThreads = new Map<string, ChatThreadEntry>();
const MAX_CHAT_THREADS = 500;

function saveChatThread(threadId: string, entry: ChatThreadEntry): void {
  if (chatThreads.size >= MAX_CHAT_THREADS) {
    const oldestKey = chatThreads.keys().next().value;
    if (oldestKey) chatThreads.delete(oldestKey);
  }
  chatThreads.set(threadId, entry);
}

async function buildTransportSystemInstruction(
  req: AuthenticatedRequest,
  userMessage: string,
): Promise<string> {
  const allRoutes = await getAllRoutesWithSummary();
  const qLower = userMessage.toLowerCase();
  const tokens = qLower
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  let assignedRouteId: number | null = null;

  let userContext = 'Caller: Guest / Not logged in.';
  if (req.auth) {
    const { role, accountDbId, accountCode } = req.auth;
    if (role === 'student') {
      const stu = await db
        .select({
          studentId: students.studentId,
          fullName: students.fullName,
          educationCategory: students.educationCategory,
          department: students.department,
          yearOfStudy: students.yearOfStudy,
          feeStatus: students.feeStatus,
        })
        .from(students)
        .where(eq(students.id, accountDbId))
        .limit(1);

      const assign = await db
        .select({
          routeId: studentBusAssignments.routeId,
          busNumber: buses.busNumber,
          tripStatus: buses.tripStatus,
          routeName: routes.routeName,
          customStopName: studentBusAssignments.customStopName,
          stopName: busStops.stopName,
          arrivalTime: routeStops.arrivalTime,
          yearlyFee: busFees.yearlyFee,
          dailyFee: busFees.dailyFee,
        })
        .from(studentBusAssignments)
        .innerJoin(buses, eq(studentBusAssignments.busId, buses.id))
        .innerJoin(routes, eq(studentBusAssignments.routeId, routes.id))
        .leftJoin(routeStops, eq(studentBusAssignments.routeStopId, routeStops.id))
        .leftJoin(busStops, eq(routeStops.stopId, busStops.id))
        .leftJoin(busFees, eq(busFees.routeStopId, routeStops.id))
        .where(eq(studentBusAssignments.studentId, accountDbId))
        .limit(1);

      if (stu[0]) {
        const a = assign[0];
        if (a?.routeId) assignedRouteId = a.routeId;
        const stopLabel = a?.stopName ?? a?.customStopName ?? 'Not set';
        const semFee = a?.yearlyFee ? `₹${Math.round(a.yearlyFee / 2)}` : 'NA';
        const yrFee = a?.yearlyFee ? `₹${a.yearlyFee}` : 'NA';
        userContext = `Caller: Logged-in Student ${stu[0].fullName} (${stu[0].studentId}), ${stu[0].educationCategory} - ${stu[0].department} (${stu[0].yearOfStudy}), Fee Status: ${stu[0].feeStatus}. Assigned: ${a ? `Bus ${a.busNumber} (${a.routeName}, Trip:${a.tripStatus}), Boarding Stop: ${stopLabel} (${a.arrivalTime ?? 'NA'}), Sem 50%: ${semFee}, Yearly: ${yrFee}` : 'Unassigned'}.`;
      } else {
        userContext = `Caller: Student (${accountCode}).`;
      }
    } else if (role === 'driver') {
      const drv = await db
        .select({ fullName: drivers.fullName, driverId: drivers.driverId, phone: drivers.phone })
        .from(drivers)
        .where(eq(drivers.id, accountDbId))
        .limit(1);
      const assign = await db
        .select({
          routeId: driverBusAssignments.routeId,
          busNumber: buses.busNumber,
          tripStatus: buses.tripStatus,
          routeName: routes.routeName,
        })
        .from(driverBusAssignments)
        .innerJoin(buses, eq(driverBusAssignments.busId, buses.id))
        .leftJoin(routes, eq(driverBusAssignments.routeId, routes.id))
        .where(eq(driverBusAssignments.driverId, accountDbId))
        .limit(1);
      if (assign[0]?.routeId) assignedRouteId = assign[0].routeId;
      userContext = `Caller: Logged-in Driver ${drv[0]?.fullName ?? accountCode} (${drv[0]?.driverId ?? accountCode}), Assigned: ${assign[0] ? `Bus ${assign[0].busNumber} (${assign[0].routeName ?? 'No route'}, Status:${assign[0].tripStatus})` : 'Unassigned'}.`;
    } else if (role === 'admin') {
      const [{ cnt: stuCnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(students);
      const [{ cnt: busCnt }] = await db.select({ cnt: sql<number>`count(*)::int` }).from(buses);
      const [{ cnt: openComp }] = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(complaints)
        .where(eq(complaints.status, 'open'));
      const [{ cnt: pendPay }] = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(payments)
        .where(eq(payments.status, 'pending'));
      userContext = `Caller: Logged-in Transport Admin (${accountCode}). Fleet stats: ${busCnt} buses, ${stuCnt} students, ${openComp} open complaints, ${pendPay} pending PhonePe UPI payment verifications.`;
    }
  }

  const routeLines = allRoutes.map((r) => {
    const driverInfo = r.driver ? `${r.driver.fullName} (${r.driver.phone})` : 'Unassigned';
    const isMatched =
      r.id === assignedRouteId ||
      (r.busNumber && qLower.includes(r.busNumber.toLowerCase())) ||
      qLower.includes(r.routeName.toLowerCase()) ||
      r.stops.some((st) => tokens.some((t) => st.stopName.toLowerCase().includes(t)));

    const stopsText = isMatched
      ? r.stops
          .map((st) => {
            const semFee = st.yearlyFee ? `₹${Math.round(st.yearlyFee / 2)}` : 'NA';
            const yrFee = st.yearlyFee ? `₹${st.yearlyFee}` : 'NA';
            const dayFee = st.dailyFee ? `₹${st.dailyFee}` : 'NA';
            return `${st.stopSerialNo}.${st.stopName}(${st.arrivalTime ?? 'NA'},Day:${dayFee},Sem50%:${semFee},Yr:${yrFee})`;
          })
          .join(', ')
      : r.stops.map((st) => st.stopName).join(', ');

    return `Bus ${r.busNumber ?? 'NA'} [${r.registrationNo ?? 'NA'}] "${r.routeName}" | Status:${r.tripStatus ?? 'idle'} | Cap:${r.capacity ?? 52} | Driver:${driverInfo} | Stops(${r.stops.length}): ${stopsText || 'None'}`;
  });

  return [
    'You are the helpful AI Transport Assistant for the Smart College Bus Transport Management System (Gargoti campus).',
    'Answer concisely, accurately, and politely in the same language the user writes in (English, Marathi, or Hindi).',
    'Key system rules:',
    '- Registration supports 4 courses: Engineering (4 Years: CSE, AI & DS, Electrical, Mechanical, Civil), Diploma (3 Years: CSE, Electrical, AI & ML, Civil, Agriculture), Nursing (4 Years), Agriculture (4 Years).',
    '- Boarding stop is entered directly as text during student registration (suggestions appear for the selected bus route).',
    '- Online Bus Fee Payment uses PhonePe UPI ID: 9860328309@ybl (QR scan or UPI app). Payment plans are One Semester (50% Compulsory = 50% of yearly fee), Yearly (Full 100%), or Daily Pass. After paying via PhonePe, students submit their 12-digit UTR reference for Admin verification.',
    '- Driver registration requires an 8+ character password with both letters and numbers.',
    '- Only share data from the transport directory below or the caller context below. Never invent bus timings, stop fees, or private details of other students.',
    '',
    userContext,
    '',
    'LIVE COLLEGE BUS FLEET DIRECTORY:',
    ...routeLines,
  ].join('\n');
}

app.post('/api/chat', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const body = (req.body ?? {}) as {
    message?: unknown;
    threadId?: unknown;
    history?: Array<{ role?: string; text?: string }>;
  };

  const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
  if (!userMessage) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }
  if (userMessage.length > 2000) {
    res.status(400).json({ error: 'Message is too long (max 2000 characters).' });
    return;
  }

  let ai;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.statusCode).json({ error: formatted.message });
    return;
  }

  const ownerKey = req.auth
    ? `${req.auth.role}:${req.auth.sessionId}`
    : `guest:${req.ip || 'anon'}`;

  const requestedThreadId = typeof body.threadId === 'string' ? body.threadId.trim() : '';
  const existingThread =
    requestedThreadId && chatThreads.get(requestedThreadId)?.ownerKey === ownerKey
      ? chatThreads.get(requestedThreadId)
      : undefined;

  const activeThreadId = existingThread ? requestedThreadId : randomUUID();

  let systemInstruction = '';
  try {
    systemInstruction = await buildTransportSystemInstruction(req, userMessage);
  } catch (err) {
    console.error('Failed to build transport chat context:', err);
    res.status(500).json({ error: 'Unable to load transport context for chat.' });
    return;
  }

  const runStreamTurn = async (prevInteractionId?: string, extraHistoryContext?: string) => {
    const finalSystemInstruction = extraHistoryContext
      ? `${systemInstruction}\n\nRecent conversation context:\n${extraHistoryContext}`
      : systemInstruction;

    return ai.interactions.create({
      model: getChatModelName(),
      input: userMessage,
      ...(prevInteractionId ? { previous_interaction_id: prevInteractionId } : {}),
      system_instruction: finalSystemInstruction,
      generation_config: { thinking_level: 'minimal' },
      stream: true,
    });
  };

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendSse = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    sendSse('meta', { threadId: activeThreadId });

    let stream;
    try {
      stream = await runStreamTurn(existingThread?.interactionId);
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
      if (existingThread?.interactionId && (msg.includes('not_found') || msg.includes('404') || msg.includes('invalid'))) {
        // Fallback cleanly if server-stored interaction expired
        const historySummary = Array.isArray(body.history)
          ? body.history
              .slice(-10)
              .filter((m) => typeof m?.text === 'string' && m.text.trim())
              .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.text!.trim()}`)
              .join('\n')
          : undefined;
        stream = await runStreamTurn(undefined, historySummary);
      } else {
        throw firstErr;
      }
    }

    let latestInteractionId = '';
    for await (const event of stream) {
      if (event.event_type === 'interaction.created' || event.event_type === 'interaction.completed') {
        if (event.interaction?.id) {
          latestInteractionId = event.interaction.id;
        }
      } else if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        sendSse('delta', { text: event.delta.text });
      }
    }

    if (latestInteractionId) {
      saveChatThread(activeThreadId, {
        ownerKey,
        interactionId: latestInteractionId,
        updatedAt: Date.now(),
      });
    }

    sendSse('done', { threadId: activeThreadId });
    res.end();
  } catch (err) {
    console.error('Gemini chat error:', err);
    const formatted = formatGeminiError(err);
    sendSse('error', { error: formatted.message, statusCode: formatted.statusCode });
    res.end();
  }
});

// ========================
// VITE / STATIC SERVING
// ========================

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  const port = Number(process.env['PORT'] ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Smart College Bus Transport server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
