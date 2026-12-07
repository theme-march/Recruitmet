"use client";

import styles from "./dashboard-charts.module.css";

export const COLORS = {
  blue: "#007aff",
  green: "#34c759",
  orange: "#ff9500",
  red: "#ff3b30",
  purple: "#5856d6",
  teal: "#32ade6",
  grid: "#e5e5ea",
  text: "#8e8e93",
};
export const STAGE_COLORS = [COLORS.purple, COLORS.blue, COLORS.teal, COLORS.green, COLORS.orange, "#ff2d55", "#af52de", COLORS.blue];

export const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-US");
export const taka = (value: number) => `৳${compact.format(value)}`;
export const takaFull = (value: number) => `৳${full.format(value)}`;

export const axisProps = { tick: { fill: COLORS.text, fontSize: 11 }, axisLine: false, tickLine: false } as const;

type TipEntry = { name?: string | number; value?: number | string; color?: string; payload?: { fill?: string; fullName?: string } };
export function ChartTip({ active, payload, label, money }: { active?: boolean; payload?: TipEntry[]; label?: string | number; money?: boolean }) {
  if (!active || !payload?.length) return null;
  const title = payload[0]?.payload?.fullName ?? label;
  return (
    <div className={styles.tip}>
      {title !== undefined && title !== "" && <b>{title}</b>}
      {payload.map((entry, index) => (
        <div key={index}>
          <i style={{ background: entry.color || entry.payload?.fill }} />
          <span>{entry.name}</span>
          <strong>{money ? takaFull(Number(entry.value)) : full.format(Number(entry.value))}</strong>
        </div>
      ))}
    </div>
  );
}

export function Card({ title, subtitle, children, wide = false, full = false }: { title: string; subtitle: string; children: React.ReactNode; wide?: boolean; full?: boolean }) {
  return (
    <article className={`${styles.card} ${wide ? styles.wide : ""} ${full ? styles.full : ""}`}>
      <header>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </header>
      {children}
    </article>
  );
}

export const Empty = ({ text }: { text: string }) => <div className={styles.empty}>{text}</div>;

