import { useMemo } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  Clock,
  Pencil,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { ProjectItem, ProjectPhase, TodoItem } from '../types';

export type PhaseThresholdStatus =
  | 'completed'
  | 'overdue'
  | 'approaching'
  | 'active'
  | 'upcoming';

export interface EvaluatedPhase {
  phase: ProjectPhase;
  status: PhaseThresholdStatus;
  statusLabel: string;
  totalTasks: number;
  completedTasks: number;
  progressPercent: number;
  leftPercent: number;
  widthPercent: number;
}

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatPhaseTime(hhmm?: string): string {
  if (!hhmm) return '';
  const [hourStr, minuteStr] = hhmm.split(':');
  const hourNum = Number(hourStr);
  if (!Number.isFinite(hourNum) || !minuteStr) {
    return hhmm;
  }
  const period = hourNum >= 12 ? 'PM' : 'AM';
  const hour12 = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${hour12}:${minuteStr} ${period}`;
}

export function formatPhaseWindow(phase: ProjectPhase): string {
  const startDateText = formatShortDate(phase.startDate);
  const endDateText = formatShortDate(phase.endDate);
  const startTimeText = formatPhaseTime(phase.startTime);
  const endTimeText = formatPhaseTime(phase.endTime);

  if (phase.startDate === phase.endDate) {
    if (startTimeText && endTimeText) {
      return `${startDateText}, ${startTimeText} – ${endTimeText}`;
    }
    if (startTimeText) {
      return `${startDateText}, from ${startTimeText}`;
    }
    if (endTimeText) {
      return `${startDateText}, until ${endTimeText}`;
    }
    return startDateText;
  }

  const startPart = startTimeText
    ? `${startDateText} ${startTimeText}`
    : startDateText;
  const endPart = endTimeText ? `${endDateText} ${endTimeText}` : endDateText;
  return `${startPart} – ${endPart}`;
}

function phaseBoundaryMs(
  dateIso: string,
  timeHHMM: string | undefined,
  boundary: 'start' | 'end'
): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  if (timeHHMM && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeHHMM)) {
    const [hh, mm] = timeHHMM.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, boundary === 'end' ? 59 : 0).getTime();
  }
  if (boundary === 'start') {
    return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  }
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
}

function formatDurationDelta(ms: number): string {
  const absMs = Math.max(0, ms);
  if (absMs >= DAY_MS) {
    const days = Math.max(1, Math.ceil(absMs / DAY_MS));
    return `${days}d`;
  }
  if (absMs >= HOUR_MS) {
    const hours = Math.max(1, Math.ceil(absMs / HOUR_MS));
    return `${hours}h`;
  }
  const mins = Math.max(1, Math.ceil(absMs / 60_000));
  return `${mins}m`;
}

export function evaluateProjectPhases(
  phases: ProjectPhase[],
  projectTodos: TodoItem[],
  _todayIso?: string
): {
  evaluated: EvaluatedPhase[];
  minStart: string | null;
  maxEnd: string | null;
  minStartMs: number | null;
  maxEndMs: number | null;
  totalSpanDays: number;
  isSameDayTimeline: boolean;
  todayPercent: number | null;
} {
  if (phases.length === 0) {
    return {
      evaluated: [],
      minStart: null,
      maxEnd: null,
      minStartMs: null,
      maxEndMs: null,
      totalSpanDays: 0,
      isSameDayTimeline: false,
      todayPercent: null,
    };
  }

  let minStart = phases[0].startDate;
  let maxEnd = phases[0].endDate;
  let minStartMs = phaseBoundaryMs(
    phases[0].startDate,
    phases[0].startTime,
    'start'
  );
  let maxEndMs = phaseBoundaryMs(phases[0].endDate, phases[0].endTime, 'end');

  for (const phase of phases) {
    if (phase.startDate < minStart) minStart = phase.startDate;
    if (phase.endDate > maxEnd) maxEnd = phase.endDate;
    const sMs = phaseBoundaryMs(phase.startDate, phase.startTime, 'start');
    const eMs = phaseBoundaryMs(phase.endDate, phase.endTime, 'end');
    if (sMs < minStartMs) minStartMs = sMs;
    if (eMs > maxEndMs) maxEndMs = eMs;
  }

  const totalSpanMs = Math.max(60_000, maxEndMs - minStartMs);
  const totalSpanDays = Math.max(1, Math.ceil(totalSpanMs / DAY_MS));
  const isSameDayTimeline = minStart === maxEnd;
  const nowMs = Date.now();

  const todayPercent =
    nowMs >= minStartMs && nowMs <= maxEndMs
      ? ((nowMs - minStartMs) / totalSpanMs) * 100
      : null;

  const evaluated: EvaluatedPhase[] = phases.map((phase) => {
    const startMs = phaseBoundaryMs(phase.startDate, phase.startTime, 'start');
    const endMs = phaseBoundaryMs(phase.endDate, phase.endTime, 'end');
    const durationMs = Math.max(60_000, endMs - startMs);

    const linked = projectTodos.filter((t) => t.phaseId === phase.id);
    const totalTasks = linked.length;
    const completedTasks = linked.filter((t) => t.completed).length;
    const progressPercent =
      totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    let status: PhaseThresholdStatus;
    let statusLabel: string;

    if (totalTasks > 0 && completedTasks === totalTasks) {
      status = 'completed';
      statusLabel = 'Completed';
    } else if (nowMs > endMs) {
      status = 'overdue';
      statusLabel = `Overdue by ${formatDurationDelta(nowMs - endMs)}`;
    } else if (nowMs < startMs) {
      status = 'upcoming';
      statusLabel = `Starts in ${formatDurationDelta(startMs - nowMs)}`;
    } else {
      const remainingMs = endMs - nowMs;
      if (remainingMs <= 3 * DAY_MS) {
        status = 'approaching';
        statusLabel = `${formatDurationDelta(remainingMs)} left`;
      } else {
        status = 'active';
        statusLabel = `Active · ${formatDurationDelta(remainingMs)} left`;
      }
    }

    const rawLeft = ((startMs - minStartMs) / totalSpanMs) * 100;
    const rawWidth = (durationMs / totalSpanMs) * 100;

    return {
      phase,
      status,
      statusLabel,
      totalTasks,
      completedTasks,
      progressPercent,
      leftPercent: Math.max(0, Math.min(96, rawLeft)),
      widthPercent: Math.max(4, Math.min(100 - rawLeft, rawWidth)),
    };
  });

  return {
    evaluated,
    minStart,
    maxEnd,
    minStartMs,
    maxEndMs,
    totalSpanDays,
    isSameDayTimeline,
    todayPercent,
  };
}

export function getProjectMetrics(
  project: ProjectItem,
  projectTodos: TodoItem[],
  todayIso: string
) {
  const totalTasks = projectTodos.length;
  const completedTasks = projectTodos.filter((t) => t.completed).length;
  const progressPercent =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const { evaluated, minStart, maxEnd } = evaluateProjectPhases(
    project.phases,
    projectTodos,
    todayIso
  );

  const overduePhaseCount = evaluated.filter(
    (item) => item.status === 'overdue'
  ).length;
  const approachingPhaseCount = evaluated.filter(
    (item) => item.status === 'approaching'
  ).length;
  const activePhase =
    evaluated.find(
      (item) => item.status === 'active' || item.status === 'approaching'
    ) ??
    evaluated.find((item) => item.status === 'overdue') ??
    evaluated.find((item) => item.status === 'upcoming') ??
    null;

  const isCompleted = totalTasks > 0 && completedTasks === totalTasks;
  const isAtRisk =
    !isCompleted && (overduePhaseCount > 0 || approachingPhaseCount > 0);

  return {
    totalTasks,
    completedTasks,
    progressPercent,
    overduePhaseCount,
    approachingPhaseCount,
    activePhase,
    minStart,
    maxEnd,
    isCompleted,
    isAtRisk,
  };
}

interface PhaseTimelineProps {
  phases: ProjectPhase[];
  projectTodos: TodoItem[];
  selectedPhaseId: string | null;
  onSelectPhase: (phaseId: string | null) => void;
  onEditPhases: () => void;
}

function formatAxisLabel(ms: number, isSameDay: boolean): string {
  const d = new Date(ms);
  if (isSameDay) {
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export default function PhaseTimeline({
  phases,
  projectTodos,
  selectedPhaseId,
  onSelectPhase,
  onEditPhases,
}: PhaseTimelineProps) {
  const todayIso = getTodayIso();

  const {
    evaluated,
    minStart,
    maxEnd,
    minStartMs,
    maxEndMs,
    totalSpanDays,
    isSameDayTimeline,
    todayPercent,
  } = useMemo(
    () => evaluateProjectPhases(phases, projectTodos, todayIso),
    [phases, projectTodos, todayIso]
  );

  const midLabel = useMemo(() => {
    if (minStartMs === null || maxEndMs === null) return null;
    const midMs = Math.floor((minStartMs + maxEndMs) / 2);
    return formatAxisLabel(midMs, isSameDayTimeline);
  }, [minStartMs, maxEndMs, isSameDayTimeline]);

  const startLabel =
    minStartMs !== null ? formatAxisLabel(minStartMs, isSameDayTimeline) : '';
  const endLabel =
    maxEndMs !== null ? formatAxisLabel(maxEndMs, isSameDayTimeline) : '';

  if (phases.length === 0) {
    return (
      <section
        aria-label="Project phase timeline"
        className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Phase Timeline & Time Thresholds
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No phases configured yet. Add date and time-bounded stages (e.g.,
              Brainstorming, Planning, Execution) to visualize schedule
              thresholds.
            </p>
          </div>
          <button
            type="button"
            onClick={onEditPhases}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <CalendarRange className="h-3.5 w-3.5" />
            Configure Phases
          </button>
        </div>
      </section>
    );
  }

  const nowTimeLabel = new Date().toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <section
      aria-label="Project phase timeline"
      className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Timeline Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Phase Timeline & Time Thresholds
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {isSameDayTimeline
                ? `${minStart} (${startLabel} → ${endLabel})`
                : `${minStart} → ${maxEnd}`}
            </span>
            {!isSameDayTimeline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {totalSpanDays} {totalSpanDays === 1 ? 'day' : 'days'} total
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Click a phase to filter linked tasks</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedPhaseId && (
            <button
              type="button"
              onClick={() => onSelectPhase(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <X className="h-3 w-3" />
              Show All Phases
            </button>
          )}
          <button
            type="button"
            onClick={onEditPhases}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Pencil className="h-3 w-3" />
            Edit Phases
          </button>
        </div>
      </div>

      {/* Axis Scale Row */}
      <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 sm:px-5 md:grid md:grid-cols-12 md:items-center md:gap-4 dark:border-slate-800/70 dark:bg-slate-950/40">
        <div className="hidden text-[11px] font-medium text-slate-500 md:col-span-5 md:block dark:text-slate-400">
          Phase & Threshold Window
        </div>
        <div className="relative flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums md:col-span-7 dark:text-slate-400">
          <span>{startLabel}</span>
          {midLabel && midLabel !== startLabel && midLabel !== endLabel && (
            <span>{midLabel}</span>
          )}
          <span>{endLabel}</span>
        </div>
      </div>

      {/* Phase Rows */}
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {evaluated.map((item, idx) => {
          const isSelected = selectedPhaseId === item.phase.id;

          const statusTextClass =
            item.status === 'completed'
              ? 'text-emerald-700 dark:text-emerald-400'
              : item.status === 'overdue'
                ? 'text-red-600 dark:text-red-400 font-medium'
                : item.status === 'approaching'
                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                  : item.status === 'active'
                    ? 'text-blue-600 dark:text-blue-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400';

          const barBgClass =
            item.status === 'completed'
              ? 'bg-emerald-100 border-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800'
              : item.status === 'overdue'
                ? 'bg-red-100 border-red-300 dark:bg-red-950/60 dark:border-red-800'
                : item.status === 'approaching'
                  ? 'bg-amber-100 border-amber-300 dark:bg-amber-950/60 dark:border-amber-800'
                  : item.status === 'active'
                    ? 'bg-blue-100 border-blue-300 dark:bg-blue-950/60 dark:border-blue-800'
                    : 'bg-slate-200/80 border-slate-300 dark:bg-slate-800 dark:border-slate-700';

          const barFillClass =
            item.status === 'completed'
              ? 'bg-emerald-600 dark:bg-emerald-500'
              : item.status === 'overdue'
                ? 'bg-red-500 dark:bg-red-500'
                : item.status === 'approaching'
                  ? 'bg-amber-500 dark:bg-amber-500'
                  : 'bg-blue-600 dark:bg-blue-500';

          return (
            <button
              key={item.phase.id}
              type="button"
              onClick={() =>
                onSelectPhase(isSelected ? null : item.phase.id)
              }
              aria-pressed={isSelected}
              className={`block w-full px-4 py-3.5 text-left transition-colors sm:px-5 ${
                isSelected
                  ? 'bg-blue-50/70 dark:bg-blue-950/25'
                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/35'
              }`}
            >
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-center md:gap-4">
                {/* Left Metadata */}
                <div className="md:col-span-5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`truncate text-xs font-semibold ${
                        isSelected
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.phase.name}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 sm:pl-6 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {formatPhaseWindow(item.phase)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 ${statusTextClass}`}
                    >
                      {item.status === 'completed' && (
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                      )}
                      {item.status === 'overdue' && (
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                      )}
                      {item.status === 'approaching' && (
                        <Clock className="h-3 w-3 shrink-0" />
                      )}
                      {item.statusLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {item.totalTasks > 0
                        ? `${item.completedTasks}/${item.totalTasks} done`
                        : 'No tasks'}
                    </span>
                  </div>
                </div>

                {/* Right Proportional Bar Track */}
                <div className="md:col-span-7">
                  <div className="relative h-7 w-full rounded-md bg-slate-100/90 dark:bg-slate-800/60">
                    {/* Vertical Now / Today Marker */}
                    {todayPercent !== null && (
                      <div
                        aria-hidden="true"
                        style={{ left: `${todayPercent}%` }}
                        className="pointer-events-none absolute inset-y-0 z-10 w-px bg-blue-600/80 dark:bg-blue-400/80"
                      />
                    )}

                    {/* Phase Time Window Bar */}
                    <div
                      style={{
                        left: `${item.leftPercent}%`,
                        width: `${item.widthPercent}%`,
                      }}
                      className={`absolute top-1.5 bottom-1.5 overflow-hidden rounded border ${barBgClass}`}
                    >
                      <motion.div
                        initial={false}
                        animate={{ width: `${item.progressPercent}%` }}
                        transition={{ duration: 0.28, ease: SWISS_EASE }}
                        className={`h-full ${barFillClass}`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Quiet Legend Footer */}
      {todayPercent !== null && (
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-2 text-[11px] text-slate-500 dark:border-slate-800/70 dark:text-slate-400">
          <span className="inline-block h-2.5 w-0.5 bg-blue-600 dark:bg-blue-400" />
          <span className="font-mono tabular-nums">
            Now ({todayIso} · {nowTimeLabel})
          </span>
        </div>
      )}
    </section>
  );
}
