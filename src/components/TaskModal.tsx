import { useEffect, useState, type FormEvent } from 'react';
import { Check, Clock, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ProjectItem, TaskPriority, TaskTag, TodoItem } from '../types';

export interface TaskFormValues {
  title: string;
  description: string;
  dueDate: string;
  dueTime: string;
  priority: TaskPriority;
  tags: TaskTag[];
  projectId?: string;
  phaseId?: string;
}

interface TaskModalProps {
  isOpen: boolean;
  editingTask: TodoItem | null;
  projects: ProjectItem[];
  defaultProjectId?: string;
  defaultPhaseId?: string;
  onClose: () => void;
  onSave: (values: TaskFormValues) => void;
}

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const TAG_OPTIONS: TaskTag[] = ['Work', 'Personal', 'Urgent'];
const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

export default function TaskModal({
  isOpen,
  editingTask,
  projects,
  defaultProjectId,
  defaultPhaseId,
  onClose,
  onSave,
}: TaskModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [includeTime, setIncludeTime] = useState(false);
  const [dueTime, setDueTime] = useState('09:00');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [tags, setTags] = useState<TaskTag[]>([]);
  const [projectId, setProjectId] = useState('');
  const [phaseId, setPhaseId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description);
      setDueDate(editingTask.dueDate);
      const hasExistingTime = Boolean(editingTask.dueTime);
      setIncludeTime(hasExistingTime);
      setDueTime(editingTask.dueTime || '09:00');
      setPriority(editingTask.priority);
      setTags(editingTask.tags);
      setProjectId(editingTask.projectId || '');
      setPhaseId(editingTask.phaseId || '');
    } else {
      setTitle('');
      setDescription('');
      setDueDate('');
      setIncludeTime(false);
      setDueTime('09:00');
      setPriority('medium');
      setTags([]);
      setProjectId(defaultProjectId || '');
      setPhaseId(defaultProjectId ? defaultPhaseId || '' : '');
    }
    setError(null);
  }, [isOpen, editingTask, defaultProjectId, defaultPhaseId]);

  const selectedProject = projects.find((p) => p.id === projectId) ?? null;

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

  const toggleTag = (tag: TaskTag) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a task title.');
      return;
    }
    onSave({
      title: title.trim(),
      description: description.trim(),
      dueDate,
      dueTime: includeTime ? dueTime : '',
      priority,
      tags,
      projectId: projectId || undefined,
      phaseId: projectId && phaseId ? phaseId : undefined,
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="task-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: SWISS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-[2px] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            key="task-modal-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: SWISS_EASE }}
            className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <h2
                id="task-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingTask ? 'Edit Task' : 'New Task'}
              </h2>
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
              className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6"
            >
              <AnimatePresence>
                {error && (
                  <motion.p
                    role="alert"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <div>
                <label
                  htmlFor="task-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Title
                </label>
                <input
                  id="task-title"
                  type="text"
                  required
                  autoFocus
                  maxLength={200}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Prepare quarterly product roadmap"
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="task-description"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Description
                </label>
                <textarea
                  id="task-description"
                  rows={3}
                  maxLength={2000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add notes, deliverables, or context..."
                  className="mt-1.5 w-full resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="task-due-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Due Date
                  </label>
                  <input
                    id="task-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Priority
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                    {PRIORITY_OPTIONS.map((option) => {
                      const active = priority === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setPriority(option.value)}
                          className={`relative rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="task-priority-pill"
                              transition={{ duration: 0.18, ease: SWISS_EASE }}
                              className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-slate-900"
                            />
                          )}
                          <span className="relative z-10">{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Optional Completion Time Checklist Toggle */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={includeTime}
                    onClick={() => setIncludeTime((prev) => !prev)}
                    className="inline-flex items-center gap-2.5 text-left"
                  >
                    <span
                      className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                        includeTime
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'border-slate-300 bg-white text-transparent hover:border-blue-500 dark:border-slate-600 dark:bg-slate-900'
                      }`}
                    >
                      <motion.span
                        initial={false}
                        animate={{
                          scale: includeTime ? 1 : 0.6,
                          opacity: includeTime ? 1 : 0,
                        }}
                        transition={{ duration: 0.14, ease: SWISS_EASE }}
                      >
                        <Check className="h-3 w-3" strokeWidth={2.75} />
                      </motion.span>
                    </span>
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Set completion time
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      (optional)
                    </span>
                  </button>

                  {includeTime && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      <Clock className="h-3 w-3" />
                      {dueTime || '--:--'}
                    </span>
                  )}
                </div>

                <AnimatePresence initial={false}>
                  {includeTime && (
                    <motion.div
                      key="task-due-time-field"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: SWISS_EASE }}
                      className="mt-3"
                    >
                      <label htmlFor="task-due-time" className="sr-only">
                        Completion Time
                      </label>
                      <input
                        id="task-due-time"
                        type="time"
                        value={dueTime}
                        onChange={(e) => setDueTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tags
                </span>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {TAG_OPTIONS.map((tag) => {
                    const selected = tags.includes(tag);
                    return (
                      <motion.button
                        key={tag}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        aria-pressed={selected}
                        onClick={() => toggleTag(tag)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          selected
                            ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {tag}
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {projects.length > 0 && (
                <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
                  <div>
                    <label
                      htmlFor="task-project"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Linked Project{' '}
                      <span className="font-normal text-slate-400">
                        (optional)
                      </span>
                    </label>
                    <select
                      id="task-project"
                      value={projectId}
                      onChange={(e) => {
                        const nextProjId = e.target.value;
                        setProjectId(nextProjId);
                        setPhaseId('');
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">None (Standalone task)</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="task-phase"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Project Phase{' '}
                      <span className="font-normal text-slate-400">
                        (optional)
                      </span>
                    </label>
                    <select
                      id="task-phase"
                      value={phaseId}
                      disabled={
                        !selectedProject || selectedProject.phases.length === 0
                      }
                      onChange={(e) => setPhaseId(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">
                        {!selectedProject
                          ? 'Select a project first'
                          : selectedProject.phases.length === 0
                            ? 'No phases in project'
                            : 'Project-wide (No phase)'}
                      </option>
                      {selectedProject?.phases.map((phase) => (
                        <option key={phase.id} value={phase.id}>
                          {phase.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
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
                  {editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
