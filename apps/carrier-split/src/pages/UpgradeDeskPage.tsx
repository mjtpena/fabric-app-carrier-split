import { useCallback, useMemo, useState } from 'react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  EmptyState,
  InlineError,
  PageHeader,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  Th,
  Tr,
} from '@x10/shared/ui';

import { loadWorkspace, resolveException } from '../domain/operations';
import { priceExceptionShipment, toDayKey } from '../domain/solver';
import type { Schema } from '../model';

export function UpgradeDeskPage() {
  const { store, me } = useApp<Schema>();
  const loader = useCallback(() => loadWorkspace(store), [store]);
  const state = useAsync(loader, [loader]);
  const data = state.data;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const exceptionRows = useMemo(() => {
    if (!data) return [];
    return data.shipments
      .filter((s) => s.status === 'exception')
      .map((s) => ({
        shipment: s,
        pricing: priceExceptionShipment(s, data.carriers, data.rateCards, true),
      }));
  }, [data]);

  const fixableCount = exceptionRows.filter((r) => r.pricing.expressUpgrade !== null).length;

  const handleDecision = async (shipmentId: string, decision: 'express-upgrade' | 'accept-late') => {
    setBusyId(shipmentId);
    setActionError(null);
    try {
      await resolveException(store, me, shipmentId, decision);
      state.reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Upgrade desk"
        subtitle="Shipments with no feasible carrier under their requested service — approve express upgrades or accept lateness"
      />
      <InlineError error={actionError} />

      <DataState
        state={state}
        isEmpty={() => exceptionRows.length === 0}
        empty={
          <EmptyState title="No open exceptions">
            Every shipment meets its delivery promise under current carrier commitments.
          </EmptyState>
        }
      >
        {() => (
          <div className="space-y-6">
            <StatStrip>
              <Stat label="Open exceptions" value={String(exceptionRows.length)} tone="warn" />
              <Stat label="Fixable by express" value={String(fixableCount)} tone="info" />
              <Stat label="Late-only" value={String(exceptionRows.length - fixableCount)} />
            </StatStrip>

            <TableWrap>
              <Table>
                <thead>
                  <Tr>
                    <Th>Shipment</Th>
                    <Th>Promise</Th>
                    <Th numeric>Zone / Wt</Th>
                    <Th>Cheapest late</Th>
                    <Th>Express upgrade</Th>
                    <Th numeric>Upgrade delta</Th>
                    <Th>Decision</Th>
                  </Tr>
                </thead>
                <tbody>
                  {exceptionRows.map(({ shipment: s, pricing }) => (
                    <Tr key={s.id} data-testid={`exception-row-${s.ref}`}>
                      <Td className="font-mono text-xs font-medium">{s.ref}</Td>
                      <Td className="font-mono text-xs">{toDayKey(s.promiseBy)}</Td>
                      <Td numeric>
                        Z{s.zone} · {s.weightKg.toFixed(1)}kg
                      </Td>
                      <Td>
                        {pricing.cheapestLate ? (
                          <span>
                            {pricing.cheapestLate.carrierCode}{' '}
                            <span className="font-mono text-xs text-muted">
                              ${pricing.cheapestLate.cost.toFixed(2)} (+{pricing.cheapestLate.lateDays}d)
                            </span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </Td>
                      <Td>
                        {pricing.expressUpgrade ? (
                          <Badge tone="info">
                            {pricing.expressUpgrade.carrierCode} ${pricing.expressUpgrade.cost.toFixed(2)}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted">Unreachable</span>
                        )}
                      </Td>
                      <Td numeric>
                        {pricing.expressUpgrade ? `+$${pricing.expressUpgrade.costDelta.toFixed(2)}` : '—'}
                      </Td>
                      <Td>
                        <div className="flex flex-wrap gap-2">
                          {pricing.expressUpgrade && (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busyId === s.id || !me.isAdmin}
                              onClick={() => handleDecision(s.id, 'express-upgrade')}
                            >
                              Approve express
                            </Button>
                          )}
                          {pricing.cheapestLate && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId === s.id || !me.isAdmin}
                              onClick={() => handleDecision(s.id, 'accept-late')}
                            >
                              Accept late
                            </Button>
                          )}
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </div>
        )}
      </DataState>
    </div>
  );
}
