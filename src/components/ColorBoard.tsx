import { useEffect, useRef, useState } from "react"

/**
 * Windows 风格取色板（2026-12-04 用户令：改成 Windows 那样的取色板）：
 * 饱和度/明度二维色板 + 色相条 + Hex/RGB 输入，拖动实时出色。
 */

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const v = max
  const s = max === 0 ? 0 : d / max
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
    else if (max === g) h = ((b - r) / d + 2) * 60
    else h = ((r - g) / d + 4) * 60
  }
  return { h, s, v }
}

export function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r = 0
  let g = 0
  let b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const p = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0")
  return `#${p(r)}${p(g)}${p(b)}`.toUpperCase()
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const n = parseInt(hsvToHex(h, s, v).slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  return hexToHsv(`#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`)
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

export function ColorBoard({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value))
  const [hexDraft, setHexDraft] = useState(value)
  const lastRef = useRef(value)
  const svRef = useRef<HTMLDivElement>(null)
  const hueRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (value !== lastRef.current) {
      lastRef.current = value
      setHsv(hexToHsv(value))
      setHexDraft(value)
    }
  }, [value])

  const emit = (next: { h: number; s: number; v: number }) => {
    const hex = hsvToHex(next.h, next.s, next.v)
    lastRef.current = hex
    setHsv(next)
    setHexDraft(hex)
    onChange(hex)
  }

  const updateSv = (e: React.PointerEvent) => {
    const el = svRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    emit({
      ...hsv,
      s: clamp01((e.clientX - rect.left) / rect.width),
      v: clamp01(1 - (e.clientY - rect.top) / rect.height),
    })
  }

  const updateHue = (e: React.PointerEvent) => {
    const el = hueRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    emit({ ...hsv, h: clamp01((e.clientX - rect.left) / rect.width) * 360 })
  }

  const commitHex = () => {
    const v = hexDraft.trim().toUpperCase()
    if (HEX_RE.test(v)) emit(hexToHsv(v))
    else setHexDraft(value)
  }

  const [r, g, b] = hsvToRgb(hsv.h, hsv.s, hsv.v)
  const hueHex = hsvToHex(hsv.h, 1, 1)

  const rgbField = (label: string, val: number, set: (v: number) => void) => (
    <label className="flex min-w-0 flex-1 items-center gap-1">
      <span className="text-[10px] text-muted-foreground">{label}</span>
      <input
        type="number"
        min={0}
        max={255}
        value={val}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (!Number.isNaN(n)) set(Math.max(0, Math.min(255, n)))
        }}
        className="h-8 min-w-0 w-full rounded-md border border-border/60 bg-transparent px-1 font-mono text-xs text-foreground outline-none focus:border-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
    </label>
  )

  return (
    <div className="space-y-2">
      {/* 饱和度 / 明度二维色板 */}
      <div
        ref={svRef}
        role="slider"
        aria-label="饱和度与明度"
        aria-valuetext={value}
        tabIndex={0}
        className="relative h-40 w-full cursor-crosshair touch-none rounded-lg"
        style={{ backgroundColor: hueHex }}
        onPointerDown={(e) => {
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          updateSv(e)
        }}
        onPointerMove={(e) => {
          if (e.buttons & 1) updateSv(e)
        }}
      >
        <div className="absolute inset-0 rounded-lg bg-[linear-gradient(to_right,#fff,transparent)]" />
        <div className="absolute inset-0 rounded-lg bg-[linear-gradient(to_top,#000,transparent)]" />
        <div
          className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
        />
      </div>

      {/* 色相条 */}
      <div
        ref={hueRef}
        role="slider"
        aria-label="色相"
        aria-valuetext={`${Math.round(hsv.h)}°`}
        tabIndex={0}
        className="relative h-3.5 w-full cursor-pointer touch-none rounded-full bg-[linear-gradient(to_right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)]"
        onPointerDown={(e) => {
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          updateHue(e)
        }}
        onPointerMove={(e) => {
          if (e.buttons & 1) updateHue(e)
        }}
      >
        <div
          className="pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-transparent shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
          style={{ left: `${(hsv.h / 360) * 100}%` }}
        />
      </div>

      {/* Hex + RGB */}
      <div className="flex items-center gap-2">
        <input
          value={hexDraft}
          onChange={(e) => setHexDraft(e.target.value)}
          onBlur={commitHex}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur()
          }}
          spellCheck={false}
          className="h-8 w-24 shrink-0 rounded-md border border-border/60 bg-transparent px-2 font-mono text-xs uppercase text-foreground outline-none focus:border-primary"
          placeholder="#FFC400"
        />
        {rgbField("R", r, (v) => emit(rgbToHsv(v, g, b)))}
        {rgbField("G", g, (v) => emit(rgbToHsv(r, v, b)))}
        {rgbField("B", b, (v) => emit(rgbToHsv(r, g, v)))}
      </div>
    </div>
  )
}
