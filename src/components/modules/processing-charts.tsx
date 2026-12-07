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
import type { ProcessingPortfolioData } from "@/components/modules/processing-manager-dashboard";
import { COLORS, STAGE_COLORS, Card, ChartTip, Empty, axisProps, taka } from "@/components/modules/chart-kit";
import styles from "./dashboard-charts.module.css";

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const legend = (value: string) => <span className={styles.legend}>{value}</span>;

function countBy<T>(items: T[], key: (item: T) => string) {
  const map = new Map<string, number>();
  for (const item of items) {
    const name = key(item).trim() || "Uncategorized";
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

/** Charts for the Processing Officer desk: everything is computed from the officer's own candidates. */
export function ProcessingCharts({ portfolio }: { portfolio: ProcessingPortfolioData }) {
  const mine = portfolio.myCandidates;
  const { metrics } = portfolio;

  const categories = countBy(mine, (c) => c.profession || "");
  const categoryData = categories.slice(0, 8).map((c) => ({ name: cut(c.name, 16), fullName: c.name, value: c.value }));
  const otherCategories = categories.slice(8).reduce((sum, c) => sum + c.value, 0);
  if (otherCategories > 0) categoryData.push({ name: "Others", fullName: "Other categories", value: otherCategories });

  const paid = mine.reduce((sum, c) => sum + (c.paid || 0), 0);
  const due = mine.reduce((sum, c) => sum + (c.dueAmount || 0), 0);
  const moneyData = [
    { name: "Collected", value: paid, color: COLORS.green },
    { name: "Remaining due", value: due, color: COLORS.red },
  ];
  const moneyTotal = paid + due;
  const collectedPct = moneyTotal > 0 ? Math.round((paid / moneyTotal) * 100) : 0;

  const stageData = [
    { name: "Passport", value: metrics.passportCount },
    { name: "Medical", value: metrics.medicalCount },
    { name: "Police", value: metrics.policeCount },
    { name: "MOFA", value: metrics.mofaCount },
    { name: "Visa", value: metrics.visaCount },
    { name: "Manpower", value: metrics.manpowerCount },
    { name: "Flight", value: metrics.flightCount },
    { name: "Completed", value: metrics.completedCount },
  ];
  const hasStages = stageData.some((item) => item.value > 0);

  const countryData = countBy(mine, (c) => c.country || "").slice(0, 8).map((c) => ({ name: cut(c.name, 14), fullName: c.name, value: c.value }));

  const agentCounts = countBy(mine, (c) => c.agentName || "Direct Walk-in");
  const agentData = agentCounts.slice(0, 8).map((a) => ({ name: cut(a.name, 18), fullName: a.name, value: a.value }));
  const otherAgents = agentCounts.slice(8).reduce((sum, a) => sum + a.value, 0);
  if (otherAgents > 0) agentData.push({ name: "Others", fullName: "Other agents", value: otherAgents });

  // Candidate intake: files that reached this desk in the last 14 days.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 14 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - 13 + index);
    return { key: day.toDateString(), label: day.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }), count: 0 };
  });
  for (const candidate of mine) {
    const when = candidate.openedAt || candidate.updatedAt;
    if (!when) continue;
    const slot = days.find((day) => day.key === new Date(when).toDateString());
    if (slot) slot.count++;
  }
  const intakeData = days.map(({ label, count }) => ({ label, count }));
  const intakeTotal = intakeData.reduce((sum, day) => sum + day.count, 0);

  const queueData = [
    { name: "My desk", value: mine.length },
    { name: "Incoming", value: portfolio.incomingTransfers.length },
    { name: "Transferred out", value: portfolio.outgoingTransfers.length },
    { name: "Unassigned pool", value: portfolio.poolCandidates.length },
  ];
  const hasQueue = queueData.some((item) => item.value > 0);

  return (
    <section className={styles.grid} aria-label="Desk analytics">
      <Card title="Candidate intake" subtitle={`${intakeTotal} new candidate${intakeTotal === 1 ? "" : "s"} on your desk in the last 14 days`} wide>
        {intakeTotal > 0 ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={intakeData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="deskIntakeFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.blue} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={COLORS.blue} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="label" {...axisProps} interval={1} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip content={<ChartTip />} />
                <Area type="monotone" dataKey="count" name="New candidates" stroke={COLORS.blue} strokeWidth={2.5} fill="url(#deskIntakeFill)" dot={{ r: 3, fill: COLORS.blue, strokeWidth: 0 }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No new candidates reached your desk in the last 14 days." />
        )}
      </Card>

      <Card title="My desk collections" subtitle="Collected vs remaining due on your files">
        {moneyTotal > 0 ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={moneyData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={3} stroke="none" cornerRadius={6}>
                  {moneyData.map((item) => <Cell key={item.name} fill={item.color} />)}
                </Pie>
                <Tooltip content={<ChartTip money />} />
                <Legend verticalAlign="bottom" iconType="circle" iconSize={8} formatter={legend} />
              </PieChart>
            </ResponsiveContainer>
            <div className={styles.donutCenter}>
              <b>{collectedPct}%</b>
              <span>collected</span>
              <small>{taka(paid)} of {taka(moneyTotal)}</small>
            </div>
          </div>
        ) : (
          <Empty text="No package value on your files yet." />
        )}
      </Card>

      <Card title="Candidates by agent" subtitle={`${mine.length} candidate${mine.length === 1 ? "" : "s"} on your desk, grouped by the agent who brought them`} wide>
        {agentData.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={agentData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Candidates" radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {agentData.map((_, index) => <Cell key={index} fill={STAGE_COLORS[index % STAGE_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No candidates on your desk yet." />
        )}
      </Card>

      <Card title="Desk queue" subtitle="Files on your desk and in transfer">
        {hasQueue ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={queueData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...axisProps} width={104} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Files" fill={COLORS.purple} radius={[0, 8, 8, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="Nothing on your desk or in transfer." />
        )}
      </Card>

      <Card title="Candidates by work category" subtitle={`${categories.length} work categor${categories.length === 1 ? "y" : "ies"} on your desk`} wide>
        {categoryData.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Candidates" radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {categoryData.map((_, index) => <Cell key={index} fill={STAGE_COLORS[index % STAGE_COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No candidates on your desk yet." />
        )}
      </Card>

      {countryData.length > 0 && (
        <Card title="Candidates by country" subtitle="Destinations of your files">
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={countryData} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis type="number" {...axisProps} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...axisProps} width={92} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Candidates" fill={COLORS.teal} radius={[0, 8, 8, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <Card title="Pipeline by stage" subtitle="Where your candidates are in processing" full>
        {hasStages ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} strokeDasharray="3 3" />
                <XAxis dataKey="name" {...axisProps} interval={0} />
                <YAxis {...axisProps} allowDecimals={false} />
                <Tooltip cursor={{ fill: "#f2f2f7" }} content={<ChartTip />} />
                <Bar dataKey="value" name="Candidates" fill={COLORS.blue} radius={[8, 8, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty text="No candidates in the processing pipeline yet." />
        )}
      </Card>
    </section>
  );
}
