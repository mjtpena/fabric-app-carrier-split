import type { Carrier, Commitment, RateCard, ServiceLevel, Shipment } from '../model';
import { CONFIG } from './config';

/** Format a Date or ISO string to YYYY-MM-DD (UTC). */
export function toDayKey(input: Date | string): string {
  if (typeof input === 'string') return input.slice(0, 10);
  return input.toISOString().slice(0, 10);
}

/** Parse YYYY-MM-DD into a UTC Date at 00:00:00. */
export function parseDayKey(dayKey: string): Date {
  const [y, m, d] = dayKey.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

/** Add `transitDays` business days to `shipDay`, skipping Sundays and configured carrier holidays. */
export function addBusinessDays(
  shipDay: string,
  transitDays: number,
  holidaysMMDD: readonly string[] = CONFIG.CARRIER_HOLIDAYS_MMDD,
): string {
  const d = parseDayKey(shipDay);
  let remaining = Math.max(0, Math.floor(transitDays));
  while (remaining > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    const mmdd = d.toISOString().slice(5, 10);
    if (dow === 0 || holidaysMMDD.includes(mmdd)) continue;
    remaining -= 1;
  }
  return toDayKey(d);
}

/** Calendar days difference (a - b). */
export function diffDays(dayA: string, dayB: string): number {
  const ms = parseDayKey(dayA).getTime() - parseDayKey(dayB).getTime();
  return Math.round(ms / 86_400_000);
}

/** Find the first rate card for (carrierId, service, zone) whose maxKg covers weightKg. */
export function findRateCard(
  rateCards: readonly RateCard[],
  carrierId: string,
  service: ServiceLevel,
  zone: number,
  weightKg: number,
): RateCard | null {
  let best: RateCard | null = null;
  for (const rc of rateCards) {
    if (rc.carrierId !== carrierId || rc.service !== service || rc.zone !== zone) continue;
    if (rc.maxKg < weightKg) continue;
    if (!best || rc.maxKg < best.maxKg) best = rc;
  }
  return best;
}

/**
 * Rule 1 (base parcel cost before overflow):
 * (baseRate + (isPeak ? peakSurcharge : 0)) * (1 + fuelPct)
 */
export function computeParcelBaseCost(rateCard: RateCard, isPeakDay: boolean): number {
  const base = rateCard.baseRate + (isPeakDay ? rateCard.peakSurcharge : 0);
  return Math.round(base * (1 + rateCard.fuelPct) * 100) / 100;
}

/**
 * Rule 2 (feasibility):
 * Carrier is feasible if a rate card covers (service, zone, weightKg) and
 * deliveryDate (shipDay + transitDays business days) <= promiseBy.
 */
export function evaluateCarrierFeasibility(
  shipment: Pick<Shipment, 'shipDay' | 'zone' | 'weightKg' | 'service' | 'promiseBy'>,
  rateCard: RateCard | null,
  holidaysMMDD: readonly string[] = CONFIG.CARRIER_HOLIDAYS_MMDD,
): { feasible: boolean; deliveryDate: string | null; lateDays: number } {
  if (!rateCard) return { feasible: false, deliveryDate: null, lateDays: 999 };
  const deliveryDate = addBusinessDays(toDayKey(shipment.shipDay), rateCard.transitDays, holidaysMMDD);
  const lateDays = Math.max(0, diffDays(deliveryDate, toDayKey(shipment.promiseBy)));
  return { feasible: lateDays === 0, deliveryDate, lateDays };
}

export interface ExceptionOption {
  carrierId: string;
  carrierCode: string;
  carrierName: string;
  service: ServiceLevel;
  cost: number;
  deliveryDate: string;
  lateDays: number;
}

export interface ExceptionPricing {
  shipmentId: string;
  cheapestLate: ExceptionOption | null;
  expressUpgrade: (ExceptionOption & { costDelta: number }) | null;
}

/**
 * Rule 5: For an unfeasible/exception shipment, price the cheapest late option
 * and the cheapest express upgrade that meets promiseBy (with costDelta).
 */
export function priceExceptionShipment(
  shipment: Shipment,
  carriers: readonly Carrier[],
  rateCards: readonly RateCard[],
  isPeakDay: boolean,
  holidaysMMDD: readonly string[] = CONFIG.CARRIER_HOLIDAYS_MMDD,
): ExceptionPricing {
  const activeCarriers = carriers.filter((c) => c.active);
  let cheapestLate: ExceptionOption | null = null;
  let cheapestExpress: ExceptionOption | null = null;

  for (const carrier of activeCarriers) {
    const rcSame = findRateCard(rateCards, carrier.id, shipment.service, shipment.zone, shipment.weightKg);
    if (rcSame) {
      const ev = evaluateCarrierFeasibility(shipment, rcSame, holidaysMMDD);
      const cost = computeParcelBaseCost(rcSame, isPeakDay);
      if (ev.deliveryDate && (!cheapestLate || cost < cheapestLate.cost)) {
        cheapestLate = {
          carrierId: carrier.id,
          carrierCode: carrier.code,
          carrierName: carrier.name,
          service: shipment.service,
          cost,
          deliveryDate: ev.deliveryDate,
          lateDays: ev.lateDays,
        };
      }
    }

    const rcExp = findRateCard(rateCards, carrier.id, 'express', shipment.zone, shipment.weightKg);
    if (rcExp) {
      const ev = evaluateCarrierFeasibility(
        { ...shipment, service: 'express' },
        rcExp,
        holidaysMMDD,
      );
      if (ev.feasible && ev.deliveryDate) {
        const cost = computeParcelBaseCost(rcExp, isPeakDay);
        if (!cheapestExpress || cost < cheapestExpress.cost) {
          cheapestExpress = {
            carrierId: carrier.id,
            carrierCode: carrier.code,
            carrierName: carrier.name,
            service: 'express',
            cost,
            deliveryDate: ev.deliveryDate,
            lateDays: 0,
          };
        }
      }
    }
  }

  return {
    shipmentId: shipment.id,
    cheapestLate,
    expressUpgrade: cheapestExpress
      ? {
          ...cheapestExpress,
          costDelta: Math.round((cheapestExpress.cost - (cheapestLate?.cost ?? 0)) * 100) / 100,
        }
      : null,
  };
}

// --- Min-Cost Flow Solver (Successive Shortest Augmenting Paths) ---

interface Edge {
  to: number;
  rev: number;
  cap: number;
  cost: number; // in integer cents for exact arithmetic
}

class MinCostFlowGraph {
  readonly n: number;
  readonly adj: Edge[][];

  constructor(n: number) {
    this.n = n;
    this.adj = Array.from({ length: n }, () => []);
  }

  addEdge(from: number, to: number, cap: number, costCents: number): number {
    const idx = this.adj[from].length;
    const revIdx = this.adj[to].length;
    this.adj[from].push({ to, rev: revIdx, cap, cost: costCents });
    this.adj[to].push({ to: from, rev: idx, cap: 0, cost: -costCents });
    return idx;
  }

  /** Augment up to maxFlow units from source to sink using SPFA (Bellman-Ford). */
  run(source: number, sink: number, maxFlow = Infinity): { flow: number; costCents: number } {
    let totalFlow = 0;
    let totalCost = 0;
    const INF = 1e15;

    while (totalFlow < maxFlow) {
      const dist = new Array<number>(this.n).fill(INF);
      const inQueue = new Array<boolean>(this.n).fill(false);
      const parentNode = new Array<number>(this.n).fill(-1);
      const parentEdge = new Array<number>(this.n).fill(-1);
      const queue: number[] = [source];
      dist[source] = 0;
      inQueue[source] = true;

      let head = 0;
      while (head < queue.length) {
        const u = queue[head++];
        inQueue[u] = false;
        for (let i = 0; i < this.adj[u].length; i++) {
          const e = this.adj[u][i];
          if (e.cap > 0 && dist[u] + e.cost < dist[e.to]) {
            dist[e.to] = dist[u] + e.cost;
            parentNode[e.to] = u;
            parentEdge[e.to] = i;
            if (!inQueue[e.to]) {
              queue.push(e.to);
              inQueue[e.to] = true;
            }
          }
        }
      }

      if (dist[sink] === INF) break;

      let push = maxFlow - totalFlow;
      for (let v = sink; v !== source; v = parentNode[v]) {
        const u = parentNode[v];
        const e = this.adj[u][parentEdge[v]];
        if (e.cap < push) push = e.cap;
      }

      for (let v = sink; v !== source; v = parentNode[v]) {
        const u = parentNode[v];
        const eIdx = parentEdge[v];
        const e = this.adj[u][eIdx];
        e.cap -= push;
        this.adj[v][e.rev].cap += push;
      }

      totalFlow += push;
      totalCost += push * dist[sink];
    }

    return { flow: totalFlow, costCents: totalCost };
  }
}

export interface CarrierSummary {
  carrierId: string;
  carrierCode: string;
  carrierName: string;
  allocatedCount: number;
  hardCap: number;
  softCap: number;
  overflowCount: number;
  overflowSurcharge: number;
  utilisation: number; // allocatedCount / hardCap
  share: number; // allocatedCount / totalAllocated
  totalCost: number;
  avgCost: number;
  atRiskCount: number;
  zoneCounts: Record<number, number>;
}

export interface ShipmentAssignment {
  shipmentId: string;
  carrierId: string | null;
  cost: number | null;
  status: 'allocated' | 'exception';
  overflowed: boolean;
}

export interface AllocationResult {
  day: string;
  assignments: ShipmentAssignment[];
  carrierSummaries: CarrierSummary[];
  exceptions: ExceptionPricing[];
  totalCost: number;
  allocatedCount: number;
  exceptionCount: number;
  lateCount: number;
  concentrationRelaxed: boolean;
}

export interface SolveOptions {
  day: string;
  carriers: readonly Carrier[];
  rateCards: readonly RateCard[];
  commitments: readonly Commitment[];
  shipments: readonly Shipment[];
  isPeakDay: boolean;
  maxShare?: number;
  capOverrides?: Record<string, number>;
  holidaysMMDD?: readonly string[];
}

/**
 * Rules 1-5: Solve the daily parcel carrier allocation as a min-cost flow problem
 * grouped by (zone, service, weightBand, promiseBy), enforcing softCap overflow
 * surcharges, hardCap limits, and MAX_SHARE concentration (relaxed only when
 * other carriers' feasible capacity is exhausted).
 */
export function solveDailyAllocation(opts: SolveOptions): AllocationResult {
  const {
    day,
    carriers,
    rateCards,
    commitments,
    shipments,
    isPeakDay,
    maxShare = CONFIG.MAX_SHARE,
    capOverrides = {},
    holidaysMMDD = CONFIG.CARRIER_HOLIDAYS_MMDD,
  } = opts;

  const activeCarriers = carriers.filter((c) => c.active);
  const commitmentByCarrier = new Map<string, Commitment>();
  for (const cm of commitments) {
    if (toDayKey(cm.day) === toDayKey(day)) {
      commitmentByCarrier.set(cm.carrierId, cm);
    }
  }

  // Group shipments into classes by (zone, service, weightBandKey, promiseBy)
  // Note: weightBandKey is the tuple of matching rateCard ids across active carriers so
  // every shipment in a class has identical cost & feasibility on every carrier.
  interface ShipmentClass {
    key: string;
    shipments: Shipment[];
    feasibleCarriers: { carrierIdx: number; unitCostCents: number }[];
  }

  const classMap = new Map<string, ShipmentClass>();
  const forcedExceptions: Shipment[] = [];

  for (const s of shipments) {
    const feasibleCarriers: { carrierIdx: number; unitCostCents: number }[] = [];
    const rcIds: string[] = [];

    for (let ci = 0; ci < activeCarriers.length; ci++) {
      const c = activeCarriers[ci];
      const rc = findRateCard(rateCards, c.id, s.service, s.zone, s.weightKg);
      rcIds.push(rc ? rc.id : '-');
      const ev = evaluateCarrierFeasibility(s, rc, holidaysMMDD);
      if (ev.feasible && rc) {
        const costCents = Math.round(computeParcelBaseCost(rc, isPeakDay) * 100);
        feasibleCarriers.push({ carrierIdx: ci, unitCostCents: costCents });
      }
    }

    if (feasibleCarriers.length === 0) {
      forcedExceptions.push(s);
      continue;
    }

    const key = `${s.zone}|${s.service}|${toDayKey(s.promiseBy)}|${rcIds.join(',')}`;
    let cls = classMap.get(key);
    if (!cls) {
      cls = { key, shipments: [], feasibleCarriers };
      classMap.set(key, cls);
    }
    cls.shipments.push(s);
  }

  const classes = Array.from(classMap.values());
  const totalDayShipments = shipments.length;

  // Build flow network:
  // 0 = source
  // 1..C = classes
  // C+1..C+K = carriers
  // C+K+1 = sink
  const C = classes.length;
  const K = activeCarriers.length;
  const source = 0;
  const classOffset = 1;
  const carrierOffset = 1 + C;
  const sink = 1 + C + K;

  const maxShareCap = totalDayShipments > 0 ? Math.floor(totalDayShipments * maxShare) : 0;
  const CONCENTRATION_PENALTY = 10_000_000; // 100k dollars in cents: only used when other carriers are exhausted

  interface CarrierCapMeta {
    hardCap: number;
    softCap: number;
    overflowCents: number;
  }

  const graph = new MinCostFlowGraph(sink + 1);
  const classCarrierEdges: { classIdx: number; carrierIdx: number; edgeIdx: number; unitCostCents: number }[] = [];

  for (let i = 0; i < C; i++) {
    const cls = classes[i];
    graph.addEdge(source, classOffset + i, cls.shipments.length, 0);
    for (const fc of cls.feasibleCarriers) {
      const edgeIdx = graph.addEdge(classOffset + i, carrierOffset + fc.carrierIdx, cls.shipments.length, fc.unitCostCents);
      classCarrierEdges.push({
        classIdx: i,
        carrierIdx: fc.carrierIdx,
        edgeIdx,
        unitCostCents: fc.unitCostCents,
      });
    }
  }

  const capMetas: CarrierCapMeta[] = [];
  for (let k = 0; k < K; k++) {
    const c = activeCarriers[k];
    const cm = commitmentByCarrier.get(c.id);
    const hardCap = Math.max(0, capOverrides[c.id] ?? cm?.hardCap ?? 0);
    const softCap = Math.min(hardCap, Math.max(0, cm?.softCap ?? hardCap));
    const overflowCents = Math.round((cm?.overflowSurcharge ?? 0) * 100);

    // Piecewise-linear convex edges to sink:
    // 1. [0, min(softCap, maxShareCap)] at cost 0
    // 2. [min(softCap, maxShareCap), min(hardCap, maxShareCap)] at cost overflowCents
    // 3. [min(hardCap, maxShareCap), max(min(hardCap, maxShareCap), softCap)] at cost CONCENTRATION_PENALTY
    // 4. [max(min(hardCap, maxShareCap), softCap), hardCap] at cost overflowCents + CONCENTRATION_PENALTY
    const shareLimit = Math.min(hardCap, maxShareCap);
    const b1 = Math.min(softCap, shareLimit);
    const b2 = shareLimit;
    const b3 = Math.max(shareLimit, softCap);
    const b4 = hardCap;

    if (b1 > 0) graph.addEdge(carrierOffset + k, sink, b1, 0);
    if (b2 > b1) graph.addEdge(carrierOffset + k, sink, b2 - b1, overflowCents);
    if (b3 > b2) graph.addEdge(carrierOffset + k, sink, b3 - b2, CONCENTRATION_PENALTY);
    if (b4 > b3) graph.addEdge(carrierOffset + k, sink, b4 - b3, overflowCents + CONCENTRATION_PENALTY);

    capMetas.push({ hardCap, softCap, overflowCents });
  }

  graph.run(source, sink);
  let concentrationRelaxed = false;

  // Recover per-shipment assignments
  const assignmentsById = new Map<string, ShipmentAssignment>();
  const carrierAllocatedCounts = new Array<number>(K).fill(0);
  const carrierBaseCostCents = new Array<number>(K).fill(0);
  const carrierZones: Record<number, number>[] = Array.from({ length: K }, () => ({}));
  const capacityExceptions: Shipment[] = [];

  for (let i = 0; i < C; i++) {
    const cls = classes[i];
    let cursor = 0;
    const edgesForClass = classCarrierEdges.filter((e) => e.classIdx === i);

    for (const edgeInfo of edgesForClass) {
      const edge = graph.adj[classOffset + i][edgeInfo.edgeIdx];
      const used = cls.shipments.length - edge.cap;
      const carrier = activeCarriers[edgeInfo.carrierIdx];
      const meta = capMetas[edgeInfo.carrierIdx];

      for (let u = 0; u < used && cursor < cls.shipments.length; u++) {
        const s = cls.shipments[cursor++];
        carrierAllocatedCounts[edgeInfo.carrierIdx] += 1;
        const isOverflow = carrierAllocatedCounts[edgeInfo.carrierIdx] > meta.softCap;
        const parcelCostCents = edgeInfo.unitCostCents + (isOverflow ? meta.overflowCents : 0);
        carrierBaseCostCents[edgeInfo.carrierIdx] += parcelCostCents;
        carrierZones[edgeInfo.carrierIdx][s.zone] = (carrierZones[edgeInfo.carrierIdx][s.zone] ?? 0) + 1;
        assignmentsById.set(s.id, {
          shipmentId: s.id,
          carrierId: carrier.id,
          cost: Math.round(parcelCostCents) / 100,
          status: 'allocated',
          overflowed: isOverflow,
        });
      }
    }

    while (cursor < cls.shipments.length) {
      const s = cls.shipments[cursor++];
      capacityExceptions.push(s);
    }
  }

  const allExceptions = [...forcedExceptions, ...capacityExceptions];
  const exceptionPricings: ExceptionPricing[] = [];

  for (const s of allExceptions) {
    assignmentsById.set(s.id, {
      shipmentId: s.id,
      carrierId: null,
      cost: null,
      status: 'exception',
      overflowed: false,
    });
    exceptionPricings.push(priceExceptionShipment(s, activeCarriers, rateCards, isPeakDay, holidaysMMDD));
  }

  const totalAllocated = carrierAllocatedCounts.reduce((a, b) => a + b, 0);
  const totalCostCents = carrierBaseCostCents.reduce((a, b) => a + b, 0);
  concentrationRelaxed = carrierAllocatedCounts.some((cnt) => cnt > maxShareCap);

  const carrierSummaries: CarrierSummary[] = activeCarriers.map((c, k) => {
    const count = carrierAllocatedCounts[k];
    const meta = capMetas[k];
    const overflowCount = Math.max(0, count - meta.softCap);
    const totalCost = Math.round(carrierBaseCostCents[k]) / 100;
    return {
      carrierId: c.id,
      carrierCode: c.code,
      carrierName: c.name,
      allocatedCount: count,
      hardCap: meta.hardCap,
      softCap: meta.softCap,
      overflowCount,
      overflowSurcharge: meta.overflowCents / 100,
      utilisation: meta.hardCap > 0 ? count / meta.hardCap : 0,
      share: totalAllocated > 0 ? count / totalAllocated : 0,
      totalCost,
      avgCost: count > 0 ? Math.round((totalCost / count) * 100) / 100 : 0,
      atRiskCount: 0,
      zoneCounts: carrierZones[k],
    };
  });

  // Attribute exception lanterns to their cheapest late carrier so the river displays risk
  for (const ex of exceptionPricings) {
    const targetId = ex.cheapestLate?.carrierId ?? ex.expressUpgrade?.carrierId;
    if (targetId) {
      const summary = carrierSummaries.find((cs) => cs.carrierId === targetId);
      if (summary) summary.atRiskCount += 1;
    }
  }

  const assignments = shipments.map((s) => assignmentsById.get(s.id)!);

  return {
    day: toDayKey(day),
    assignments,
    carrierSummaries,
    exceptions: exceptionPricings,
    totalCost: Math.round(totalCostCents) / 100,
    allocatedCount: totalAllocated,
    exceptionCount: allExceptions.length,
    lateCount: allExceptions.length,
    concentrationRelaxed,
  };
}

/**
 * Value of an extra `extraParcels` (default 1000) of hard+soft capacity on a carrier.
 * Computes the cost reduction achieved by adding capacity to `carrierId`.
 */
export function computeMarginalCapacityValue(
  opts: SolveOptions,
  carrierId: string,
  extraParcels = CONFIG.MARGINAL_CAPACITY_STEP,
): { baselineCost: number; expandedCost: number; savings: number; perThousandValue: number } {
  const base = solveDailyAllocation(opts);
  const cm = opts.commitments.find((c) => c.carrierId === carrierId && toDayKey(c.day) === toDayKey(opts.day));
  const currentHard = opts.capOverrides?.[carrierId] ?? cm?.hardCap ?? 0;
  const expandedCommitments = opts.commitments.map((c) =>
    c.carrierId === carrierId && toDayKey(c.day) === toDayKey(opts.day)
      ? { ...c, hardCap: currentHard + extraParcels, softCap: c.softCap + extraParcels }
      : c,
  );
  const expanded = solveDailyAllocation({
    ...opts,
    commitments: expandedCommitments,
    capOverrides: { ...opts.capOverrides, [carrierId]: currentHard + extraParcels },
  });
  const savings = Math.max(0, Math.round((base.totalCost - expanded.totalCost) * 100) / 100);
  const perThousandValue = extraParcels > 0 ? Math.round((savings * (1000 / extraParcels)) * 100) / 100 : 0;
  return { baselineCost: base.totalCost, expandedCost: expanded.totalCost, savings, perThousandValue };
}
