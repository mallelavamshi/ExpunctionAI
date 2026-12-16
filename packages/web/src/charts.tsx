import type { Step } from "./homeData.ts";
import { addDays, monthDay, type Day } from "./lib.ts";

const INK_2 = "#3a3f4c";
const MUTED = "#6b7183";
const LINE = "#e4e7ee";
const AXIS = "#cfd4de";
const WARN = "#b45309";

const mmmD = (d: Day) => {
  const { month, day } = monthDay(d);
  return `${month} ${day}`;
};
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Small trend line for a tile; stepped for counts that jump, flat when there is nothing to show. */
export function Sparkline({ values, color, step = false }: { values: number[]; color: string; step?: boolean }) {
  const W = 120, H = 36, PAD = 3;
  const lo = Math.min(...values), hi = Math.max(...values);
  const flat = values.length < 2 || lo === hi;
  const pts = flat
    ? [[0, H - PAD - 8], [W, H - PAD - 8]]
    : values.map((v, i) => [(i / (values.length - 1)) * W, H - PAD - ((v - lo) / (hi - lo)) * (H - 2 * PAD)]);
  const line = pts
    .map(([x, y], i) => {
      if (i === 0) return `M${r1(x!)} ${r1(y!)}`;
      return step ? `H${r1(x!)} V${r1(y!)}` : `L${r1(x!)} ${r1(y!)}`;
    })
    .join(" ");
  const label = flat ? `Trend: flat at ${values[0] ?? 0}` : `Trend from ${values[0]} to ${values.at(-1)}`;
  return (
    <svg className="spark" role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width="100%" preserveAspectRatio="none">
      <path d={`${line} V${H} H0 Z`} fill={color} opacity={0.12} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Whole-number tick spacing that gives about three grid lines over `span`. */
function tickSize(span: number): number {
  const raw = Math.max(span / 3, 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * mag).find((t) => t >= raw)!;
}

/** Eligible clients over the next `days` days: one step per date a waiting period ends. */
export function StepChart({ asOf, steps, days }: { asOf: Day; steps: Step[]; days: number }) {
  const W = 640, H = 230;
  const L = 44, R = 600, T = 44, B = 196;
  const first = steps[0]?.value ?? 0;
  const last = steps.at(-1)?.value ?? first;
  const tick = tickSize(last - first);
  const y0 = Math.max(0, Math.floor((first - tick) / tick) * tick);
  const y1 = Math.max(y0 + tick * Math.ceil((last - y0) / tick), y0 + tick);
  const x = (day: number) => L + (Math.min(day, days) / Math.max(days, 1)) * (R - L);
  const y = (v: number) => B - ((v - y0) / (y1 - y0)) * (B - T);

  const yTicks: number[] = [];
  for (let v = y0 + tick; v <= y1; v += tick) yTicks.push(v);
  const xTicks: number[] = [];
  for (let d = 0; d <= days; d += 30) xTicks.push(d);
  if (xTicks.at(-1) !== days) xTicks.push(days);

  const marks = steps.filter((s) => s.who.length > 0);
  let line = `M${r1(x(0))} ${r1(y(first))}`;
  for (const s of marks) line += ` H${r1(x(s.day))} V${r1(y(s.value))}`;
  line += ` H${r1(x(days))}`;

  const label = marks.length
    ? `Eligible clients over the next ${days} days, from ${first} to ${last}: ${marks.map((s) => `${s.who.map((u) => u.name).join(", ")} on ${mmmD(addDays(asOf, s.day))}`).join("; ")}`
    : `Eligible clients over the next ${days} days: ${first}, no one else becomes eligible`;

  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width="100%">
      <g stroke={LINE} strokeWidth={1}>
        {yTicks.map((v) => (
          <line key={v} x1={L} x2={R} y1={r1(y(v))} y2={r1(y(v))} />
        ))}
        <line x1={L} x2={R} y1={B} y2={B} stroke={AXIS} />
      </g>
      <g fontSize={11} fill={MUTED} textAnchor="end">
        {[y0, ...yTicks].map((v) => (
          <text key={v} x={L - 8} y={r1(y(v) + 4)}>
            {v}
          </text>
        ))}
      </g>
      <g fontSize={11} fill={MUTED} textAnchor="middle">
        {xTicks.map((d) => (
          <text key={d} x={r1(x(d))} y={B + 18}>
            {mmmD(addDays(asOf, d))}
          </text>
        ))}
      </g>
      {/* An area must start at zero, or it overstates the rise; above zero, the line alone. */}
      {y0 === 0 && <path d={`${line} V${B} H${L} Z`} fill="var(--accent)" opacity={0.12} />}
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" />
      {marks.map((s) => {
        const amber = s.who.some((u) => u.review);
        const cx = x(s.day), cy = y(s.value);
        const flip = cx > R - 110;
        const tx = flip ? cx - 8 : cx + 8;
        return (
          <g key={s.day}>
            <circle cx={r1(cx)} cy={r1(cy)} r={4.5} fill="#fff" stroke={amber ? WARN : "var(--accent)"} strokeWidth={2.5} />
            <text x={r1(tx)} y={r1(cy - 18.5)} textAnchor={flip ? "end" : "start"} fontSize={11} fontWeight={600} fill={amber ? WARN : INK_2}>
              {s.who.map((u) => u.name).join(", ")}
            </text>
            <text x={r1(tx)} y={r1(cy - 6.5)} textAnchor={flip ? "end" : "start"} fontSize={10.5} fill={amber ? WARN : MUTED}>
              {mmmD(addDays(asOf, s.day))}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Ring chart: one arc per non-zero slice, a plain gray ring when there is nothing to count. */
export function Donut({ slices, center, caption }: { slices: { label: string; value: number; color: string }[]; center: string; caption: string }) {
  const R = 54;
  const C = 2 * Math.PI * R;
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((n, s) => n + s.value, 0);
  const gap = shown.length > 1 ? 2 : 0;
  let at = 0;
  const arcs = shown.map((s) => {
    const len = (s.value / total) * C;
    const arc = { ...s, dash: `${r1(Math.max(len - gap, 0.5))} ${r1(C)}`, offset: r1(-at) };
    at += len;
    return arc;
  });
  const label = `${center} ${caption}. ${total ? slices.map((s) => `${s.label}: ${s.value}`).join(", ") : "Nothing to count yet"}`;
  return (
    <svg role="img" aria-label={label} viewBox="0 0 160 160" width="100%">
      <g transform="rotate(-90 80 80)" fill="none" strokeWidth={18}>
        {total === 0 ? (
          <circle cx={80} cy={80} r={R} stroke={LINE} />
        ) : (
          arcs.map((a) => <circle key={a.label} cx={80} cy={80} r={R} stroke={a.color} strokeDasharray={a.dash} strokeDashoffset={a.offset} />)
        )}
      </g>
      <text x={80} y={78} textAnchor="middle" fontSize={28} fontWeight={750} fill="#111318">
        {center}
      </text>
      <text x={80} y={96} textAnchor="middle" fontSize={10.5} fill={MUTED}>
        {caption}
      </text>
    </svg>
  );
}
