import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAsync, usePolling } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  Legend,
  LensBar,
  SegmentedControl,
  StagePage,
  Table,
  TableWrap,
  Td,
  Th,
  TodayPanel,
  Tr,
  ViewAsSwitch,
  ViewToggle,
  useHotkeys,
  type TodayItem,
} from '@x10/shared/ui';

import { FrozenRiversStage, type RiverLens } from '../components/FrozenRiversStage';
import { CONFIG } from '../domain/config';
import { loadWorkspace } from '../domain/operations';
import { solveDailyAllocation, toDayKey } from '../domain/solver';
import type { Schema } from '../model';

const LENSES: { value: RiverLens; label: string }[] = [
  { value: 'cost', label: 'Cost / parcel' },
  { value: 'utilisation', label: 'Utilisation' },
  { value: 'late-risk', label: 'Late risk' },
  { value: 'share', label: 'Share' },
  { value: 'zone', label: 'Zone' },
];

const VIEW_AS_OPTIONS = [
  { value: 'planner', label: 'Logistics planner' },
  { value: 'lead', label: 'Shipping lead' },
];

export function HomePage() {
  const { store, me } = useApp<Schema>();
  const [view, setView] = useState<'stage' | 'list'>('stage');
  const [lens, setLens] = useState<RiverLens>('utilisation');
  const [viewAs, setViewAs] = useState<string>(me.isAdmin ? 'planner' : 'lead');
  const [selectedDayIdx, setSelectedDayIdx] = useState<string>('1');
  const [focusedCarrierId, setFocusedCarrierId] = useState<string | null>(null);
  const [capOverrides, setCapOverrides] = useState<Record<string, number>>({});

  const loader = useCallback(() => loadWorkspace(store), [store]);
  const state = useAsync(loader, [loader]);
  usePolling(state.reload, 5000);
  const data = state.data;

  const shipDays = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    for (const s of data.shipments) set.add(toDayKey(s.shipDay));
    return Array.from(set).sort();
  }, [data]);

  const activeDay = shipDays[Number(selectedDayIdx)] ?? shipDays[0] ?? '';
  const prevDay = shipDays[0] ?? '';

  const baseline = useMemo(() => {
    if (!data || !activeDay) return null;
    const dayShipments = data.shipments.filter((s) => toDayKey(s.shipDay) === activeDay);
    return solveDailyAllocation({
      day: activeDay,
      carriers: data.carriers,
      rateCards: data.rateCards,
      commitments: data.commitments,
      shipments: dayShipments,
      isPeakDay: true,
    });
  }, [data, activeDay]);

  const activeAllocation = useMemo(() => {
    if (!data || !activeDay) return null;
    const dayShipments = data.shipments.filter((s) => toDayKey(s.shipDay) === activeDay);
    return solveDailyAllocation({
      day: activeDay,
      carriers: data.carriers,
      rateCards: data.rateCards,
      commitments: data.commitments,
      shipments: dayShipments,
      isPeakDay: true,
      capOverrides,
    });
  }, [data, activeDay, capOverrides]);

  const prevAllocation = useMemo(() => {
    if (!data || !prevDay || prevDay === activeDay) return null;
    const dayShipments = data.shipments.filter((s) => toDayKey(s.shipDay) === prevDay);
    return solveDailyAllocation({
      day: prevDay,
      carriers: data.carriers,
      rateCards: data.rateCards,
      commitments: data.commitments,
      shipments: dayShipments,
      isPeakDay: true,
    });
  }, [data, prevDay, activeDay]);

  useHotkeys({
    escape: () => setFocusedCarrierId(null),
  });

  const todayItems: TodayItem[] = useMemo(() => {
    if (!activeAllocation) return [];
    const items: TodayItem[] = [];

    for (const s of activeAllocation.carrierSummaries) {
      if (s.utilisation >= CONFIG.HIGH_UTILISATION_ALERT) {
        items.push({
          id: `cap-${s.carrierId}`,
          title: `${s.carrierName} at ${Math.round(s.utilisation * 100)}% of cap`,
          meta: `${s.allocatedCount}/${s.hardCap} pkgs · ${s.overflowCount} overflow`,
          severity: s.utilisation >= 0.995 ? 'bad' : 'warn',
          value: `${Math.round(s.utilisation * 100)}%`,
        });
      }
    }

    if (activeAllocation.exceptionCount > 0) {
      const fixable = activeAllocation.exceptions.filter((e) => e.expressUpgrade !== null).length;
      items.push({
        id: 'exceptions',
        title: `${activeAllocation.exceptionCount} exception shipments`,
        meta: `${fixable} fixable by express upgrade`,
        severity: 'warn',
        value: String(activeAllocation.exceptionCount),
      });
    }

    if (prevAllocation) {
      const diff = activeAllocation.totalCost - prevAllocation.totalCost;
      items.push({
        id: 'cost-vs-prev',
        title: `Cost ${diff >= 0 ? '+' : '-'}$${Math.abs(diff).toFixed(2)} vs prior day`,
        meta: `$${activeAllocation.totalCost.toFixed(2)} across ${activeAllocation.allocatedCount} pkgs`,
        severity: diff > 0 ? 'warn' : 'ok',
        value: `$${activeAllocation.totalCost.toFixed(0)}`,
      });
    }

    const nextTierCandidate = activeAllocation.carrierSummaries
      .map((s) => {
        const nextTier = CONFIG.VOLUME_TIERS.find((t) => t > s.allocatedCount);
        return nextTier ? { s, gap: nextTier - s.allocatedCount, nextTier } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.gap - b.gap)[0];

    if (nextTierCandidate) {
      items.push({
        id: `tier-${nextTierCandidate.s.carrierId}`,
        title: `${nextTierCandidate.s.carrierCode}: ${nextTierCandidate.gap} pkgs to ${nextTierCandidate.nextTier}-tier`,
        meta: `Current volume ${nextTierCandidate.s.allocatedCount} pkgs`,
        severity: 'info',
        value: `${nextTierCandidate.gap}`,
      });
    }

    return items.slice(0, 5);
  }, [activeAllocation, prevAllocation]);

  const handleTodaySelect = (item: TodayItem) => {
    const id = item.id;
    if (id.startsWith('cap-') || id.startsWith('tier-')) {
      const cid = id.replace(/^(cap-|tier-)/, '');
      setFocusedCarrierId((prev) => (prev === cid ? null : cid));
    } else if (id === 'exceptions') {
      setLens('late-risk');
      const riskCarrier = activeAllocation?.carrierSummaries.find((c) => c.atRiskCount > 0);
      if (riskCarrier) setFocusedCarrierId(riskCarrier.carrierId);
    } else {
      setLens('cost');
    }
  };

  const handleCapChange = (carrierId: string, newCap: number) => {
    setCapOverrides((prev) => ({ ...prev, [carrierId]: newCap }));
  };

  const legendItems = [
    { label: 'River width = allocated parcels', color: 'var(--accent-9)' },
    { label: 'Bank ice = % of hard cap', color: '#7dd3fc' },
    { label: 'Copper channel = overflow surcharge', color: '#d97706' },
    { label: 'Lantern = promise at risk', color: '#f59e0b' },
  ];

  const hasOverrides = Object.keys(capOverrides).length > 0;

  return (
    <DataState state={state} isEmpty={() => !activeAllocation}>
      {() =>
        activeAllocation && baseline ? (
          <StagePage
            label="Frozen rivers allocation stage"
            view={view}
            title="The Frozen Rivers"
            meta={`${activeDay} · ${activeAllocation.allocatedCount} allocated · ${activeAllocation.exceptionCount} exceptions · $${activeAllocation.totalCost.toFixed(2)}`}
            breadcrumb={[
              { label: 'Rivers', onClick: () => setFocusedCarrierId(null) },
              ...(focusedCarrierId
                ? [
                    {
                      label:
                        activeAllocation.carrierSummaries.find((c) => c.carrierId === focusedCarrierId)?.carrierName ??
                        'Carrier',
                    },
                  ]
                : []),
            ]}
            topRight={
              <div className="flex flex-wrap items-center gap-2">
                {shipDays.length > 1 && (
                  <SegmentedControl
                    label="Ship day"
                    glass={view === 'stage'}
                    value={selectedDayIdx}
                    onChange={(v) => {
                      setSelectedDayIdx(v);
                      setCapOverrides({});
                      setFocusedCarrierId(null);
                    }}
                    options={shipDays.map((d, i) => ({
                      value: String(i),
                      label: i === 0 ? `Today (${d.slice(5)})` : `Tomorrow (${d.slice(5)})`,
                    }))}
                  />
                )}
                {hasOverrides && (
                  <Button size="sm" variant="secondary" onClick={() => setCapOverrides({})}>
                    Reset what-if
                  </Button>
                )}
                <ViewToggle value={view} onChange={setView} stageLabel="Rivers" glass={view === 'stage'} />
              </div>
            }
            lenses={<LensBar lenses={LENSES} value={lens} onChange={(v) => setLens(v as RiverLens)} />}
            legend={<Legend title="River key" items={legendItems} collapsible defaultOpen={false} />}
            bottomRight={<ViewAsSwitch options={VIEW_AS_OPTIONS} value={viewAs} onChange={setViewAs} />}
            side={
              <TodayPanel
                bare
                items={todayItems}
                activeId={focusedCarrierId ? `cap-${focusedCarrierId}` : undefined}
                onSelect={handleTodaySelect}
              />
            }
            sideCount={todayItems.length}
            stage={
              <FrozenRiversStage
                summaries={activeAllocation.carrierSummaries}
                lens={lens}
                focusedCarrierId={focusedCarrierId}
                onSelectCarrier={(cid) => setFocusedCarrierId((prev) => (prev === cid ? null : cid))}
                onChangeCap={handleCapChange}
                canAdjustCap={viewAs === 'planner'}
                totalCost={activeAllocation.totalCost}
                baselineCost={baseline.totalCost}
                dayLabel={activeDay}
              />
            }
            list={
              <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6" data-testid="allocation-list-view">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-fg">Carrier allocation ({activeDay})</h2>
                  <Link to="/upgrades" className="text-sm font-medium text-accent-11 hover:underline">
                    Open Upgrade desk →
                  </Link>
                </div>
                <TableWrap>
                  <Table>
                    <thead>
                      <Tr>
                        <Th>Carrier</Th>
                        <Th numeric>Allocated</Th>
                        <Th numeric>Hard cap</Th>
                        <Th numeric>Utilisation</Th>
                        <Th numeric>Overflow</Th>
                        <Th numeric>Share</Th>
                        <Th numeric>Avg cost</Th>
                        <Th numeric>Total cost</Th>
                      </Tr>
                    </thead>
                    <tbody>
                      {activeAllocation.carrierSummaries.map((c) => (
                        <Tr key={c.carrierId} data-testid={`list-row-${c.carrierCode}`}>
                          <Td className="font-medium">
                            {c.carrierName} <span className="ml-1 font-mono text-xs text-muted">{c.carrierCode}</span>
                          </Td>
                          <Td numeric data-testid={`list-count-${c.carrierCode}`}>{c.allocatedCount}</Td>
                          <Td numeric>{c.hardCap}</Td>
                          <Td numeric>
                            <Badge tone={c.utilisation >= 0.995 ? 'bad' : c.utilisation >= 0.9 ? 'warn' : 'ok'}>
                              {Math.round(c.utilisation * 100)}%
                            </Badge>
                          </Td>
                          <Td numeric>{c.overflowCount}</Td>
                          <Td numeric>{Math.round(c.share * 100)}%</Td>
                          <Td numeric>${c.avgCost.toFixed(2)}</Td>
                          <Td numeric>${c.totalCost.toFixed(2)}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>

                {activeAllocation.exceptions.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-fg">
                      Exceptions ({activeAllocation.exceptions.length})
                    </h3>
                    <TableWrap>
                      <Table>
                        <thead>
                          <Tr>
                            <Th>Shipment</Th>
                            <Th>Cheapest late</Th>
                            <Th numeric>Late cost</Th>
                            <Th>Express upgrade</Th>
                            <Th numeric>Upgrade delta</Th>
                          </Tr>
                        </thead>
                        <tbody>
                          {activeAllocation.exceptions.map((ex) => {
                            const s = data?.shipments.find((sh) => sh.id === ex.shipmentId);
                            return (
                              <Tr key={ex.shipmentId}>
                                <Td className="font-mono text-xs">{s?.ref ?? ex.shipmentId}</Td>
                                <Td>
                                  {ex.cheapestLate
                                    ? `${ex.cheapestLate.carrierCode} (+${ex.cheapestLate.lateDays}d)`
                                    : 'None'}
                                </Td>
                                <Td numeric>{ex.cheapestLate ? `$${ex.cheapestLate.cost.toFixed(2)}` : '—'}</Td>
                                <Td>
                                  {ex.expressUpgrade ? (
                                    <Badge tone="info">{ex.expressUpgrade.carrierCode} Express</Badge>
                                  ) : (
                                    <span className="text-muted">Not reachable</span>
                                  )}
                                </Td>
                                <Td numeric>
                                  {ex.expressUpgrade ? `+$${ex.expressUpgrade.costDelta.toFixed(2)}` : '—'}
                                </Td>
                              </Tr>
                            );
                          })}
                        </tbody>
                      </Table>
                    </TableWrap>
                  </div>
                )}
              </div>
            }
          />
        ) : null
      }
    </DataState>
  );
}
