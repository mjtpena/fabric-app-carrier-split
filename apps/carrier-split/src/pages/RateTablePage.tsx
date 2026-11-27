import { useCallback, useMemo, useState } from 'react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  FilterSelect,
  InlineError,
  PageHeader,
  Table,
  TableWrap,
  Td,
  Th,
  Toolbar,
  Tr,
} from '@x10/shared/ui';

import { loadWorkspace, updateRateCardPrice } from '../domain/operations';
import type { Schema } from '../model';

export function RateTablePage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadWorkspace(store), [store]);
  const state = useAsync(loader, [loader]);
  const data = state.data;

  const [carrierFilter, setCarrierFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [actionError, setActionError] = useState<string | null>(null);

  const carrierMap = useMemo(() => new Map((data?.carriers ?? []).map((c) => [c.id, c])), [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.rateCards
      .filter((rc) => (carrierFilter === 'all' ? true : rc.carrierId === carrierFilter))
      .filter((rc) => (serviceFilter === 'all' ? true : rc.service === serviceFilter))
      .sort((a, b) => a.zone - b.zone || a.maxKg - b.maxKg);
  }, [data, carrierFilter, serviceFilter]);

  const bumpPeak = async (id: string, baseRate: number, peakSurcharge: number) => {
    setActionError(null);
    try {
      await updateRateCardPrice(store, me, id, baseRate, Math.round((peakSurcharge + 0.25) * 100) / 100);
      state.reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Rate table" subtitle="Contracted carrier rates across zones 1–8 and weight bands" />
      <InlineError error={actionError} />

      <DataState state={state}>
        {() => (
          <div className="space-y-4">
            <Toolbar>
              <FilterSelect
                label="Carrier"
                value={carrierFilter}
                onChange={setCarrierFilter}
                options={[
                  { value: 'all', label: 'All carriers' },
                  ...(data?.carriers ?? []).map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
              <FilterSelect
                label="Service"
                value={serviceFilter}
                onChange={setServiceFilter}
                options={[
                  { value: 'all', label: 'All services' },
                  { value: 'ground', label: 'Ground' },
                  { value: 'express', label: 'Express' },
                ]}
              />
            </Toolbar>

            <TableWrap>
              <Table>
                <thead>
                  <Tr>
                    <Th>Carrier</Th>
                    <Th>Service</Th>
                    <Th numeric>Zone</Th>
                    <Th numeric>Max kg</Th>
                    <Th numeric>Base rate</Th>
                    <Th numeric>Peak</Th>
                    <Th numeric>Fuel %</Th>
                    <Th numeric>Transit</Th>
                    {me.isAdmin && <Th>Adjust</Th>}
                  </Tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 60).map((rc) => {
                    const c = carrierMap.get(rc.carrierId);
                    return (
                      <Tr key={rc.id}>
                        <Td className="font-medium">{c?.code ?? rc.carrierId}</Td>
                        <Td>
                          <Badge tone={rc.service === 'express' ? 'info' : 'neutral'}>{rc.service}</Badge>
                        </Td>
                        <Td numeric>Z{rc.zone}</Td>
                        <Td numeric>{rc.maxKg} kg</Td>
                        <Td numeric>${rc.baseRate.toFixed(2)}</Td>
                        <Td numeric>+${rc.peakSurcharge.toFixed(2)}</Td>
                        <Td numeric>{Math.round(rc.fuelPct * 100)}%</Td>
                        <Td numeric>{rc.transitDays}d</Td>
                        {me.isAdmin && (
                          <Td>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => bumpPeak(rc.id, rc.baseRate, rc.peakSurcharge)}
                            >
                              +$0.25 peak
                            </Button>
                          </Td>
                        )}
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          </div>
        )}
      </DataState>
    </div>
  );
}
