'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { slugifySubject } from '@/features/exam-hub/lib/examHubUtils';
import {
  lectureItemKindForCategory,
  lectureItemSlug,
  lectureSubjectSlug,
} from '@/features/lectures/lib/lectureSlug';

const emptyForm = {
  category: '',
  subjectSlug: '',
  itemKind: 'chapter',
  itemTitle: '',
  itemSlug: '',
  creatorName: '',
  title: '',
  youtubeUrl: '',
  sortOrder: 0,
};

function prettyLabel(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/\s/.test(raw)) return raw;
  return raw
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function subjectOptionSlug(subjectName) {
  return lectureSubjectSlug(slugifySubject(subjectName) || subjectName);
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadSubjectsForExam(category) {
  const data = await fetchJson(`/api/allsubtopics?category=${encodeURIComponent(category)}`);
  const subjects = Array.isArray(data.subjectsData) ? data.subjectsData : [];
  return subjects
    .map((row) => {
      const name = String(row?.subject || '').trim();
      if (!name) return null;
      return {
        name,
        slug: subjectOptionSlug(name),
        subtopics: Array.isArray(row.subtopics) ? row.subtopics : [],
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

async function loadStartRows(category, subjectSlug, subjects) {
  const itemKind = lectureItemKindForCategory(category);
  if (itemKind === 'topic') {
    const subject = (subjects || []).find(
      (row) => row.slug === subjectSlug || lectureSubjectSlug(row.name) === subjectSlug
    );
    return (subject?.subtopics || [])
      .map((topic) => {
        const title = String(topic?.title || '').trim();
        if (!title) return null;
        return { title, slug: lectureItemSlug(title) };
      })
      .filter(Boolean);
  }

  const data = await fetchJson(
    `/api/chapters/with-topics?category=${encodeURIComponent(String(category).toUpperCase())}&subject=${encodeURIComponent(subjectSlug)}`
  );
  const chapters = Array.isArray(data?.data?.chapters) ? data.data.chapters : [];
  return chapters
    .map((chapter) => {
      const title = String(chapter?.title || chapter?.slug || '').trim();
      const slug = lectureItemSlug(chapter?.slug || title);
      if (!title || !slug) return null;
      return { title, slug };
    })
    .filter(Boolean);
}

export default function LecturesAdmin() {
  const [form, setForm] = useState(emptyForm);
  const [exams, setExams] = useState([]);
  const [formSubjects, setFormSubjects] = useState([]);
  const [formRows, setFormRows] = useState([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [filterItemSlug, setFilterItemSlug] = useState('');
  const [filterSubjects, setFilterSubjects] = useState([]);
  const [filterRows, setFilterRows] = useState([]);
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [formSubjectsLoading, setFormSubjectsLoading] = useState(false);
  const [formRowsLoading, setFormRowsLoading] = useState(false);
  const [filterSubjectsLoading, setFilterSubjectsLoading] = useState(false);
  const [filterRowsLoading, setFilterRowsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [setupHint, setSetupHint] = useState(null);

  const formSubjectsReq = useRef(0);
  const formRowsReq = useRef(0);
  const filterSubjectsReq = useRef(0);
  const filterRowsReq = useRef(0);
  const loadReq = useRef(0);

  const selectedExam = useMemo(
    () => exams.find((exam) => exam.slug === form.category) || null,
    [exams, form.category]
  );
  const startRowLabel = form.itemKind === 'topic' ? 'Topic' : 'Chapter';

  const load = useCallback(async () => {
    const req = ++loadReq.current;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (filterCategory) qs.set('category', filterCategory);
      if (filterSubject) qs.set('subject', filterSubject);
      const data = await fetchJson(`/api/admin/lectures?${qs.toString()}`, {
        credentials: 'include',
      });
      if (loadReq.current !== req) return;
      if (!data.success) throw new Error(data.error || 'Failed to load lectures');
      setResources(data.resources || []);
      setSetupHint(data.setupHint || null);
    } catch (err) {
      if (loadReq.current !== req) return;
      setError(err.message);
      setResources([]);
    } finally {
      if (loadReq.current === req) setLoading(false);
    }
  }, [filterCategory, filterSubject]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    fetchJson('/api/exams/active')
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data.exams) ? data.exams : [];
        setExams(
          list
            .filter((exam) => exam?.slug)
            .map((exam) => ({
              slug: String(exam.slug).trim().toLowerCase(),
              name: exam.name || exam.slug,
            }))
        );
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Failed to load exams');
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const req = ++formSubjectsReq.current;
    setFormSubjects([]);
    setFormRows([]);
    if (!form.category) {
      setFormSubjectsLoading(false);
      return undefined;
    }
    setFormSubjectsLoading(true);
    loadSubjectsForExam(form.category)
      .then((subjects) => {
        if (formSubjectsReq.current !== req) return;
        setFormSubjects(subjects);
      })
      .catch((err) => {
        if (formSubjectsReq.current !== req) return;
        setFormSubjects([]);
        setError(err.message || 'Failed to load subjects');
      })
      .finally(() => {
        if (formSubjectsReq.current === req) setFormSubjectsLoading(false);
      });
    return undefined;
  }, [form.category]);

  useEffect(() => {
    const req = ++formRowsReq.current;
    setFormRows([]);
    if (!form.category || !form.subjectSlug) {
      setFormRowsLoading(false);
      return undefined;
    }
    setFormRowsLoading(true);
    loadStartRows(form.category, form.subjectSlug, formSubjects)
      .then((rows) => {
        if (formRowsReq.current !== req) return;
        setFormRows(rows);
      })
      .catch((err) => {
        if (formRowsReq.current !== req) return;
        setFormRows([]);
        setError(err.message || 'Failed to load chapters');
      })
      .finally(() => {
        if (formRowsReq.current === req) setFormRowsLoading(false);
      });
    return undefined;
  }, [form.category, form.subjectSlug, formSubjects]);

  useEffect(() => {
    const req = ++filterSubjectsReq.current;
    setFilterSubjects([]);
    setFilterRows([]);
    if (!filterCategory) {
      setFilterSubjectsLoading(false);
      return undefined;
    }
    setFilterSubjectsLoading(true);
    loadSubjectsForExam(filterCategory)
      .then((subjects) => {
        if (filterSubjectsReq.current !== req) return;
        setFilterSubjects(subjects);
      })
      .catch((err) => {
        if (filterSubjectsReq.current !== req) return;
        setFilterSubjects([]);
        setError(err.message || 'Failed to load filter subjects');
      })
      .finally(() => {
        if (filterSubjectsReq.current === req) setFilterSubjectsLoading(false);
      });
    return undefined;
  }, [filterCategory]);

  useEffect(() => {
    const req = ++filterRowsReq.current;
    setFilterRows([]);
    if (!filterCategory || !filterSubject) {
      setFilterRowsLoading(false);
      return undefined;
    }
    setFilterRowsLoading(true);
    loadStartRows(filterCategory, filterSubject, filterSubjects)
      .then((rows) => {
        if (filterRowsReq.current !== req) return;
        setFilterRows(rows);
      })
      .catch((err) => {
        if (filterRowsReq.current !== req) return;
        setFilterRows([]);
        setError(err.message || 'Failed to load filter chapters');
      })
      .finally(() => {
        if (filterRowsReq.current === req) setFilterRowsLoading(false);
      });
    return undefined;
  }, [filterCategory, filterSubject, filterSubjects]);

  const visibleResources = useMemo(() => {
    if (!filterItemSlug) return resources;
    return resources.filter((resource) => resource.itemSlug === filterItemSlug);
  }, [resources, filterItemSlug]);

  const onFormExamChange = (category) => {
    setForm((prev) => ({
      ...prev,
      category,
      subjectSlug: '',
      itemKind: lectureItemKindForCategory(category),
      itemTitle: '',
      itemSlug: '',
    }));
  };

  const onFormSubjectChange = (subjectSlug) => {
    setForm((prev) => ({
      ...prev,
      subjectSlug,
      itemTitle: '',
      itemSlug: '',
    }));
  };

  const onFormRowChange = (itemSlug) => {
    const row = formRows.find((item) => item.slug === itemSlug);
    setForm((prev) => ({
      ...prev,
      itemSlug: row?.slug || '',
      itemTitle: row?.title || '',
    }));
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.category || !form.subjectSlug || !form.itemSlug) {
      setError('Choose an exam, subject, and chapter or topic first');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        ...form,
        itemKind: lectureItemKindForCategory(form.category),
        itemSlug: lectureItemSlug(form.itemSlug),
        itemTitle: form.itemTitle || form.itemSlug,
      };
      const data = await fetchJson('/api/admin/lectures', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!data.success) throw new Error(data.error || 'Could not save lecture');
      setForm((prev) => ({
        ...prev,
        title: '',
        youtubeUrl: '',
        creatorName: prev.creatorName,
      }));
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    if (!window.confirm('Delete this lecture resource?')) return;
    setError(null);
    try {
      const data = await fetchJson(`/api/admin/lectures/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!data.success) throw new Error(data.error || 'Delete failed');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleActive = async (resource) => {
    setError(null);
    try {
      const data = await fetchJson(`/api/admin/lectures/${resource.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !resource.isActive }),
      });
      if (!data.success) throw new Error(data.error || 'Update failed');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const selectClass =
    'w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm bg-white disabled:bg-neutral-50 disabled:text-neutral-400';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-neutral-900">Lectures</h1>
        <p className="text-sm text-neutral-600 mt-1">
          Choose the exam, subject, and Start row, then paste a YouTube URL. Students pick one
          resource per row to track.
        </p>
      </div>

      <form onSubmit={save} className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-sm">
        <h2 className="text-sm font-semibold text-neutral-900">Add lecture resource</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-medium text-neutral-700 space-y-1">
            <span>Exam</span>
            <select
              required
              className={selectClass}
              value={form.category}
              disabled={catalogLoading}
              onChange={(e) => onFormExamChange(e.target.value)}
            >
              <option value="">{catalogLoading ? 'Loading exams…' : 'Select exam'}</option>
              {exams.map((exam) => (
                <option key={exam.slug} value={exam.slug}>
                  {exam.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1">
            <span>Subject</span>
            <select
              required
              className={selectClass}
              value={form.subjectSlug}
              disabled={!form.category || formSubjectsLoading}
              onChange={(e) => onFormSubjectChange(e.target.value)}
            >
              <option value="">
                {!form.category
                  ? 'Select exam first'
                  : formSubjectsLoading
                    ? 'Loading subjects…'
                    : 'Select subject'}
              </option>
              {formSubjects.map((subject) => (
                <option key={subject.slug} value={subject.slug}>
                  {prettyLabel(subject.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1">
            <span>{startRowLabel}</span>
            <select
              required
              className={selectClass}
              value={form.itemSlug}
              disabled={!form.subjectSlug || formRowsLoading}
              onChange={(e) => onFormRowChange(e.target.value)}
            >
              <option value="">
                {!form.subjectSlug
                  ? 'Select subject first'
                  : formRowsLoading
                    ? `Loading ${startRowLabel.toLowerCase()}s…`
                    : `Select ${startRowLabel.toLowerCase()}`}
              </option>
              {formRows.map((row) => (
                <option key={row.slug} value={row.slug}>
                  {prettyLabel(row.title)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1">
            <span>Saved as</span>
            <input
              readOnly
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-600"
              value={
                form.category && form.subjectSlug && form.itemSlug
                  ? `${form.category} / ${form.subjectSlug} / ${form.itemSlug}`
                  : ''
              }
              placeholder="Exam / subject / row slug"
            />
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1">
            <span>Creator / YouTuber</span>
            <input
              required
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
              value={form.creatorName}
              onChange={(e) => setForm((prev) => ({ ...prev, creatorName: e.target.value }))}
              placeholder="Creator name"
            />
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1 sm:col-span-2">
            <span>Lecture title</span>
            <input
              required
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Grammar full lecture"
            />
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1">
            <span>Sort order</span>
            <input
              type="number"
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
              value={form.sortOrder}
              onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
            />
          </label>
          <label className="text-xs font-medium text-neutral-700 space-y-1 sm:col-span-2 lg:col-span-3">
            <span>YouTube URL</span>
            <input
              required
              className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
              value={form.youtubeUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, youtubeUrl: e.target.value }))}
              placeholder="https://www.youtube.com/watch?v=..."
            />
          </label>
        </div>
        {selectedExam ? (
          <p className="text-xs text-neutral-500">
            {selectedExam.name} subject pages use {startRowLabel.toLowerCase()} rows for Start, so
            lectures attach to that same row.
          </p>
        ) : null}
        <button
          type="submit"
          disabled={saving || !form.itemSlug}
          className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Save lecture
        </button>
      </form>

      {setupHint ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {setupHint}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : null}

      <div className="rounded-2xl border border-neutral-200 bg-white p-4 grid gap-3 sm:grid-cols-3">
        <select
          className={selectClass}
          value={filterCategory}
          disabled={catalogLoading}
          onChange={(e) => {
            setFilterCategory(e.target.value);
            setFilterSubject('');
            setFilterItemSlug('');
          }}
        >
          <option value="">All exams</option>
          {exams.map((exam) => (
            <option key={exam.slug} value={exam.slug}>
              {exam.name}
            </option>
          ))}
        </select>
        <select
          className={selectClass}
          value={filterSubject}
          disabled={!filterCategory || filterSubjectsLoading}
          onChange={(e) => {
            setFilterSubject(e.target.value);
            setFilterItemSlug('');
          }}
        >
          <option value="">
            {!filterCategory
              ? 'All subjects'
              : filterSubjectsLoading
                ? 'Loading subjects…'
                : 'All subjects'}
          </option>
          {filterSubjects.map((subject) => (
            <option key={subject.slug} value={subject.slug}>
              {prettyLabel(subject.name)}
            </option>
          ))}
        </select>
        <select
          className={selectClass}
          value={filterItemSlug}
          disabled={!filterSubject || filterRowsLoading}
          onChange={(e) => setFilterItemSlug(e.target.value)}
        >
          <option value="">
            {!filterSubject
              ? 'All chapters / topics'
              : filterRowsLoading
                ? 'Loading rows…'
                : 'All chapters / topics'}
          </option>
          {filterRows.map((row) => (
            <option key={row.slug} value={row.slug}>
              {prettyLabel(row.title)}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white overflow-hidden">
        <div className="px-5 py-3 border-b border-neutral-100 text-sm font-medium">
          Saved lectures {loading ? <Loader2 className="inline w-4 h-4 animate-spin ml-2" /> : null}
        </div>
        <ul className="divide-y divide-neutral-100">
          {visibleResources.map((resource) => (
            <li key={resource.id} className="px-5 py-3 flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-neutral-900">{resource.title}</p>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {resource.category} / {resource.subjectSlug} / {resource.itemSlug} · {resource.creatorName} ·{' '}
                  {resource.youtubeVideoId}
                  {resource.isActive ? '' : ' · hidden'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleActive(resource)}
                  className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs font-semibold"
                >
                  {resource.isActive ? 'Hide' : 'Show'}
                </button>
                <button
                  type="button"
                  onClick={() => remove(resource.id)}
                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </li>
          ))}
          {!loading && !visibleResources.length ? (
            <li className="px-5 py-8 text-center text-sm text-neutral-500">No lecture resources yet.</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
