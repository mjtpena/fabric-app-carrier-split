import { date, decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
@role('authenticated', 'update')
@role('authenticated', 'delete')
export class Shipment {
  @uuid()
  id!: string;

  @text({ min: 2, max: 30 })
  ref!: string;

  @date()
  shipDay!: Date;

  @int()
  zone!: number;

  @decimal()
  weightKg!: number;

  @set('ground', 'express')
  service!: 'ground' | 'express';

  @date()
  promiseBy!: Date;

  @uuid({ optional: true })
  carrierId?: string;

  @decimal({ optional: true })
  cost?: number;

  @set('unallocated', 'allocated', 'tendered', 'exception')
  status!: 'unallocated' | 'allocated' | 'tendered' | 'exception';
}
