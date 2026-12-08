export type TaskPriority = 'low' | 'medium' | 'high';

export type TaskTag = 'Work' | 'Personal' | 'Urgent';

export type TaskFilter = 'all' | 'active' | 'completed' | 'today';

export type TaskSort = 'priority' | 'dueDate' | 'createdAt';

export type ProjectFilter = 'all' | 'active' | 'completed' | 'atRisk';

export type WorkspaceTab = 'tasks' | 'projects';

export type AuthMethod = 'face' | 'pin';

export type ThemeMode = 'light' | 'dark';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  pinHash: string;
  pinSalt: string;
  faceDescriptor: number[]; // 128-dimensional facial descriptor vector
  createdAt: string;
  lastLoginAt: string;
}

export interface ProjectPhase {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  startTime?: string; // HH:MM (24-hour) or empty string
  endDate: string; // YYYY-MM-DD
  endTime?: string; // HH:MM (24-hour) or empty string
  order: number;
}

export interface ProjectItem {
  id: string;
  userId: string;
  name: string;
  description: string;
  notes: string;
  phases: ProjectPhase[];
  createdAt: string;
  updatedAt: string;
}

export interface TodoItem {
  id: string;
  userId: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD or empty string
  dueTime?: string; // HH:MM (24-hour) or empty string
  priority: TaskPriority;
  tags: TaskTag[];
  completed: boolean;
  projectId?: string;
  phaseId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  user: UserAccount;
  method: AuthMethod;
  matchDistance?: number; // Euclidean distance when authenticated via Face ID
  authenticatedAt: string;
}

export interface FaceMatchResult {
  user: UserAccount;
  distance: number;
}

export interface ModelLoadProgress {
  status: 'idle' | 'loading' | 'ready' | 'error';
  stage: string;
  percent: number;
  source?: 'local' | 'cdn';
  error?: string;
}

export interface PlainBackupPayload {
  format: 'veritask-backup';
  version: 1;
  encrypted: false;
  exportedAt: string;
  user: UserAccount;
  todos: TodoItem[];
  projects?: ProjectItem[];
}

export interface EncryptedBackupPayload {
  format: 'veritask-backup';
  version: 1;
  encrypted: true;
  exportedAt: string;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // Base64
  iv: string; // Base64
  ciphertext: string; // Base64
}

export type BackupFileEnvelope = PlainBackupPayload | EncryptedBackupPayload;
