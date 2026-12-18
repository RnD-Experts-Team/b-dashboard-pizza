"use client";

import { V1Section } from "@/components/dashboard-v1/v1-section";
import type { V1Span } from "@/components/dashboard-v1/v1-card";
import { SectionSlot } from "@/components/business-reports/section-slot";
import { useReport, useSection } from "@/components/business-reports/report-context";
import { BrCashControlCard } from "@/components/business-reports/cards/finance/br-cash-control";
import { BrTransfersCard } from "@/components/business-reports/cards/finance/br-transfers";
import { BrMoneyOwedCard } from "@/components/business-reports/cards/finance/br-money-owed";
import { BrMaintenanceCostsCard } from "@/components/business-reports/cards/finance/br-maintenance-costs";

const HALF: V1Span = 2;
const CASH_SPANS: V1Span[] = [1];
const TRANSFER_SPANS: V1Span[] = [1];
const MONEY_OWED_SPANS: V1Span[] = [HALF];
const MAINTENANCE_SPANS: V1Span[] = [HALF];

/** Finance & Cash over the range: cash control (sales), transfers (operations), money owed (Data, Perfect Day reports), maintenance costs. */
export function FinanceSection() {
  const { rangeLabel } = useReport();
  const sales = useSection("sales");
  const operations = useSection("operations");
  const moneyOwed = useSection("moneyOwed");
  const maintenanceCosts = useSection("maintenanceCosts");

  return (
    <V1Section category="finance" weekLabel={rangeLabel} gridClassName="gap-[7px]">
      <SectionSlot state={sales} spans={CASH_SPANS} label="Sales (cash control)">
        {(data) => <BrCashControlCard data={data} />}
      </SectionSlot>
      <SectionSlot state={operations} spans={TRANSFER_SPANS} label="Operations (transfers)">
        {(data) => <BrTransfersCard data={data} />}
      </SectionSlot>
      <SectionSlot state={moneyOwed} spans={MONEY_OWED_SPANS} label="Money owed">
        {(data) => <BrMoneyOwedCard data={data} />}
      </SectionSlot>
      <SectionSlot state={maintenanceCosts} spans={MAINTENANCE_SPANS} label="Maintenance costs">
        {(data) => <BrMaintenanceCostsCard data={data} />}
      </SectionSlot>
    </V1Section>
  );
}
