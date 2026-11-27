import { boolean, entity, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
@role('authenticated', 'update')
@role('authenticated', 'delete')
export class Carrier {
  @uuid()
  id!: string;

  @text({ min: 2, max: 60 })
  name!: string;

  @text({ min: 2, max: 12 })
  code!: string;

  @boolean()
  active!: boolean;
}
