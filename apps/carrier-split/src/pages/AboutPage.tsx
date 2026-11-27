import { PageHeader, Section, Table, TableWrap, Td, Th, Tr } from '@x10/shared/ui';

import { CONFIG } from '../domain/config';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="About Carrier Split"
        meta="Daily parcel allocation across contracted carrier caps, overflow surcharges, and delivery promises"
      />

      <Section title="What it solves">
        <p className="text-sm leading-relaxed text-fg">
          Peak parcel volume exceeds the contracted capacity of the cheapest carrier. Routing everything to carrier A
          until it caps triggers overflow surcharges and dumps a last-minute surge onto carrier B that it cannot deliver
          on time. Carrier Split solves each ship day as a min-cost flow problem so every delivery promise is met at the
          lowest total cost while respecting hard caps and concentration limits.
        </p>
      </Section>

      <Section title="Rules & thresholds (config.ts)">
        <TableWrap>
          <Table>
            <thead>
              <Tr>
                <Th>Rule</Th>
                <Th>Threshold / formula</Th>
              </Tr>
            </thead>
            <tbody>
              <Tr>
                <Td className="font-medium">Parcel cost</Td>
                <Td className="font-mono text-xs">
                  (baseRate + peakSurcharge) × (1 + fuelPct) + overflowSurcharge past softCap
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Transit feasibility</Td>
                <Td className="font-mono text-xs">
                  shipDay + transitDays business days ≤ promiseBy (Sundays &amp; {CONFIG.CARRIER_HOLIDAYS_MMDD.join(', ')} skipped)
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Concentration limit</Td>
                <Td className="font-mono text-xs">
                  MAX_SHARE = {Math.round(CONFIG.MAX_SHARE * 100)}% unless other carriers&apos; feasible capacity is exhausted
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">High-utilisation alert</Td>
                <Td className="font-mono text-xs">
                  {Math.round(CONFIG.HIGH_UTILISATION_ALERT * 100)}% of hardCap surfaces in Today panel
                </Td>
              </Tr>
              <Tr>
                <Td className="font-medium">Marginal capacity valuation</Td>
                <Td className="font-mono text-xs">+{CONFIG.MARGINAL_CAPACITY_STEP.toLocaleString()} parcels/day</Td>
              </Tr>
            </tbody>
          </Table>
        </TableWrap>
      </Section>

      <Section title="Notice">
        <p className="text-sm text-muted">
          Carrier Split supports daily parcel allocation planning and what-if analysis. Rate cards, surcharges, and
          holiday calendars are illustrative; verify against signed carrier agreements before tendering freight.
        </p>
      </Section>
    </div>
  );
}
