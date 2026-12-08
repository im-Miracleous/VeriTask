import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarRange,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ProjectItem } from '../types';
import type { ProjectPhaseInput } from '../services/storage';
import { generateId } from '../services/crypto';

export interface ProjectFormValues {
  name: string;
  description: string;
  phases: ProjectPhaseInput[];
}

interface ProjectModalProps {
  isOpen: boolean;
  editingProject: ProjectItem | null;
  onClose: () => void;
  onSave: (values: ProjectFormValues) => void;
}

interface EditablePhaseRow {
  localKey: string;
  id?: string;
  name: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + offsetDays
  );
  const year = next.getFullYear();
  const month = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildStarterPhases(): EditablePhaseRow[] {
  const today = new Date();
  return [
    {
      localKey: generateId(),
      name: 'Phase 1 — Brainstorming',
      startDate: addDaysIso(today, 0),
      startTime: '09:00',
      endDate: addDaysIso(today, 4),
      endTime: '17:00',
    },
    {
      localKey: generateId(),
      name: 'Phase 2 — Planning',
      startDate: addDaysIso(today, 5),
      startTime: '09:00',
      endDate: addDaysIso(today, 11),
      endTime: '17:00',
    },
    {
      localKey: generateId(),
      name: 'Phase 3 — Execution',
      startDate: addDaysIso(today, 12),
      startTime: '09:00',
      endDate: addDaysIso(today, 25),
      endTime: '17:00',
    },
    {
      localKey: generateId(),
      name: 'Phase 4 — Review & Launch',
      startDate: addDaysIso(today, 26),
      startTime: '09:00',
      endDate: addDaysIso(today, 30),
      endTime: '17:00',
    },
  ];
}

export default function ProjectModal({
  isOpen,
  editingProject,
  onClose,
  onSave,
}: ProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [phases, setPhases] = useState<EditablePhaseRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (editingProject) {
      setName(editingProject.name);
      setDescription(editingProject.description);
      setPhases(
        editingProject.phases.map((phase) => ({
          localKey: phase.id,
          id: phase.id,
          name: phase.name,
          startDate: phase.startDate,
          startTime: phase.startTime || '',
          endDate: phase.endDate,
          endTime: phase.endTime || '',
        }))
      );
    } else {
      setName('');
      setDescription('');
      setPhases([]);
    }
    setError(null);
  }, [isOpen, editingProject]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleAddPhase = () => {
    const today = new Date();
    const lastPhase = phases[phases.length - 1];
    let nextStart = addDaysIso(today, 0);
    let nextEnd = addDaysIso(today, 6);

    if (lastPhase && /^\d{4}-\d{2}-\d{2}$/.test(lastPhase.endDate)) {
      const [y, m, d] = lastPhase.endDate.split('-').map(Number);
      const afterLast = new Date(y, m - 1, d);
      nextStart = addDaysIso(afterLast, 1);
      nextEnd = addDaysIso(afterLast, 7);
    }

    setPhases((prev) => [
      ...prev,
      {
        localKey: generateId(),
        name: `Phase ${prev.length + 1} — Milestone`,
        startDate: nextStart,
        startTime: '',
        endDate: nextEnd,
        endTime: '',
      },
    ]);
    if (error) setError(null);
  };

  const handleUpdatePhase = (
    localKey: string,
    field: 'name' | 'startDate' | 'startTime' | 'endDate' | 'endTime',
    value: string
  ) => {
    setPhases((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, [field]: value } : row
      )
    );
    if (error) setError(null);
  };

  const handleMovePhase = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= phases.length) {
      return;
    }
    setPhases((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemovePhase = (localKey: string) => {
    setPhases((prev) => prev.filter((row) => row.localKey !== localKey));
    if (error) setError(null);
  };

  const handleApplyStarterTemplate = () => {
    setPhases(buildStarterPhases());
    if (error) setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a project name.');
      return;
    }

    for (let i = 0; i < phases.length; i += 1) {
      const p = phases[i];
      if (!p.name.trim()) {
        setError(`Phase #${i + 1} needs a name.`);
        return;
      }
      if (!p.startDate || !p.endDate) {
        setError(`Phase "${p.name.trim()}" requires both a start and end date.`);
        return;
      }
      if (p.endDate < p.startDate) {
        setError(
          `Phase "${p.name.trim()}" end date cannot be earlier than its start date.`
        );
        return;
      }
      if (
        p.startDate === p.endDate &&
        p.startTime &&
        p.endTime &&
        p.endTime < p.startTime
      ) {
        setError(
          `Phase "${p.name.trim()}" end time cannot be earlier than its start time on the same day.`
        );
        return;
      }
    }

    onSave({
      name: trimmedName,
      description: description.trim(),
      phases: phases.map((p) => ({
        id: p.id,
        name: p.name.trim(),
        startDate: p.startDate,
        startTime: p.startTime || undefined,
        endDate: p.endDate,
        endTime: p.endTime || undefined,
      })),
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="project-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: SWISS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-[2px] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            key="project-modal-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: SWISS_EASE }}
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <div>
                <h2
                  id="project-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  {editingProject ? 'Edit Project & Phases' : 'New Project'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Configure project scope and date/time phase thresholds
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
                <AnimatePresence>
                  {error && (
                    <motion.p
                      role="alert"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {error}
                    </motion.p>
                  )}
                </AnimatePresence>

                <div>
                  <label
                    htmlFor="project-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Project Name
                  </label>
                  <input
                    id="project-name"
                    type="text"
                    required
                    autoFocus
                    maxLength={160}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Q1 Product Launch Website"
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="project-description"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Summary / Goal
                  </label>
                  <textarea
                    id="project-description"
                    rows={2}
                    maxLength={1000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Outline the main objective, deliverables, or success criteria..."
                    className="mt-1.5 w-full resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                {/* Phase Thresholds Builder */}
                <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <CalendarRange className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                        Project Phases & Time Thresholds
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Add custom phases with start/end dates and optional
                        times, or load the starter template.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {(!editingProject || phases.length === 0) && (
                        <button
                          type="button"
                          onClick={handleApplyStarterTemplate}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          <Layers className="h-3 w-3" />
                          Load Template
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAddPhase}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <Plus className="h-3 w-3" />
                        Add Phase
                      </button>
                    </div>
                  </div>

                  {phases.length === 0 ? (
                    <div className="mt-3 rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center dark:border-slate-800">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        No phases added yet
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Click &ldquo;Add Phase&rdquo; to define your own stages
                        or &ldquo;Load Template&rdquo; for a 4-phase starter
                        schedule.
                      </p>
                      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={handleAddPhase}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Phase
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyStarterTemplate}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          <Layers className="h-3.5 w-3.5" />
                          Load Template
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                      {phases.map((phase, index) => (
                        <div
                          key={phase.localKey}
                          className="bg-slate-50/60 p-3.5 dark:bg-slate-950/50"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-6 shrink-0 font-mono text-[11px] font-medium text-slate-400 tabular-nums dark:text-slate-500">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <input
                              type="text"
                              required
                              maxLength={140}
                              value={phase.name}
                              onChange={(e) =>
                                handleUpdatePhase(
                                  phase.localKey,
                                  'name',
                                  e.target.value
                                )
                              }
                              aria-label={`Phase ${index + 1} name`}
                              placeholder="Phase 1 — Brainstorming"
                              className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => handleMovePhase(index, -1)}
                                aria-label={`Move ${phase.name || 'phase'} up`}
                                className="rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === phases.length - 1}
                                onClick={() => handleMovePhase(index, 1)}
                                aria-label={`Move ${phase.name || 'phase'} down`}
                                className="rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemovePhase(phase.localKey)}
                                aria-label={`Remove ${phase.name || 'phase'}`}
                                className="rounded p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:pl-8">
                            <div>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                Start Date &amp; Time{' '}
                                <span className="text-slate-400 dark:text-slate-500">
                                  (time optional)
                                </span>
                              </span>
                              <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                                <input
                                  type="date"
                                  required
                                  aria-label={`Phase ${index + 1} start date`}
                                  value={phase.startDate}
                                  onChange={(e) =>
                                    handleUpdatePhase(
                                      phase.localKey,
                                      'startDate',
                                      e.target.value
                                    )
                                  }
                                  className="min-w-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                                <input
                                  type="time"
                                  aria-label={`Phase ${index + 1} start time`}
                                  value={phase.startTime}
                                  onChange={(e) =>
                                    handleUpdatePhase(
                                      phase.localKey,
                                      'startTime',
                                      e.target.value
                                    )
                                  }
                                  className="min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                            </div>

                            <div>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                End Date &amp; Time{' '}
                                <span className="text-slate-400 dark:text-slate-500">
                                  (threshold)
                                </span>
                              </span>
                              <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                                <input
                                  type="date"
                                  required
                                  aria-label={`Phase ${index + 1} end date`}
                                  min={phase.startDate || undefined}
                                  value={phase.endDate}
                                  onChange={(e) =>
                                    handleUpdatePhase(
                                      phase.localKey,
                                      'endDate',
                                      e.target.value
                                    )
                                  }
                                  className="min-w-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:col-span-3 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                                <input
                                  type="time"
                                  aria-label={`Phase ${index + 1} end time`}
                                  value={phase.endTime}
                                  onChange={(e) =>
                                    handleUpdatePhase(
                                      phase.localKey,
                                      'endTime',
                                      e.target.value
                                    )
                                  }
                                  className="min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                >
                  {editingProject ? 'Save Project' : 'Create Project'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
