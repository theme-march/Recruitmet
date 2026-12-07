"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardData } from "@/components/modules/dashboard";
import { FrontDeskCharts } from "@/components/modules/front-desk-charts";
import { COLORS, STAGE_COLORS, Card, ChartTip, Empty, axisProps, taka, takaFull } from "@/components/modules/chart-kit";
import styles from "./dashboard-charts.module.css";

export function DashboardCharts({ data }: { data: DashboardData }) {
  // Office Operations get their own lead-focused charts (no finance or staff data).
  if (data.isFrontDesk) return <FrontDeskCharts data={data} />;
  return <AdminCharts data={data} />;
}

function AdminCharts({ data }: { data: DashboardData }) {
  const { metrics } = data;
  const insights = data.adminInsights;
  const candidateIntakeTotal = insights?.dailyIntake.reduce((sum, day) => sum + day.candidates, 0) ?? 0;
  const paymentIntakeTotal = insights?.dailyIntake.reduce((sum, day) => sum + day.payments, 0) ?? 0;
  const agentCountData = (insights?.agentCandidateCounts ?? []).slice(0, 8).map((item) => ({ name: item.name.length > 16 ? `${item.name.slice(0, 15)}…` : item.name, fullName: item.name, value: item.count }));


  const MAX_CATEGORIES = 8;
  const categories = data.workCategoryCounts ?? [];
  const categoryData = categories.slice(0, MAX_CATEGORIES).map((item) => ({
    name: item.name.length > 16 ? `${item.name.slice(0, 15)}…` : item.name,
    fullName: item.name,
    value: item.count,
  }));
  const otherCount = categories.slice(MAX_CATEGORIES).reduce((sum, item) => sum + item.count, 0);
  if (otherCount > 0) categoryData.push({ name: "Others", fullName: "Other categories", value: otherCount });
  const hasStages = categoryData.length > 0;
  const totalCategorised = categories.reduce((sum, item) => sum + item.count, 0);

  const moneyData = [
    { name: "Collected", value: metrics.totalCollected, color: COLORS.green },
    { name: "Remaining due", value: metrics.totalDue, color: COLORS.red },
    ...(metrics.totalAdvance > 0 ? [{ name: "Advance", value: metrics.totalAdvance, color: COLORS.blue }] : []),
  ];
  const moneyTotal = metrics.totalCollected + metrics.totalDue;
  const hasMoney = moneyData.some((item) => item.value > 0);
  const collectedPct = moneyTotal > 0 ? Math.round((metrics.totalCollected / moneyTotal) * 100) : 0;

  const countryData = (data.activeCountries?.length
    ? data.activeCountries.map((c) => ({ name: c.name, inProcess: c.inProcessCount, completed: c.completedCount }))
    : [
        { name: "Saudi Arabia", inProcess: data.countryBreakdown.saudi.inProcess, completed: data.countryBreakdown.saudi.completed },
        { name: "Dubai", inProcess: data.countryBreakdown.dubai.inProcess, completed: data.countryBreakdown.dubai.completed },
        { name: "Other", inProcess: data.countryBreakdown.other.inProcess, completed: data.countryBreakdown.other.completed },
      ]
  ).filter((item) => item.inProcess + item.completed > 0);

  const agentData = (data.superAdminBreakdown?.agents ?? [])
    .filter((agent) => agent.totalCollected + agent.totalDue > 0)
    .sort((a, b) => b.totalCollected + b.totalDue - (a.totalCollected + a.totalDue))
    .slice(0, 6)
    .map((agent) => ({ name: agent.name.length > 14 ? `${agent.name.slice(0, 13)}…` : agent.name, collected: agent.totalCollected, due: agent.totalDue }));

  const staffData = (data.superAdminBreakdown?.managers ?? [])
    .filter((m) => m.assignedFilesCount > 0)
    .slice(0, 6)
    .map((m) => ({ name: m.name.length > 14 ? `${m.name.slice(0, 13)}…` : m.name, files: m.assignedFilesCount }));

  return (
    <section className={styles.grid} aria-label="Analytics">
      {insights && (
        <>
          <Card title="Candidate intake" subtitle={`${candidateIntakeTotal} new candidate${candidateIntakeTotal === 1 ? "" : "s"} in the last 14 days`} wide>
            {candidateIntakeTotal > 0 ? (
              <div className={styles.chart}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={insights.dailyIntake} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="adminCandidateFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={COLORS.blue} stopOpacity={0.28} />
                        <stop offset="100%" stopColor={COLORS.blue} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="label" {...axisProps} interval={1} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip content={<ChartTip />} />
                    <Area type="monotone" dataKey="candidates" name="New candidates" stroke={COLORS.blue} strokeWidth={2.5} fill="url(#adminCandidateFill)" dot={{ r: 3, fill: COLORS.blue, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty text="No new candidates in the last 14 days." />
            )}
          </Card>

          <Card title="Candidates by agent" subtitle="How many candidates each agent brought in">
            {agentCountData.length ? (
              <div className={styles.chart}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={agentCountData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" {...axisProps} width={100} />
                    <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                    <Bar dataKey="value" name="Candidates" radius={[0, 8, 8, 0]} maxBarSize={22}>
                      {agentCountData.map((_, index) => <Cell key={index} fill={STAGE_COLORS[index % STAGE_COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty text="No candidates have an agent yet." />
            )}
          </Card>

          <Card title="Payment intake" subtitle={`${takaFull(paymentIntakeTotal)} collected in the last 14 days`} wide full>
            {paymentIntakeTotal > 0 ? (
              <div className={styles.chart}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={insights.dailyIntake} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <defs>
                      <linearGradient id="adminPaymentFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={COLORS.green} stopOpacity={0.3} />
                        <stop offset="100%" stopColor={COLORS.green} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="label" {...axisProps} interval={1} />
                    <YAxis {...axisProps} tickFormatter={taka} />
                    <Tooltip content={<ChartTip money />} />
                    <Area type="monotone" dataKey="payments" name="Collected" stroke={COLORS.green} strokeWidth={2.5} fill="url(#adminPaymentFill)" dot={{ r: 3, fill: COLORS.green, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <Empty text="No payments collected in the last 14 days." />
            )}
          </Card>
        </>
      )}

      <Card title="Candidates by work category" subtitle={`${totalCategorised} candidate${totalCategorised === 1 ? "" : "s"} across ${categories.length} work categor${categories.length === 1 ? "y" : "ies"}`} wide>
        {hasStages ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Candidates" radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {categoryData.map((_, index) => (
                    <Cell key={index} fill={STAGE_COLORS[index % STAGE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No candidates with a work category yet." />
        )}
      </Card>

      <Card title="Collections" subtitle="Collected vs remaining due across all files">
        {hasMoney ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={moneyData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={moneyData.length > 1 ? 3 : 0} stroke="none" cornerRadius={6}>
                  {moneyData.map((item) => <Cell key={item.name} fill={item.color} />)}
                </Pie>
                <Tooltip content={<ChartTip money />} />
                <Legend verticalAlign="bottom" iconType="circle" iconSize={8} formatter={(value) => <span className={styles.legend}>{value}</span>} />
              </PieChart>
            </ResponsiveContainer>
            <div className={styles.donutCenter}>
              <b>{collectedPct}%</b>
              <span>collected</span>
              <small>{taka(metrics.totalCollected)} of {taka(moneyTotal)}</small>
            </div>
          </div>
        ) : (
          <Empty text="No package value recorded yet." />
        )}
      </Card>

      <div className={styles.bottomRow}>
      <Card title="Files by country" subtitle="In process vs completed per destination">
        {countryData.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={countryData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...axisProps} width={88} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Legend verticalAlign="bottom" iconType="circle" iconSize={8} formatter={(value) => <span className={styles.legend}>{value}</span>} />
                <Bar dataKey="inProcess" name="In process" stackId="a" fill={COLORS.blue} maxBarSize={22} />
                <Bar dataKey="completed" name="Completed" stackId="a" fill={COLORS.green} radius={[0, 8, 8, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No files in any country yet." />
        )}
      </Card>

      {agentData.length > 0 && (
        <Card title="Agent collections" subtitle="Collected vs due for the top agents">
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agentData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} tickFormatter={taka} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip money />} />
                <Legend verticalAlign="bottom" iconType="circle" iconSize={8} formatter={(value) => <span className={styles.legend}>{value}</span>} />
                <Bar dataKey="collected" name="Collected" fill={COLORS.green} radius={[6, 6, 0, 0]} maxBarSize={22} />
                <Bar dataKey="due" name="Due" fill={COLORS.red} radius={[6, 6, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {staffData.length > 0 && (
        <Card title="Staff workload" subtitle="Files handled by each processing manager">
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={staffData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...axisProps} width={96} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="files" name="Files" fill={COLORS.purple} radius={[0, 8, 8, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      </div>
    </section>
  );
}
