'use client'
import { useState } from 'react'

const AI = '#0d9488'; const STAFF = '#6a4ce2'
export interface Day { day: string; label: string; ai: number; staff: number }

/** Stacked columns: bookings made per day, by who made them. */
export function BookingsChart({ data }: { data: Day[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const top = Math.max(4, ...data.map((d) => d.ai + d.staff)); const step = Math.ceil(top / 4); const max = step * 4
  const W = 700; const H = 210; const L = 28; const B = 24; const T = 8; const ph = H - B - T; const band = (W - L) / data.length; const bw = Math.min(24, band * 0.55)
  const y = (v: number) => T + ph - (v / max) * ph
  const col = (x: number, v0: number, v1: number, round: boolean) => { const a = y(v0); const b = y(v1); const r = round ? Math.min(4, a - b) : 0; return `M${x},${a}V${b + r}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}V${a}z` }
  const h = hover != null ? data[hover] : null
  return <figure>
    <div className="mb-3 flex flex-wrap gap-4 text-[13px] text-soft">{([['Assistant', AI], ['Staff', STAFF]] as const).map(([n, c]) => <span key={n} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: c }} />{n}</span>)}</div>
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Bookings made per day over the last 14 days. The table below lists the values.">
        {[0, 1, 2, 3, 4].map((i) => <g key={i}><line x1={L} x2={W} y1={y(i * step)} y2={y(i * step)} stroke="#e3e9e7" /><text x={L - 8} y={y(i * step) + 4} textAnchor="end" fontSize="11" fill="#55635f">{i * step}</text></g>)}
        {data.map((d, i) => { const x = L + i * band + (band - bw) / 2; const gap = d.ai && d.staff ? (2 / ph) * max : 0; return <g key={d.day} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
          <rect x={L + i * band} y={T} width={band} height={ph + B} fill={hover === i ? '#f5f8f7' : 'transparent'} />
          {d.ai > 0 && <path d={col(x, 0, d.ai, !d.staff)} fill={AI} />}{d.staff > 0 && <path d={col(x, d.ai + gap, d.ai + d.staff, true)} fill={STAFF} />}
          {(i % 2 === data.length % 2 ? false : true) && <text x={L + i * band + band / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#55635f">{d.label}</text>}
        </g> })}
      </svg>
      {h && <div className="pointer-events-none absolute top-0 z-10 rounded-md border border-line bg-white px-3 py-2 text-[12.5px] shadow-md" style={{ left: `${((L + (hover! + 0.5) * band) / W) * 100}%`, transform: `translateX(${hover! > data.length / 2 ? '-108%' : '8%'})` }}><p className="font-medium">{h.label}</p><p className="text-soft">Assistant {h.ai}</p><p className="text-soft">Staff {h.staff}</p></div>}
    </div>
    <details className="mt-2 text-[13px]"><summary className="cursor-pointer text-soft hover:text-ink">Show as table</summary><table className="mt-2 w-full max-w-sm tabular-nums"><thead><tr className="text-left text-soft"><th className="font-normal">Day</th><th className="font-normal">Assistant</th><th className="font-normal">Staff</th></tr></thead><tbody>{data.map((d) => <tr key={d.day} className="border-t border-line"><td className="py-1">{d.label}</td><td>{d.ai}</td><td>{d.staff}</td></tr>)}</tbody></table></details>
  </figure>
}
