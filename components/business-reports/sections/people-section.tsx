"use client";

import { V1Section } from "@/components/dashboard-v1/v1-section";
import type { V1Span } from "@/components/dashboard-v1/v1-card";
import { useReport, useSection } from "@/components/business-reports/report-context";
import { SectionSlot } from "@/components/business-reports/section-slot";
import { BrLaborSummary } from "@/components/business-reports/cards/people/br-labor-summary";
import { BrHeadcount } from "@/components/business-reports/cards/people/br-headcount";
import { BrTenure } from "@/components/business-reports/cards/people/br-tenure";
import { BrTurnover } from "@/components/business-reports/cards/people/br-turnover";
import { BrLaborPerformance } from "@/components/business-reports/cards/people/br-labor-performance";
import { BrOvertime } from "@/components/business-reports/cards/people/br-overtime";
import { BrLaborTrend } from "@/components/business-reports/cards/people/br-labor-trend";
import { BrPaySummary } from "@/components/business-reports/cards/people/br-pay-summary";
import { BrBirthdays } from "@/components/business-reports/cards/people/br-birthdays";
import { BrRoster } from "@/components/business-reports/cards/people/br-roster";
import { BrRatings } from "@/components/business-reports/cards/people/br-ratings";
import { BrSkillsCoverage } from "@/components/business-reports/cards/people/br-skills-coverage";

/* ──────────────────────────────────────────────────────────────────────────
 *  People & Labor — the Labor report (Hiring), the skills ratings
 *  (Operations, a snapshot) and the shift ratings (Data) for every loaded store
 *  over the range. Each source loads on its own.
 *
 *  Rows: Labor Summary | Headcount · Tenure (2) · Pay (the taller row) |
 *  Turnover · Labor & Performance | Overtime · Weekly Trend | Roster |
 *  Skills · Shift ratings | Birthdays.
 * ────────────────────────────────────────────────────────────────────────── */

/** The spans of the labor cards below, in order (skeletons match them). */
const FULL: V1Span = 4;
const HALF: V1Span = 2;
const QUARTER: V1Span = 1;
const LABOR_SPANS: V1Span[] = [FULL, QUARTER, HALF, QUARTER, HALF, HALF, HALF, HALF, FULL];
const SKILLS_SPANS: V1Span[] = [HALF];
const RATINGS_SPANS: V1Span[] = [FULL];
const LABOR_TAIL_SPANS: V1Span[] = [HALF];

export function PeopleSection() {
  const { rangeLabel } = useReport();
  const labor = useSection("labor");
  const skills = useSection("skills");
  // The Data service's "debriefs" section carries the shift `ratings` (contract §3).
  const ratings = useSection("debriefs");

  return (
    <V1Section category="people" weekLabel={rangeLabel} gridClassName="gap-[7px]">
      <SectionSlot state={labor} spans={LABOR_SPANS} label="Labor report">
        {(data) => (
          <>
            <BrLaborSummary data={data} />
            <BrHeadcount data={data} />
            <BrTenure data={data} />
            <BrPaySummary data={data} />
            <BrTurnover data={data} />
            <BrLaborPerformance data={data} />
            <BrOvertime data={data} />
            <BrLaborTrend data={data} />
            <BrRoster data={data} />
          </>
        )}
      </SectionSlot>
      <SectionSlot state={skills} spans={SKILLS_SPANS} label="Employee skills">
        {(data) => <BrSkillsCoverage data={data} />}
      </SectionSlot>
      <SectionSlot state={ratings} spans={RATINGS_SPANS} label="Shift ratings">
        {(data) => <BrRatings data={data} />}
      </SectionSlot>
      {/* A failed labor load is already reported by the first labor slot. */}
      {!labor.error && (
        <SectionSlot state={labor} spans={LABOR_TAIL_SPANS} label="Labor report">
          {(data) => <BrBirthdays data={data} />}
        </SectionSlot>
      )}
    </V1Section>
  );
}
