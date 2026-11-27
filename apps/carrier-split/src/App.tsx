import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from '@x10/shared/runtime';

import { AboutPage } from './pages/AboutPage';
import { HomePage } from './pages/HomePage';
import { IceReportPage } from './pages/IceReportPage';
import { RateTablePage } from './pages/RateTablePage';
import { TenderBoardPage } from './pages/TenderBoardPage';
import { UpgradeDeskPage } from './pages/UpgradeDeskPage';
import { WeirPage } from './pages/WeirPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<AppShell immersive><HomePage /></AppShell>} />
      <Route path="/weir" element={<AppShell><WeirPage /></AppShell>} />
      <Route path="/rates" element={<AppShell><RateTablePage /></AppShell>} />
      <Route path="/tender" element={<AppShell><TenderBoardPage /></AppShell>} />
      <Route path="/ice" element={<AppShell><IceReportPage /></AppShell>} />
      <Route path="/upgrades" element={<AppShell><UpgradeDeskPage /></AppShell>} />
      <Route path="/about" element={<AppShell><AboutPage /></AppShell>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
