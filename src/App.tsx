import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { AuthSession, ModelLoadProgress, ThemeMode } from './types';
import { initializeFaceModels } from './services/faceAuth';
import {
  getStoredTheme,
  setStoredTheme,
  type ImportBackupResult,
} from './services/storage';
import AuthView from './components/AuthView';
import BackupRestoreModal from './components/BackupRestoreModal';
import Dashboard from './components/Dashboard';

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [session, setSession] = useState<AuthSession | null>(null);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [modelProgress, setModelProgress] = useState<ModelLoadProgress>({
    status: 'loading',
    stage: 'Preparing facial recognition engine...',
    percent: 8,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    setStoredTheme(theme);
  }, [theme]);

  const loadModels = useCallback(() => {
    setModelProgress({
      status: 'loading',
      stage: 'Loading facial recognition models...',
      percent: 10,
    });
    initializeFaceModels((progress) => {
      setModelProgress(progress);
    }).catch(() => {
      // Error state is already pushed through the progress callback
    });
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleRestored = (result: ImportBackupResult) => {
    setDataVersion((v) => v + 1);
    if (session && session.user.id === result.user.id) {
      setSession({
        ...session,
        user: result.user,
      });
    }
    setToastMessage(
      `Restored ${result.user.name} with ${result.importedProjectCount} projects and ${result.importedTaskCount} tasks.`
    );
  };

  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.2, ease: SWISS_EASE }}
    >
      <AnimatePresence mode="wait">
        {session ? (
          <motion.div
            key="dashboard-page"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: SWISS_EASE }}
          >
            <Dashboard
              session={session}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onOpenBackupRestore={() => setBackupModalOpen(true)}
              onLogout={() => {
                setSession(null);
                setToastMessage('Signed out safely.');
              }}
              onNotify={(msg) => setToastMessage(msg)}
              dataVersion={dataVersion}
            />
          </motion.div>
        ) : (
          <motion.div
            key="auth-page"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: SWISS_EASE }}
          >
            <AuthView
              modelProgress={modelProgress}
              onRetryModels={loadModels}
              onAuthenticated={(newSession) => {
                setSession(newSession);
                setToastMessage(
                  newSession.method === 'face'
                    ? `Welcome back, ${newSession.user.name} — verified locally via Face ID.`
                    : `Signed in as ${newSession.user.name} via Fallback PIN.`
                );
              }}
              onOpenBackupRestore={() => setBackupModalOpen(true)}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              accountVersion={dataVersion}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <BackupRestoreModal
        isOpen={backupModalOpen}
        activeUser={session?.user ?? null}
        onClose={() => setBackupModalOpen(false)}
        onRestored={handleRestored}
      />

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            key={toastMessage}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.18, ease: SWISS_EASE }}
            className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="leading-snug">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Dismiss notification"
              className="ml-1 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
