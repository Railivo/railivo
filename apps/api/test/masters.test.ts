import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, loginAs, resetDatabase } from './helpers';

let app: NestExpressApplication;
let prisma: PrismaService;
let admin: Awaited<ReturnType<typeof loginAs>>;
let ops: Awaited<ReturnType<typeof loginAs>>;
let customer: Awaited<ReturnType<typeof loginAs>>;
let otherTenantAdmin: Awaited<ReturnType<typeof loginAs>>;

beforeAll(async () => {
  ({ app, prisma } = await createTestApp());
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase(prisma);
  const railivo = await prisma.tenant.create({ data: { slug: 'railivo', name: 'Railivo' } });
  const partner = await prisma.tenant.create({ data: { slug: 'partner', name: 'Partner' } });
  admin = await loginAs(app, prisma, railivo, ['ADMIN']);
  ops = await loginAs(app, prisma, railivo, ['OPS']);
  customer = await loginAs(app, prisma, railivo, ['CUSTOMER']);
  otherTenantAdmin = await loginAs(app, prisma, partner, ['ADMIN']);
});

async function createStation(code: string, name: string, cityName: string) {
  const res = await admin.post('/stations', { code, name, cityName });
  expect(res.status).toBe(201);
  return res.body as { id: string; code: string };
}

describe('stations', () => {
  it('creates a station, uppercasing the code and creating the city', async () => {
    const res = await ops.post('/stations', { code: ' hwh ', name: 'Howrah', cityName: 'Kolkata' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ code: 'HWH', name: 'Howrah', city: 'Kolkata', agentCount: 0 });

    // A second station in the same city (any case) reuses the city.
    await ops.post('/stations', { code: 'SHM', name: 'Shalimar', cityName: 'kolkata' });
    expect(await prisma.city.count()).toBe(1);
  });

  it('refuses a duplicate code with a clear message', async () => {
    await createStation('RJT', 'Rajkot', 'Rajkot');
    const res = await admin.post('/stations', {
      code: 'RJT',
      name: 'Rajkot Jn',
      cityName: 'Rajkot',
    });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Station code RJT already exists');
  });

  it('searches by code, name or city', async () => {
    await createStation('HWH', 'Howrah', 'Kolkata');
    await createStation('RJT', 'Rajkot', 'Rajkot');
    const res = await ops.get('/stations?search=kolk');
    expect(res.body.map((s: { code: string }) => s.code)).toEqual(['HWH']);
  });

  it('is invisible to other tenants and closed to customers', async () => {
    const station = await createStation('RJT', 'Rajkot', 'Rajkot');
    expect((await otherTenantAdmin.get('/stations')).body).toEqual([]);
    expect((await otherTenantAdmin.get(`/stations/${station.id}`)).status).toBe(404);
    const edit = await otherTenantAdmin.put(`/stations/${station.id}`, {
      code: 'RJT',
      name: 'Hijacked',
      cityName: 'X',
    });
    expect(edit.status).toBe(404);
    expect((await customer.get('/stations')).status).toBe(403);
  });

  it('records changes in the audit log', async () => {
    const station = await createStation('RJT', 'Rajkot', 'Rajkot');
    await admin.put(`/stations/${station.id}`, {
      code: 'RJT',
      name: 'Rajkot Junction',
      cityName: 'Rajkot',
    });
    const log = await prisma.auditLog.findFirst({ where: { action: 'station.updated' } });
    expect(log?.data).toMatchObject({
      before: { name: 'Rajkot' },
      after: { name: 'Rajkot Junction' },
    });
  });
});

describe('agents', () => {
  it('links an agent to the stations they work', async () => {
    const hwh = await createStation('HWH', 'Howrah', 'Kolkata');
    const shm = await createStation('SHM', 'Shalimar', 'Kolkata');
    const res = await ops.post('/agents', {
      name: 'Eastern Parcel Agency',
      phone: '+91 98300 00000',
      stationIds: [shm.id, hwh.id],
    });
    expect(res.status).toBe(201);
    expect(res.body.stations.map((s: { code: string }) => s.code)).toEqual(['HWH', 'SHM']);

    const byStation = await ops.get(`/agents?stationId=${hwh.id}`);
    expect(byStation.body).toHaveLength(1);
    expect((await ops.get('/stations')).body[0].agentCount).toBe(1);
  });

  it("won't link a station from another tenant", async () => {
    const station = await createStation('RJT', 'Rajkot', 'Rajkot');
    const res = await otherTenantAdmin.post('/agents', {
      name: 'Sneaky',
      phone: '9999999999',
      stationIds: [station.id],
    });
    expect(res.status).toBe(404);
  });

  it('replaces station links on update', async () => {
    const a = await createStation('AAA', 'A', 'A');
    const b = await createStation('BBB', 'B', 'B');
    const agent = (
      await admin.post('/agents', { name: 'X', phone: '9999999999', stationIds: [a.id] })
    ).body;
    const res = await admin.put(`/agents/${agent.id}`, {
      name: 'X',
      phone: '9999999999',
      stationIds: [b.id],
    });
    expect(res.body.stations.map((s: { code: string }) => s.code)).toEqual(['BBB']);
  });
});

describe('leaseholders and leases', () => {
  it('records a leaseholder found through an agent, with a lease', async () => {
    const rjt = await createStation('RJT', 'Rajkot', 'Rajkot');
    const agent = (await admin.post('/agents', { name: 'Agent', phone: '9999999999' })).body;
    const lh = await ops.post('/leaseholders', {
      name: 'Shree Leasing',
      source: 'AGENT',
      viaAgentId: agent.id,
      phone: '',
    });
    expect(lh.status).toBe(201);
    expect(lh.body).toMatchObject({ source: 'AGENT', viaAgent: { name: 'Agent' }, phone: null });

    const lease = await ops.post('/leases', {
      leaseholderId: lh.body.id,
      trainNumber: '22957',
      fromStationId: rjt.id,
      compartment: 'SLR',
      leaseAmountPaise: 4_50_00_000_00, // ₹4.5 crore: larger than a 32-bit integer
      validFrom: '2026-04-01',
      validTo: '2027-03-31',
    });
    expect(lease.status).toBe(201);
    expect(lease.body).toMatchObject({
      trainNumber: '22957',
      fromStation: { code: 'RJT' },
      leaseAmountPaise: 45_000_000_00,
      validTo: '2027-03-31',
    });

    const fetched = await ops.get(`/leaseholders/${lh.body.id}`);
    expect(fetched.body.leases).toHaveLength(1);

    expect((await ops.delete(`/leases/${lease.body.id}`)).status).toBe(204);
    expect((await ops.get(`/leaseholders/${lh.body.id}`)).body.leases).toHaveLength(0);
  });

  it('rejects a lease that ends before it starts', async () => {
    const lh = (await ops.post('/leaseholders', { name: 'L', source: 'IREPS' })).body;
    const res = await ops.post('/leases', {
      leaseholderId: lh.id,
      trainNumber: '12345',
      validFrom: '2027-01-01',
      validTo: '2026-01-01',
    });
    expect(res.status).toBe(400);
  });
});

describe('rates', () => {
  async function setupRoute() {
    const rjt = await createStation('RJT', 'Rajkot', 'Rajkot');
    const hwh = await createStation('HWH', 'Howrah', 'Kolkata');
    return { rjt, hwh };
  }

  it('lets admins set rates and operations only view them', async () => {
    const { rjt, hwh } = await setupRoute();
    const body = { originStationId: rjt.id, destinationStationId: hwh.id, ratePerKgPaise: 2500 };

    expect((await ops.post('/rates', body)).status).toBe(403);
    const res = await admin.post('/rates', body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      origin: { code: 'RJT' },
      destination: { code: 'HWH', city: 'Kolkata' },
      ratePerKgPaise: 2500,
      minChargePaise: null,
    });
    expect((await ops.get('/rates')).body).toHaveLength(1);
    expect((await admin.post('/rates', body)).status).toBe(409);
  });

  it('rejects a route to the same station', async () => {
    const { rjt } = await setupRoute();
    const res = await admin.post('/rates', {
      originStationId: rjt.id,
      destinationStationId: rjt.id,
      ratePerKgPaise: 100,
    });
    expect(res.status).toBe(400);
  });

  it('audits the old and new rate on every change', async () => {
    const { rjt, hwh } = await setupRoute();
    const rate = (
      await admin.post('/rates', {
        originStationId: rjt.id,
        destinationStationId: hwh.id,
        ratePerKgPaise: 2500,
      })
    ).body;
    await admin.put(`/rates/${rate.id}`, {
      originStationId: rjt.id,
      destinationStationId: hwh.id,
      ratePerKgPaise: 2700,
      minChargePaise: 20000,
    });
    const log = await prisma.auditLog.findFirst({ where: { action: 'rate.updated' } });
    expect(log?.data).toMatchObject({
      route: 'RJT → HWH',
      before: { ratePerKgPaise: 2500, minChargePaise: null },
      after: { ratePerKgPaise: 2700, minChargePaise: 20000 },
    });
  });

  describe('quote', () => {
    it('works out freight from the rate master and lists agents at both ends', async () => {
      const { rjt, hwh } = await setupRoute();
      await admin.post('/rates', {
        originStationId: rjt.id,
        destinationStationId: hwh.id,
        ratePerKgPaise: 2500,
      });
      await admin.post('/agents', {
        name: 'Rajkot Agent',
        phone: '9999999991',
        stationIds: [rjt.id],
      });
      await admin.post('/agents', {
        name: 'Howrah Agent',
        phone: '9999999992',
        stationIds: [hwh.id],
      });

      const res = await ops.get('/rates/quote?from=rjt&to=HWH&weightKg=12.5');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        weightGrams: 12500,
        rate: { ratePerKgPaise: 2500 },
        freight: { chargeableKg: 13, freightPaise: 32500, minChargeApplied: false },
        originAgents: [{ name: 'Rajkot Agent' }],
        destinationAgents: [{ name: 'Howrah Agent' }],
        bookable: true,
        problems: [],
      });
    });

    it('explains why a route is not bookable', async () => {
      await setupRoute();
      const res = await ops.get('/rates/quote?from=RJT&to=HWH&weightKg=5');
      expect(res.body.bookable).toBe(false);
      expect(res.body.freight).toBeNull();
      expect(res.body.problems).toEqual([
        'No rate set from RJT to HWH',
        'No active agent at RJT',
        'No active agent at HWH',
      ]);
    });

    it('rejects unknown stations and bad weights', async () => {
      await setupRoute();
      expect((await ops.get('/rates/quote?from=RJT&to=XYZ&weightKg=5')).status).toBe(404);
      expect((await ops.get('/rates/quote?from=RJT&to=HWH&weightKg=0')).status).toBe(400);
      expect((await ops.get('/rates/quote?from=RJT&to=HWH&weightKg=abc')).status).toBe(400);
    });
  });

  describe('import', () => {
    const CHART = [
      'FROM\tSTN CODE\tTO\tSTN CODE\tRATE',
      'RAJKOT\tRJT\tAHMEDABAD\tADI\t5',
      'RAJKOT\tRJT\tKOLKATTA\tHWH/SHM\t25',
      'RAJKOT\tRJT\tBANDRA (MUMBAI)\tBDTS\t',
    ].join('\n');

    it('previews without changing anything, then applies', async () => {
      const preview = await admin.post('/rates/import/preview', { text: CHART });
      expect(preview.status).toBe(200);
      expect(preview.body).toMatchObject({ newRates: 3, changedRates: [], unchangedRates: 0 });
      expect(preview.body.newStations.map((s: { code: string }) => s.code)).toEqual([
        'RJT',
        'ADI',
        'HWH',
        'SHM',
      ]);
      expect(preview.body.skipped.map((s: { reason: string }) => s.reason)).toEqual([
        'Header row',
        'No rate given',
      ]);
      expect(await prisma.rate.count()).toBe(0);

      expect((await admin.post('/rates/import', { text: CHART })).status).toBe(200);
      expect(await prisma.rate.count()).toBe(3);
      expect(await prisma.station.count()).toBe(4);
      expect(await prisma.auditLog.count({ where: { action: 'rate.created' } })).toBe(3);
      expect(await prisma.auditLog.count({ where: { action: 'rate.imported' } })).toBe(1);

      // Importing the same chart again changes nothing.
      const again = await admin.post('/rates/import/preview', { text: CHART });
      expect(again.body).toMatchObject({ newStations: [], newRates: 0, unchangedRates: 3 });
    });

    it('updates changed rates and keeps costs the chart does not mention', async () => {
      await admin.post('/rates/import', { text: CHART });
      const rate = (await admin.get('/rates?search=ADI')).body[0];
      await admin.put(`/rates/${rate.id}`, {
        originStationId: rate.origin.id,
        destinationStationId: rate.destination.id,
        ratePerKgPaise: 500,
        costPerKgPaise: 400,
      });

      const updated = CHART.replace('ADI\t5', 'ADI\t6');
      const preview = await admin.post('/rates/import/preview', { text: updated });
      expect(preview.body.changedRates).toEqual([
        { origin: 'RJT', destination: 'ADI', fromPaise: 500, toPaise: 600 },
      ]);

      await admin.post('/rates/import', { text: updated });
      const after = (await admin.get('/rates?search=ADI')).body[0];
      expect(after).toMatchObject({ ratePerKgPaise: 600, costPerKgPaise: 400 });
    });

    it('is limited to admins and to the caller’s tenant', async () => {
      expect((await ops.post('/rates/import', { text: CHART })).status).toBe(403);
      await admin.post('/rates/import', { text: CHART });
      const other = await otherTenantAdmin.post('/rates/import/preview', { text: CHART });
      expect(other.body.newRates).toBe(3);
      expect((await otherTenantAdmin.get('/rates')).body).toEqual([]);
    });
  });
});
