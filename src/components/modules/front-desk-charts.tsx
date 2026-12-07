"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardData } from "@/components/modules/dashboard";
import { COLORS, STAGE_COLORS, Card, ChartTip, Empty, axisProps } from "@/components/modules/chart-kit";
import styles from "./dashboard-charts.module.css";

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function top(items: Array<{ name: string; count: number }>, limit: number) {
  const shown = items.slice(0, limit).map((item) => ({ name: cut(item.name, 18), fullName: item.name, value: item.count }));
  const rest = items.slice(limit).reduce((sum, item) => sum + item.count, 0);
  if (rest > 0) shown.push({ name: "Others", fullName: "Others", value: rest });
  return shown;
}

/** Charts for Office Operations (front desk): built only from the leads and candidates this user registered. */
export function FrontDeskCharts({ data }: { data: DashboardData }) {
  const insights = data.frontDeskInsights;
  if (!insights) return null;

  const intakeTotal = insights.dailyIntake.reduce((sum, day) => sum + day.count, 0);
  const categoryData = top(insights.categoryCounts, 8);
  const countryData = top(insights.countryCounts, 8);
  const officerData = top(insights.officerCounts, 8);
  const totalLeads = insights.categoryCounts.reduce((sum, item) => sum + item.count, 0);
  const totalCandidates = insights.officerCounts.reduce((sum, item) => sum + item.count, 0);

  return (
    <section className={styles.grid} aria-label="Office operations analytics">
      <Card title="Lead intake" subtitle={`${intakeTotal} new lead${intakeTotal === 1 ? "" : "s"} you added in the last 14 days`} wide>
        {intakeTotal > 0 ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={insights.dailyIntake} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="intakeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.blue} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={COLORS.blue} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="label" {...axisProps} interval={1} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip content={<ChartTip />} />
                <Area type="monotone" dataKey="count" name="New leads" stroke={COLORS.blue} strokeWidth={2.5} fill="url(#intakeFill)" dot={{ r: 3, fill: COLORS.blue, strokeWidth: 0 }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="You have not added any leads in the last 14 days." />
        )}
      </Card>

      <Card title="Processing officers" subtitle={`${totalCandidates} candidate${totalCandidates === 1 ? "" : "s"} you added, by who processes them`}>
        {officerData.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={officerData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...axisProps} width={112} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Candidates" fill={COLORS.purple} radius={[0, 8, 8, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No candidates assigned to a processing officer yet." />
        )}
      </Card>

      <Card title="Leads by work category" subtitle={`${totalLeads} lead${totalLeads === 1 ? "" : "s"} you added, by the work they want`} wide>
        {categoryData.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Leads" radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {categoryData.map((_, index) => <Cell key={index} fill={STAGE_COLORS[index % STAGE_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No work categories recorded yet." />
        )}
      </Card>

      <Card title="Leads by country" subtitle="Where your leads want to go">
        {countryData.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={countryData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...axisProps} width={100} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Leads" fill={COLORS.teal} radius={[0, 8, 8, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No destination countries recorded yet." />
        )}
      </Card>
    </section>
  );
}
