/**
 * App configuration. No React imports here: tools/seed-fabric.mjs loads this file in Node.
 */
import type { Persona } from '@x10/shared/identity';
import type { AppConfig } from '@x10/shared/runtime';

import { defs, type Schema } from './model';
import { seed } from './seed';

export const personas: Persona[] = [
  { sub: 'demo-admin', name: 'Alex Rivera', email: 'alex@example.com', isAdmin: true, role: 'Logistics planner' },
  { sub: 'demo-user', name: 'Sam Taylor', email: 'sam@example.com', isAdmin: false, role: 'Shipping lead' },
];

export const config: AppConfig<Schema> = {
  appId: 'carrier-split',
  title: 'Carrier Split',
  tagline: 'Daily parcel allocation across frozen carrier caps',
  accent: 'sky',
  logoPaths: [
    'M12 3v5',
    'M12 8C12 12 6 12 6 16v5',
    'M12 8c0 4 6 4 6 8v5',
    'M12 8v13',
  ],
  defs,
  personas,
  seed,
  nav: [
    { to: '/', label: 'Rivers', end: true },
    { to: '/weir', label: 'Weir' },
    { to: '/rates', label: 'Rate table' },
    { to: '/tender', label: 'Tender board' },
    { to: '/ice', label: 'Ice report' },
    { to: '/upgrades', label: 'Upgrade desk' },
    { to: '/about', label: 'About' },
  ],
};
