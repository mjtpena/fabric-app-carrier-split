import { boolean, date, decimal, entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', { policy: (claims, item) => claims.sub.eq(item.createdBy) })
@role('authenticated', 'update', {
  policy: (claims, item) => claims.sub.eq(item.createdBy),
  exclude: ['createdBy', 'createdAt'],
})
@role('authenticated', 'delete', { policy: (claims, item) => claims.sub.eq(item.createdBy) })
export class AllocationRun {
  @uuid()
  id!: string;

  @date()
  day!: Date;

  @text({ min: 1, max: 120 })
  createdBy!: string;

  @date()
  createdAt!: Date;

  @decimal()
  totalCost!: number;

  @int()
  lateCount!: number;

  @int()
  exceptionCount!: number;

  @boolean()
  published!: boolean;
}
