'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ExternalLink, Save, X } from 'lucide-react';
import { parseJsonResponse } from '@/lib/toastAsync';

const RichTextEditor = dynamic(() => import('@/components/RichTextEditor'), {
  ssr: false,
  loading: () => (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-10 text-sm text-neutral-500">
      Loading editor…
    </div>
  ),
});

const EMPTY_FORM = {
  description: '',
  seoTitle: '',
  seoDescription: '',
  contentHtml: '',
};

export default function ExamHubContentModal({ exam, open, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [setupHint, setSetupHint] = useState('');

  useEffect(() => {
    if (!open || !exam?.slug) return undefined;

    let cancelled = false;
    setLoading(true);
    setError('');
    setSetupHint('');
    setForm({
      ...EMPTY_FORM,
      description: exam.description || '',
    });

    (async () => {
      try {
        const res = await fetch(
          `/api/admin/exam-hub-content?slug=${encodeURIComponent(exam.slug)}`,
          { credentials: 'include' }
        );
        const data = await parseJsonResponse(res);
        if (!data.success) throw new Error(data.error || 'Failed to load hub content');
        if (cancelled) return;
        setForm({
          description: data.exam?.description || exam.description || '',
          seoTitle: data.content?.seoTitle || '',
          seoDescription: data.content?.seoDescription || '',
          contentHtml: data.content?.contentHtml || '',
        });
        if (data.dbSetupRequired) {
          setSetupHint(data.setupHint || 'Run supabase/migrations/setup_exam_hub_content.sql');
        }
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to load hub content');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, exam]);

  if (!open || !exam) return null;

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/admin/exam-hub-content', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          slug: exam.slug,
          description: form.description,
          seo_title: form.seoTitle,
          seo_description: form.seoDescription,
          content_html: form.contentHtml,
        }),
      });
      const data = await parseJsonResponse(res);
      if (!data.success) {
        if (data.dbSetupRequired) {
          setSetupHint(data.setupHint || 'Run supabase/migrations/setup_exam_hub_content.sql');
        }
        throw new Error(data.error || 'Save failed');
      }
      onSaved?.(data);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 overflow-y-auto">
      <div className="my-4 flex max-h-[95vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-neutral-200 p-4 sm:p-5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-neutral-900">Hub article & SEO</h2>
            <p className="mt-1 text-sm text-neutral-500">
              {exam.name} · <span className="font-mono">/{exam.slug}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {setupHint ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Run <code className="rounded bg-white px-1 text-xs">{setupHint}</code> before saving
                hub articles.
              </div>
            ) : null}
            {error ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {error}
              </div>
            ) : null}

            <label className="block text-xs font-semibold text-neutral-600">
              Short description
              <textarea
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                rows={2}
                maxLength={500}
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900"
                placeholder="Shown on /exams cards and the hub hero"
              />
              <span className="mt-1 block font-normal text-[11px] text-neutral-400">
                Catalog and hub blurb. {form.description.length}/500
              </span>
            </label>

            <label className="block text-xs font-semibold text-neutral-600">
              SEO title
              <input
                type="text"
                value={form.seoTitle}
                onChange={(e) => setForm((prev) => ({ ...prev, seoTitle: e.target.value }))}
                maxLength={120}
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900"
                placeholder={`${exam.name} Practice Hub`}
              />
              <span className="mt-1 block font-normal text-[11px] text-neutral-400">
                Optional. Leave blank to keep “{exam.name} Practice Hub”. {form.seoTitle.length}/120
              </span>
            </label>

            <label className="block text-xs font-semibold text-neutral-600">
              SEO description
              <textarea
                value={form.seoDescription}
                onChange={(e) => setForm((prev) => ({ ...prev, seoDescription: e.target.value }))}
                rows={2}
                maxLength={320}
                className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm font-normal text-neutral-900"
                placeholder="Meta description for Google. Falls back to the short description."
              />
              <span className="mt-1 block font-normal text-[11px] text-neutral-400">
                Optional. {form.seoDescription.length}/320
              </span>
            </label>

            <div>
              <p className="text-xs font-semibold text-neutral-600">Hub article</p>
              <p className="mt-1 mb-2 text-[11px] text-neutral-400">
                Shown below the subject list on /{exam.slug}. Use headings, tables, and internal
                links. Clear the editor and save to hide the article.
              </p>
              {loading ? (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-10 text-sm text-neutral-500">
                  Loading saved article…
                </div>
              ) : (
                <RichTextEditor
                  content={form.contentHtml}
                  onChange={(contentHtml) => setForm((prev) => ({ ...prev, contentHtml }))}
                  placeholder="Write the exam guide: pattern, syllabus, marking, and how to practice…"
                />
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <Link
              href={`/${exam.slug}`}
              target="_blank"
              className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900"
            >
              Preview hub
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 sm:flex-none"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || loading || Boolean(setupHint)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-40 sm:flex-none"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
