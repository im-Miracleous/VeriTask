import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  Lock,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { UserAccount } from '../types';
import {
  exportAccountBackup,
  importAccountBackup,
  inspectBackupFile,
  type BackupInspection,
  type ImportBackupResult,
} from '../services/storage';

interface BackupRestoreModalProps {
  isOpen: boolean;
  activeUser: UserAccount | null;
  onClose: () => void;
  onRestored: (result: ImportBackupResult) => void;
}

type ModalTab = 'export' | 'restore';
const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

export default function BackupRestoreModal({
  isOpen,
  activeUser,
  onClose,
  onRestored,
}: BackupRestoreModalProps) {
  const [tab, setTab] = useState<ModalTab>(activeUser ? 'export' : 'restore');
  const [encryptExport, setEncryptExport] = useState(true);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [rawBackupText, setRawBackupText] = useState<string | null>(null);
  const [inspection, setInspection] = useState<BackupInspection | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setTab(activeUser ? 'export' : 'restore');
    setError(null);
    setSuccess(null);
    setExportPassphrase('');
    setImportPassphrase('');
    setSelectedFileName(null);
    setRawBackupText(null);
    setInspection(null);
  }, [isOpen, activeUser]);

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

  const handleExport = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeUser) {
      return;
    }
    setError(null);
    setSuccess(null);

    if (encryptExport && exportPassphrase.trim().length < 4) {
      setError('Enter a passphrase of at least 4 characters to encrypt your backup.');
      return;
    }

    setIsExporting(true);
    try {
      const jsonContent = await exportAccountBackup(activeUser.id, {
        encrypt: encryptExport,
        passphrase: exportPassphrase,
      });

      const blob = new Blob([jsonContent], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const suffix = encryptExport ? 'encrypted' : 'json';
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `veritask-backup-${dateStamp}-${suffix}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setSuccess(
        encryptExport
          ? 'Encrypted AES-256-GCM backup downloaded. Keep your passphrase safe.'
          : 'Plain JSON backup downloaded with your profile, 128D face vector, projects, and tasks.'
      );
      setExportPassphrase('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to export account backup.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSuccess(null);
    setImportPassphrase('');
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const info = inspectBackupFile(text);
      setSelectedFileName(file.name);
      setRawBackupText(text);
      setInspection(info);
    } catch (err) {
      setSelectedFileName(null);
      setRawBackupText(null);
      setInspection(null);
      setError(
        err instanceof Error ? err.message : 'Could not read selected backup file.'
      );
    }
  };

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    if (!rawBackupText || !inspection) {
      setError('Please select a VeriTask backup JSON file first.');
      return;
    }

    setError(null);
    setSuccess(null);
    setIsImporting(true);

    try {
      const result = await importAccountBackup(
        rawBackupText,
        inspection.isEncrypted ? importPassphrase : undefined
      );
      setSuccess(
        `Restored ${result.user.name} (${result.importedProjectCount} projects, ${result.importedTaskCount} tasks) into local browser storage.`
      );
      setImportPassphrase('');
      onRestored(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to restore backup file.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="backup-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: SWISS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-[2px] sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="backup-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            key="backup-modal-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: SWISS_EASE }}
            className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h2
                  id="backup-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Backup & Restore Account
                </h2>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  Portable profile, 128D face vector, projects, and tasks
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

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              {activeUser && (
                <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                  {(['export', 'restore'] as const).map((item) => {
                    const active = tab === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => {
                          setTab(item);
                          setError(null);
                          setSuccess(null);
                        }}
                        className={`relative rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="backup-modal-tab-pill"
                            transition={{ duration: 0.18, ease: SWISS_EASE }}
                            className="absolute inset-0 rounded-md bg-white shadow-xs dark:bg-slate-900"
                          />
                        )}
                        <span className="relative z-10">
                          {item === 'export' ? 'Export Backup' : 'Restore from File'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <AnimatePresence>
                {error && (
                  <motion.div
                    key="backup-error"
                    role="alert"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <span>{error}</span>
                  </motion.div>
                )}

                {success && (
                  <motion.div
                    key="backup-success"
                    role="status"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{success}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait">
                {tab === 'export' && activeUser ? (
                  <motion.form
                    key="export-form"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    onSubmit={handleExport}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setEncryptExport(true)}
                        className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors ${
                          encryptExport
                            ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          <Lock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          Encrypted (Recommended)
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          AES-256-GCM passphrase encryption via Web Crypto.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setEncryptExport(false)}
                        className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors ${
                          !encryptExport
                            ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/30'
                            : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          <FileJson className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                          Standard JSON
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                          Readable JSON export (PIN remains PBKDF2-hashed).
                        </p>
                      </button>
                    </div>

                    <AnimatePresence>
                      {encryptExport && (
                        <motion.div
                          key="export-passphrase-box"
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: SWISS_EASE }}
                        >
                          <label
                            htmlFor="export-passphrase"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Encryption Passphrase
                          </label>
                          <input
                            id="export-passphrase"
                            type="password"
                            required
                            minLength={4}
                            value={exportPassphrase}
                            onChange={(e) => setExportPassphrase(e.target.value)}
                            placeholder="Choose a passphrase (min. 4 characters)"
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        Close
                      </button>
                      <button
                        type="submit"
                        disabled={isExporting}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {isExporting ? 'Preparing...' : 'Download Backup File'}
                      </button>
                    </div>
                  </motion.form>
                ) : (
                  <motion.form
                    key="import-form"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: SWISS_EASE }}
                    onSubmit={handleImport}
                    className="space-y-4"
                  >
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/json,.json"
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition-colors hover:border-blue-500 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-blue-500 dark:hover:bg-slate-900"
                      >
                        <Upload className="h-5 w-5 text-slate-500 dark:text-slate-400" />
                        <span className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                          {selectedFileName ?? 'Choose VeriTask backup (.json)'}
                        </span>
                        <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Supports both AES-256-GCM encrypted and plain JSON files
                        </span>
                      </button>
                    </div>

                    <AnimatePresence>
                      {inspection && (
                        <motion.div
                          key="backup-inspection"
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: SWISS_EASE }}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {inspection.isEncrypted
                                ? 'Encrypted AES-256-GCM Backup'
                                : 'Standard JSON Backup'}
                            </span>
                            {inspection.exportedAt && (
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {inspection.exportedAt.slice(0, 10)}
                              </span>
                            )}
                          </div>
                          {!inspection.isEncrypted && inspection.emailPreview && (
                            <p className="mt-1 text-slate-600 dark:text-slate-400">
                              Account: {inspection.emailPreview} ·{' '}
                              <span className="font-mono tabular-nums">
                                {inspection.projectCountPreview ?? 0}
                              </span>{' '}
                              projects ·{' '}
                              <span className="font-mono tabular-nums">
                                {inspection.taskCountPreview ?? 0}
                              </span>{' '}
                              tasks
                            </p>
                          )}
                        </motion.div>
                      )}

                      {inspection?.isEncrypted && (
                        <motion.div
                          key="import-passphrase-box"
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: SWISS_EASE }}
                        >
                          <label
                            htmlFor="import-passphrase"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Decryption Passphrase
                          </label>
                          <input
                            id="import-passphrase"
                            type="password"
                            required
                            value={importPassphrase}
                            onChange={(e) => setImportPassphrase(e.target.value)}
                            placeholder="Enter backup passphrase"
                            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        Close
                      </button>
                      <button
                        type="submit"
                        disabled={!inspection || isImporting}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {isImporting ? 'Restoring...' : 'Restore Account & Tasks'}
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
