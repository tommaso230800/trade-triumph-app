import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface DashRevenueChartProps {
  data: { mese: string; curr: number; prev: number }[];
  currentMonthIndex: number;
  yearCurr: number;
  yearPrev: number;
}

const formatNumberIT = (value: number) =>
  Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * Andamento fatturato anno corrente (area morbida) vs anno precedente (linea).
 * I mesi futuri restano null così la linea si interrompe invece di crollare a 0.
 * Il mese in corso (parziale, non ancora chiuso) è staccato dal resto della
 * serie: tratto tratteggiato più chiaro, per non farlo sembrare un mese
 * completo al pari degli altri — stessa convenzione già usata nei grafici
 * Provvigioni e KPI.
 */
export function DashRevenueChart({ data, currentMonthIndex, yearCurr, yearPrev }: DashRevenueChartProps) {
  const chartData = data.map((d, i) => ({
    ...d,
    currChiuso: i < currentMonthIndex ? d.curr : null,
    currInCorso: i === currentMonthIndex - 1 || i === currentMonthIndex ? d.curr : null,
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <ComposedChart data={chartData} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="dashRevenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--scatto-accent))" stopOpacity={0.12} className="panel:[stop-opacity:0.35]" />
            <stop offset="100%" stopColor="hsl(var(--scatto-accent))" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--scatto-line))" vertical={false} />
        <XAxis
          dataKey="mese"
          stroke="hsl(var(--scatto-muted))"
          fontSize={11}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          // Tutti i 12 mesi sempre in asse, anche quelli a zero (prima "Feb" spariva).
          interval={0}
          tick={{ fontSize: 10 }}
          padding={{ left: 10, right: 10 }}
        />
        <YAxis hide domain={[0, (max: number) => max * 1.15]} />
        <Tooltip
          cursor={{ stroke: "hsl(var(--scatto-line))" }}
          contentStyle={{
            backgroundColor: "hsl(var(--scatto-surface))",
            border: "1px solid hsl(var(--scatto-line))",
            borderRadius: "14px",
            boxShadow: "0 12px 32px -16px hsl(225 18% 9% / 0.35)",
            fontSize: 12,
          }}
          labelStyle={{ color: "hsl(var(--scatto-ink))", fontWeight: 700 }}
          labelFormatter={(label, payload) => {
            const isCurrent = payload?.[0]?.payload && chartData[currentMonthIndex]?.mese === label;
            return isCurrent ? `${label} · in corso` : label;
          }}
          formatter={(value: number, name: string) => {
            if (name === "prev") return [`${yearPrev}: ${formatNumberIT(value)} €`, ""];
            return [`${yearCurr}: ${formatNumberIT(value)} €`, ""];
          }}
          separator=""
        />
        <Line
          type="monotone"
          dataKey="prev"
          stroke="hsl(var(--scatto-muted) / 0.6)"
          strokeWidth={2}
          dot={false}
          activeDot={false}
        />
        <Area
          type="monotone"
          dataKey="currChiuso"
          stroke="hsl(var(--scatto-accent))"
          strokeWidth={2.6}
          fill="url(#dashRevenueFill)"
          dot={false}
          connectNulls={false}
          activeDot={{
            r: 5,
            fill: "hsl(var(--scatto-ink))",
            strokeWidth: 6,
            stroke: "hsl(var(--scatto-ink) / 0.2)",
          }}
        />
        <Line
          type="monotone"
          dataKey="currInCorso"
          stroke="hsl(var(--scatto-ink) / 0.5)"
          strokeWidth={2.6}
          strokeDasharray="5 4"
          dot={{ r: 3.5, fill: "hsl(var(--scatto-surface))", stroke: "hsl(var(--scatto-ink) / 0.6)", strokeWidth: 2 }}
          connectNulls
          activeDot={{ r: 5, fill: "hsl(var(--scatto-accent))", strokeWidth: 0 }}
          legendType="none"
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
