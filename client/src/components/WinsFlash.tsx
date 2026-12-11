import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { api } from "../lib/api";
import { AGE_CONFIRMED_EVENT, isAgeConfirmed } from "./AgeGate";

interface Stat {
  settled: number;
  won: number;
  winRate: number | null;
}

interface ResultsSummary {
  summary: { combos: Stat; selections: Stat; bestPicks: Stat };
}

const VISIBLE_MS = 9000;
const ROWS: { key: "selections" | "bestPicks" | "combos"; label: MessageKey }[] = [
  { key: "selections", label: "landing.recordLegs" },
  { key: "bestPicks", label: "landing.recordBest" },
  { key: "combos", label: "landing.recordCombos" },
];

/** Counts from 0 up to `to` over ~1.2s (instantly when the user prefers reduced motion). */
function useCountUp(to: number, run: boolean) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!run) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setValue(to);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1200);
      setValue(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, run]);
  return value;
}

function Counter({ stat, label, run }: { stat: Stat; label: MessageKey; run: boolean }) {
  const { t } = useI18n();
  const value = useCountUp(stat.won, run);
  return (
    <div className="rounded-xl bg-ink-800/80 px-3 py-2.5 text-center">
      <div className="font-display text-2xl font-bold tabular-nums text-pitch-400">{value.toLocaleString()}</div>
      <div className="mt-0.5 text-[11px] leading-tight text-ink-300">{t(label)}</div>
      <div className="mt-1 text-[10px] text-ink-400">
        {t("flash.of", { n: stat.settled.toLocaleString() })}
        {stat.winRate != null && ` · ${stat.winRate}%`}
      </div>
    </div>
  );
}

/**
 * Flashes the number of winning predictions (last 30 days) each time the app is
 * opened or reloaded. Waits for the 18+ gate, then hides itself after a few seconds.
 */
export function WinsFlash() {
  const { t } = useI18n();
  const [ageOk, setAgeOk] = useState(isAgeConfirmed);
  const [open, setOpen] = useState(true);
  const results = useQuery({ queryKey: ["results", 30], queryFn: () => api.get<ResultsSummary>("/results?days=30") });
  const s = results.data?.summary;
  const hasWins = !!s && s.selections.won + s.bestPicks.won + s.combos.won > 0;
  const show = open && ageOk && hasWins;

  useEffect(() => {
    if (ageOk) return;
    const onConfirm = () => setAgeOk(true);
    window.addEventListener(AGE_CONFIRMED_EVENT, onConfirm);
    return () => window.removeEventListener(AGE_CONFIRMED_EVENT, onConfirm);
  }, [ageOk]);

  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => setOpen(false), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [show]);

  if (!show) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className="wins-flash pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border border-pitch-500/40 bg-ink-900/95 p-4 shadow-2xl shadow-pitch-500/20 backdrop-blur"
      >
        <button
          className="absolute right-2.5 top-2 rounded-md px-1.5 text-lg leading-none text-ink-400 hover:text-ink-100"
          onClick={() => setOpen(false)}
          aria-label={t("flash.close")}
        >
          ×
        </button>
        <div className="pr-6 text-sm font-semibold text-ink-100">🏆 {t("flash.title")}</div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {ROWS.map((r) => (
            <Counter key={r.key} stat={s![r.key]} label={r.label} run={show} />
          ))}
        </div>
        <Link to="/results" onClick={() => setOpen(false)} className="mt-3 inline-block text-xs font-medium text-pitch-400 hover:text-pitch-500">
          {t("flash.cta")} →
        </Link>
        <div className="wins-flash-bar absolute inset-x-0 bottom-0 h-0.5 bg-pitch-500/70" style={{ animationDuration: `${VISIBLE_MS}ms` }} aria-hidden />
      </div>
    </div>
  );
}
