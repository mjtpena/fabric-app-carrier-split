import { decimal, entity, int, role, set, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
@role('authenticated', 'update')
@role('authenticated', 'delete')
export class RateCard {
  @uuid()
  id!: string;

  @uuid()
  carrierId!: string;

  @set('ground', 'express')
  service!: 'ground' | 'express';

  @int()
  zone!: number;

  @decimal()
  maxKg!: number;

  @decimal()
  baseRate!: number;

  @decimal()
  peakSurcharge!: number;

  @decimal()
  fuelPct!: number;

  @int()
  transitDays!: number;
}
