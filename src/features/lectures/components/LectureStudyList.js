'use client';

import Link from 'next/link';
import { CheckCircle2, TrendingUp, Youtube, Zap } from 'lucide-react';

const StatusBadge = ({ isCompleted, completedCount }) => {
  if (isCompleted) {
    return (
      <span className="inline-flex items-center gap-1 bg-green-50 text-green-700 border border-green-200 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
        <CheckCircle2 className="w-3 h-3" /> Done
      </span>
    );
  }
  if (completedCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
        <TrendingUp className="w-3 h-3" /> Active
      </span>
    );
  }
  return (
    <span className="bg-neutral-50 text-neutral-500 border border-neutral-200 text-[11px] font-medium px-2.5 py-0.5 rounded-full">
      New
    </span>
  );
};

function LectureMeta({ lecture }) {
  if (!lecture?.resources?.length) {
    return <span className="text-xs text-neutral-400">No lecture yet</span>;
  }
  if (!lecture.choiceResourceId) {
    return (
      <span className="text-xs text-neutral-500">
        {lecture.resources.length} resource{lecture.resources.length === 1 ? '' : 's'}
      </span>
    );
  }
  return (
    <span className="text-xs text-neutral-600">
      {lecture.chosenCreator || 'Chosen lecture'} · {lecture.lecturePercent || 0}%
    </span>
  );
}

function ActionButtons({ row, onLecture }) {
  const hasLectures = Boolean(row.lecture?.resources?.length);
  const lectureDone = (row.lecture?.lecturePercent || 0) >= 90;
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={!hasLectures}
        onClick={() => onLecture(row)}
        className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition-colors ${
          !hasLectures
            ? 'border border-neutral-200 text-neutral-400 cursor-not-allowed'
            : lectureDone
              ? 'border border-emerald-300 text-emerald-700 hover:bg-emerald-50'
              : 'border border-neutral-300 text-neutral-800 hover:bg-neutral-50'
        }`}
      >
        <Youtube className="w-3.5 h-3.5" />
        Lecture
      </button>
      <Link
        href={row.practiceHref}
        className={`block text-center py-2 rounded-xl text-xs font-semibold transition-colors ${
          row.isCompleted
            ? 'border border-green-300 text-green-700 hover:bg-green-50'
            : 'bg-neutral-900 text-white hover:bg-neutral-700'
        }`}
      >
        {row.completedCount > 0 ? 'Resume' : 'Start'} →
      </Link>
    </div>
  );
}

function StudyCard({ row, onLecture }) {
  return (
    <div
      className={`group bg-white rounded-2xl shadow-sm border transition-all duration-200 hover:shadow-md ${
        row.isCompleted
          ? 'border-green-200 hover:border-green-300'
          : row.completedCount > 0
            ? 'border-indigo-200 hover:border-indigo-300'
            : 'border-neutral-200 hover:border-neutral-300'
      }`}
    >
      <div className="p-4 sm:p-5 flex flex-col h-full">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm sm:text-base font-semibold text-neutral-900 line-clamp-2 leading-snug">
              {row.title}
            </h3>
            {row.subtitle ? (
              <p className="text-xs text-neutral-400 mt-0.5 truncate">{row.subtitle}</p>
            ) : null}
          </div>
          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
            <StatusBadge isCompleted={row.isCompleted} completedCount={row.completedCount} />
            <div className="rounded-xl bg-neutral-50 border border-neutral-100 px-2.5 py-1.5 text-center min-w-[52px]">
              <p
                className={`text-sm font-bold tabular-nums ${
                  row.isCompleted
                    ? 'text-green-600'
                    : row.completedCount > 0
                      ? 'text-indigo-600'
                      : 'text-neutral-400'
                }`}
              >
                {row.progressPercentage}%
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 flex-1">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>
              <span className="font-medium text-neutral-800">{row.completedCount}</span> / {row.totalCount}{' '}
              questions
            </span>
            {row.accuracy > 0 ? (
              <span className="flex items-center gap-1">
                <Zap className="w-3 h-3 text-amber-500" />
                {row.accuracy}% accuracy
              </span>
            ) : null}
          </div>

          <div className="w-full bg-neutral-100 rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-1.5 rounded-full transition-all duration-700 ease-out ${
                row.isCompleted ? 'bg-green-500' : row.completedCount > 0 ? 'bg-indigo-500' : 'bg-neutral-300'
              }`}
              style={{ width: `${row.progressPercentage}%` }}
            />
          </div>

          {row.lecture?.resources?.length ? (
            <div>
              <div className="flex items-center justify-between text-xs text-neutral-500 mb-1">
                <span>Lecture</span>
                <LectureMeta lecture={row.lecture} />
              </div>
              <div className="w-full bg-neutral-100 rounded-full h-1.5 overflow-hidden">
                <div
                  className="h-1.5 rounded-full bg-red-500 transition-all duration-700 ease-out"
                  style={{ width: `${row.lecture.lecturePercent || 0}%` }}
                />
              </div>
            </div>
          ) : null}

          {row.extra ? <div className="pt-0.5">{row.extra}</div> : null}
        </div>

        <div className="mt-4">
          <ActionButtons row={row} onLecture={onLecture} />
        </div>
      </div>
    </div>
  );
}

export default function LectureStudyList({ rows, onLecture }) {
  return (
    <>
      <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-4">
        {rows.map((row) => (
          <StudyCard key={row.key} row={row} onLecture={onLecture} />
        ))}
      </div>

      <div className="hidden lg:block overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Questions</th>
              <th className="px-4 py-3 font-semibold">Practice</th>
              <th className="px-4 py-3 font-semibold">Lecture</th>
              <th className="px-4 py-3 font-semibold">Resource</th>
              <th className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((row) => (
              <tr key={row.key} className="align-middle">
                <td className="px-4 py-3">
                  <p className="font-semibold text-neutral-900">{row.title}</p>
                  {row.subtitle ? (
                    <p className="text-xs text-neutral-400 mt-0.5">{row.subtitle}</p>
                  ) : null}
                </td>
                <td className="px-4 py-3 tabular-nums text-neutral-700">
                  {row.completedCount}/{row.totalCount}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 min-w-[120px]">
                    <div className="flex-1 h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className={`h-1.5 rounded-full ${
                          row.isCompleted ? 'bg-green-500' : row.completedCount > 0 ? 'bg-indigo-500' : 'bg-neutral-300'
                        }`}
                        style={{ width: `${row.progressPercentage}%` }}
                      />
                    </div>
                    <span className="text-xs tabular-nums text-neutral-600 w-8">{row.progressPercentage}%</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {row.lecture?.resources?.length ? (
                    <div className="flex items-center gap-2 min-w-[120px]">
                      <div className="flex-1 h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                        <div
                          className="h-1.5 rounded-full bg-red-500"
                          style={{ width: `${row.lecture.lecturePercent || 0}%` }}
                        />
                      </div>
                      <span className="text-xs tabular-nums text-neutral-600 w-8">
                        {row.lecture.lecturePercent || 0}%
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs text-neutral-400">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <LectureMeta lecture={row.lecture} />
                </td>
                <td className="px-4 py-3">
                  <div className="min-w-[180px]">
                    <ActionButtons row={row} onLecture={onLecture} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
