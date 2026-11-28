import React, { useEffect, useState } from 'react';
import { ArrowRight, GraduationCap } from 'lucide-react';
import { StudyQuizLogoMark } from './MascotAndIcons';

export const STUDENT_CLASS_PRESETS = [
  'Class 6–8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
  'JEE Main / Advanced',
  'NEET UG',
  'Competitive / College',
];

interface FirstRunNameModalProps {
  open: boolean;
  initialName?: string;
  initialClass?: string;
  onSubmitProfile: (name: string, studentClass: string) => Promise<void>;
}

export function FirstRunNameModal({
  open,
  initialName = '',
  initialClass = '',
  onSubmitProfile,
}: FirstRunNameModalProps) {
  const [name, setName] = useState(initialName);
  const [selectedClass, setSelectedClass] = useState(initialClass);
  const [boardNote, setBoardNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (initialName && !name) {
        setName(initialName);
      }
      if (initialClass && !selectedClass) {
        setSelectedClass(initialClass);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialName, initialClass]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedClass = selectedClass.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }

    const finalClass = trimmedClass
      ? boardNote.trim()
        ? `${trimmedClass} (${boardNote.trim()})`
        : trimmedClass
      : boardNote.trim()
      ? boardNote.trim()
      : 'All Classes';

    setError(null);
    setSubmitting(true);
    try {
      await onSubmitProfile(trimmedName, finalClass);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your profile.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-name-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="my-auto w-full max-w-md rounded-3xl border border-purple-500/35 bg-white p-6 shadow-2xl dark:bg-[#110d32]">
        <div className="flex items-center gap-3">
          <StudyQuizLogoMark className="h-11 w-11 shrink-0" />
          <div>
            <h2
              id="welcome-name-title"
              className="font-display text-xl font-bold text-slate-900 dark:text-white"
            >
              Complete Your Profile
            </h2>
            <p className="text-xs text-slate-500 dark:text-indigo-200/75">
              One-time setup · Editable anytime in Settings
            </p>
          </div>
        </div>

        <p className="mt-3.5 text-xs leading-relaxed text-slate-600 dark:text-indigo-100/85 sm:text-sm">
          Enter your name and optionally pick your class or exam so AI tailors answers to your syllabus.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="first-run-user-name"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-indigo-200"
            >
              Your Name
            </label>
            <input
              id="first-run-user-name"
              type="text"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Ashish Kumar"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/35 dark:bg-[#09071f] dark:text-white"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-indigo-200">
                <GraduationCap className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                <span>Your Class / Target Exam</span>
              </span>
              <span className="text-[11px] font-medium text-slate-400 dark:text-indigo-300/65">
                Optional
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STUDENT_CLASS_PRESETS.map((cls) => {
                const active = selectedClass === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setSelectedClass(active ? '' : cls)}
                    className={`rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-all ${
                      active
                        ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-[0_4px_14px_rgba(124,58,237,0.45)]'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-purple-400 dark:border-purple-500/25 dark:bg-[#09071f] dark:text-indigo-200'
                    }`}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="first-run-board-note"
              className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-indigo-200/80"
            >
              Board / Syllabus (Optional)
            </label>
            <input
              id="first-run-board-note"
              type="text"
              maxLength={40}
              value={boardNote}
              onChange={(e) => setBoardNote(e.target.value)}
              placeholder="e.g., Bihar Board, CBSE, UP Board, ICSE, NCERT"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/35 dark:bg-[#09071f] dark:text-white"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="start-studying-card flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            <span>{submitting ? 'Saving...' : 'Start Learning Smarter'}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
