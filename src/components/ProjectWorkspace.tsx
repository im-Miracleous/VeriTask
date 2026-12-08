import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronRight,
  FileText,
  FolderKanban,
  Link2,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  ProjectFilter,
  ProjectItem,
  TaskPriority,
  TodoItem,
} from '../types';
import PhaseTimeline, {
  evaluateProjectPhases,
  formatShortDate,
  getProjectMetrics,
  getTodayIso,
} from './PhaseTimeline';

interface ProjectWorkspaceProps {
  userEmail: string;
  projects: ProjectItem[];
  todos: TodoItem[];
  selectedProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
  onOpenNewProject: () => void;
  onEditProject: (project: ProjectItem) => void;
  onDeleteProject: (projectId: string) => void;
  onSaveProjectNotes: (projectId: string, notes: string) => void;
  onOpenNewTaskForProject: (projectId: string, phaseId?: string) => void;
  onOpenLinkTasks: (project: ProjectItem, defaultPhaseId?: string) => void;
  onEditTask: (todo: TodoItem) => void;
  onToggleTask: (todoId: string) => void;
  onUnlinkTask: (todoId: string) => void;
}

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
};

function formatTimeSaved(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ProjectWorkspace({
  userEmail,
  projects,
  todos,
  selectedProjectId,
  onSelectProject,
  onOpenNewProject,
  onEditProject,
  onDeleteProject,
  onSaveProjectNotes,
  onOpenNewTaskForProject,
  onOpenLinkTasks,
  onEditTask,
  onToggleTask,
  onUnlinkTask,
}: ProjectWorkspaceProps) {
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhaseId, setSelectedPhaseId] = useState<string | null>(null);
  const [taskPhaseFilter, setTaskPhaseFilter] = useState<string>('all');
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<
    string | null
  >(null);

  // Notes editor local state
  const [notesDraft, setNotesDraft] = useState('');
  const [notesDirty, setNotesDirty] = useState(false);

  const todayIso = getTodayIso();

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  // Reset phase selection & sync notes draft when switching selected project
  useEffect(() => {
    setSelectedPhaseId(null);
    setTaskPhaseFilter('all');
    setConfirmDeleteProjectId(null);
    if (selectedProject) {
      setNotesDraft(selectedProject.notes);
      setNotesDirty(false);
    } else {
      setNotesDraft('');
      setNotesDirty(false);
    }
  }, [selectedProject?.id]);

  // Keep notes synced if restored from backup while viewing project
  useEffect(() => {
    if (selectedProject && !notesDirty) {
      setNotesDraft(selectedProject.notes);
    }
  }, [selectedProject?.notes, notesDirty, selectedProject]);

  // Debounced auto-save for notes so users never lose progress notes
  useEffect(() => {
    if (!selectedProject || !notesDirty) {
      return;
    }
    const timer = window.setTimeout(() => {
      onSaveProjectNotes(selectedProject.id, notesDraft);
      setNotesDirty(false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [notesDraft, notesDirty, selectedProject, onSaveProjectNotes]);

  const handlePhaseBarClick = (phaseId: string | null) => {
    setSelectedPhaseId(phaseId);
    setTaskPhaseFilter(phaseId ?? 'all');
  };

  // Precompute metrics per project
  const projectsWithMetrics = useMemo(() => {
    return projects.map((project) => {
      const linkedTodos = todos.filter((t) => t.projectId === project.id);
      const metrics = getProjectMetrics(project, linkedTodos, todayIso);
      return { project, linkedTodos, metrics };
    });
  }, [projects, todos, todayIso]);

  const overviewStats = useMemo(() => {
    const totalProjects = projectsWithMetrics.length;
    let activePhases = 0;
    let atRiskPhases = 0;
    let progressSum = 0;
    let activeProjects = 0;
    let completedProjects = 0;
    let atRiskProjects = 0;

    for (const entry of projectsWithMetrics) {
      progressSum += entry.metrics.progressPercent;
      if (entry.metrics.isCompleted) {
        completedProjects += 1;
      } else {
        activeProjects += 1;
      }
      if (entry.metrics.isAtRisk) {
        atRiskProjects += 1;
      }

      const { evaluated } = evaluateProjectPhases(
        entry.project.phases,
        entry.linkedTodos,
        todayIso
      );
      for (const ph of evaluated) {
        if (ph.status === 'active' || ph.status === 'approaching') {
          activePhases += 1;
        }
        if (ph.status === 'overdue' || ph.status === 'approaching') {
          atRiskPhases += 1;
        }
      }
    }

    const avgProgress =
      totalProjects > 0 ? Math.round(progressSum / totalProjects) : 0;

    return {
      totalProjects,
      activePhases,
      avgProgress,
      atRiskPhases,
      activeProjects,
      completedProjects,
      atRiskProjects,
    };
  }, [projectsWithMetrics, todayIso]);

  const visibleProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projectsWithMetrics.filter(({ project, metrics }) => {
      if (filter === 'active' && metrics.isCompleted) return false;
      if (filter === 'completed' && !metrics.isCompleted) return false;
      if (filter === 'atRisk' && !metrics.isAtRisk) return false;

      if (q) {
        const haystack = [
          project.name,
          project.description,
          project.notes,
          ...project.phases.map((p) => p.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [projectsWithMetrics, filter, searchQuery]);

  // Detail-view derived values
  const detailTodos = useMemo(() => {
    if (!selectedProject) return [];
    return todos.filter((t) => t.projectId === selectedProject.id);
  }, [todos, selectedProject]);

  const detailMetrics = useMemo(() => {
    if (!selectedProject) return null;
    return getProjectMetrics(selectedProject, detailTodos, todayIso);
  }, [selectedProject, detailTodos, todayIso]);

  const phaseNameMap = useMemo(() => {
    if (!selectedProject) return new Map<string, string>();
    return new Map(selectedProject.phases.map((p) => [p.id, p.name]));
  }, [selectedProject]);

  const filteredDetailTodos = useMemo(() => {
    const list = detailTodos.filter((todo) => {
      if (taskPhaseFilter === 'all') return true;
      if (taskPhaseFilter === 'unassigned') return !todo.phaseId;
      return todo.phaseId === taskPhaseFilter;
    });
    return [...list].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [detailTodos, taskPhaseFilter]);

  const filterTabs: {
    id: ProjectFilter;
    label: string;
    mobileLabel: string;
    count: number;
  }[] = [
    {
      id: 'all',
      label: 'All',
      mobileLabel: 'All',
      count: overviewStats.totalProjects,
    },
    {
      id: 'active',
      label: 'Active',
      mobileLabel: 'Active',
      count: overviewStats.activeProjects,
    },
    {
      id: 'completed',
      label: 'Completed',
      mobileLabel: 'Done',
      count: overviewStats.completedProjects,
    },
    {
      id: 'atRisk',
      label: 'At Risk',
      mobileLabel: 'Risk',
      count: overviewStats.atRiskProjects,
    },
  ];

  // -------------------------------------------------------------------------
  // Detail View
  // -------------------------------------------------------------------------
  if (selectedProject && detailMetrics) {
    const activePhaseIdForCreation =
      taskPhaseFilter !== 'all' && taskPhaseFilter !== 'unassigned'
        ? taskPhaseFilter
        : undefined;

    return (
      <motion.div
        key={`project-detail-${selectedProject.id}`}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.18, ease: SWISS_EASE }}
        className="space-y-6"
      >
        {/* Breadcrumb + Project Heading */}
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => onSelectProject(null)}
                className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Projects
              </button>
              <span aria-hidden="true">/</span>
              <span className="truncate text-slate-800 dark:text-slate-200">
                {selectedProject.name}
              </span>
            </div>

            <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {selectedProject.name}
            </h1>
            {selectedProject.description && (
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {selectedProject.description}
              </p>
            )}

            {/* Unboxed Summary Metadata Line */}
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {detailMetrics.progressPercent}% complete
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {detailMetrics.completedTasks}/{detailMetrics.totalTasks} linked
                tasks
              </span>
              {detailMetrics.minStart && detailMetrics.maxEnd && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatShortDate(detailMetrics.minStart)} –{' '}
                    {formatShortDate(detailMetrics.maxEnd)}
                  </span>
                </>
              )}
              {detailMetrics.overduePhaseCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {detailMetrics.overduePhaseCount}{' '}
                    {detailMetrics.overduePhaseCount === 1 ? 'phase' : 'phases'}{' '}
                    overdue
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onOpenNewTaskForProject(
                  selectedProject.id,
                  activePhaseIdForCreation
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Task
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenLinkTasks(selectedProject, activePhaseIdForCreation)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Link2 className="h-3.5 w-3.5" />
              Link Existing
            </button>

            <button
              type="button"
              onClick={() => onEditProject(selectedProject)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>

            {confirmDeleteProjectId === selectedProject.id ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDeleteProject(selectedProject.id)}
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteProjectId(null)}
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteProjectId(selectedProject.id)}
                aria-label={`Delete project "${selectedProject.name}"`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>

        {/* Confirm delete notice */}
        <AnimatePresence>
          {confirmDeleteProjectId === selectedProject.id && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300"
            >
              Deleting this project removes its phases and notes, but keeps all{' '}
              <span className="font-mono font-semibold tabular-nums">
                {detailMetrics.totalTasks}
              </span>{' '}
              linked tasks safely in your Task Dashboard.
            </motion.p>
          )}
        </AnimatePresence>

        {/* Overall Progress Track */}
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Overall Project Progress
            </span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {detailMetrics.totalTasks > 0
                ? `${detailMetrics.progressPercent}% (${detailMetrics.completedTasks} of ${detailMetrics.totalTasks} tasks completed)`
                : '0% · Link or create tasks to track progress automatically'}
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <motion.div
              initial={false}
              animate={{ width: `${detailMetrics.progressPercent}%` }}
              transition={{ duration: 0.3, ease: SWISS_EASE }}
              className={`h-full rounded-full ${
                detailMetrics.isCompleted
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : 'bg-blue-600 dark:bg-blue-500'
              }`}
            />
          </div>
        </div>

        {/* Visual Phase Timeline */}
        <PhaseTimeline
          phases={selectedProject.phases}
          projectTodos={detailTodos}
          selectedPhaseId={selectedPhaseId}
          onSelectPhase={handlePhaseBarClick}
          onEditPhases={() => onEditProject(selectedProject)}
        />

        {/* Lower Split: Linked Tasks (7 cols) + Project Progress Notes (5 cols) */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Linked Tasks Panel */}
          <section
            aria-label="Project linked tasks"
            className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Linked Tasks
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Completing tasks here updates both project progress and your
                  Task Dashboard
                </p>
              </div>

              {selectedProject.phases.length > 0 && (
                <select
                  aria-label="Filter linked tasks by phase"
                  value={taskPhaseFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTaskPhaseFilter(val);
                    setSelectedPhaseId(
                      val !== 'all' && val !== 'unassigned' ? val : null
                    );
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="all">
                    All phases ({detailTodos.length})
                  </option>
                  {selectedProject.phases.map((phase) => {
                    const count = detailTodos.filter(
                      (t) => t.phaseId === phase.id
                    ).length;
                    return (
                      <option key={phase.id} value={phase.id}>
                        {phase.name} ({count})
                      </option>
                    );
                  })}
                  <option value="unassigned">
                    Project-wide / No phase (
                    {detailTodos.filter((t) => !t.phaseId).length})
                  </option>
                </select>
              )}
            </div>

            {filteredDetailTodos.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {detailTodos.length === 0
                    ? 'No tasks linked to this project yet'
                    : 'No tasks assigned to this phase'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Create a new task directly for this project or link existing
                  tasks from your Task Dashboard.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenNewTaskForProject(
                        selectedProject.id,
                        activePhaseIdForCreation
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Task
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLinkTasks(selectedProject, activePhaseIdForCreation)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Link Existing Tasks
                  </button>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                <AnimatePresence initial={false}>
                  {filteredDetailTodos.map((todo) => {
                    const phaseName = todo.phaseId
                      ? phaseNameMap.get(todo.phaseId)
                      : undefined;
                    const priorityColor =
                      todo.priority === 'high'
                        ? 'text-red-600 dark:text-red-400 font-medium'
                        : todo.priority === 'medium'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400';

                    return (
                      <motion.li
                        key={todo.id}
                        layout="position"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.16, ease: SWISS_EASE }}
                        className="flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.85 }}
                            onClick={() => onToggleTask(todo.id)}
                            aria-label={
                              todo.completed
                                ? `Mark "${todo.title}" as active`
                                : `Mark "${todo.title}" as completed`
                            }
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                              todo.completed
                                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                                : 'border-slate-300 bg-white text-transparent hover:border-blue-500 dark:border-slate-600 dark:bg-slate-950 dark:hover:border-blue-400'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                          </motion.button>

                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm font-medium leading-snug ${
                                todo.completed
                                  ? 'text-slate-400 line-through dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {todo.title}
                            </p>
                            {todo.description && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                {todo.description}
                              </p>
                            )}
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className={priorityColor}>
                                {PRIORITY_LABELS[todo.priority]}
                              </span>
                              {phaseName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-slate-700 dark:text-slate-300">
                                    {phaseName}
                                  </span>
                                </>
                              )}
                              {todo.dueDate && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    Due {todo.dueDate}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditTask(todo)}
                            aria-label={`Edit "${todo.title}"`}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onUnlinkTask(todo.id)}
                            aria-label={`Unlink "${todo.title}" from project`}
                            title="Unlink from project (keeps task in Task Dashboard)"
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40 dark:hover:text-amber-400"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            )}
          </section>

          {/* Project Progress Notes Panel */}
          <section
            aria-label="Project progress notes"
            className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Progress Notes
                </h2>
              </div>

              <button
                type="button"
                disabled={!notesDirty}
                onClick={() => {
                  onSaveProjectNotes(selectedProject.id, notesDraft);
                  setNotesDirty(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-default disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Save className="h-3 w-3" />
                Save Notes
              </button>
            </div>

            <div className="p-5">
              <label htmlFor="project-notes-editor" className="sr-only">
                Project progress notes
              </label>
              <textarea
                id="project-notes-editor"
                rows={11}
                maxLength={10000}
                value={notesDraft}
                onChange={(e) => {
                  setNotesDraft(e.target.value);
                  setNotesDirty(true);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
                    e.preventDefault();
                    if (notesDirty) {
                      onSaveProjectNotes(selectedProject.id, notesDraft);
                      setNotesDirty(false);
                    }
                  }
                }}
                placeholder="Log brainstorming insights, planning decisions, blockers, meeting notes, or milestone takeaways..."
                className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
              />
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {notesDirty
                    ? 'Unsaved changes (auto-saves shortly)...'
                    : `Saved locally · ${formatTimeSaved(selectedProject.updatedAt)}`}
                </span>
                <span className="font-mono tabular-nums">
                  {notesDraft.length.toLocaleString()}/10,000
                </span>
              </div>
            </div>
          </section>
        </div>
      </motion.div>
    );
  }

  // -------------------------------------------------------------------------
  // Overview View
  // -------------------------------------------------------------------------
  return (
    <motion.div
      key="project-overview"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.18, ease: SWISS_EASE }}
    >
      {/* Page Heading + Primary CTA */}
      <div className="flex items-start justify-between gap-3 sm:items-end">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Project Workspace
          </h1>
          <p className="mt-1 truncate text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            {userEmail} · Track phases, notes, and linked tasks
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewProject}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Project
        </button>
      </div>

      {/* 4-Column Summary KPI Strip (Crisp 1px Hairline Grid) */}
      <section
        aria-label="Project summary statistics"
        className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:mt-6 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800"
      >
        <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Projects
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:mt-2 sm:text-3xl dark:text-slate-100">
            {overviewStats.totalProjects}
          </p>
        </div>

        <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Phases
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-blue-600 tabular-nums sm:mt-2 sm:text-3xl dark:text-blue-400">
            {overviewStats.activePhases}
          </p>
        </div>

        <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Avg. Progress
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums sm:mt-2 sm:text-3xl dark:text-emerald-400">
            {overviewStats.avgProgress}%
          </p>
        </div>

        <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            At-Risk Phases
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-red-600 tabular-nums sm:mt-2 sm:text-3xl dark:text-red-400">
            {overviewStats.atRiskPhases}
          </p>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section
        aria-label="Filter and search projects"
        className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:gap-3 lg:flex-row lg:items-center lg:justify-between"
      >
        <div
          role="tablist"
          aria-label="Project status filter"
          className="grid w-full grid-cols-4 gap-1 rounded-lg bg-slate-200/70 p-1 sm:inline-flex sm:w-auto sm:items-center dark:bg-slate-800/80"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`relative inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-2 text-[11px] font-medium transition-colors whitespace-nowrap sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs ${
                  active
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="projects-filter-pill"
                    transition={{ duration: 0.18, ease: SWISS_EASE }}
                    className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-slate-900"
                  />
                )}
                <span className="relative z-10 sm:hidden">
                  {tab.mobileLabel}
                </span>
                <span className="relative z-10 hidden sm:inline">
                  {tab.label}
                </span>
                <span className="relative z-10 font-mono text-[10px] opacity-70 tabular-nums sm:text-[11px]">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects, phases, or notes..."
            aria-label="Search projects"
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:py-2 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear project search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Project List Surface */}
      <section
        aria-label="Project list"
        className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        {visibleProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
              <FolderKanban className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {projects.length === 0
                ? 'No projects yet'
                : 'No projects match your current view'}
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {projects.length === 0
                ? 'Create a project to map out time-bounded phases like Brainstorming and Planning, link tasks, and track progress notes locally.'
                : 'Try clearing your search keyword or switching to another status filter.'}
            </p>
            <div className="mt-5">
              {projects.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenNewProject}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create First Project
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    setSearchQuery('');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {visibleProjects.map(({ project, metrics }) => {
              const healthElement = metrics.isCompleted ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completed
                </span>
              ) : metrics.overduePhaseCount > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {metrics.overduePhaseCount}{' '}
                  {metrics.overduePhaseCount === 1 ? 'phase' : 'phases'} overdue
                </span>
              ) : metrics.approachingPhaseCount > 0 ? (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  Threshold approaching
                </span>
              ) : (
                <span>On track</span>
              );

              return (
                <li
                  key={project.id}
                  className="group transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                >
                  <div className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
                    <button
                      type="button"
                      onClick={() => onSelectProject(project.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900 transition-colors group-hover:text-blue-600 dark:text-slate-100 dark:group-hover:text-blue-400">
                          {project.name}
                        </span>
                      </div>
                      {project.description && (
                        <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-400">
                          {project.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        {healthElement}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {metrics.completedTasks}/{metrics.totalTasks} tasks
                        </span>
                        {metrics.activePhase && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-xs">
                              Current: {metrics.activePhase.phase.name}
                            </span>
                          </>
                        )}
                        {metrics.minStart && metrics.maxEnd && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <CalendarRange className="h-3 w-3" />
                              {formatShortDate(metrics.minStart)} –{' '}
                              {formatShortDate(metrics.maxEnd)}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    {/* Right Progress Bar + Quick Controls */}
                    <div className="flex items-center gap-4 lg:w-64 lg:justify-end shrink-0">
                      <div className="flex-1 lg:w-32 lg:flex-none">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">
                            Progress
                          </span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                            {metrics.progressPercent}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            style={{ width: `${metrics.progressPercent}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${
                              metrics.isCompleted
                                ? 'bg-emerald-600 dark:bg-emerald-500'
                                : 'bg-blue-600 dark:bg-blue-500'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditProject(project)}
                          aria-label={`Edit project "${project.name}"`}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectProject(project.id)}
                          aria-label={`Open project "${project.name}"`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          Open
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </motion.div>
  );
}
