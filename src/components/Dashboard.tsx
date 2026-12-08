import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  DatabaseBackup,
  FolderKanban,
  KeyRound,
  LogOut,
  Moon,
  Pencil,
  Plus,
  ScanFace,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AuthSession,
  ProjectItem,
  TaskFilter,
  TaskPriority,
  TaskSort,
  ThemeMode,
  TodoItem,
  WorkspaceTab,
} from '../types';
import {
  createProject,
  createTodo,
  deleteProject,
  deleteTodo,
  getProjectsByUser,
  getTodosByUser,
  linkTasksToProject,
  toggleTodoComplete,
  unlinkTaskFromProject,
  updateProject,
  updateProjectNotes,
  updateTodo,
} from '../services/storage';
import LinkTasksModal from './LinkTasksModal';
import ProjectModal, { type ProjectFormValues } from './ProjectModal';
import ProjectWorkspace from './ProjectWorkspace';
import TaskModal, { type TaskFormValues } from './TaskModal';

interface DashboardProps {
  session: AuthSession;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenBackupRestore: () => void;
  onLogout: () => void;
  onNotify: (message: string) => void;
  dataVersion: number;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
};

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function formatDueTime(hhmm: string): string {
  const [hourStr, minuteStr] = hhmm.split(':');
  const hourNum = Number(hourStr);
  if (!Number.isFinite(hourNum) || !minuteStr) {
    return hhmm;
  }
  const period = hourNum >= 12 ? 'PM' : 'AM';
  const hour12 = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${hour12}:${minuteStr} ${period}`;
}

export default function Dashboard({
  session,
  theme,
  onToggleTheme,
  onOpenBackupRestore,
  onLogout,
  onNotify,
  dataVersion,
}: DashboardProps) {
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('tasks');
  const [localRefresh, setLocalRefresh] = useState(0);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<TaskSort>('priority');

  // Task Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TodoItem | null>(null);
  const [taskModalDefaults, setTaskModalDefaults] = useState<{
    projectId?: string;
    phaseId?: string;
  }>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Project Workspace & Modal state
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(
    null
  );
  const [linkModalState, setLinkModalState] = useState<{
    project: ProjectItem | null;
    defaultPhaseId?: string;
  }>({ project: null });

  const todayIso = getTodayIso();

  const todos = useMemo(() => {
    void localRefresh;
    void dataVersion;
    return getTodosByUser(session.user.id);
  }, [session.user.id, localRefresh, dataVersion]);

  const projects = useMemo(() => {
    void localRefresh;
    void dataVersion;
    return getProjectsByUser(session.user.id);
  }, [session.user.id, localRefresh, dataVersion]);

  const projectLookup = useMemo(() => {
    const map = new Map<
      string,
      { name: string; phases: Map<string, string> }
    >();
    for (const project of projects) {
      map.set(project.id, {
        name: project.name,
        phases: new Map(project.phases.map((p) => [p.id, p.name])),
      });
    }
    return map;
  }, [projects]);

  const stats = useMemo(() => {
    const total = todos.length;
    const completed = todos.filter((t) => t.completed).length;
    const pending = total - completed;
    const highPriority = todos.filter(
      (t) => t.priority === 'high' && !t.completed
    ).length;
    const dueToday = todos.filter(
      (t) => t.dueDate === todayIso && !t.completed
    ).length;
    return { total, completed, pending, highPriority, dueToday };
  }, [todos, todayIso]);

  const visibleTodos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = todos.filter((todo) => {
      if (filter === 'active' && todo.completed) return false;
      if (filter === 'completed' && !todo.completed) return false;
      if (filter === 'today' && todo.dueDate !== todayIso) return false;

      if (projectFilter === 'unlinked' && todo.projectId) return false;
      if (
        projectFilter !== 'all' &&
        projectFilter !== 'unlinked' &&
        todo.projectId !== projectFilter
      ) {
        return false;
      }

      if (query) {
        const projMeta = todo.projectId
          ? projectLookup.get(todo.projectId)
          : undefined;
        const phaseName =
          projMeta && todo.phaseId ? projMeta.phases.get(todo.phaseId) ?? '' : '';
        const haystack = [
          todo.title,
          todo.description,
          todo.priority,
          projMeta?.name ?? '',
          phaseName,
          ...todo.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }

      if (sortBy === 'priority') {
        const diff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        if (diff !== 0) return diff;
        if (a.dueDate && b.dueDate) {
          const dateDiff = a.dueDate.localeCompare(b.dueDate);
          if (dateDiff !== 0) return dateDiff;
          if (a.dueTime && b.dueTime) return a.dueTime.localeCompare(b.dueTime);
          if (a.dueTime) return -1;
          if (b.dueTime) return 1;
        }
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      }

      if (sortBy === 'dueDate') {
        if (a.dueDate && b.dueDate) {
          const dateDiff = a.dueDate.localeCompare(b.dueDate);
          if (dateDiff !== 0) return dateDiff;
          if (a.dueTime && b.dueTime) {
            const timeDiff = a.dueTime.localeCompare(b.dueTime);
            if (timeDiff !== 0) return timeDiff;
          } else if (a.dueTime) {
            return -1;
          } else if (b.dueTime) {
            return 1;
          }
        } else if (a.dueDate) {
          return -1;
        } else if (b.dueDate) {
          return 1;
        }
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      }

      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [todos, filter, projectFilter, searchQuery, sortBy, todayIso, projectLookup]);

  const handleSaveTask = (values: TaskFormValues) => {
    if (editingTask) {
      updateTodo(session.user.id, editingTask.id, values);
      onNotify('Task updated.');
    } else {
      createTodo({
        userId: session.user.id,
        ...values,
      });
      onNotify('Task created.');
    }
    setModalOpen(false);
    setEditingTask(null);
    setTaskModalDefaults({});
    setLocalRefresh((v) => v + 1);
  };

  const handleToggleComplete = (todoId: string) => {
    toggleTodoComplete(session.user.id, todoId);
    setLocalRefresh((v) => v + 1);
  };

  const handleDeleteTask = (todoId: string) => {
    deleteTodo(session.user.id, todoId);
    setConfirmDeleteId(null);
    setLocalRefresh((v) => v + 1);
    onNotify('Task deleted.');
  };

  const handleSaveProject = (values: ProjectFormValues) => {
    if (editingProject) {
      updateProject(session.user.id, editingProject.id, values);
      onNotify('Project updated.');
    } else {
      const created = createProject({
        userId: session.user.id,
        ...values,
      });
      setSelectedProjectId(created.id);
      onNotify('Project created.');
    }
    setProjectModalOpen(false);
    setEditingProject(null);
    setLocalRefresh((v) => v + 1);
  };

  const handleDeleteProject = (projectId: string) => {
    deleteProject(session.user.id, projectId);
    if (selectedProjectId === projectId) {
      setSelectedProjectId(null);
    }
    if (projectFilter === projectId) {
      setProjectFilter('all');
    }
    setLocalRefresh((v) => v + 1);
    onNotify('Project deleted. Linked tasks were preserved in Tasks.');
  };

  const handleSaveProjectNotes = (projectId: string, notes: string) => {
    updateProjectNotes(session.user.id, projectId, notes);
    setLocalRefresh((v) => v + 1);
  };

  const handleLinkTasks = (todoIds: string[], phaseId?: string) => {
    if (!linkModalState.project) {
      return;
    }
    const count = linkTasksToProject(
      session.user.id,
      todoIds,
      linkModalState.project.id,
      phaseId
    );
    setLinkModalState({ project: null });
    setLocalRefresh((v) => v + 1);
    onNotify(
      `Linked ${count} ${count === 1 ? 'task' : 'tasks'} to ${linkModalState.project.name}.`
    );
  };

  const handleUnlinkTask = (todoId: string) => {
    unlinkTaskFromProject(session.user.id, todoId);
    setLocalRefresh((v) => v + 1);
    onNotify('Task unlinked from project.');
  };

  const availableTodosToLink = useMemo(() => {
    if (!linkModalState.project) return [];
    return todos.filter((t) => t.projectId !== linkModalState.project?.id);
  }, [todos, linkModalState.project]);

  const filterTabs: {
    id: TaskFilter;
    label: string;
    mobileLabel: string;
    count: number;
  }[] = [
    { id: 'all', label: 'All', mobileLabel: 'All', count: stats.total },
    {
      id: 'active',
      label: 'Active',
      mobileLabel: 'Active',
      count: stats.pending,
    },
    {
      id: 'completed',
      label: 'Completed',
      mobileLabel: 'Done',
      count: stats.completed,
    },
    {
      id: 'today',
      label: 'Due Today',
      mobileLabel: 'Today',
      count: stats.dueToday,
    },
  ];

  const workspaceNavItems = [
    { id: 'tasks' as const, label: 'Tasks', count: stats.pending },
    { id: 'projects' as const, label: 'Projects', count: projects.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0B1120] dark:text-slate-100">
      {/* Header Bar */}
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex h-full items-center gap-7 whitespace-nowrap shrink-0">
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-500">
                <ScanFace className="h-4.5 w-4.5" />
              </span>
              <span className="font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100">
                VeriTask
              </span>
            </div>

            {/* Desktop Inline Navigation Tabs */}
            <nav
              aria-label="Primary workspace navigation"
              className="hidden h-full items-center gap-5 lg:flex"
            >
              {workspaceNavItems.map((navItem) => {
                const active = workspaceTab === navItem.id;
                return (
                  <button
                    key={navItem.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (
                        navItem.id === 'projects' &&
                        workspaceTab === 'projects'
                      ) {
                        setSelectedProjectId(null);
                      }
                      setWorkspaceTab(navItem.id);
                    }}
                    className={`relative flex h-full items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>{navItem.label}</span>
                      <span className="font-mono text-[11px] opacity-65 tabular-nums">
                        {navItem.count}
                      </span>
                    </span>
                    {active && (
                      <motion.span
                        layoutId="workspace-nav-underline-desktop"
                        transition={{ duration: 0.18, ease: SWISS_EASE }}
                        className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-500"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Desktop User Name + Local Verification Status */}
            <div className="mr-1 hidden items-center gap-2 text-xs text-slate-600 lg:flex dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {session.user.name}
              </span>
              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                {session.method === 'face' ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    Verified Locally via Face ID
                  </>
                ) : (
                  <>
                    <KeyRound className="h-3.5 w-3.5 shrink-0" />
                    Verified via Local PIN
                  </>
                )}
              </span>
              {session.method === 'face' &&
                typeof session.matchDistance === 'number' &&
                session.matchDistance > 0 && (
                  <span className="hidden font-mono text-[11px] text-slate-400 tabular-nums xl:inline">
                    (d={session.matchDistance.toFixed(2)})
                  </span>
                )}
            </div>

            <button
              type="button"
              onClick={onOpenBackupRestore}
              aria-label="Export or import backup"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:px-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <DatabaseBackup className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Export / Import</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100 shrink-0"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ opacity: 0, rotate: -25, scale: 0.8 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 25, scale: 0.8 }}
                  transition={{ duration: 0.16, ease: SWISS_EASE }}
                  className="inline-flex"
                >
                  {theme === 'dark' ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </motion.span>
              </AnimatePresence>
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Logout"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:px-3 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Dedicated Navigation Tab Bar (Flush Underline, Zero Overlap) */}
        <nav
          aria-label="Workspace navigation"
          className="grid grid-cols-2 border-t border-slate-100 lg:hidden dark:border-slate-800/80"
        >
          {workspaceNavItems.map((navItem) => {
            const active = workspaceTab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (
                    navItem.id === 'projects' &&
                    workspaceTab === 'projects'
                  ) {
                    setSelectedProjectId(null);
                  }
                  setWorkspaceTab(navItem.id);
                }}
                className={`relative flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span>{navItem.label}</span>
                <span className="font-mono text-[11px] opacity-70 tabular-nums">
                  {navItem.count}
                </span>
                {active && (
                  <motion.span
                    layoutId="workspace-nav-underline-mobile"
                    transition={{ duration: 0.18, ease: SWISS_EASE }}
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-500"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
        {/* Compact Mobile Identity & Local Verification Line */}
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 lg:hidden dark:text-slate-400">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {session.user.name}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            {session.method === 'face' ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Verified Locally via Face ID
              </>
            ) : (
              <>
                <KeyRound className="h-3.5 w-3.5 shrink-0" />
                Verified via Local PIN
              </>
            )}
          </span>
        </div>

        <AnimatePresence mode="wait">
          {workspaceTab === 'projects' ? (
            <ProjectWorkspace
              key="workspace-projects"
              userEmail={session.user.email}
              projects={projects}
              todos={todos}
              selectedProjectId={selectedProjectId}
              onSelectProject={(projectId) => setSelectedProjectId(projectId)}
              onOpenNewProject={() => {
                setEditingProject(null);
                setProjectModalOpen(true);
              }}
              onEditProject={(project) => {
                setEditingProject(project);
                setProjectModalOpen(true);
              }}
              onDeleteProject={handleDeleteProject}
              onSaveProjectNotes={handleSaveProjectNotes}
              onOpenNewTaskForProject={(projectId, phaseId) => {
                setEditingTask(null);
                setTaskModalDefaults({ projectId, phaseId });
                setModalOpen(true);
              }}
              onOpenLinkTasks={(project, defaultPhaseId) =>
                setLinkModalState({ project, defaultPhaseId })
              }
              onEditTask={(todo) => {
                setEditingTask(todo);
                setTaskModalDefaults({});
                setModalOpen(true);
              }}
              onToggleTask={handleToggleComplete}
              onUnlinkTask={handleUnlinkTask}
            />
          ) : (
            <motion.div
              key="workspace-tasks"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: SWISS_EASE }}
            >
              {/* Page Heading + Primary CTA */}
              <div className="flex items-start justify-between gap-3 sm:items-end">
                <div className="min-w-0">
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
                    Task Workspace
                  </h1>
                  <p className="mt-1 truncate text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                    {session.user.email} · Stored locally in this browser
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingTask(null);
                    setTaskModalDefaults(
                      projectFilter !== 'all' && projectFilter !== 'unlinked'
                        ? { projectId: projectFilter }
                        : {}
                    );
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  New Task
                </button>
              </div>

        {/* 4-Column Summary Stat Strip (Crisp 1px Hairline Grid) */}
        <section
          aria-label="Task summary statistics"
          className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:mt-6 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-800"
        >
          <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Tasks
            </p>
            <motion.p
              key={`total-${stats.total}`}
              initial={{ opacity: 0.45, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: SWISS_EASE }}
              className="mt-1 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:mt-2 sm:text-3xl dark:text-slate-100"
            >
              {stats.total}
            </motion.p>
          </div>

          <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Completed
            </p>
            <motion.p
              key={`completed-${stats.completed}`}
              initial={{ opacity: 0.45, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: SWISS_EASE }}
              className="mt-1 font-mono text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums sm:mt-2 sm:text-3xl dark:text-emerald-400"
            >
              {stats.completed}
            </motion.p>
          </div>

          <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pending
            </p>
            <motion.p
              key={`pending-${stats.pending}`}
              initial={{ opacity: 0.45, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: SWISS_EASE }}
              className="mt-1 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums sm:mt-2 sm:text-3xl dark:text-slate-100"
            >
              {stats.pending}
            </motion.p>
          </div>

          <div className="bg-white px-4 py-3.5 sm:p-5 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              High Priority
            </p>
            <motion.p
              key={`high-${stats.highPriority}`}
              initial={{ opacity: 0.45, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16, ease: SWISS_EASE }}
              className="mt-1 font-mono text-2xl font-semibold tracking-tight text-red-600 tabular-nums sm:mt-2 sm:text-3xl dark:text-red-400"
            >
              {stats.highPriority}
            </motion.p>
          </div>
        </section>

        {/* Filter, Search, and Sort Toolbar */}
        <section
          aria-label="Filter and search tasks"
          className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:gap-3 lg:flex-row lg:items-center lg:justify-between"
        >
          <div
            role="tablist"
            aria-label="Task status filter"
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
                      layoutId="dashboard-filter-pill"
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

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, notes, or tags..."
                aria-label="Search tasks"
                className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:py-2 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              className={
                projects.length > 0
                  ? 'grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5'
                  : 'flex items-center'
              }
            >
              {projects.length > 0 && (
                <div className="relative flex min-w-0 items-center">
                  <FolderKanban className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
                  <select
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                    aria-label="Filter tasks by project"
                    className="w-full min-w-0 appearance-none truncate rounded-lg border border-slate-200 bg-white py-2.5 pl-8 pr-7 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:w-auto sm:max-w-[190px] sm:py-2 sm:pr-8 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value="all">Project: All</option>
                    <option value="unlinked">Project: Standalone</option>
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="relative flex w-full min-w-0 items-center sm:w-auto">
                <ArrowUpDown className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as TaskSort)}
                  aria-label="Sort tasks"
                  className="w-full min-w-0 appearance-none truncate rounded-lg border border-slate-200 bg-white py-2.5 pl-8 pr-7 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:w-auto sm:py-2 sm:pr-8 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="priority">Sort: Priority</option>
                  <option value="dueDate">Sort: Due Date</option>
                  <option value="createdAt">Sort: Newest</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Task List Surface */}
        <section
          aria-label="Task list"
          className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          {visibleTodos.length === 0 ? (
            <motion.div
              key={todos.length === 0 ? 'empty-workspace' : 'empty-filtered'}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: SWISS_EASE }}
              className="flex flex-col items-center justify-center px-4 py-12 text-center sm:px-6 sm:py-16"
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {todos.length === 0
                  ? 'Your workspace is clear'
                  : 'No tasks match your current view'}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {todos.length === 0
                  ? 'Add your first task with priority, due date, and tags. Everything saves automatically on your device.'
                  : 'Try clearing your search keyword or switching to a different status filter.'}
              </p>
              <div className="mt-5">
                {todos.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(null);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create First Task
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('all');
                      setProjectFilter('all');
                      setSearchQuery('');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </motion.div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              <AnimatePresence initial={false}>
                {visibleTodos.map((todo) => {
                  const nowHHMM = getCurrentTimeHHMM();
                  const isTimePassedToday =
                    Boolean(todo.dueDate) &&
                    todo.dueDate === todayIso &&
                    Boolean(todo.dueTime) &&
                    (todo.dueTime as string) < nowHHMM;
                  const isOverdue =
                    !todo.completed &&
                    ((Boolean(todo.dueDate) && todo.dueDate < todayIso) ||
                      isTimePassedToday);
                  const isDueToday =
                    Boolean(todo.dueDate) &&
                    todo.dueDate === todayIso &&
                    !todo.completed &&
                    !isTimePassedToday;
                  const formattedTime = todo.dueTime
                    ? formatDueTime(todo.dueTime)
                    : '';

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
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 14 }}
                      transition={{ duration: 0.18, ease: SWISS_EASE }}
                      className="group flex items-start justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/80 sm:gap-4 sm:px-5 sm:py-4 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-3.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.85 }}
                          onClick={() => handleToggleComplete(todo.id)}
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
                          <motion.span
                            initial={false}
                            animate={{
                              scale: todo.completed ? 1 : 0.6,
                              opacity: todo.completed ? 1 : 0,
                            }}
                            transition={{ duration: 0.15, ease: SWISS_EASE }}
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                          </motion.span>
                        </motion.button>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium leading-snug transition-colors ${
                              todo.completed
                                ? 'text-slate-400 line-through dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {todo.title}
                          </p>

                          {todo.description && (
                            <p
                              className={`mt-1 text-xs leading-relaxed transition-colors ${
                                todo.completed
                                  ? 'text-slate-400 dark:text-slate-500'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {todo.description}
                            </p>
                          )}

                          {/* Zero-Pill Typographic Metadata Line */}
                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className={priorityColor}>
                              {PRIORITY_LABELS[todo.priority]}
                            </span>

                            {(todo.dueDate || formattedTime) && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-mono tabular-nums ${
                                    isOverdue
                                      ? 'font-medium text-red-600 dark:text-red-400'
                                      : isDueToday
                                        ? 'font-medium text-amber-700 dark:text-amber-400'
                                        : ''
                                  }`}
                                >
                                  {todo.dueDate
                                    ? isOverdue
                                      ? `Overdue (${todo.dueDate}${formattedTime ? ` at ${formattedTime}` : ''})`
                                      : isDueToday
                                        ? `Due today${formattedTime ? ` at ${formattedTime}` : ` (${todo.dueDate})`}`
                                        : `Due ${todo.dueDate}${formattedTime ? ` at ${formattedTime}` : ''}`
                                    : `Time ${formattedTime}`}
                                </span>
                              </>
                            )}

                            {todo.projectId &&
                              projectLookup.has(todo.projectId) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedProjectId(
                                        todo.projectId ?? null
                                      );
                                      setWorkspaceTab('projects');
                                    }}
                                    className="font-medium text-blue-600 transition-colors hover:underline dark:text-blue-400"
                                  >
                                    {projectLookup.get(todo.projectId)?.name}
                                    {todo.phaseId &&
                                    projectLookup
                                      .get(todo.projectId)
                                      ?.phases.has(todo.phaseId)
                                      ? ` / ${projectLookup.get(todo.projectId)?.phases.get(todo.phaseId)}`
                                      : ''}
                                  </button>
                                </>
                              )}

                            {todo.tags.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{todo.tags.join(' / ')}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Row Actions */}
                      <div className="flex shrink-0 items-center gap-1">
                        <AnimatePresence mode="wait" initial={false}>
                          {confirmDeleteId === todo.id ? (
                            <motion.div
                              key="delete-confirm"
                              initial={{ opacity: 0, scale: 0.94 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.94 }}
                              transition={{ duration: 0.14, ease: SWISS_EASE }}
                              className="flex items-center gap-1.5"
                            >
                              <button
                                type="button"
                                onClick={() => handleDeleteTask(todo.id)}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                              >
                                Cancel
                              </button>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="row-icons"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.12 }}
                              className="flex items-center gap-1"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTask(todo);
                                  setModalOpen(true);
                                }}
                                aria-label={`Edit "${todo.title}"`}
                                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(todo.id)}
                                aria-label={`Delete "${todo.title}"`}
                                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
        </section>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <TaskModal
        isOpen={modalOpen}
        editingTask={editingTask}
        projects={projects}
        defaultProjectId={taskModalDefaults.projectId}
        defaultPhaseId={taskModalDefaults.phaseId}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
          setTaskModalDefaults({});
        }}
        onSave={handleSaveTask}
      />

      <ProjectModal
        isOpen={projectModalOpen}
        editingProject={editingProject}
        onClose={() => {
          setProjectModalOpen(false);
          setEditingProject(null);
        }}
        onSave={handleSaveProject}
      />

      <LinkTasksModal
        isOpen={Boolean(linkModalState.project)}
        project={linkModalState.project}
        allProjects={projects}
        availableTodos={availableTodosToLink}
        defaultPhaseId={linkModalState.defaultPhaseId}
        onClose={() => setLinkModalState({ project: null })}
        onLink={handleLinkTasks}
      />
    </div>
  );
}
