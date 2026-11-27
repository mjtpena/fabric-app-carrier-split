import { PermissionError, RuleError, type DataStore } from '@x10/shared/data';
import type { Person } from '@x10/shared/identity';

import type { AllocationRun, Carrier, Commitment, RateCard, Schema, Shipment } from '../model';
import { priceExceptionShipment, solveDailyAllocation, toDayKey } from './solver';

export interface WorkspaceData {
  carriers: Carrier[];
  rateCards: RateCard[];
  commitments: Commitment[];
  shipments: Shipment[];
  runs: AllocationRun[];
}

export async function loadWorkspace(store: DataStore<Schema>): Promise<WorkspaceData> {
  const [carriers, rateCards, commitments, shipments, runs] = await Promise.all([
    store.repo('Carrier').list(),
    store.repo('RateCard').list(),
    store.repo('Commitment').list(),
    store.repo('Shipment').list(),
    store.repo('AllocationRun').list(),
  ]);
  return { carriers, rateCards, commitments, shipments, runs };
}

function requireAdmin(me: Person, action: string) {
  if (!me.isAdmin) {
    throw new PermissionError(`Only a Logistics planner (admin) can ${action}.`);
  }
}

export async function runAndSaveAllocation(
  store: DataStore<Schema>,
  me: Person,
  day: string,
  publish: boolean,
  capOverrides?: Record<string, number>,
): Promise<AllocationRun> {
  requireAdmin(me, 'run or publish an allocation');
  const data = await loadWorkspace(store);
  const dayKey = toDayKey(day);
  const dayShipments = data.shipments.filter((s) => toDayKey(s.shipDay) === dayKey);
  if (dayShipments.length === 0) {
    throw new RuleError(`No shipments found for ${dayKey}.`);
  }

  const solved = solveDailyAllocation({
    day: dayKey,
    carriers: data.carriers,
    rateCards: data.rateCards,
    commitments: data.commitments,
    shipments: dayShipments,
    isPeakDay: true,
    capOverrides,
  });

  const shipRepo = store.repo('Shipment');
  await Promise.all(
    solved.assignments.map((a) =>
      shipRepo.update(a.shipmentId, {
        carrierId: a.carrierId,
        cost: a.cost,
        status: a.status,
      }),
    ),
  );

  if (publish && capOverrides) {
    const commitRepo = store.repo('Commitment');
    for (const [carrierId, hardCap] of Object.entries(capOverrides)) {
      const cm = data.commitments.find((c) => c.carrierId === carrierId && toDayKey(c.day) === dayKey);
      if (cm && cm.hardCap !== hardCap) {
        await commitRepo.update(cm.id, {
          hardCap,
          softCap: Math.min(cm.softCap, hardCap),
        });
      }
    }
  }

  return store.repo('AllocationRun').create({
    day: `${dayKey}T00:00:00.000Z`,
    createdBy: me.sub,
    createdAt: new Date().toISOString(),
    totalCost: solved.totalCost,
    lateCount: solved.lateCount,
    exceptionCount: solved.exceptionCount,
    published: publish,
  });
}

export async function resolveException(
  store: DataStore<Schema>,
  me: Person,
  shipmentId: string,
  decision: 'express-upgrade' | 'accept-late',
): Promise<Shipment> {
  requireAdmin(me, 'resolve shipment exceptions');
  const data = await loadWorkspace(store);
  const shipment = data.shipments.find((s) => s.id === shipmentId);
  if (!shipment) throw new RuleError('Shipment not found.');

  const pricing = priceExceptionShipment(shipment, data.carriers, data.rateCards, true);
  if (decision === 'express-upgrade') {
    if (!pricing.expressUpgrade) {
      throw new RuleError('No express upgrade carrier can meet the delivery promise.');
    }
    return store.repo('Shipment').update(shipment.id, {
      service: 'express',
      carrierId: pricing.expressUpgrade.carrierId,
      cost: pricing.expressUpgrade.cost,
      status: 'allocated',
    });
  }

  if (!pricing.cheapestLate) {
    throw new RuleError('No late carrier option is available for this shipment.');
  }
  return store.repo('Shipment').update(shipment.id, {
    carrierId: pricing.cheapestLate.carrierId,
    cost: pricing.cheapestLate.cost,
    status: 'allocated',
  });
}

export async function tenderCarrierManifest(
  store: DataStore<Schema>,
  carrierId: string,
  day: string,
): Promise<number> {
  const shipRepo = store.repo('Shipment');
  const shipments = await shipRepo.list();
  const dayKey = toDayKey(day);
  const targets = shipments.filter(
    (s) => toDayKey(s.shipDay) === dayKey && s.carrierId === carrierId && s.status === 'allocated',
  );
  await Promise.all(targets.map((s) => shipRepo.update(s.id, { status: 'tendered' })));
  return targets.length;
}

export async function updateCommitmentCap(
  store: DataStore<Schema>,
  me: Person,
  commitmentId: string,
  hardCap: number,
  softCap: number,
): Promise<Commitment> {
  requireAdmin(me, 'update carrier capacity commitments');
  if (hardCap < 0 || softCap < 0 || softCap > hardCap) {
    throw new RuleError('Soft cap must be between 0 and hard cap.');
  }
  return store.repo('Commitment').update(commitmentId, { hardCap, softCap });
}

export async function updateRateCardPrice(
  store: DataStore<Schema>,
  me: Person,
  rateCardId: string,
  baseRate: number,
  peakSurcharge: number,
): Promise<RateCard> {
  requireAdmin(me, 'update carrier rate cards');
  if (baseRate <= 0 || peakSurcharge < 0) {
    throw new RuleError('Base rate must be positive and peak surcharge non-negative.');
  }
  return store.repo('RateCard').update(rateCardId, { baseRate, peakSurcharge });
}

export async function createShipment(
  store: DataStore<Schema>,
  input: Omit<Shipment, 'id' | 'carrierId' | 'cost' | 'status'>,
): Promise<Shipment> {
  if (!input.ref.trim()) throw new RuleError('Shipment reference is required.');
  if (input.zone < 1 || input.zone > 8) throw new RuleError('Zone must be between 1 and 8.');
  if (input.weightKg <= 0 || input.weightKg > 15) throw new RuleError('Weight must be between 0.1 and 15 kg.');
  return store.repo('Shipment').create({
    ...input,
    ref: input.ref.trim(),
    carrierId: null,
    cost: null,
    status: 'unallocated',
  });
}

export function buildManifestCsv(shipments: readonly Shipment[], carrierCode: string): string {
  const header = 'ref,ship_day,zone,weight_kg,service,promise_by,carrier,cost,status';
  const rows = shipments.map((s) =>
    [
      s.ref,
      toDayKey(s.shipDay),
      s.zone,
      s.weightKg.toFixed(2),
      s.service,
      toDayKey(s.promiseBy),
      carrierCode,
      s.cost != null ? s.cost.toFixed(2) : '',
      s.status,
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
