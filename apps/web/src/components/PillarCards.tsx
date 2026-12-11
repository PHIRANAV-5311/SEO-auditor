'use client';

import { motion } from 'framer-motion';
import { Bot, Gauge, Globe, Link2, Wrench, AlertCircle } from 'lucide-react';

export interface PillarRow {
  pillar: string;
  label: string;
  weight: number;
  available: boolean;
  unavailableReason?: string | null;
  score: number | null;
  deductionsApplied: number;
  findingCount: number;
  confidence: string;
}

interface PillarCardsProps {
  pillars: PillarRow[];
  aeoScore: number | null;
  aeoConfidence: string;
}

const ICONS: Record<string, typeof Wrench> = {
  technical: Wrench,
  onpage: Globe,
  speed: Gauge,
  offpage: Link2,
};

export function PillarCards({ pillars, aeoScore, aeoConfidence }: PillarCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {pillars.map((p, i) => {
        const Icon = ICONS[p.pillar] ?? Wrench;
        const barColor = !p.available
          ? 'bg-slate-700'
          : (p.score ?? 0) >= 80
            ? 'bg-[#39FF14]'
            : (p.score ?? 0) >= 55
              ? 'bg-[#00F0FF]'
              : 'bg-[#FF00E5]';

        return (
          <motion.div
            key={p.pillar}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="glass-card rounded-2xl p-4 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Icon className="h-3.5 w-3.5 text-[#00F0FF]" />
                  {p.label}
                </span>
                <span className="text-[11px] text-slate-400">{Math.round(p.weight * 100)}% wt</span>
              </div>

              {p.available && p.score !== null ? (
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl font-bold text-white">{p.score}</span>
                  <span className="text-xs text-slate-400">/ 100</span>
                </div>
              ) : (
                <div className="mt-3 flex items-start gap-1.5 text-amber-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="text-xs leading-snug">
                    {p.unavailableReason || 'Data unavailable'}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full ${barColor}`}
                  style={{ width: `${p.available && p.score !== null ? p.score : 0}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                <span>{p.findingCount} finding(s)</span>
                <span>{p.confidence}</span>
              </div>
            </div>
          </motion.div>
        );
      })}

      {/* Independent AEO Readiness Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
        className="glass-card rounded-2xl p-4 border-[#00F0FF]/30 flex flex-col justify-between"
      >
        <div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00F0FF]">
              <Bot className="h-3.5 w-3.5" />
              AEO Readiness
            </span>
            <span className="text-[10px] uppercase tracking-wider rounded bg-[#00F0FF]/10 px-1.5 py-0.5 text-[#00F0FF]">
              Independent
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="font-display text-3xl font-bold text-white">
              {aeoScore !== null ? Math.round(aeoScore) : 'N/A'}
            </span>
            <span className="text-xs text-slate-400">/ 100</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Separate from traditional SEO Health Score.
          </p>
        </div>

        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#00F0FF]"
              style={{ width: `${aeoScore ?? 0}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>AI Search Readiness</span>
            <span>{aeoConfidence}</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
