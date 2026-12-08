import type {
  BackupFileEnvelope,
  EncryptedBackupPayload,
  PlainBackupPayload,
  ProjectItem,
  ProjectPhase,
  TaskPriority,
  TaskTag,
  ThemeMode,
  TodoItem,
  UserAccount,
} from '../types';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  generateId,
  hashPin,
  verifyPin,
} from './crypto';

const USERS_STORAGE_KEY = 'veritask_users_v1';
const TODOS_STORAGE_KEY = 'veritask_todos_v1';
const PROJECTS_STORAGE_KEY = 'veritask_projects_v1';
const THEME_STORAGE_KEY = 'veritask_theme_v1';

const VALID_PRIORITIES: ReadonlySet<TaskPriority> = new Set([
  'low',
  'medium',
  'high',
]);

const VALID_TAGS: ReadonlySet<TaskTag> = new Set([
  'Work',
  'Personal',
  'Urgent',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidDescriptor(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 128 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function sanitizeString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().slice(0, maxLength);
}

function validateUserAccount(raw: unknown): UserAccount {
  if (!isRecord(raw)) {
    throw new Error('Invalid user profile object in backup.');
  }

  const id = sanitizeString(raw.id, 128) || generateId();
  const name = sanitizeString(raw.name, 120);
  const email = sanitizeString(raw.email, 180).toLowerCase();
  const pinHash = sanitizeString(raw.pinHash, 256);
  const pinSalt = sanitizeString(raw.pinSalt, 256);

  if (!name || !email) {
    throw new Error('Backup user profile is missing a valid name or email.');
  }
  if (!pinHash || !pinSalt) {
    throw new Error('Backup user profile is missing fallback PIN credentials.');
  }
  if (!isValidDescriptor(raw.faceDescriptor)) {
    throw new Error(
      'Backup user profile contains an invalid 128D facial descriptor.'
    );
  }

  const now = new Date().toISOString();
  return {
    id,
    name,
    email,
    pinHash,
    pinSalt,
    faceDescriptor: [...raw.faceDescriptor],
    createdAt: sanitizeString(raw.createdAt, 64) || now,
    lastLoginAt: sanitizeString(raw.lastLoginAt, 64) || now,
  };
}

function validateTodoItem(raw: unknown, userId: string): TodoItem {
  if (!isRecord(raw)) {
    throw new Error('Invalid task entry in backup.');
  }

  const title = sanitizeString(raw.title, 200);
  if (!title) {
    throw new Error('Backup contains a task without a title.');
  }

  const priority: TaskPriority = VALID_PRIORITIES.has(
    raw.priority as TaskPriority
  )
    ? (raw.priority as TaskPriority)
    : 'medium';

  const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
  const tags: TaskTag[] = Array.from(
    new Set(
      rawTags.filter((tag): tag is TaskTag => VALID_TAGS.has(tag as TaskTag))
    )
  );

  const dueDateRaw = sanitizeString(raw.dueDate, 16);
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDateRaw) ? dueDateRaw : '';
  const dueTimeRaw = sanitizeString(raw.dueTime, 8);
  const dueTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(dueTimeRaw) ? dueTimeRaw : '';
  const projectId = sanitizeString(raw.projectId, 128) || undefined;
  const phaseId = projectId
    ? sanitizeString(raw.phaseId, 128) || undefined
    : undefined;
  const now = new Date().toISOString();

  return {
    id: sanitizeString(raw.id, 128) || generateId(),
    userId,
    title,
    description: sanitizeString(raw.description, 2000),
    dueDate,
    dueTime,
    priority,
    tags,
    completed: Boolean(raw.completed),
    projectId,
    phaseId,
    createdAt: sanitizeString(raw.createdAt, 64) || now,
    updatedAt: sanitizeString(raw.updatedAt, 64) || now,
  };
}

function validateProjectPhase(raw: unknown, fallbackOrder: number): ProjectPhase {
  if (!isRecord(raw)) {
    throw new Error('Invalid project phase entry.');
  }

  const name = sanitizeString(raw.name, 140);
  if (!name) {
    throw new Error('Each project phase must have a name.');
  }

  const startDateRaw = sanitizeString(raw.startDate, 16);
  const endDateRaw = sanitizeString(raw.endDate, 16);
  const startTimeRaw = sanitizeString(raw.startTime, 8);
  const endTimeRaw = sanitizeString(raw.endTime, 8);
  const isValidStart = /^\d{4}-\d{2}-\d{2}$/.test(startDateRaw);
  const isValidEnd = /^\d{4}-\d{2}-\d{2}$/.test(endDateRaw);

  if (!isValidStart || !isValidEnd) {
    throw new Error(`Phase "${name}" requires valid start and end dates.`);
  }
  if (endDateRaw < startDateRaw) {
    throw new Error(
      `Phase "${name}" end date cannot be earlier than its start date.`
    );
  }

  const startTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(startTimeRaw)
    ? startTimeRaw
    : '';
  const endTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(endTimeRaw) ? endTimeRaw : '';

  if (
    startDateRaw === endDateRaw &&
    startTime &&
    endTime &&
    endTime < startTime
  ) {
    throw new Error(
      `Phase "${name}" end time cannot be earlier than its start time on the same day.`
    );
  }

  const order =
    typeof raw.order === 'number' && Number.isFinite(raw.order)
      ? Math.max(0, Math.floor(raw.order))
      : fallbackOrder;

  return {
    id: sanitizeString(raw.id, 128) || generateId(),
    name,
    startDate: startDateRaw,
    startTime,
    endDate: endDateRaw,
    endTime,
    order,
  };
}

function validateProjectItem(raw: unknown, userId: string): ProjectItem {
  if (!isRecord(raw)) {
    throw new Error('Invalid project entry in backup.');
  }

  const name = sanitizeString(raw.name, 160);
  if (!name) {
    throw new Error('Backup contains a project without a name.');
  }

  const rawPhases = Array.isArray(raw.phases) ? raw.phases : [];
  const phases: ProjectPhase[] = rawPhases
    .map((phase, idx) => validateProjectPhase(phase, idx))
    .sort((a, b) => a.order - b.order)
    .map((phase, idx) => ({ ...phase, order: idx }));

  const now = new Date().toISOString();

  return {
    id: sanitizeString(raw.id, 128) || generateId(),
    userId,
    name,
    description: sanitizeString(raw.description, 1000),
    notes: sanitizeString(raw.notes, 10000),
    phases,
    createdAt: sanitizeString(raw.createdAt, 64) || now,
    updatedAt: sanitizeString(raw.updatedAt, 64) || now,
  };
}

function readJsonArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(key: string, value: T[]): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export function getUsers(): UserAccount[] {
  const rawUsers = readJsonArray<unknown>(USERS_STORAGE_KEY);
  const validUsers: UserAccount[] = [];
  for (const item of rawUsers) {
    try {
      validUsers.push(validateUserAccount(item));
    } catch {
      // Skip corrupted entries safely
    }
  }
  return validUsers;
}

export function getUserById(userId: string): UserAccount | undefined {
  return getUsers().find((u) => u.id === userId);
}

export function getUserByEmail(email: string): UserAccount | undefined {
  const normalized = email.trim().toLowerCase();
  return getUsers().find((u) => u.email === normalized);
}

export interface RegisterUserInput {
  name: string;
  email: string;
  pin: string;
  faceDescriptor: number[];
}

export async function registerUser(
  input: RegisterUserInput
): Promise<UserAccount> {
  const name = sanitizeString(input.name, 120);
  const email = sanitizeString(input.email, 180).toLowerCase();
  const pin = input.pin.trim();

  if (!name) {
    throw new Error('Please enter your full name.');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('Fallback PIN must be 4 to 6 numeric digits.');
  }
  if (!isValidDescriptor(input.faceDescriptor)) {
    throw new Error('Facial descriptor capture is incomplete. Please try again.');
  }

  const existingUsers = getUsers();
  if (existingUsers.some((u) => u.email === email)) {
    throw new Error(
      'An account with this email already exists on this device. Sign in instead.'
    );
  }

  const { hash, salt } = await hashPin(pin);
  const now = new Date().toISOString();

  const newUser: UserAccount = {
    id: generateId(),
    name,
    email,
    pinHash: hash,
    pinSalt: salt,
    faceDescriptor: [...input.faceDescriptor],
    createdAt: now,
    lastLoginAt: now,
  };

  writeJsonArray(USERS_STORAGE_KEY, [...existingUsers, newUser]);
  return newUser;
}

export async function authenticateWithPin(
  email: string,
  pin: string
): Promise<UserAccount> {
  const user = getUserByEmail(email);
  if (!user) {
    throw new Error('No local account found for that email address.');
  }
  const ok = await verifyPin(pin.trim(), user.pinHash, user.pinSalt);
  if (!ok) {
    throw new Error('Incorrect PIN. Please check your 4–6 digit PIN and retry.');
  }
  return touchUserLogin(user.id);
}

export function touchUserLogin(userId: string): UserAccount {
  const users = getUsers();
  const now = new Date().toISOString();
  let updatedUser: UserAccount | undefined;

  const nextUsers = users.map((u) => {
    if (u.id === userId) {
      updatedUser = { ...u, lastLoginAt: now };
      return updatedUser;
    }
    return u;
  });

  if (!updatedUser) {
    throw new Error('User account could not be found in local storage.');
  }

  writeJsonArray(USERS_STORAGE_KEY, nextUsers);
  return updatedUser;
}

export function getAllTodos(): TodoItem[] {
  return readJsonArray<TodoItem>(TODOS_STORAGE_KEY);
}

export function getTodosByUser(userId: string): TodoItem[] {
  return getAllTodos().filter((todo) => todo.userId === userId);
}

export interface CreateTodoInput {
  userId: string;
  title: string;
  description: string;
  dueDate: string;
  dueTime?: string;
  priority: TaskPriority;
  tags: TaskTag[];
  projectId?: string;
  phaseId?: string;
}

export function createTodo(input: CreateTodoInput): TodoItem {
  const title = sanitizeString(input.title, 200);
  if (!title) {
    throw new Error('Task title is required.');
  }

  const dueTimeRaw = sanitizeString(input.dueTime, 8);
  const dueTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(dueTimeRaw) ? dueTimeRaw : '';
  const projectId = sanitizeString(input.projectId, 128) || undefined;
  const phaseId = projectId
    ? sanitizeString(input.phaseId, 128) || undefined
    : undefined;

  const now = new Date().toISOString();
  const newTodo: TodoItem = {
    id: generateId(),
    userId: input.userId,
    title,
    description: sanitizeString(input.description, 2000),
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ? input.dueDate : '',
    dueTime,
    priority: VALID_PRIORITIES.has(input.priority) ? input.priority : 'medium',
    tags: Array.from(
      new Set(input.tags.filter((tag) => VALID_TAGS.has(tag)))
    ),
    completed: false,
    projectId,
    phaseId,
    createdAt: now,
    updatedAt: now,
  };

  const all = getAllTodos();
  writeJsonArray(TODOS_STORAGE_KEY, [newTodo, ...all]);
  return newTodo;
}

export interface UpdateTodoInput {
  title: string;
  description: string;
  dueDate: string;
  dueTime?: string;
  priority: TaskPriority;
  tags: TaskTag[];
  completed?: boolean;
  projectId?: string;
  phaseId?: string;
}

export function updateTodo(
  userId: string,
  todoId: string,
  patch: UpdateTodoInput
): TodoItem {
  const title = sanitizeString(patch.title, 200);
  if (!title) {
    throw new Error('Task title is required.');
  }

  const dueTimeRaw = sanitizeString(patch.dueTime, 8);
  const dueTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(dueTimeRaw) ? dueTimeRaw : '';

  const all = getAllTodos();
  let updated: TodoItem | undefined;
  const now = new Date().toISOString();

  const next = all.map((item) => {
    if (item.id === todoId && item.userId === userId) {
      const nextProjectId =
        'projectId' in patch
          ? sanitizeString(patch.projectId, 128) || undefined
          : item.projectId;
      const nextPhaseId = !nextProjectId
        ? undefined
        : 'phaseId' in patch
          ? sanitizeString(patch.phaseId, 128) || undefined
          : item.phaseId;

      updated = {
        ...item,
        title,
        description: sanitizeString(patch.description, 2000),
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(patch.dueDate) ? patch.dueDate : '',
        dueTime,
        priority: VALID_PRIORITIES.has(patch.priority)
          ? patch.priority
          : item.priority,
        tags: Array.from(
          new Set(patch.tags.filter((tag) => VALID_TAGS.has(tag)))
        ),
        completed:
          typeof patch.completed === 'boolean'
            ? patch.completed
            : item.completed,
        projectId: nextProjectId,
        phaseId: nextPhaseId,
        updatedAt: now,
      };
      return updated;
    }
    return item;
  });

  if (!updated) {
    throw new Error('Task not found.');
  }

  writeJsonArray(TODOS_STORAGE_KEY, next);
  return updated;
}

export function toggleTodoComplete(userId: string, todoId: string): TodoItem {
  const all = getAllTodos();
  let updated: TodoItem | undefined;
  const now = new Date().toISOString();

  const next = all.map((item) => {
    if (item.id === todoId && item.userId === userId) {
      updated = {
        ...item,
        completed: !item.completed,
        updatedAt: now,
      };
      return updated;
    }
    return item;
  });

  if (!updated) {
    throw new Error('Task not found.');
  }

  writeJsonArray(TODOS_STORAGE_KEY, next);
  return updated;
}

export function deleteTodo(userId: string, todoId: string): void {
  const all = getAllTodos();
  const next = all.filter(
    (item) => !(item.id === todoId && item.userId === userId)
  );
  writeJsonArray(TODOS_STORAGE_KEY, next);
}

// ---------------------------------------------------------------------------
// Project & Phase Persistence
// ---------------------------------------------------------------------------

export function getAllProjects(): ProjectItem[] {
  return readJsonArray<ProjectItem>(PROJECTS_STORAGE_KEY);
}

export function getProjectsByUser(userId: string): ProjectItem[] {
  return getAllProjects().filter((project) => project.userId === userId);
}

export interface ProjectPhaseInput {
  id?: string;
  name: string;
  startDate: string;
  startTime?: string;
  endDate: string;
  endTime?: string;
}

export interface CreateProjectInput {
  userId: string;
  name: string;
  description: string;
  notes?: string;
  phases: ProjectPhaseInput[];
}

export function createProject(input: CreateProjectInput): ProjectItem {
  const name = sanitizeString(input.name, 160);
  if (!name) {
    throw new Error('Project name is required.');
  }

  const phases: ProjectPhase[] = input.phases.map((phase, idx) =>
    validateProjectPhase(
      {
        id: phase.id || generateId(),
        name: phase.name,
        startDate: phase.startDate,
        startTime: phase.startTime,
        endDate: phase.endDate,
        endTime: phase.endTime,
        order: idx,
      },
      idx
    )
  );

  const now = new Date().toISOString();
  const newProject: ProjectItem = {
    id: generateId(),
    userId: input.userId,
    name,
    description: sanitizeString(input.description, 1000),
    notes: sanitizeString(input.notes, 10000),
    phases,
    createdAt: now,
    updatedAt: now,
  };

  const all = getAllProjects();
  writeJsonArray(PROJECTS_STORAGE_KEY, [newProject, ...all]);
  return newProject;
}

export interface UpdateProjectInput {
  name: string;
  description: string;
  notes?: string;
  phases: ProjectPhaseInput[];
}

export function updateProject(
  userId: string,
  projectId: string,
  patch: UpdateProjectInput
): ProjectItem {
  const name = sanitizeString(patch.name, 160);
  if (!name) {
    throw new Error('Project name is required.');
  }

  const phases: ProjectPhase[] = patch.phases.map((phase, idx) =>
    validateProjectPhase(
      {
        id: phase.id || generateId(),
        name: phase.name,
        startDate: phase.startDate,
        startTime: phase.startTime,
        endDate: phase.endDate,
        endTime: phase.endTime,
        order: idx,
      },
      idx
    )
  );

  const validPhaseIds = new Set(phases.map((p) => p.id));
  const all = getAllProjects();
  let updated: ProjectItem | undefined;
  const now = new Date().toISOString();

  const next = all.map((project) => {
    if (project.id === projectId && project.userId === userId) {
      updated = {
        ...project,
        name,
        description: sanitizeString(patch.description, 1000),
        notes:
          typeof patch.notes === 'string'
            ? sanitizeString(patch.notes, 10000)
            : project.notes,
        phases,
        updatedAt: now,
      };
      return updated;
    }
    return project;
  });

  if (!updated) {
    throw new Error('Project not found.');
  }

  writeJsonArray(PROJECTS_STORAGE_KEY, next);

  // Safely clear phaseId on linked tasks if their phase was removed
  const allTodos = getAllTodos();
  let todosChanged = false;
  const nextTodos = allTodos.map((todo) => {
    if (
      todo.userId === userId &&
      todo.projectId === projectId &&
      todo.phaseId &&
      !validPhaseIds.has(todo.phaseId)
    ) {
      todosChanged = true;
      return {
        ...todo,
        phaseId: undefined,
        updatedAt: now,
      };
    }
    return todo;
  });

  if (todosChanged) {
    writeJsonArray(TODOS_STORAGE_KEY, nextTodos);
  }

  return updated;
}

export function updateProjectNotes(
  userId: string,
  projectId: string,
  notes: string
): ProjectItem {
  const all = getAllProjects();
  let updated: ProjectItem | undefined;
  const now = new Date().toISOString();

  const next = all.map((project) => {
    if (project.id === projectId && project.userId === userId) {
      updated = {
        ...project,
        notes: sanitizeString(notes, 10000),
        updatedAt: now,
      };
      return updated;
    }
    return project;
  });

  if (!updated) {
    throw new Error('Project not found.');
  }

  writeJsonArray(PROJECTS_STORAGE_KEY, next);
  return updated;
}

export function deleteProject(userId: string, projectId: string): void {
  const allProjects = getAllProjects();
  const nextProjects = allProjects.filter(
    (project) => !(project.id === projectId && project.userId === userId)
  );
  writeJsonArray(PROJECTS_STORAGE_KEY, nextProjects);

  // Safe cascading: unlink tasks instead of deleting them
  const now = new Date().toISOString();
  const allTodos = getAllTodos();
  let changed = false;
  const nextTodos = allTodos.map((todo) => {
    if (todo.userId === userId && todo.projectId === projectId) {
      changed = true;
      return {
        ...todo,
        projectId: undefined,
        phaseId: undefined,
        updatedAt: now,
      };
    }
    return todo;
  });
  if (changed) {
    writeJsonArray(TODOS_STORAGE_KEY, nextTodos);
  }
}

export function linkTasksToProject(
  userId: string,
  todoIds: string[],
  projectId: string,
  phaseId?: string
): number {
  const idSet = new Set(todoIds);
  if (idSet.size === 0) {
    return 0;
  }

  const now = new Date().toISOString();
  const normalizedPhaseId = sanitizeString(phaseId, 128) || undefined;
  const allTodos = getAllTodos();
  let linkedCount = 0;

  const nextTodos = allTodos.map((todo) => {
    if (todo.userId === userId && idSet.has(todo.id)) {
      linkedCount += 1;
      return {
        ...todo,
        projectId,
        phaseId: normalizedPhaseId,
        updatedAt: now,
      };
    }
    return todo;
  });

  if (linkedCount > 0) {
    writeJsonArray(TODOS_STORAGE_KEY, nextTodos);
  }
  return linkedCount;
}

export function unlinkTaskFromProject(userId: string, todoId: string): void {
  const now = new Date().toISOString();
  const allTodos = getAllTodos();
  let changed = false;

  const nextTodos = allTodos.map((todo) => {
    if (todo.userId === userId && todo.id === todoId) {
      changed = true;
      return {
        ...todo,
        projectId: undefined,
        phaseId: undefined,
        updatedAt: now,
      };
    }
    return todo;
  });

  if (changed) {
    writeJsonArray(TODOS_STORAGE_KEY, nextTodos);
  }
}

export interface BackupInspection {
  isEncrypted: boolean;
  exportedAt: string;
  emailPreview?: string;
  taskCountPreview?: number;
  projectCountPreview?: number;
}

export function inspectBackupFile(rawText: string): BackupInspection {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!isRecord(parsed) || parsed.format !== 'veritask-backup') {
    throw new Error(
      'Unrecognized backup format. Please choose a VeriTask backup JSON file.'
    );
  }

  if (parsed.encrypted === true) {
    return {
      isEncrypted: true,
      exportedAt: sanitizeString(parsed.exportedAt, 64),
    };
  }

  const user = isRecord(parsed.user) ? parsed.user : null;
  const todos = Array.isArray(parsed.todos) ? parsed.todos : [];
  const projects = Array.isArray(parsed.projects) ? parsed.projects : [];

  return {
    isEncrypted: false,
    exportedAt: sanitizeString(parsed.exportedAt, 64),
    emailPreview: user ? sanitizeString(user.email, 180) : undefined,
    taskCountPreview: todos.length,
    projectCountPreview: projects.length,
  };
}

export async function exportAccountBackup(
  userId: string,
  options?: { encrypt?: boolean; passphrase?: string }
): Promise<string> {
  const user = getUserById(userId);
  if (!user) {
    throw new Error('Active account could not be found for backup.');
  }
  const todos = getTodosByUser(userId);
  const projects = getProjectsByUser(userId);

  const plainPayload: PlainBackupPayload = {
    format: 'veritask-backup',
    version: 1,
    encrypted: false,
    exportedAt: new Date().toISOString(),
    user,
    todos,
    projects,
  };

  if (options?.encrypt) {
    const encryptedEnvelope: EncryptedBackupPayload =
      await encryptBackupPayload(plainPayload, options.passphrase ?? '');
    return JSON.stringify(encryptedEnvelope, null, 2);
  }

  return JSON.stringify(plainPayload, null, 2);
}

export interface ImportBackupResult {
  user: UserAccount;
  importedTaskCount: number;
  importedProjectCount: number;
  replacedExisting: boolean;
}

export async function importAccountBackup(
  rawText: string,
  passphrase?: string
): Promise<ImportBackupResult> {
  let envelope: unknown;
  try {
    envelope = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!isRecord(envelope) || envelope.format !== 'veritask-backup') {
    throw new Error(
      'This file is not a valid VeriTask backup. Expected format "veritask-backup".'
    );
  }

  let plainData: unknown;
  if (envelope.encrypted === true) {
    plainData = await decryptBackupPayload<BackupFileEnvelope>(
      envelope as unknown as EncryptedBackupPayload,
      passphrase ?? ''
    );
  } else {
    plainData = envelope;
  }

  if (!isRecord(plainData)) {
    throw new Error('Backup payload structure is invalid.');
  }

  const validatedUser = validateUserAccount(plainData.user);
  const rawTodos = Array.isArray(plainData.todos) ? plainData.todos : [];
  const rawProjects = Array.isArray(plainData.projects) ? plainData.projects : [];

  const users = getUsers();
  const existingUser = users.find(
    (u) => u.id === validatedUser.id || u.email === validatedUser.email
  );

  const finalUserId = existingUser ? existingUser.id : validatedUser.id;
  const mergedUser: UserAccount = {
    ...validatedUser,
    id: finalUserId,
  };

  const validatedProjects = rawProjects.map((item) =>
    validateProjectItem(item, finalUserId)
  );
  const validProjectMap = new Map(
    validatedProjects.map((project) => [
      project.id,
      new Set(project.phases.map((p) => p.id)),
    ])
  );

  const validatedTodos = rawTodos.map((item) => {
    const validated = validateTodoItem(item, finalUserId);
    if (validated.projectId && !validProjectMap.has(validated.projectId)) {
      return { ...validated, projectId: undefined, phaseId: undefined };
    }
    if (
      validated.projectId &&
      validated.phaseId &&
      !validProjectMap.get(validated.projectId)?.has(validated.phaseId)
    ) {
      return { ...validated, phaseId: undefined };
    }
    return validated;
  });

  const nextUsers = existingUser
    ? users.map((u) => (u.id === existingUser.id ? mergedUser : u))
    : [...users, mergedUser];

  const otherUsersTodos = getAllTodos().filter(
    (t) => t.userId !== finalUserId
  );
  const otherUsersProjects = getAllProjects().filter(
    (p) => p.userId !== finalUserId
  );

  writeJsonArray(USERS_STORAGE_KEY, nextUsers);
  writeJsonArray(TODOS_STORAGE_KEY, [...validatedTodos, ...otherUsersTodos]);
  writeJsonArray(PROJECTS_STORAGE_KEY, [
    ...validatedProjects,
    ...otherUsersProjects,
  ]);

  return {
    user: mergedUser,
    importedTaskCount: validatedTodos.length,
    importedProjectCount: validatedProjects.length,
    replacedExisting: Boolean(existingUser),
  };
}

export function getStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // Fallback to light
  }
  return 'light';
}

export function setStoredTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors in restricted environments
  }
}
