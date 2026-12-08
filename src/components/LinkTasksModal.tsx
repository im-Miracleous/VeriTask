import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Link2, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ProjectItem, TodoItem } from '../types';

interface LinkTasksModalProps {
  isOpen: boolean;
  project: ProjectItem | null;
  allProjects: ProjectItem[];
  availableTodos: TodoItem[];
  defaultPhaseId?: string;
  onClose: () => void;
  onLink: (todoIds: string[], phaseId?: string) => void;
}

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

export default function LinkTasksModal({
  isOpen,
  project,
  allProjects,
  availableTodos,
  defaultPhaseId,
  onClose,
  onLink,
}: LinkTasksModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetPhaseId, setTargetPhaseId] = useState('');

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setSearchQuery('');
    setSelectedIds([]);
    setTargetPhaseId(defaultPhaseId || '');
  }, [isOpen, defaultPhaseId, project?.id]);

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

  const projectNameById = useMemo(
    () => new Map(allProjects.map((p) => [p.id, p.name])),
    [allProjects]
  );

  const filteredTodos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return availableTodos;
    }
    return availableTodos.filter((todo) => {
      const linkedName = todo.projectId
        ? projectNameById.get(todo.projectId) ?? ''
        : '';
      const haystack = [
        todo.title,
        todo.description,
        todo.priority,
        linkedName,
        ...todo.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [availableTodos, searchQuery, projectNameById]);

  const toggleSelect = (todoId: string) => {
    setSelectedIds((prev) =>
      prev.includes(todoId)
        ? prev.filter((id) => id !== todoId)
        : [...prev, todoId]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      return;
    }
    onLink(selectedIds, targetPhaseId || undefined);
  };

  return (
    <AnimatePresence>
      {isOpen && project && (
        <motion.div
          key="link-tasks-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: SWISS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-[2px] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-tasks-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            key="link-tasks-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: SWISS_EASE }}
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:max-h-[85vh] dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h2
                  id="link-tasks-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Link Existing Tasks
                </h2>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  Attach tasks from your workspace to {project.name}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="space-y-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks to link..."
                    aria-label="Search existing tasks"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {project.phases.length > 0 && (
                  <div>
                    <label
                      htmlFor="link-target-phase"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Assign to Phase (optional)
                    </label>
                    <select
                      id="link-target-phase"
                      value={targetPhaseId}
                      onChange={(e) => setTargetPhaseId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">No specific phase (Project-wide)</option>
                      {project.phases.map((phase) => (
                        <option key={phase.id} value={phase.id}>
                          {phase.name} ({phase.startDate}
                          {phase.startTime ? ` ${phase.startTime}` : ''} –{' '}
                          {phase.endDate}
                          {phase.endTime ? ` ${phase.endTime}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                {filteredTodos.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {availableTodos.length === 0
                        ? 'All existing tasks are already linked to this project'
                        : 'No matching tasks found'}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {availableTodos.length === 0
                        ? 'Use "New Task" inside the project to create additional deliverables.'
                        : 'Try adjusting your search query.'}
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredTodos.map((todo) => {
                      const selected = selectedIds.includes(todo.id);
                      const otherProjectName = todo.projectId
                        ? projectNameById.get(todo.projectId)
                        : undefined;
                      return (
                        <li key={todo.id}>
                          <button
                            type="button"
                            onClick={() => toggleSelect(todo.id)}
                            className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors sm:px-6 ${
                              selected
                                ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                                selected
                                  ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                                  : 'border-slate-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-950'
                              }`}
                            >
                              <Check className="h-3 w-3" strokeWidth={2.75} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-xs font-medium ${
                                  todo.completed
                                    ? 'text-slate-400 line-through dark:text-slate-500'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {todo.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="capitalize">
                                  {todo.priority} priority
                                </span>
                                {todo.dueDate && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">
                                      Due {todo.dueDate}
                                    </span>
                                  </>
                                )}
                                {otherProjectName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-amber-700 dark:text-amber-400">
                                      Currently in {otherProjectName}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3.5 sm:gap-3 sm:px-6 sm:py-4 dark:border-slate-800">
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedIds.length} selected
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={selectedIds.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Link Selected
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
