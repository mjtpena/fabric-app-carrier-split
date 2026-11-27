import { useCallback, useMemo, useState } from 'react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  InlineError,
  PageHeader,
  Section,
  SegmentedControl,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Tr,
} from '@x10/shared/ui';

import { CONFIG } from '../domain/config';
import { loadWorkspace, runAndSaveAllocation } from '../domain/operations';
import { computeMarginalCapacityValue, solveDailyAllocation, toDayKey } from '../domain/solver';
import type { Schema } from '../model';

export function WeirPage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadWorkspace(store), [store]);
  const state = useAsync(loader, [loader]);
  const data = state.data;

  const [selectedDayIdx, setSelectedDayIdx] = useState('1');
  const [capOverrides, setCapOverrides] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const shipDays = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.shipments.map((s) => toDayKey(s.shipDay)))).sort();
  }, [data]);

  const activeDay = shipDays[Number(selectedDayIdx)] ?? shipDays[0] ?? '';

  const dayShipments = useMemo(
    () => (data && activeDay ? data.shipments.filter((s) => toDayKey(s.shipDay) === activeDay) : []),
    [data, activeDay],
  );

  const baseline = useMemo(() => {
    if (!data || !activeDay) return null;
    return solveDailyAllocation({
      day: activeDay,
      carriers: data.carriers,
      rateCards: data.rateCards,
      commitments: data.commitments,
      shipments: dayShipments,
      isPeakDay: true,
    });
  }, [data, activeDay, dayShipments]);

  const scenario = useMemo(() => {
    if (!data || !activeDay) return null;
    return solveDailyAllocation({
      day: activeDay,
      carriers: data.carriers,
      rateCards: data.rateCards,
      commitments: data.commitments,
      shipments: dayShipments,
      isPeakDay: true,
      capOverrides,
    });
  }, [data, activeDay, dayShipments, capOverrides]);

  const marginalValues = useMemo(() => {
    if (!data || !activeDay) return new Map<string, number>();
    const map = new Map<string, number>();
    for (const c of data.carriers) {
      const m = computeMarginalCapacityValue(
        {
          day: activeDay,
          carriers: data.carriers,
          rateCards: data.rateCards,
          commitments: data.commitments,
          shipments: dayShipments,
          isPeakDay: true,
          capOverrides,
        },
        c.id,
        CONFIG.MARGINAL_CAPACITY_STEP,
      );
      map.set(c.id, m.perThousandValue);
    }
    return map;
  }, [data, activeDay, dayShipments, capOverrides]);

  const handleRun = async (publish: boolean) => {
    if (!activeDay) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await runAndSaveAllocation(store, me, activeDay, publish, capOverrides);
      setNotice(publish ? `Published allocation for ${activeDay}.` : `Saved draft allocation run for ${activeDay}.`);
      state.reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const costDelta = scenario && baseline ? Math.round((scenario.totalCost - baseline.totalCost) * 100) / 100 : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Weir"
        subtitle="Run and compare daily allocations, test capacity changes, and value +1,000 parcels of extra cap"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {shipDays.length > 1 && (
              <SegmentedControl
                label="Ship day"
                value={selectedDayIdx}
                onChange={(v) => {
                  setSelectedDayIdx(v);
                  setCapOverrides({});
                }}
                options={shipDays.map((d, i) => ({
                  value: String(i),
                  label: i === 0 ? `Today (${d.slice(5)})` : `Tomorrow (${d.slice(5)})`,
                }))}
              />
            )}
            <Button variant="secondary" disabled={busy || !me.isAdmin} onClick={() => handleRun(false)}>
              Save draft run
            </Button>
            <Button variant="primary" disabled={busy || !me.isAdmin} onClick={() => handleRun(true)}>
              Publish allocation
            </Button>
          </div>
        }
      />

      <InlineError error={actionError} />
      {notice && (
        <div className="rounded-lg border border-accent-6 bg-accent-2 px-3 py-2 text-sm text-accent-11">
          {notice}
        </div>
      )}

      <DataState state={state} isEmpty={() => !scenario}>
        {() =>
          scenario && baseline ? (
            <div className="space-y-6">
              <StatStrip>
                <Stat label="Scenario cost" value={`$${scenario.totalCost.toFixed(2)}`} />
                <Stat
                  label="Delta vs baseline"
                  value={`${costDelta <= 0 ? '-' : '+'}$${Math.abs(costDelta).toFixed(2)}`}
                  tone={costDelta < 0 ? 'ok' : costDelta > 0 ? 'warn' : 'neutral'}
                />
                <Stat label="Allocated" value={String(scenario.allocatedCount)} />
                <Stat
                  label="Exceptions"
                  value={String(scenario.exceptionCount)}
                  tone={scenario.exceptionCount > 0 ? 'warn' : 'ok'}
                />
              </StatStrip>

              <Section title="Capacity what-if & marginal value">
                <TableWrap>
                  <Table>
                    <thead>
                      <Tr>
                        <Th>Carrier</Th>
                        <Th>What-if hard cap</Th>
                        <Th numeric>Allocated</Th>
                        <Th numeric>Utilisation</Th>
                        <Th numeric>Overflow</Th>
                        <Th numeric>Value of +1,000 cap</Th>
                      </Tr>
                    </thead>
                    <tbody>
                      {scenario.carrierSummaries.map((c) => (
                        <Tr key={c.carrierId}>
                          <Td className="font-medium">{c.carrierName}</Td>
                          <Td>
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={Math.max(20, c.hardCap - 40)}
                                max={c.hardCap + 80}
                                step={5}
                                value={c.hardCap}
                                aria-label={`Weir cap ${c.carrierCode}`}
                                onChange={(e) =>
                                  setCapOverrides((prev) => ({ ...prev, [c.carrierId]: Number(e.target.value) }))
                                }
                                className="w-28 accent-accent-9"
                              />
                              <span className="font-mono text-xs">{c.hardCap}</span>
                            </div>
                          </Td>
                          <Td numeric>{c.allocatedCount}</Td>
                          <Td numeric>
                            <Badge tone={c.utilisation >= 0.995 ? 'bad' : c.utilisation >= 0.9 ? 'warn' : 'ok'}>
                              {Math.round(c.utilisation * 100)}%
                            </Badge>
                          </Td>
                          <Td numeric>{c.overflowCount}</Td>
                          <Td numeric>${(marginalValues.get(c.carrierId) ?? 0).toFixed(2)}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>
              </Section>

              <Section title="Recent allocation runs">
                <TableWrap>
                  <Table>
                    <thead>
                      <Tr>
                        <Th>Ship day</Th>
                        <Th>Status</Th>
                        <Th numeric>Total cost</Th>
                        <Th numeric>Exceptions</Th>
                        <Th>Created</Th>
                      </Tr>
                    </thead>
                    <tbody>
                      {(data?.runs ?? [])
                        .slice()
                        .reverse()
                        .map((r) => (
                          <Tr key={r.id}>
                            <Td className="font-mono">{toDayKey(r.day)}</Td>
                            <Td>
                              <Badge tone={r.published ? 'ok' : 'info'}>{r.published ? 'Published' : 'Draft'}</Badge>
                            </Td>
                            <Td numeric>${r.totalCost.toFixed(2)}</Td>
                            <Td numeric>{r.exceptionCount}</Td>
                            <Td className="text-xs text-muted">{r.createdAt.slice(0, 16).replace('T', ' ')}</Td>
                          </Tr>
                        ))}
                    </tbody>
                  </Table>
                </TableWrap>
              </Section>
            </div>
          ) : null
        }
      </DataState>
    </div>
  );
}
