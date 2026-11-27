import { date, decimal, entity, int, role, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
@role('authenticated', 'update')
@role('authenticated', 'delete')
export class Commitment {
  @uuid()
  id!: string;

  @uuid()
  carrierId!: string;

  @date()
  day!: Date;

  @int()
  hardCap!: number;

  @int()
  softCap!: number;

  @decimal()
  overflowSurcharge!: number;
}
