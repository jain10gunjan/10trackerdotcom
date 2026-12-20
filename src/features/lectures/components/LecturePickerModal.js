'use client';

import { Youtube, X } from 'lucide-react';

function youtubeThumb(videoId) {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : '';
}

export default function LecturePickerModal({
  open,
  title,
  resources = [],
  choiceResourceId = null,
  savingId = null,
  onClose,
  onChoose,
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/50"
        aria-label="Close lecture picker"
        onClick={onClose}
      />
      <div className="relative max-h-[85vh] w-full overflow-hidden rounded-t-2xl border border-neutral-200 bg-white shadow-xl sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              Choose a lecture
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-neutral-900">{title}</h2>
            <p className="mt-1 text-xs text-neutral-500">
              Progress on this row follows the resource you study with. You can still watch the others.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="max-h-[60vh] divide-y divide-neutral-100 overflow-y-auto">
          {resources.map((resource) => {
            const active = resource.id === choiceResourceId;
            const busy = savingId === resource.id;
            return (
              <li key={resource.id} className="px-5 py-4">
                <div className="flex items-start gap-3">
                  <span className="relative h-14 w-[5.75rem] shrink-0 overflow-hidden rounded-lg bg-neutral-200">
                    {resource.youtubeVideoId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={youtubeThumb(resource.youtubeVideoId)}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                      {resource.creatorName}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-neutral-900">{resource.title}</p>
                    {resource.percentWatched > 0 ? (
                      <p className="mt-1 text-xs text-neutral-500">{resource.percentWatched}% watched</p>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onChoose(resource)}
                      className={`mt-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                        active
                          ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'bg-neutral-900 text-white hover:bg-neutral-700'
                      }`}
                    >
                      <Youtube className="h-3.5 w-3.5" />
                      {busy ? 'Saving…' : active ? 'Studying this' : 'Study with this'}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
