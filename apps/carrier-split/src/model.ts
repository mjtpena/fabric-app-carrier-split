import type { EntityDefs } from '@x10/shared/data';
import { AppMarkerDef, PersonDef, type AppMarker, type Person } from '@x10/shared/identity';

export type ServiceLevel = 'ground' | 'express';
export type ShipmentStatus = 'unallocated' | 'allocated' | 'tendered' | 'exception';

export const limits = {
  carrierName: { min: 2, max: 60 },
  carrierCode: { min: 2, max: 12 },
  shipmentRef: { min: 2, max: 30 },
  createdBy: { min: 1, max: 120 },
  zoneMin: 1,
  zoneMax: 8,
} as const;

export interface Carrier {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

export interface RateCard {
  id: string;
  carrierId: string;
  service: ServiceLevel;
  zone: number;
  maxKg: number;
  baseRate: number;
  peakSurcharge: number;
  fuelPct: number;
  transitDays: number;
}

export interface Commitment {
  id: string;
  carrierId: string;
  day: string;
  hardCap: number;
  softCap: number;
  overflowSurcharge: number;
}

export interface Shipment {
  id: string;
  ref: string;
  shipDay: string;
  zone: number;
  weightKg: number;
  service: ServiceLevel;
  promiseBy: string;
  carrierId: string | null;
  cost: number | null;
  status: ShipmentStatus;
}

export interface AllocationRun {
  id: string;
  day: string;
  createdBy: string;
  createdAt: string;
  totalCost: number;
  lateCount: number;
  exceptionCount: number;
  published: boolean;
}

export type Schema = {
  Person: Person;
  AppMarker: AppMarker;
  Carrier: Carrier;
  RateCard: RateCard;
  Commitment: Commitment;
  Shipment: Shipment;
  AllocationRun: AllocationRun;
};

export const defs: EntityDefs<Schema> = {
  Person: PersonDef,
  AppMarker: AppMarkerDef,
  Carrier: {
    name: 'Carrier',
    fields: { id: 'uuid', name: 'text', code: 'text', active: 'bool' },
  },
  RateCard: {
    name: 'RateCard',
    fields: {
      id: 'uuid',
      carrierId: 'uuid',
      service: 'text',
      zone: 'int',
      maxKg: 'decimal',
      baseRate: 'decimal',
      peakSurcharge: 'decimal',
      fuelPct: 'decimal',
      transitDays: 'int',
    },
  },
  Commitment: {
    name: 'Commitment',
    fields: {
      id: 'uuid',
      carrierId: 'uuid',
      day: 'date',
      hardCap: 'int',
      softCap: 'int',
      overflowSurcharge: 'decimal',
    },
  },
  Shipment: {
    name: 'Shipment',
    fields: {
      id: 'uuid',
      ref: 'text',
      shipDay: 'date',
      zone: 'int',
      weightKg: 'decimal',
      service: 'text',
      promiseBy: 'date',
      carrierId: 'uuid',
      cost: 'decimal',
      status: 'text',
    },
  },
  AllocationRun: {
    name: 'AllocationRun',
    fields: {
      id: 'uuid',
      day: 'date',
      createdBy: 'text',
      createdAt: 'date',
      totalCost: 'decimal',
      lateCount: 'int',
      exceptionCount: 'int',
      published: 'bool',
    },
  },
};
