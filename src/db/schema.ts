import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('student'),
  linkedAccountId: text('linked_account_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  adminId: text('admin_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phone: text('phone'),
  passwordHash: text('password_hash'),
  firebaseUid: text('firebase_uid').unique(),
  isClaimed: boolean('is_claimed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const buses = pgTable('buses', {
  id: serial('id').primaryKey(),
  busNumber: text('bus_number').notNull().unique(),
  registrationNo: text('registration_no').notNull(),
  capacity: integer('capacity').notNull().default(52),
  model: text('model').notNull().default('Ashok Leyland Lynx'),
  status: text('status').notNull().default('active'), // active | maintenance | inactive
  tripStatus: text('trip_status').notNull().default('idle'), // idle | on_route | delayed | breakdown | completed
  currentLat: doublePrecision('current_lat').notNull().default(16.3228),
  currentLng: doublePrecision('current_lng').notNull().default(74.1422),
  lastLocationAt: timestamp('last_location_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const routes = pgTable('routes', {
  id: serial('id').primaryKey(),
  routeCode: text('route_code').notNull().unique(),
  routeName: text('route_name').notNull(),
  busId: integer('bus_id')
    .references(() => buses.id, { onDelete: 'set null' }),
  startPoint: text('start_point').notNull(),
  endPoint: text('end_point').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const busStops = pgTable('bus_stops', {
  id: serial('id').primaryKey(),
  stopName: text('stop_name').notNull().unique(),
  landmark: text('landmark'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const routeStops = pgTable('route_stops', {
  id: serial('id').primaryKey(),
  routeId: integer('route_id')
    .references(() => routes.id, { onDelete: 'cascade' })
    .notNull(),
  stopId: integer('stop_id')
    .references(() => busStops.id, { onDelete: 'restrict' })
    .notNull(),
  stopSerialNo: integer('stop_serial_no').notNull(),
  arrivalTime: text('arrival_time'),
  departureTime: text('departure_time'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const busFees = pgTable('bus_fees', {
  id: serial('id').primaryKey(),
  routeStopId: integer('route_stop_id')
    .references(() => routeStops.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  dailyFee: integer('daily_fee'),
  monthlyFee: integer('monthly_fee'),
  yearlyFee: integer('yearly_fee'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentId: text('student_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email'),
  phone: text('phone').notNull(),
  educationCategory: text('education_category').notNull().default('Engineering'), // Engineering | Diploma | Nursing | Agriculture
  courseDurationYears: integer('course_duration_years').notNull().default(4),
  department: text('department').notNull(),
  yearOfStudy: text('year_of_study').notNull(),
  rollNo: text('roll_no'),
  address: text('address'),
  passwordHash: text('password_hash').notNull(),
  firebaseUid: text('firebase_uid').unique(),
  qrCodeToken: text('qr_code_token').notNull().unique(),
  feeStatus: text('fee_status').notNull().default('pending'), // paid | partial | pending
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const drivers = pgTable('drivers', {
  id: serial('id').primaryKey(),
  driverId: text('driver_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  licenseNumber: text('license_number').notNull(),
  experienceYears: integer('experience_years').notNull().default(3),
  email: text('email'),
  passwordHash: text('password_hash').notNull(),
  firebaseUid: text('firebase_uid').unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studentBusAssignments = pgTable(
  'student_bus_assignments',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    busId: integer('bus_id')
      .references(() => buses.id, { onDelete: 'cascade' })
      .notNull(),
    routeId: integer('route_id')
      .references(() => routes.id, { onDelete: 'cascade' })
      .notNull(),
    routeStopId: integer('route_stop_id')
      .references(() => routeStops.id, { onDelete: 'set null' }),
    customStopName: text('custom_stop_name'),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('student_bus_assignment_student_uidx').on(table.studentId)],
);

export const driverBusAssignments = pgTable(
  'driver_bus_assignments',
  {
    id: serial('id').primaryKey(),
    driverId: integer('driver_id')
      .references(() => drivers.id, { onDelete: 'cascade' })
      .notNull(),
    busId: integer('bus_id')
      .references(() => buses.id, { onDelete: 'cascade' })
      .notNull(),
    routeId: integer('route_id')
      .references(() => routes.id, { onDelete: 'set null' }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('driver_bus_assignment_driver_uidx').on(table.driverId),
    uniqueIndex('driver_bus_assignment_bus_uidx').on(table.busId),
  ],
);

export const attendance = pgTable('attendance', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  busId: integer('bus_id')
    .references(() => buses.id, { onDelete: 'cascade' })
    .notNull(),
  routeId: integer('route_id')
    .references(() => routes.id, { onDelete: 'cascade' })
    .notNull(),
  driverId: integer('driver_id').references(() => drivers.id, { onDelete: 'set null' }),
  attendanceDate: text('attendance_date').notNull(),
  status: text('status').notNull().default('present'), // present | absent
  method: text('method').notNull().default('manual'), // manual | qr
  markedAt: timestamp('marked_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  routeId: integer('route_id').references(() => routes.id, { onDelete: 'set null' }),
  receiptNo: text('receipt_no').notNull().unique(),
  feeType: text('fee_type').notNull(), // daily | monthly | yearly
  amount: integer('amount').notNull(),
  paymentMethod: text('payment_method').notNull().default('UPI'),
  utrRef: text('utr_ref'),
  status: text('status').notNull().default('paid'), // paid | pending | rejected
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  audience: text('audience').notNull().default('all'), // all | students | drivers | route
  routeId: integer('route_id').references(() => routes.id, { onDelete: 'set null' }),
  severity: text('severity').notNull().default('info'), // info | delay | emergency
  createdByRole: text('created_by_role').notNull().default('admin'),
  createdById: text('created_by_id').notNull().default('ADMIN001'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const complaints = pgTable('complaints', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  busId: integer('bus_id').references(() => buses.id, { onDelete: 'set null' }),
  category: text('category').notNull().default('General'),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // open | in_progress | resolved
  adminResponse: text('admin_response'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tripHistory = pgTable('trip_history', {
  id: serial('id').primaryKey(),
  busId: integer('bus_id')
    .references(() => buses.id, { onDelete: 'cascade' })
    .notNull(),
  routeId: integer('route_id')
    .references(() => routes.id, { onDelete: 'cascade' })
    .notNull(),
  driverId: integer('driver_id')
    .references(() => drivers.id, { onDelete: 'set null' }),
  tripDate: text('trip_date').notNull(),
  tripType: text('trip_type').notNull().default('morning'), // morning | evening
  status: text('status').notNull().default('active'), // active | completed | delayed | breakdown
  notes: text('notes'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
});

export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  role: text('role').notNull(), // admin | student | driver
  accountDbId: integer('account_db_id').notNull(),
  accountCode: text('account_code').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
