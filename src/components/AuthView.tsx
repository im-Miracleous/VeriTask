import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Sun,
  Upload,
  UserPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  AuthSession,
  ModelLoadProgress,
  ThemeMode,
  UserAccount,
} from '../types';
import {
  DEFAULT_MATCH_THRESHOLD,
  extractFaceDescriptor,
  matchFaceDescriptor,
} from '../services/faceAuth';
import {
  authenticateWithPin,
  getUsers,
  registerUser,
  touchUserLogin,
} from '../services/storage';
import WebcamScanner from './WebcamScanner';

interface AuthViewProps {
  modelProgress: ModelLoadProgress;
  onRetryModels: () => void;
  onAuthenticated: (session: AuthSession) => void;
  onOpenBackupRestore: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  accountVersion: number;
}

type AuthTab = 'login' | 'register' | 'pin';

const MAX_FACE_ATTEMPTS = 3;
const AUTH_LOADING_DELAY_MS = 2200;
const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

function waitForMinDelay(
  startedAt: number,
  minMs = AUTH_LOADING_DELAY_MS
): Promise<void> {
  const remaining = Math.max(0, minMs - (Date.now() - startedAt));
  if (remaining === 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    window.setTimeout(resolve, remaining);
  });
}

const AUTH_TABS: { id: AuthTab; label: string }[] = [
  { id: 'login', label: 'Face Sign In' },
  { id: 'register', label: 'Register Face' },
  { id: 'pin', label: 'Fallback PIN' },
];

export default function AuthView({
  modelProgress,
  onRetryModels,
  onAuthenticated,
  onOpenBackupRestore,
  theme,
  onToggleTheme,
  accountVersion,
}: AuthViewProps) {
  // Re-read registered users when accountVersion changes (e.g. after backup restore)
  void accountVersion;
  const registeredUsers: UserAccount[] = getUsers();

  const [activeTab, setActiveTab] = useState<AuthTab>(
    registeredUsers.length > 0 ? 'login' : 'register'
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Registration form state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPin, setRegPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);
  const [capturedDescriptor, setCapturedDescriptor] = useState<number[] | null>(
    null
  );
  const [isSubmittingReg, setIsSubmittingReg] = useState(false);

  // Fallback PIN form state
  const [pinEmail, setPinEmail] = useState(registeredUsers[0]?.email ?? '');
  const [pinValue, setPinValue] = useState('');
  const [showLoginPin, setShowLoginPin] = useState(false);
  const [isSubmittingPin, setIsSubmittingPin] = useState(false);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const modelsReady = modelProgress.status === 'ready';
  const isBusy = isScanning || isSubmittingReg || isSubmittingPin;

  const switchTab = (tab: AuthTab) => {
    if (isBusy) {
      return;
    }
    setActiveTab(tab);
    setErrorMessage(null);
    setInfoMessage(null);
    if (tab === 'pin') {
      setCameraActive(false);
      if (!pinEmail && registeredUsers[0]?.email) {
        setPinEmail(registeredUsers[0].email);
      }
    }
  };

  const handleFaceLoginCapture = async (video: HTMLVideoElement) => {
    setErrorMessage(null);
    setInfoMessage(null);

    const currentUsers = getUsers();
    if (currentUsers.length === 0) {
      setErrorMessage(
        'No accounts are registered on this device yet. Switch to Register or restore a backup.'
      );
      return;
    }

    setIsScanning(true);
    const startedAt = Date.now();
    try {
      const liveDescriptor = await extractFaceDescriptor(video);
      const match = matchFaceDescriptor(
        liveDescriptor,
        currentUsers,
        DEFAULT_MATCH_THRESHOLD
      );

      if (match) {
        await waitForMinDelay(startedAt);
        if (!isMountedRef.current) {
          return;
        }
        setCameraActive(false);
        setFailedAttempts(0);
        const updatedUser = touchUserLogin(match.user.id);
        onAuthenticated({
          user: updatedUser,
          method: 'face',
          matchDistance: match.distance,
          authenticatedAt: new Date().toISOString(),
        });
        return;
      }

      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);

      if (nextAttempts >= MAX_FACE_ATTEMPTS) {
        setCameraActive(false);
        setActiveTab('pin');
        if (!pinEmail && currentUsers[0]?.email) {
          setPinEmail(currentUsers[0].email);
        }
        setErrorMessage(
          'Face not recognized after 3 attempts. Fallback PIN sign-in has been unlocked below.'
        );
      } else {
        setErrorMessage(
          `Face did not match any local profile (attempt ${nextAttempts} of ${MAX_FACE_ATTEMPTS}). Adjust lighting or face position and retry.`
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to analyze webcam frame. Please try again.';
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);

      if (nextAttempts >= MAX_FACE_ATTEMPTS) {
        setCameraActive(false);
        setActiveTab('pin');
        if (!pinEmail && currentUsers[0]?.email) {
          setPinEmail(currentUsers[0].email);
        }
        setErrorMessage(
          `${message} After 3 unsuccessful attempts, Fallback PIN sign-in is now ready.`
        );
      } else {
        setErrorMessage(`${message} (Attempt ${nextAttempts} of ${MAX_FACE_ATTEMPTS})`);
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleFaceRegisterCapture = async (video: HTMLVideoElement) => {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsScanning(true);
    try {
      const descriptor = await extractFaceDescriptor(video);
      setCapturedDescriptor(descriptor);
      setCameraActive(false);
      setInfoMessage(
        'Face ID vector captured locally. Click "Create Local Account" to finish.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not capture facial descriptor. Please align your face and retry.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (!capturedDescriptor) {
      setErrorMessage(
        'Please capture your Face ID using the oval scanner before creating your account.'
      );
      return;
    }

    setIsSubmittingReg(true);
    const startedAt = Date.now();
    try {
      const newUser = await registerUser({
        name: regName,
        email: regEmail,
        pin: regPin,
        faceDescriptor: capturedDescriptor,
      });

      await waitForMinDelay(startedAt);
      if (!isMountedRef.current) {
        return;
      }

      onAuthenticated({
        user: newUser,
        method: 'face',
        matchDistance: 0,
        authenticatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to register account.'
      );
    } finally {
      if (isMountedRef.current) {
        setIsSubmittingReg(false);
      }
    }
  };

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setIsSubmittingPin(true);
    const startedAt = Date.now();
    try {
      const user = await authenticateWithPin(pinEmail, pinValue);
      await waitForMinDelay(startedAt);
      if (!isMountedRef.current) {
        return;
      }
      onAuthenticated({
        user,
        method: 'pin',
        authenticatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'PIN authentication failed.'
      );
    } finally {
      if (isMountedRef.current) {
        setIsSubmittingPin(false);
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-[#0B1120] dark:text-slate-100">
      {/* Top Bar Contract: Single row, brand wordmark + utility actions */}
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-500">
              <ScanFace className="h-4.5 w-4.5" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100">
              VeriTask
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenBackupRestore}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              Restore Backup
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
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:py-14">
        {/* Model Initialization Bar */}
        <AnimatePresence>
          {modelProgress.status !== 'ready' && (
            <motion.div
              key="model-progress-bar"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: SWISS_EASE }}
              className="mb-8 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {modelProgress.status === 'error' ? (
                    <AlertCircle className="h-4.5 w-4.5 text-red-600 dark:text-red-400 shrink-0" />
                  ) : (
                    <Loader2 className="h-4.5 w-4.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {modelProgress.status === 'error'
                      ? modelProgress.error
                      : modelProgress.stage}
                  </span>
                </div>
                {modelProgress.status === 'error' ? (
                  <button
                    type="button"
                    onClick={onRetryModels}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Models
                  </button>
                ) : (
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {modelProgress.percent}%
                  </span>
                )}
              </div>
              {modelProgress.status !== 'error' && (
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-blue-500"
                    style={{ width: `${modelProgress.percent}%` }}
                  />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Balanced 2-Column Swiss Split */}
        <div className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-12 lg:items-stretch">
          {/* Left Column: Brand Statement & Auth Controls */}
          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-8 dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>100% Serverless</span>
                <span aria-hidden="true">·</span>
                <span>Browser-Local Biometrics</span>
                {modelProgress.status === 'ready' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Models Ready (
                      {modelProgress.source === 'local' ? 'Local' : 'CDN'})
                    </span>
                  </>
                )}
              </div>

              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
                Private task management verified on your device.
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Sign in instantly using client-side facial recognition. Your
                128D face vector, PBKDF2-hashed PIN, and tasks never leave this
                browser.
              </p>

              {/* Segmented Auth Mode Switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="mt-6 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80"
              >
                {AUTH_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchTab(tab.id)}
                      className={`relative rounded-md px-1.5 py-2 text-[11px] font-medium transition-colors whitespace-nowrap sm:px-3 sm:text-xs ${
                        active
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="auth-mode-tab-pill"
                          transition={{ duration: 0.18, ease: SWISS_EASE }}
                          className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-slate-900"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Error & Info Alerts */}
              <AnimatePresence>
                {errorMessage && (
                  <motion.div
                    key="auth-error-alert"
                    role="alert"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{errorMessage}</span>
                  </motion.div>
                )}

                {infoMessage && (
                  <motion.div
                    key="auth-info-alert"
                    role="status"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-relaxed text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{infoMessage}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Tab Content with Smooth Crossfade */}
              <AnimatePresence mode="wait">
                {activeTab === 'login' && (
                  <motion.div
                    key="auth-tab-login"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    className="mt-6 space-y-5"
                  >
                  <div className="flex items-center justify-between border-y border-slate-200 py-3.5 text-xs dark:border-slate-800">
                    <span className="text-slate-600 dark:text-slate-400">
                      Registered local profiles
                    </span>
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {registeredUsers.length}
                    </span>
                  </div>

                  {registeredUsers.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        No local account found on this browser
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        Enroll your Face ID and fallback PIN in under 15
                        seconds, or restore a previously exported backup file.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => switchTab('register')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Register New Account
                        </button>
                        <button
                          type="button"
                          onClick={onOpenBackupRestore}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Restore Backup
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setCameraActive(true);
                          }}
                          disabled={!modelsReady || isScanning}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                        >
                          {isScanning ? (
                            <>
                              <Loader2 className="h-4.5 w-4.5 animate-spin" />
                              Signing in...
                            </>
                          ) : (
                            <>
                              <ScanFace className="h-4.5 w-4.5" />
                              {cameraActive
                                ? 'Camera Active — Use Scanner to Verify'
                                : 'Sign in with Face'}
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono whitespace-nowrap tabular-nums">
                          Failed attempts: {failedAttempts} / {MAX_FACE_ATTEMPTS}
                        </span>
                        <button
                          type="button"
                          onClick={() => switchTab('pin')}
                          className="font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-slate-900 whitespace-nowrap dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-slate-100"
                        >
                          Use Fallback PIN instead
                        </button>
                      </div>
                    </>
                  )}
                  </motion.div>
                )}

                {activeTab === 'register' && (
                  <motion.form
                    key="auth-tab-register"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    onSubmit={handleRegisterSubmit}
                    className="mt-6 space-y-4"
                  >
                  <div>
                    <label
                      htmlFor="reg-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      maxLength={120}
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Ada Lovelace"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Email Address
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      maxLength={180}
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="ada@example.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="reg-pin"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Fallback PIN (4–6 digits)
                      </label>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {regPin.length}/6 digits
                      </span>
                    </div>
                    <div className="relative mt-1.5">
                      <input
                        id="reg-pin"
                        type={showRegPin ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="\d{4,6}"
                        required
                        minLength={4}
                        maxLength={6}
                        value={regPin}
                        onChange={(e) =>
                          setRegPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="Enter 4–6 digit PIN"
                        className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-3.5 pr-10 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPin((prev) => !prev)}
                        aria-label={showRegPin ? 'Hide PIN' : 'Show PIN'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showRegPin ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Salted and hashed locally with PBKDF2-SHA256 for recovery
                      if Face ID fails.
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {capturedDescriptor
                        ? 'Face ID ready to enroll'
                        : 'Step 2: Capture Face ID on scanner →'}
                    </span>
                    <button
                      type="submit"
                      disabled={isSubmittingReg || !capturedDescriptor}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
                    >
                      {isSubmittingReg ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" />
                          Create Local Account
                        </>
                      )}
                    </button>
                  </div>
                  </motion.form>
                )}

                {activeTab === 'pin' && (
                  <motion.form
                    key="auth-tab-pin"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    onSubmit={handlePinSubmit}
                    className="mt-6 space-y-4"
                  >
                  {registeredUsers.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                      No local accounts exist yet. Register a new account or
                      restore a backup file first.
                    </p>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="pin-email"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Account Email
                        </label>
                        {registeredUsers.length > 1 ? (
                          <select
                            id="pin-email"
                            value={pinEmail}
                            onChange={(e) => setPinEmail(e.target.value)}
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            {registeredUsers.map((user) => (
                              <option key={user.id} value={user.email}>
                                {user.name} ({user.email})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id="pin-email"
                            type="email"
                            required
                            value={pinEmail}
                            onChange={(e) => setPinEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="pin-code"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          4–6 Digit Fallback PIN
                        </label>
                        <div className="relative mt-1.5">
                          <input
                            id="pin-code"
                            type={showLoginPin ? 'text' : 'password'}
                            inputMode="numeric"
                            pattern="\d{4,6}"
                            required
                            minLength={4}
                            maxLength={6}
                            value={pinValue}
                            onChange={(e) =>
                              setPinValue(
                                e.target.value.replace(/\D/g, '').slice(0, 6)
                              )
                            }
                            placeholder="••••"
                            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-3.5 pr-10 font-mono text-sm tracking-widest text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPin((prev) => !prev)}
                            aria-label={showLoginPin ? 'Hide PIN' : 'Show PIN'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            {showLoginPin ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFailedAttempts(0);
                            switchTab('login');
                          }}
                          className="text-xs font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 dark:text-slate-400 dark:decoration-slate-600 dark:hover:text-slate-100"
                        >
                          Back to Face ID
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingPin || pinValue.length < 4}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
                        >
                          {isSubmittingPin ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Verifying...
                            </>
                          ) : (
                            <>
                              <KeyRound className="h-4 w-4" />
                              Sign In with PIN
                            </>
                          )}
                        </button>
                      </div>
                    </>
                  )}
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            {/* Quiet Privacy Guarantee Footer */}
            <div className="mt-8 flex items-center gap-2.5 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Zero backend servers. All facial data stays 100% on your device.
              </span>
            </div>
          </div>

          {/* Right Column: Live Webcam Biometric Scanner or PIN Recovery Panel */}
          <div className="lg:col-span-6">
            <AnimatePresence mode="wait">
              {activeTab === 'pin' ? (
                <motion.div
                  key="right-panel-pin"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: SWISS_EASE }}
                  className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200">
                      <KeyRound className="h-5 w-5" />
                    </div>
                    <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
                      Local Fallback PIN Verification
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      Fallback PIN ensures you are never locked out in dim
                      lighting or on devices without a camera. Your PIN is
                      verified directly against its PBKDF2-SHA256 hash stored in
                      this browser.
                    </p>

                    <dl className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-xs dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">
                          Key Derivation
                        </dt>
                        <dd className="font-mono text-slate-800 dark:text-slate-200">
                          PBKDF2-SHA256 (120,000 iter)
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">
                          Salt Entropy
                        </dt>
                        <dd className="font-mono text-slate-800 dark:text-slate-200">
                          128-bit per user
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-slate-500 dark:text-slate-400">
                          Network Calls
                        </dt>
                        <dd className="font-mono text-emerald-700 dark:text-emerald-400">
                          0 (100% offline capable)
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-8 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setFailedAttempts(0);
                        switchTab('login');
                      }}
                      className="inline-flex items-center gap-2 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                    >
                      <ScanFace className="h-4 w-4" />
                      Return to Face ID Scanner
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="right-panel-scanner"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: SWISS_EASE }}
                  className="h-full"
                >
                  <WebcamScanner
                    isActive={cameraActive}
                    modelsReady={modelsReady}
                    isProcessing={isScanning}
                    actionLabel={
                      activeTab === 'register' ? 'Capture Face ID' : 'Verify Face'
                    }
                    capturedReady={
                      activeTab === 'register' && capturedDescriptor !== null
                    }
                    onRequestCamera={() => {
                      setErrorMessage(null);
                      setCameraActive(true);
                    }}
                    onStopCamera={() => setCameraActive(false)}
                    onCapture={
                      activeTab === 'register'
                        ? handleFaceRegisterCapture
                        : handleFaceLoginCapture
                    }
                    onResetCapture={() => {
                      setCapturedDescriptor(null);
                      setInfoMessage(null);
                      setCameraActive(true);
                    }}
                    onCameraError={(msg) => setErrorMessage(msg)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </main>
    </div>
  );
}
