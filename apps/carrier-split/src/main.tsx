import { AlertTriangle, FileSpreadsheet, Gauge, Info, Snowflake, Table2, Waves } from 'lucide-react';

import { mountApp } from '@x10/shared/runtime';

import { App } from './App';
import { config } from './app.config';
import './index.css';

const ICONS = {
  '/': <Waves className="size-4" />,
  '/weir': <Gauge className="size-4" />,
  '/rates': <Table2 className="size-4" />,
  '/tender': <FileSpreadsheet className="size-4" />,
  '/ice': <Snowflake className="size-4" />,
  '/upgrades': <AlertTriangle className="size-4" />,
  '/about': <Info className="size-4" />,
} as const;

mountApp(
  {
    ...config,
    nav: config.nav.map((item) => ({
      ...item,
      icon: ICONS[item.to as keyof typeof ICONS],
    })),
  },
  <App />,
);
