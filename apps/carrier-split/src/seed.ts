import type { DataStore } from '@x10/shared/data';
import type { SeedContext } from '@x10/shared/runtime';

import { CONFIG } from './domain/config';
import { addBusinessDays, solveDailyAllocation, toDayKey } from './domain/solver';
import type { Carrier, Commitment, RateCard, Schema, Shipment } from './model';

function makePrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function addDaysIso(base: Date, offsetDays: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + offsetDays));
  return d.toISOString();
}

/**
 * Deterministic seed:
 * - 4 carriers with rate cards for zones 1–8 (ground + express, 3 weight bands)
 * - 3 ship days of commitments (today, tomorrow [tight for cheapest], day+2)
 * - 420 shipments over 2 ship days (210 today, 210 tomorrow) with peak surcharge window
 * - 12 exceptions on tomorrow (4 fixable by express upgrade, 8 late-only)
 */
export async function seed(store: DataStore<Schema>, ctx: SeedContext): Promise<void> {
  const [admin] = ctx.people;
  const rng = makePrng(3042026);
  const todayIso = addDaysIso(ctx.now, 0);
  const tomorrowIso = addDaysIso(ctx.now, 1);
  const day3Iso = addDaysIso(ctx.now, 2);
  const todayKey = toDayKey(todayIso);
  const tomorrowKey = toDayKey(tomorrowIso);

  const carrierRepo = store.repo('Carrier');
  const rateRepo = store.repo('RateCard');
  const commitRepo = store.repo('Commitment');
  const shipRepo = store.repo('Shipment');
  const runRepo = store.repo('AllocationRun');

  const carrierSpecs = [
    { name: 'Northstar Parcel', code: 'NRTH', baseOffset: 0.0, peak: 1.4, fuel: 0.11, groundSpeed: 1 },
    { name: 'Fjord Express', code: 'FJRD', baseOffset: 1.35, peak: 1.1, fuel: 0.12, groundSpeed: 0 },
    { name: 'Glacier Freight', code: 'GLCR', baseOffset: 2.2, peak: 0.9, fuel: 0.1, groundSpeed: 0 },
    { name: 'Boreal Air', code: 'BORL', baseOffset: 3.1, peak: 0.8, fuel: 0.13, groundSpeed: -1 },
  ];

  const carriers: Carrier[] = [];
  for (const cs of carrierSpecs) {
    const c = await carrierRepo.create({ name: cs.name, code: cs.code, active: true });
    carriers.push(c);
  }

  const rateCards: RateCard[] = [];
  for (let ci = 0; ci < carriers.length; ci++) {
    const c = carriers[ci];
    const spec = carrierSpecs[ci];
    for (const service of ['ground', 'express'] as const) {
      for (let zone = 1; zone <= 8; zone++) {
        for (const maxKg of CONFIG.WEIGHT_BANDS_KG) {
          const weightFactor = maxKg === 2 ? 1 : maxKg === 5 ? 1.35 : 1.95;
          const zoneFactor = 4.6 + zone * 0.72;
          const serviceMult = service === 'express' ? 1.95 : 1.0;
          const baseRate = Math.round((zoneFactor * weightFactor + spec.baseOffset) * serviceMult * 100) / 100;
          const transitDays =
            service === 'express'
              ? zone <= 4
                ? 1
                : 2
              : Math.max(2, Math.min(6, Math.ceil(zone / 2) + 1 + spec.groundSpeed));
          const rc = await rateRepo.create({
            carrierId: c.id,
            service,
            zone,
            maxKg,
            baseRate,
            peakSurcharge: service === 'express' ? spec.peak + 0.6 : spec.peak,
            fuelPct: spec.fuel,
            transitDays,
          });
          rateCards.push(rc);
        }
      }
    }
  }

  const dayCaps: { day: string; caps: [number, number, number][] }[] = [
    {
      day: todayIso,
      caps: [
        [115, 95, 2.2],
        [95, 80, 2.5],
        [85, 70, 2.8],
        [75, 65, 3.0],
      ],
    },
    {
      day: tomorrowIso,
      caps: [
        [68, 54, 1.15],
        [88, 74, 2.4],
        [80, 68, 2.75],
        [72, 62, 3.1],
      ],
    },
    {
      day: day3Iso,
      caps: [
        [110, 92, 2.2],
        [95, 80, 2.5],
        [85, 72, 2.8],
        [75, 65, 3.0],
      ],
    },
  ];

  const commitments: Commitment[] = [];
  for (const dc of dayCaps) {
    for (let ci = 0; ci < carriers.length; ci++) {
      const [hardCap, softCap, overflowSurcharge] = dc.caps[ci];
      const cm = await commitRepo.create({
        carrierId: carriers[ci].id,
        day: dc.day,
        hardCap,
        softCap,
        overflowSurcharge,
      });
      commitments.push(cm);
    }
  }

  const weights = [0.8, 1.4, 1.9, 2.6, 3.8, 4.9, 7.2, 11.5];

  const createBatch = async (dayIso: string, dayKey: string, count: number, startIdx: number, includeExceptions: boolean) => {
    const batch: Shipment[] = [];
    for (let i = 0; i < count; i++) {
      const seq = startIdx + i;
      const ref = `CS-${String(seq).padStart(4, '0')}`;
      let zone = 1 + Math.floor(rng() * 8);
      let weightKg = weights[Math.floor(rng() * weights.length)];
      let service: 'ground' | 'express' = rng() < 0.14 ? 'express' : 'ground';
      let promiseDays = service === 'express' ? 2 : 3 + Math.floor(rng() * 4);

      if (includeExceptions && i < 12) {
        service = 'ground';
        weightKg = 1.6 + (i % 3) * 1.1;
        if (i < 4) {
          zone = 2 + (i % 3);
          promiseDays = 1;
        } else {
          zone = 7 + (i % 2);
          promiseDays = 1;
        }
      }

      const promiseBy = `${addBusinessDays(dayKey, promiseDays)}T00:00:00.000Z`;
      const s = await shipRepo.create({
        ref,
        shipDay: dayIso,
        zone,
        weightKg,
        service,
        promiseBy,
        carrierId: null,
        cost: null,
        status: 'unallocated',
      });
      batch.push(s);
    }
    return batch;
  };

  const todayBatch = await createBatch(todayIso, todayKey, 210, 1001, false);
  const tomorrowBatch = await createBatch(tomorrowIso, tomorrowKey, 210, 1211, true);

  for (const [dayKey, dayIso, batch, published] of [
    [todayKey, todayIso, todayBatch, true],
    [tomorrowKey, tomorrowIso, tomorrowBatch, false],
  ] as const) {
    const solved = solveDailyAllocation({
      day: dayKey,
      carriers,
      rateCards,
      commitments,
      shipments: batch,
      isPeakDay: true,
    });

    await Promise.all(
      solved.assignments.map((a) =>
        shipRepo.update(a.shipmentId, {
          carrierId: a.carrierId,
          cost: a.cost,
          status: published && a.status === 'allocated' ? 'tendered' : a.status,
        }),
      ),
    );

    await runRepo.create({
      day: dayIso,
      createdBy: admin.sub,
      createdAt: ctx.now.toISOString(),
      totalCost: solved.totalCost,
      lateCount: solved.lateCount,
      exceptionCount: solved.exceptionCount,
      published,
    });
  }
}
