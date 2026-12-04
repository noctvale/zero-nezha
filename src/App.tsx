import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { ArrowUp, ChartLine, House, Monitor, Moon, Sparkles, Sun, UserRound, type LucideIcon } from "lucide-react"

import { NodePicker } from "@/components/NodePicker"
import { ServerTable, ServerTableSkeleton } from "@/components/ServerTable"
import { DotMapBg } from "@/components/DotMapBg"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SEGMENT, Segmented } from "@/components/ui/segmented"
import { Skeleton } from "@/components/ui/skeleton"
import { api, useNodes } from "@/lib/api"
import { Link, useNodeRoute } from "@/lib/route"
import { THEMES } from "@/lib/themes"
import { loadConfig, saveConfig } from "@/lib/config"
import { cn } from "@/lib/utils"
// The name, author and repository the footer credits, read from the manifest
// the panel reads, so the two never disagree.
import theme from "../theme.json"

type Me = { authed: boolean; github: boolean; site_name: string; public_page: boolean }

// Split out because recharts is most of the bundle and the list draws no chart.
// Warmed as soon as the app starts, so the first chart opened does not wait on it.
const loadDetail = () => import("@/components/NodeDetail").then((m) => ({ default: m.NodeDetail }))
const NodeDetail = lazy(loadDetail)

const DARK_MEDIA = matchMedia("(prefers-color-scheme: dark)")

type Mode = "light" | "dark" | "system"

/**
 * What the key says, read as the pre-paint script in index.html reads it: one of
 * the two names is a choice, anything else is none.
 */
const savedMode = (): Mode => {
  const saved = localStorage.getItem("theme")
  return saved === "dark" || saved === "light" ? saved : "system"
}

/**
 * The visitor's own choice, or the system's while there is none. Only the switch
 * writes the choice down, and "system" is written as no key at all: persisting
 * the system's answer would pin it, leaving a visitor who never touched the
 * switch in whichever mode their system happened to be in that day. The panel at
 * `/admin/` shares this key on one origin and reads it the same way, so it has
 * to hold to the same rule -- one app writing on load pins the others.
 */
function useTheme() {
  const [mode, setMode] = useState(savedMode)
  const system = useSyncExternalStore(
    (notify) => {
      DARK_MEDIA.addEventListener("change", notify)
      return () => DARK_MEDIA.removeEventListener("change", notify)
    },
    () => DARK_MEDIA.matches,
  )
  const dark = mode === "system" ? system : mode === "dark"

  // Another tab, or the panel open in one, changed the key: follow it, so two
  // tabs of one site do not disagree.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === null || e.key === "theme") setMode(savedMode())
    }
    addEventListener("storage", sync)
    return () => removeEventListener("storage", sync)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
  }, [dark])

  return {
    mode,
    dark,
    choose: (next: Mode) => {
      if (next === "system") localStorage.removeItem("theme")
      else localStorage.setItem("theme", next)
      setMode(next)
    },
  }
}

// The three positions, the system's between the two appearances it picks from.
const MODES = [
  { value: "light" as const, label: <Sun className="size-3.5" />, title: "浅色" },
  { value: "system" as const, label: <Monitor className="size-3.5" />, title: "跟随系统" },
  { value: "dark" as const, label: <Moon className="size-3.5" />, title: "深色" },
]

const ACCENT_KEY = "theme-accent"
const HEX_RE = /^#[0-9a-fA-F]{6}$/

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex(r: number, g: number, b: number): string {
  const p = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")
  return `#${p(r)}${p(g)}${p(b)}`.toUpperCase()
}

/** 亮模式下把取样色压暗，保证白底上的可读性 */
function darken(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex)
  return toHex(r * f, g * f, b * f)
}

/** 取样色够亮时配深色字，否则配白字 */
function accentFg(hex: string): string {
  const [r, g, b] = hexToRgb(hex)
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  return lum > 0.6 ? "#1A1A1A" : "#FFFFFF"
}

function hexA(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a})`
}

/**
 * Hook to manage dynamic tweakcn theme presets at runtime.
 * 2026-12-04：预设按钮改为自由取色——customAccent 覆盖主题的强调色
 * （primary/ring/tz-line/chart-1 等），底色仍由主题 preset 提供。
 */
function useThemePreset(dark: boolean) {
  const [themeId, setThemeId] = useState<string>(() => {
    const saved = localStorage.getItem("theme-preset")
    // 2026-12-04 用户令删青碧：存量青碧自动迁到鎏金
    if (saved === "tz-teal") return "tz-gold"
    return THEMES.some((t) => t.id === saved) ? saved! : "tz-sakura"
  })

  const [customAccent, setCustomAccent] = useState<string | null>(() => {
    const saved = localStorage.getItem(ACCENT_KEY)
    return saved && HEX_RE.test(saved) ? saved.toUpperCase() : null
  })

  const activeTheme = useMemo(() => THEMES.find((t) => t.id === themeId) ?? THEMES.find((t) => t.id === "tz-sakura") ?? THEMES[0], [themeId])
  const accent = customAccent ?? activeTheme.accentColor

  useEffect(() => {
    const vars = dark ? activeTheme.dark : activeTheme.light
    const root = document.documentElement
    for (const [key, val] of Object.entries(vars)) {
      root.style.setProperty(`--${key}`, String(val))
    }
    if (customAccent) {
      const acc = dark ? customAccent : darken(customAccent, 0.72)
      const fg = accentFg(acc)
      for (const key of ["--primary", "--ring", "--tz-line", "--sidebar-primary", "--sidebar-ring", "--chart-1"]) {
        root.style.setProperty(key, acc)
      }
      root.style.setProperty("--primary-foreground", fg)
      root.style.setProperty("--sidebar-primary-foreground", fg)
      root.style.setProperty("--tz-glow", hexA(customAccent, dark ? 0.35 : 0.08))
      localStorage.setItem(ACCENT_KEY, customAccent)
    } else {
      localStorage.removeItem(ACCENT_KEY)
    }
    root.dataset.themePreset = themeId
    localStorage.setItem("theme-preset", themeId)
  }, [activeTheme, dark, themeId, customAccent])

  return { themeId, setThemeId, activeTheme, customAccent, setCustomAccent, accent }
}

/**
 * Hook to manage Zen Browser dual-parameter texture settings:
 * 1. Grain (Perlin noise intensity, 0-100%)
 * 2. Frosted Blur / Opacity (Container acrylic translucency, 0-100%)
 */
function useTextureSettings() {
  const [grainPercent, setGrainPercent] = useState<number>(() => {
    const saved = localStorage.getItem("theme-grain-percent")
    if (saved !== null) {
      const num = Number(saved)
      if (!Number.isNaN(num) && num >= 0 && num <= 100) return num
    }
    const legacy = localStorage.getItem("theme-grain")
    if (legacy === "off") return 0
    if (legacy === "subtle") return 10
    if (legacy === "film") return 35
    return 16
  })

  const [frostedPercent, setFrostedPercent] = useState<number>(() => {
    const saved = localStorage.getItem("theme-frosted-percent")
    if (saved !== null) {
      const num = Number(saved)
      if (!Number.isNaN(num) && num >= 0 && num <= 100) return num
    }
    return 20 // Default 20% frosted translucency
  })

  useEffect(() => {
    const root = document.documentElement
    // Scale card opacity smoothly from 1.0 (0% frosted) down to 0.08 (100% frosted)
    const cardAlpha = Math.max(0.08, 1 - (frostedPercent * 0.92) / 100)
    root.style.setProperty("--card-opacity", String(cardAlpha))
    localStorage.setItem("theme-frosted-percent", String(frostedPercent))
  }, [frostedPercent])

  useEffect(() => {
    localStorage.setItem("theme-grain-percent", String(grainPercent))
  }, [grainPercent])

  return {
    grainPercent,
    setGrainPercent,
    frostedPercent,
    setFrostedPercent,
  }
}

const QUICK_ACCENTS = ["#F472B6", "#2DD4BF", "#A1887F", "#FFC400", "#22D3EE", "#A78BFA", "#F97316", "#84CC16"]

/**
 * Zen Browser-style theme & dual-parameter texture control popover.
 */
function ThemeSettingsControl({
  themeId,
  accent,
  customAccent,
  onAccentChange,
  grainPercent,
  onGrainChange,
  frostedPercent,
  onFrostedChange,
  authed,
}: {
  themeId: string
  accent: string
  customAccent: string | null
  onAccentChange: (hex: string | null) => void
  grainPercent: number
  onGrainChange: (val: number) => void
  frostedPercent: number
  onFrostedChange: (val: number) => void
  authed?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState<string | null>(null)
  const [hexDraft, setHexDraft] = useState(accent)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setHexDraft(accent) }, [accent])

  const commitHex = () => {
    const v = hexDraft.trim().toUpperCase()
    if (HEX_RE.test(v)) onAccentChange(v)
    else setHexDraft(accent)
  }

  const handleSaveDefault = async () => {
    setSaving(true)
    setSaveStatus(null)
    try {
      await saveConfig({
        theme_preset: themeId,
        theme_accent: customAccent ?? "",
        grain_percent: grainPercent,
        frosted_percent: frostedPercent,
      })
      setSaveStatus("已设为全站默认")
      setTimeout(() => setSaveStatus(null), 2500)
    } catch (e: unknown) {
      setSaveStatus(e instanceof Error ? e.message : "保存失败")
      setTimeout(() => setSaveStatus(null), 3000)
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!open) return
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("pointerdown", handleClick)
    return () => document.removeEventListener("pointerdown", handleClick)
  }, [open])

  return (
    <div className="relative" ref={menuRef}>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setOpen(!open)}
        className={cn(
          "size-8 rounded-md transition-colors",
          open ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
        )}
        title="Theme and texture settings"
      >
        <Sparkles className="size-3.5 text-primary theme-star" />
        <span className="sr-only">Theme and texture settings</span>
      </Button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl border border-border/80 bg-popover p-3.5 text-popover-foreground space-y-3.5">
          {/* Section 1: 主题色取样（2026-12-04 用户令：预设按钮改为自由取色） */}
          <div>
            <div className="flex items-center justify-between pb-1.5 border-b border-border/60">
              <span className="text-xs font-semibold">主题色</span>
              <span className="text-[10px] text-muted-foreground">自由取色 · 实时生效</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <label
                className="relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-black/10 dark:border-white/20"
                style={{ backgroundColor: accent }}
                title="点击打开取色器"
              >
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => onAccentChange(e.target.value.toUpperCase())}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
              </label>
              <input
                value={hexDraft}
                onChange={(e) => setHexDraft(e.target.value)}
                onBlur={commitHex}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur() }}
                spellCheck={false}
                className="h-9 min-w-0 flex-1 rounded-lg border border-border/60 bg-transparent px-2.5 font-mono text-xs uppercase text-foreground outline-none focus:border-primary"
                placeholder="#FFC400"
              />
              <button
                type="button"
                onClick={() => onAccentChange(null)}
                disabled={!customAccent}
                className="h-9 shrink-0 rounded-lg border border-border/60 px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 cursor-pointer"
                title="清除自定义色，回到主题默认色"
              >
                恢复默认
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_ACCENTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onAccentChange(c)}
                  className={cn(
                    "size-6 rounded-full border border-black/10 dark:border-white/20 cursor-pointer transition-transform hover:scale-110",
                    accent === c && "ring-2 ring-offset-2 ring-primary ring-offset-popover",
                  )}
                  style={{ backgroundColor: c }}
                  title={c}
                />
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-muted-foreground">
              {customAccent ? `已自定义 ${customAccent}，点色块取色，或直接改色值` : "当前为主题默认色，点色块取色即可自定义"}
            </p>
          </div>

          {/* Section 2: 参数 1 - 噪点强度 (Grain 0-100%) */}
          <div className="pt-1 border-t border-border/50 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">噪点强度 (Zen Grain)</span>
              <span className="font-mono text-xs font-bold text-primary">{grainPercent}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={grainPercent}
              onChange={(e) => onGrainChange(Number(e.target.value))}
              className="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary focus:outline-hidden"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
              <span>0% 无</span>
              <span>20% 推荐</span>
              <span>50% 明显</span>
              <span>100% 极强</span>
            </div>
          </div>

          {/* Section 3: 参数 2 - 磨砂透光度 (Frosted 0-100%) */}
          <div className="pt-1 border-t border-border/50 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">磨砂透光 (Frosted Blur)</span>
              <span className="font-mono text-xs font-bold text-primary">{frostedPercent}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={frostedPercent}
              onChange={(e) => onFrostedChange(Number(e.target.value))}
              className="w-full h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-primary focus:outline-hidden"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
              <span>0% 实心</span>
              <span>20% 磨砂</span>
              <span>50% 通透</span>
              <span>100% 极透</span>
            </div>
          </div>

          {/* Section 4: 站长保存为站点默认 */}
          {authed && (
            <div className="pt-2 border-t border-border/50">
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs h-7.5 cursor-pointer"
                disabled={saving}
                onClick={handleSaveDefault}
              >
                {saveStatus ?? (saving ? "保存中…" : "保存为全站默认外观")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Back to the top of a long list, once it has been scrolled past. */
function BackToTop() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const sync = () => setScrolled(scrollY > 200)
    addEventListener("scroll", sync, { passive: true })
    return () => removeEventListener("scroll", sync)
  }, [])
  if (!scrolled) return null
  return (
    <Button
      variant="outline"
      size="icon"
      className="fixed right-6 bottom-6 z-30 rounded-full max-md:right-4 max-md:bottom-4"
      title="回到顶部"
      onClick={() => scrollTo({ top: 0, behavior: "smooth" })}
    >
      <ArrowUp className="size-4" />
    </Button>
  )
}

/**
 * One page of the two, in the segmented shape the theme switch beside it wears.
 */
function NavTab({ href, active, icon: Icon, children }: { href: string; active: boolean; icon: LucideIcon; children: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={children}
      className={cn(SEGMENT.item, "text-xs max-sm:px-2", active ? SEGMENT.on : SEGMENT.off)}
    >
      <Icon className="size-3.5" />
      <span className="max-sm:sr-only">{children}</span>
    </Link>
  )
}

// Unified layout measure across header, main, and footer: 1280px (max-w-7xl)
const CONTAINER_CLASS = "mx-auto w-full max-w-7xl px-2 sm:px-6 lg:px-8"

export default function App() {
  const { mode, dark, choose } = useTheme()
  const { themeId, setThemeId, customAccent, setCustomAccent, accent } = useThemePreset(dark)
  const { grainPercent, setGrainPercent, frostedPercent, setFrostedPercent } = useTextureSettings()
  const [config, setConfig] = useState<Record<string, unknown> | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [meError, setMeError] = useState("")
  const { nodes, error, closed } = useNodes()
  const open = useNodeRoute()

  const loadMe = useCallback(() => {
    return api<Me>("/me")
      .then((next) => { setMe(next); setMeError("") })
      .catch((e: Error) => setMeError(e.message || "网络错误"))
  }, [])

  useEffect(() => {
    loadMe()
    loadConfig().then((cfg) => {
      setConfig(cfg)
      if (!localStorage.getItem("theme-preset") && typeof cfg.theme_preset === "string") {
        setThemeId(cfg.theme_preset)
      }
      if (localStorage.getItem("theme-accent") === null && typeof cfg.theme_accent === "string" && HEX_RE.test(cfg.theme_accent)) {
        setCustomAccent(cfg.theme_accent.toUpperCase())
      }
      if (localStorage.getItem("theme-grain-percent") === null && typeof cfg.grain_percent === "number") {
        setGrainPercent(cfg.grain_percent)
      }
      if (localStorage.getItem("theme-frosted-percent") === null && typeof cfg.frosted_percent === "number") {
        setFrostedPercent(cfg.frosted_percent)
      }
    }).catch(() => {})
    void loadDetail()
  }, [loadMe, setThemeId, setCustomAccent, setGrainPercent, setFrostedPercent])

  useEffect(() => {
    if (closed) void loadMe()
  }, [closed, loadMe])

  useEffect(() => {
    if (me && !me.public_page && !me.authed) location.href = "/admin/"
  }, [me])

  const sorted = [...(nodes ?? [])].sort((a, b) => a.sort - b.sort || a.id - b.id)
  // Group filter lives here (not inside ServerTable) so the map below
  // the list shows exactly the same nodes as the table.
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null)
  const mapNodes = useMemo(() => {
    if (selectedGroup === null) return sorted
    if (selectedGroup === "") return sorted.filter((n) => !(n.group ?? ""))
    return sorted.filter((n) => n.group === selectedGroup)
  }, [sorted, selectedGroup])
  const selected = sorted.find((n) => n.id === open)
  const site = me?.site_name || "Monitor"
  const notice = typeof config?.notice === "string" ? config.notice.trim() : ""

  useEffect(() => {
    document.title = [selected?.name, site].filter(Boolean).join(" · ")
  }, [selected?.name, site])

  if (!me) return (
    <div className="grid min-h-svh place-items-center p-6 text-sm text-muted-foreground">
      {meError ? (
        <div className="space-y-3 text-center">
          <p role="alert">加载失败：{meError}</p>
          <Button onClick={loadMe}>重试</Button>
        </div>
      ) : (
        "加载中…"
      )}
    </div>
  )

  if (!me.public_page && !me.authed) return null

  return (
    <div className="relative flex min-h-svh flex-col">
      {/* Zen Browser-style tactile grain overlay */}
      {grainPercent > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-50 select-none bg-noise transition-opacity duration-200"
          style={{
            opacity: Math.min(1, (grainPercent / 100) * (dark ? 0.95 : 0.88)),
          }}
          aria-hidden="true"
        />
      )}

      {/* Standard full-width sticky navigation bar aligned with page measure */}
      <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background dark:bg-[#1e092a]">
        <div className={cn(CONTAINER_CLASS, "flex h-14 items-center justify-between gap-4")}>
          <div className="flex items-center gap-6 max-sm:gap-3">
            <Link href="/" className="flex min-w-0 items-center gap-2.5 font-semibold tracking-tight text-foreground transition-colors hover:opacity-90">
              <img src="/favicon-light.png" alt="" className="size-5 shrink-0" />
              <span className="site-name truncate text-base font-bold">{site}</span>
            </Link>
            <nav aria-label="页面" className={cn(SEGMENT.list, "shrink-0")}>
              <NavTab href="/" active={open === null} icon={House}>Home</NavTab>
              {sorted.length > 0 && (
                <NavTab href={`/node/${open ?? sorted[0].id}`} active={open !== null} icon={ChartLine}>Monitor</NavTab>
              )}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Segmented
              value={mode}
              onChange={choose}
              options={MODES}
              label="外观"
              className="max-sm:[&>button]:px-2"
            />
            <ThemeSettingsControl
              themeId={themeId}
              accent={accent}
              customAccent={customAccent}
              onAccentChange={setCustomAccent}
              grainPercent={grainPercent}
              onGrainChange={setGrainPercent}
              frostedPercent={frostedPercent}
              onFrostedChange={setFrostedPercent}
              authed={me.authed}
            />
            <a
              href="/admin/"
              title={me.authed ? "后台" : "登录"}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <UserRound className="size-4" />
              <span className="sr-only">{me.authed ? "后台" : "登录"}</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main body with unified container width */}
      <main className={cn(CONTAINER_CLASS, "relative flex-1 space-y-6 pt-2 pb-6 max-md:pt-1.5 max-md:pb-4")}>
        {notice ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground">
            <span className="font-semibold text-primary shrink-0">公告</span>
            <div className="min-w-0 flex-1 whitespace-pre-wrap">{notice}</div>
          </div>
        ) : null}

        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        )}

        {!nodes ? (
          <ServerTableSkeleton />
        ) : open === null ? (
          sorted.length === 0 ? (
            <Card className="py-16 text-center text-sm text-muted-foreground">还没有节点</Card>
          ) : (
            <>
              <ServerTable nodes={sorted} selectedGroup={selectedGroup} onSelectedGroupChange={setSelectedGroup} />
              {/* Dotted world map below the server list, same nodes as the table */}
              <DotMapBg nodes={mapNodes} />
            </>
          )
        ) : selected ? (
          <Card className="grid gap-6 p-5 md:grid-cols-[220px_minmax(0,1fr)] max-md:gap-4 max-md:p-3">
            <NodePicker nodes={sorted} selected={selected.id} />
            <div className="min-w-0">
              <Suspense fallback={<Skeleton className="h-96" />}>
                <NodeDetail node={selected} />
              </Suspense>
            </div>
          </Card>
        ) : (
          <Card className="py-16 text-center text-sm text-muted-foreground">
            节点不存在或未公开。<Link href="/" className="font-medium text-foreground hover:underline">返回列表</Link>
          </Card>
        )}
      </main>

      {/* Footer with matching measure */}
      <footer className="relative border-t border-border/60 bg-background/50">
        <div className={cn(CONTAINER_CLASS, "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 py-5 text-xs text-muted-foreground")}>
          <span>
            {site} · Powered by{" "}
            <a href="https://github.com/railzen/nezha-zero" target="_blank" rel="noreferrer" className="font-medium hover:text-foreground">
              nezha V0
            </a>
            {" "}·{" "}
            <a href={theme.url} target="_blank" rel="noreferrer" className="font-medium hover:text-foreground">
              Theme {theme.short}
            </a>
          </span>
        </div>
      </footer>

      <BackToTop />
    </div>
  )
}
