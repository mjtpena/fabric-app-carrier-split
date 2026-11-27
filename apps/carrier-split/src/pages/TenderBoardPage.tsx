import { useCallback, useMemo, useState } from 'react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  DataState,
  Dialog,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Table,
  TableWrap,
  Td,
  Th,
  Tr,
} from '@x10/shared/ui';

import { buildManifestCsv, createShipment, loadWorkspace, tenderCarrierManifest } from '../domain/operations';
import { addBusinessDays, toDayKey } from '../domain/solver';
import type { Schema, ServiceLevel } from '../model';

export function TenderBoardPage() {
  const { store } = useApp<Schema>();
  const loader = useCallback(() => loadWorkspace(store), [store]);
  const state = useAsync(loader, [loader]);
  const data = state.data;

  const [csvPreview, setCsvPreview] = useState<{ code: string; csv: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [ref, setRef] = useState('');
  const [zone, setZone] = useState('3');
  const [weightKg, setWeightKg] = useState('2.4');
  const [service, setService] = useState<ServiceLevel>('ground');
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const shipDays = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.shipments.map((s) => toDayKey(s.shipDay)))).sort();
  }, [data]);
  const tomorrowKey = shipDays[1] ?? shipDays[0] ?? '';

  const manifestGroups = useMemo(() => {
    if (!data || !tomorrowKey) return [];
    return data.carriers.map((c) => {
      const items = data.shipments.filter(
        (s) => toDayKey(s.shipDay) === tomorrowKey && s.carrierId === c.id,
      );
      const tendered = items.filter((s) => s.status === 'tendered').length;
      const totalCost = items.reduce((a, s) => a + (s.cost ?? 0), 0);
      return { carrier: c, items, tendered, totalCost };
    });
  }, [data, tomorrowKey]);

  const handleTender = async (carrierId: string, code: string) => {
    setActionError(null);
    try {
      const count = await tenderCarrierManifest(store, carrierId, tomorrowKey);
      setNotice(`Tendered ${count} parcels to ${code}.`);
      state.reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleAddShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      const promiseBy = `${addBusinessDays(tomorrowKey, 3)}T00:00:00.000Z`;
      await createShipment(store, {
        ref,
        shipDay: `${tomorrowKey}T00:00:00.000Z`,
        zone: Number(zone),
        weightKg: Number(weightKg),
        service,
        promiseBy,
      });
      setRef('');
      setAddOpen(false);
      setNotice(`Added shipment ${ref.trim()} to ${tomorrowKey}.`);
      state.reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Tender board"
        subtitle={`Carrier manifests and CSV export for ${tomorrowKey}`}
        actions={
          <Button variant="primary" onClick={() => setAddOpen(true)}>
            Add shipment
          </Button>
        }
      />

      <InlineError error={actionError} />
      {notice && (
        <div className="rounded-lg border border-accent-6 bg-accent-2 px-3 py-2 text-sm text-accent-11">
          {notice}
        </div>
      )}

      <DataState state={state}>
        {() => (
          <div className="space-y-6">
            <Section title="Carrier manifests">
              <TableWrap>
                <Table>
                  <thead>
                    <Tr>
                      <Th>Carrier</Th>
                      <Th numeric>Parcels</Th>
                      <Th numeric>Tendered</Th>
                      <Th numeric>Manifest cost</Th>
                      <Th>Actions</Th>
                    </Tr>
                  </thead>
                  <tbody>
                    {manifestGroups.map((g) => (
                      <Tr key={g.carrier.id}>
                        <Td className="font-medium">
                          {g.carrier.name}{' '}
                          <span className="ml-1 font-mono text-xs text-muted">{g.carrier.code}</span>
                        </Td>
                        <Td numeric>{g.items.length}</Td>
                        <Td numeric>
                          <Badge tone={g.tendered === g.items.length && g.items.length > 0 ? 'ok' : 'info'}>
                            {g.tendered}/{g.items.length}
                          </Badge>
                        </Td>
                        <Td numeric>${g.totalCost.toFixed(2)}</Td>
                        <Td>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setCsvPreview({
                                  code: g.carrier.code,
                                  csv: buildManifestCsv(g.items, g.carrier.code),
                                })
                              }
                            >
                              Manifest CSV
                            </Button>
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={g.tendered === g.items.length || g.items.length === 0}
                              onClick={() => handleTender(g.carrier.id, g.carrier.code)}
                            >
                              Mark tendered
                            </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </Section>

            <Section title="Recent shipments">
              <TableWrap>
                <Table>
                  <thead>
                    <Tr>
                      <Th>Ref</Th>
                      <Th>Service</Th>
                      <Th numeric>Zone</Th>
                      <Th numeric>Weight</Th>
                      <Th>Status</Th>
                    </Tr>
                  </thead>
                  <tbody>
                    {(data?.shipments ?? [])
                      .filter((s) => toDayKey(s.shipDay) === tomorrowKey)
                      .slice(-12)
                      .reverse()
                      .map((s) => (
                        <Tr key={s.id}>
                          <Td className="font-mono text-xs">{s.ref}</Td>
                          <Td>{s.service}</Td>
                          <Td numeric>Z{s.zone}</Td>
                          <Td numeric>{s.weightKg.toFixed(1)} kg</Td>
                          <Td>
                            <Badge tone={s.status === 'exception' ? 'bad' : s.status === 'tendered' ? 'ok' : 'info'}>
                              {s.status}
                            </Badge>
                          </Td>
                        </Tr>
                      ))}
                  </tbody>
                </Table>
              </TableWrap>
            </Section>
          </div>
        )}
      </DataState>

      <Dialog open={!!csvPreview} onClose={() => setCsvPreview(null)} title={`${csvPreview?.code ?? ''} manifest CSV`}>
        <pre className="max-h-72 overflow-auto rounded-lg bg-bg p-3 font-mono text-xs text-fg">
          {csvPreview?.csv}
        </pre>
      </Dialog>

      <Dialog open={addOpen} onClose={() => setAddOpen(false)} title="Add shipment">
        <form onSubmit={handleAddShipment} className="space-y-4">
          <Field label="Shipment ref" htmlFor="ship-ref">
            <Input
              id="ship-ref"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="CS-9001"
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Zone (1–8)" htmlFor="ship-zone">
              <Input
                id="ship-zone"
                type="number"
                min={1}
                max={8}
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                required
              />
            </Field>
            <Field label="Weight (kg)" htmlFor="ship-weight">
              <Input
                id="ship-weight"
                type="number"
                step="0.1"
                min={0.1}
                max={15}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                required
              />
            </Field>
          </div>
          <Field label="Service" htmlFor="ship-service">
            <Select
              id="ship-service"
              value={service}
              onChange={(e) => setService(e.target.value as ServiceLevel)}
            >
              <option value="ground">Ground</option>
              <option value="express">Express</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create shipment
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
