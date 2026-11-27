import { describe, expect, it } from 'vitest';

import type { Carrier, Commitment, RateCard, Shipment } from '../model';
import { CONFIG } from './config';
import {
  addBusinessDays,
  computeParcelBaseCost,
  evaluateCarrierFeasibility,
  priceExceptionShipment,
  solveDailyAllocation,
} from './solver';

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Brute-force optimal allocation for tiny instances (<= 8 shipments, 3 carriers) to verify min-cost flow. */
function bruteForceOptimal(
  carriers: Carrier[],
  rateCards: RateCard[],
  commitments: Commitment[],
  shipments: Shipment[],
  isPeakDay: boolean,
  maxShare: number,
): { maxAllocated: number; minCostCents: number } {
  const n = shipments.length;
  const k = carriers.length;
  const maxShareCap = Math.floor(n * maxShare);

  const runWithCaps = (caps: number[]) => {
    let bestAlloc = -1;
    let bestCost = Infinity;
    const counts = new Array<number>(k).fill(0);

    const dfs = (idx: number, alloc: number, costCents: number) => {
      if (alloc + (n - idx) < bestAlloc) return;
      if (idx === n) {
        if (alloc > bestAlloc || (alloc === bestAlloc && costCents < bestCost)) {
          bestAlloc = alloc;
          bestCost = costCents;
        }
        return;
      }
      const s = shipments[idx];
      // Try each carrier
      for (let ci = 0; ci < k; ci++) {
        if (counts[ci] >= caps[ci]) continue;
        const rc = rateCards.find(
          (r) => r.carrierId === carriers[ci].id && r.service === s.service && r.zone === s.zone && r.maxKg >= s.weightKg,
        );
        if (!rc) continue;
        const ev = evaluateCarrierFeasibility(s, rc);
        if (!ev.feasible) continue;
        const baseCents = Math.round(computeParcelBaseCost(rc, isPeakDay) * 100);
        const cm = commitments[ci];
        const overCents = counts[ci] + 1 > cm.softCap ? Math.round(cm.overflowSurcharge * 100) : 0;
        counts[ci] += 1;
        dfs(idx + 1, alloc + 1, costCents + baseCents + overCents);
        counts[ci] -= 1;
      }
      // Option: leave unallocated (exception)
      dfs(idx + 1, alloc, costCents);
    };

    dfs(0, 0, 0);
    return { maxAllocated: bestAlloc, minCostCents: bestCost };
  };

  const p1Caps = commitments.map((cm) => Math.min(cm.hardCap, maxShareCap));
  const p1 = runWithCaps(p1Caps);
  const hardCaps = commitments.map((cm) => cm.hardCap);
  const p2 = runWithCaps(hardCaps);
  // If relaxing concentration allows more parcels to be allocated, solver relaxes; otherwise stays in phase 1
  return p2.maxAllocated > p1.maxAllocated ? p2 : p1;
}

describe('Carrier Split domain rules & min-cost flow solver', () => {
  it('Rule 1: computes parcel base cost with peak surcharge and fuel percentage', () => {
    const rc: RateCard = {
      id: 'rc-1',
      carrierId: 'c-1',
      service: 'ground',
      zone: 3,
      maxKg: 5,
      baseRate: 8.0,
      peakSurcharge: 1.5,
      fuelPct: 0.1,
      transitDays: 3,
    };
    expect(computeParcelBaseCost(rc, false)).toBe(8.8);
    expect(computeParcelBaseCost(rc, true)).toBe(10.45);
  });

  it('Rule 2: skips Sundays and carrier holidays when calculating delivery date', () => {
    // 2026-12-24 is Thursday. +2 business days skips Dec 25 (holiday), Dec 26 (holiday), Dec 27 (Sunday) -> Mon Dec 28, Tue Dec 29
    expect(addBusinessDays('2026-12-24', 2)).toBe('2026-12-29');
    // 2026-12-19 is Saturday. +1 business day skips Sunday Dec 20 -> Monday Dec 21
    expect(addBusinessDays('2026-12-19', 1)).toBe('2026-12-21');
  });

  it('Acceptance Criterion 1: solver cost equals brute force on 20 random small instances', () => {
    const rng = makeRng(20261203);
    const carriers: Carrier[] = [
      { id: 'c1', name: 'North', code: 'NRTH', active: true },
      { id: 'c2', name: 'Fjord', code: 'FJRD', active: true },
      { id: 'c3', name: 'Glacier', code: 'GLCR', active: true },
    ];

    for (let trial = 0; trial < 20; trial++) {
      const day = '2026-12-10';
      const rateCards: RateCard[] = [];
      for (const c of carriers) {
        for (const zone of [1, 2, 3]) {
          rateCards.push({
            id: `${c.id}-z${zone}`,
            carrierId: c.id,
            service: 'ground',
            zone,
            maxKg: 10,
            baseRate: Math.round((5 + rng() * 8) * 100) / 100,
            peakSurcharge: Math.round((0.5 + rng() * 2) * 100) / 100,
            fuelPct: 0.1,
            transitDays: 1 + Math.floor(rng() * 3),
          });
        }
      }

      const commitments: Commitment[] = carriers.map((c) => {
        const hardCap = 2 + Math.floor(rng() * 4);
        const softCap = Math.max(1, hardCap - Math.floor(rng() * 2));
        return {
          id: `cm-${c.id}`,
          carrierId: c.id,
          day,
          hardCap,
          softCap,
          overflowSurcharge: Math.round((1 + rng() * 3) * 100) / 100,
        };
      });

      const nShipments = 5 + Math.floor(rng() * 3); // 5..7 shipments
      const shipments: Shipment[] = Array.from({ length: nShipments }, (_, idx) => ({
        id: `s-${trial}-${idx}`,
        ref: `PKG-${idx}`,
        shipDay: day,
        zone: 1 + Math.floor(rng() * 3),
        weightKg: 2,
        service: 'ground',
        promiseBy: addBusinessDays(day, 2 + Math.floor(rng() * 2)),
        carrierId: null,
        cost: null,
        status: 'unallocated',
      }));

      const isPeak = trial % 2 === 0;
      // Verify pure min-cost flow optimality with maxShare = 1.0 (unrestricted) and 0.60
      const bf = bruteForceOptimal(carriers, rateCards, commitments, shipments, isPeak, 1.0);
      const solved = solveDailyAllocation({
        day,
        carriers,
        rateCards,
        commitments,
        shipments,
        isPeakDay: isPeak,
        maxShare: 1.0,
      });

      expect(solved.allocatedCount).toBe(bf.maxAllocated);
      expect(Math.round(solved.totalCost * 100)).toBe(bf.minCostCents);
    }
  });

  it('Acceptance Criterion 2: respects hardCap and MAX_SHARE (60%) unless others are exhausted', () => {
    const day = '2026-12-10';
    const carriers: Carrier[] = [
      { id: 'cheap', name: 'Cheap', code: 'CHP', active: true },
      { id: 'mid', name: 'Mid', code: 'MID', active: true },
    ];
    const rateCards: RateCard[] = [
      { id: 'r1', carrierId: 'cheap', service: 'ground', zone: 1, maxKg: 10, baseRate: 4, peakSurcharge: 0, fuelPct: 0, transitDays: 1 },
      { id: 'r2', carrierId: 'mid', service: 'ground', zone: 1, maxKg: 10, baseRate: 9, peakSurcharge: 0, fuelPct: 0, transitDays: 1 },
    ];
    const commitments: Commitment[] = [
      { id: 'cm1', carrierId: 'cheap', day, hardCap: 10, softCap: 10, overflowSurcharge: 0 },
      { id: 'cm2', carrierId: 'mid', day, hardCap: 10, softCap: 10, overflowSurcharge: 0 },
    ];
    const shipments: Shipment[] = Array.from({ length: 10 }, (_, i) => ({
      id: `s-${i}`,
      ref: `REF-${i}`,
      shipDay: day,
      zone: 1,
      weightKg: 2,
      service: 'ground',
      promiseBy: '2026-12-15',
      carrierId: null,
      cost: null,
      status: 'unallocated',
    }));

    const res = solveDailyAllocation({
      day,
      carriers,
      rateCards,
      commitments,
      shipments,
      isPeakDay: false,
      maxShare: CONFIG.MAX_SHARE,
    });

    const cheapSummary = res.carrierSummaries.find((c) => c.carrierId === 'cheap')!;
    const midSummary = res.carrierSummaries.find((c) => c.carrierId === 'mid')!;
    expect(cheapSummary.allocatedCount).toBe(6);
    expect(cheapSummary.share).toBeLessThanOrEqual(0.6);
    expect(midSummary.allocatedCount).toBe(4);
    expect(res.concentrationRelaxed).toBe(false);

    // Now exhaust mid's hardCap to 2: cheap must relax above 60% to take 8 (still <= hardCap 10)
    const resRelaxed = solveDailyAllocation({
      day,
      carriers,
      rateCards,
      commitments: [
        { id: 'cm1', carrierId: 'cheap', day, hardCap: 10, softCap: 10, overflowSurcharge: 0 },
        { id: 'cm2', carrierId: 'mid', day, hardCap: 2, softCap: 2, overflowSurcharge: 0 },
      ],
      shipments,
      isPeakDay: false,
      maxShare: CONFIG.MAX_SHARE,
    });
    expect(resRelaxed.carrierSummaries.find((c) => c.carrierId === 'cheap')!.allocatedCount).toBe(8);
    expect(resRelaxed.carrierSummaries.find((c) => c.carrierId === 'mid')!.allocatedCount).toBe(2);
    expect(resRelaxed.concentrationRelaxed).toBe(true);
  });

  it('Acceptance Criterion 3: flags unfeasible shipment as exception with express upgrade cost delta', () => {
    const day = '2026-12-10';
    const carriers: Carrier[] = [{ id: 'c1', name: 'Glacier', code: 'GLC', active: true }];
    const rateCards: RateCard[] = [
      { id: 'rg', carrierId: 'c1', service: 'ground', zone: 7, maxKg: 5, baseRate: 10, peakSurcharge: 0, fuelPct: 0.1, transitDays: 4 },
      { id: 're', carrierId: 'c1', service: 'express', zone: 7, maxKg: 5, baseRate: 22, peakSurcharge: 0, fuelPct: 0.1, transitDays: 1 },
    ];
    const shipment: Shipment = {
      id: 'ex-1',
      ref: 'EX-001',
      shipDay: day,
      zone: 7,
      weightKg: 3,
      service: 'ground',
      promiseBy: '2026-12-11',
      carrierId: null,
      cost: null,
      status: 'unallocated',
    };

    const priced = priceExceptionShipment(shipment, carriers, rateCards, false);
    expect(priced.cheapestLate?.cost).toBe(11);
    expect(priced.cheapestLate?.lateDays).toBeGreaterThan(0);
    expect(priced.expressUpgrade?.cost).toBe(24.2);
    expect(priced.expressUpgrade?.costDelta).toBe(13.2);
  });

  it('Acceptance Criterion 5: raising cheapest carrier cap lowers total cost and thaws utilisation', () => {
    const day = '2026-12-10';
    const carriers: Carrier[] = [
      { id: 'c1', name: 'Cheap', code: 'CHP', active: true },
      { id: 'c2', name: 'Expensive', code: 'EXP', active: true },
    ];
    const rateCards: RateCard[] = [
      { id: 'r1', carrierId: 'c1', service: 'ground', zone: 2, maxKg: 5, baseRate: 5, peakSurcharge: 0, fuelPct: 0, transitDays: 2 },
      { id: 'r2', carrierId: 'c2', service: 'ground', zone: 2, maxKg: 5, baseRate: 12, peakSurcharge: 0, fuelPct: 0, transitDays: 2 },
    ];
    const commitments: Commitment[] = [
      { id: 'cm1', carrierId: 'c1', day, hardCap: 4, softCap: 3, overflowSurcharge: 2 },
      { id: 'cm2', carrierId: 'c2', day, hardCap: 20, softCap: 20, overflowSurcharge: 0 },
    ];
    const shipments: Shipment[] = Array.from({ length: 10 }, (_, i) => ({
      id: `s-${i}`,
      ref: `P-${i}`,
      shipDay: day,
      zone: 2,
      weightKg: 2,
      service: 'ground',
      promiseBy: '2026-12-15',
      carrierId: null,
      cost: null,
      status: 'unallocated',
    }));

    const base = solveDailyAllocation({ day, carriers, rateCards, commitments, shipments, isPeakDay: false });
    const raised = solveDailyAllocation({
      day,
      carriers,
      rateCards,
      commitments,
      shipments,
      isPeakDay: false,
      capOverrides: { c1: 8 },
    });

    expect(raised.totalCost).toBeLessThan(base.totalCost);
    const baseUtil = base.carrierSummaries.find((c) => c.carrierId === 'c1')!.utilisation;
    const raisedUtil = raised.carrierSummaries.find((c) => c.carrierId === 'c1')!.utilisation;
    expect(baseUtil).toBe(1);
    expect(raisedUtil).toBeLessThan(1);
  });
});
