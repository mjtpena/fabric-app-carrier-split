import { useCallback, useMemo } from 'react';

import { SimpleBarChart } from '@x10/shared/charts';
import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import { Badge, DataState, PageHeader, Section, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import { loadWorkspace } from '../domain/operations';
import { solveDailyAllocation, toDayKey } from '../domain/solver';
import type { Schema } from '../model';

export function IceReportPage() {
  const { store } = useApp<Schema>();
  const loader = useCallback(() => loadWorkspace(store), [store]);
  const state = useAsync(loader, [loader]);
  const data = state.data;

  const rows = useMemo(() => {
    if (!data) return [];
    const days = Array.from(new Set(data.commitments.map((c) => toDayKey(c.day)))).sort();
    return days.flatMap((day) => {
      const dayShipments = data.shipments.filter((s) => toDayKey(s.shipDay) === day);
      const solved = solveDailyAllocation({
        day,
        carriers: data.carriers,
        rateCards: data.rateCards,
        commitments: data.commitments,
        shipments: dayShipments,
        isPeakDay: true,
      });
      return solved.carrierSummaries.map((cs) => ({
        key: `${day}-${cs.carrierId}`,
        day,
        carrier: cs.carrierName,
        code: cs.carrierCode,
        allocated: cs.allocatedCount,
        hardCap: cs.hardCap,
        softCap: cs.softCap,
        utilisationPct: Math.round(cs.utilisation * 100),
        overflow: cs.overflowCount,
      }));
    });
  }, [data]);

  const chartData = useMemo(() => {
    const byCarrier = new Map<string, { label: string; value: number }>();
    for (const r of rows) {
      const cur = byCarrier.get(r.code);
      if (!cur || r.utilisationPct > cur.value) {
        byCarrier.set(r.code, { label: r.code, value: r.utilisationPct });
      }
    }
    return Array.from(byCarrier.values());
  }, [rows]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Ice report" subtitle="Carrier cap utilisation and overflow across ship days" />

      <DataState state={state} isEmpty={() => rows.length === 0}>
        {() => (
          <div className="space-y-6">
            <Section title="Peak utilisation by carrier (%)">
              <SimpleBarChart
                title="Peak cap utilisation"
                summary="Maximum daily percentage of hard cap reached by each carrier"
                data={chartData}
                xKey="label"
                series={[{ key: 'value', label: 'Peak % of cap' }]}
                height={220}
              />
            </Section>

            <Section title="Daily commitment breakdown">
              <TableWrap>
                <Table>
                  <thead>
                    <Tr>
                      <Th>Ship day</Th>
                      <Th>Carrier</Th>
                      <Th numeric>Allocated</Th>
                      <Th numeric>Soft cap</Th>
                      <Th numeric>Hard cap</Th>
                      <Th numeric>Utilisation</Th>
                      <Th numeric>Overflow</Th>
                    </Tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <Tr key={r.key}>
                        <Td className="font-mono text-xs">{r.day}</Td>
                        <Td className="font-medium">{r.carrier}</Td>
                        <Td numeric>{r.allocated}</Td>
                        <Td numeric>{r.softCap}</Td>
                        <Td numeric>{r.hardCap}</Td>
                        <Td numeric>
                          <Badge tone={r.utilisationPct >= 100 ? 'bad' : r.utilisationPct >= 90 ? 'warn' : 'ok'}>
                            {r.utilisationPct}%
                          </Badge>
                        </Td>
                        <Td numeric>{r.overflow}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </Section>
          </div>
        )}
      </DataState>
    </div>
  );
}
