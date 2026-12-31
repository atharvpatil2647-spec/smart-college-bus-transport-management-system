import fs from 'node:fs';
import path from 'node:path';
import { PDF_BUS_ROUTES } from '../src/db/seed-data.ts';
import { buildStandaloneProjectHtml, type StandaloneRoute } from '../src/lib/standalone-html.ts';

const routes: StandaloneRoute[] = PDF_BUS_ROUTES.map((r, index) => ({
  id: index + 1,
  busNumber: r.busNumber,
  routeCode: r.routeCode,
  routeName: r.routeName,
  registrationNo: r.registrationNo,
  capacity: r.capacity,
  tripStatus: 'idle',
  driverName: null,
  driverPhone: null,
  stops: r.stops.map((st) => ({
    serial: st.serial,
    name: st.name,
    time: st.time,
    dailyFee: st.dailyFee,
    monthlyFee: st.monthlyFee,
    yearlyFee: st.yearlyFee,
  })),
}));

const html = buildStandaloneProjectHtml(routes);
const outPath = path.resolve(process.cwd(), 'public', 'smart-college-bus-transport.html');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf-8');
console.log(`Generated ${outPath} (${Buffer.byteLength(html, 'utf-8')} bytes)`);
