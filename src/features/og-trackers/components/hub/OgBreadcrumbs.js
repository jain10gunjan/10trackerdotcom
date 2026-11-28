'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/**
 * Simple trail: OG Trackers › Exam › Subject › Playlist
 */
export default function OgBreadcrumbs({ items = [] }) {
  if (!items.length) return null;

  return (
    <nav aria-label="Breadcrumb" className="mb-5">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-neutral-500">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="inline-flex items-center gap-1 min-w-0">
              {index > 0 ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden />
              ) : null}
              {last || !item.href ? (
                <span
                  className={`truncate ${last ? 'font-semibold text-neutral-800' : ''}`}
                  aria-current={last ? 'page' : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="truncate font-medium text-neutral-600 hover:text-neutral-950"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
