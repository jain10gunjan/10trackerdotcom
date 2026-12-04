'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BookOpen, ClipboardList, ChevronRight } from 'lucide-react';
import { formatExamSlug } from '@/lib/platformExams';

function timeAgo(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function formatTopicLabel(topic) {
  return String(topic || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function practiceItemsFromAggregate(practiceAreas = []) {
  const items = [];
  for (const exam of practiceAreas) {
    for (const topic of exam.topics || []) {
      if (!topic.completedQuestions) continue;
      items.push({
        type: 'practice',
        area: exam.area,
        topic: topic.topic,
        title: formatTopicLabel(topic.topic),
        subtitle: formatExamSlug(exam.area),
        at: null,
        href: topic.href || `/${exam.area}`,
      });
    }
  }
  return items.slice(0, 15);
}

const TYPE_META = {
  practice: {
    icon: BookOpen,
    label: 'Practice',
    iconBg: 'bg-[#E8EDF8] text-[#3F5EB9]',
    badge: 'bg-[#E8EDF8] text-[#3F5EB9] border-transparent',
  },
  mock: {
    icon: ClipboardList,
    label: 'Mock',
    iconBg: 'bg-[#E8EDF8] text-[#3F5EB9]',
    badge: 'bg-[#E8EDF8] text-[#3F5EB9] border-transparent',
  },
};

function ActivityRow({ item }) {
  const meta = TYPE_META[item.type] || TYPE_META.practice;
  const Icon = meta.icon;
  const when = item.at ? timeAgo(item.at) : 'Earlier';

  return (
    <li>
      <Link
        href={item.href || '#'}
        className="group flex min-h-[4.25rem] items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-[#E8EDF8]/70 sm:px-4"
      >
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBg}`}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-neutral-950">{item.title}</span>
            <span className="hidden shrink-0 rounded-full bg-[#E8EDF8] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#3F5EB9] sm:inline">
              {meta.label}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-neutral-500">
            {item.subtitle || meta.label}
            <span className="text-neutral-300"> · </span>
            {when}
          </span>
        </span>
        {item.score != null ? (
          <span className="shrink-0 text-sm font-semibold tabular-nums text-neutral-900">
            {item.score}%
          </span>
        ) : null}
        <ChevronRight className="h-4 w-4 shrink-0 text-neutral-300 transition-colors group-hover:text-[#3F5EB9]" />
      </Link>
    </li>
  );
}

function ActivityList({ items, emptyMessage }) {
  if (!items?.length) {
    return (
      <p className="px-4 py-10 text-center text-sm leading-relaxed text-neutral-500">
        {emptyMessage}
      </p>
    );
  }

  return (
    <ul className="space-y-1 px-2 py-2 sm:px-3">
      {items.map((item, i) => (
        <ActivityRow key={`${item.type}-${item.href}-${item.at || 'na'}-${i}`} item={item} />
      ))}
    </ul>
  );
}

export default function DashboardRecentActivity({
  recentActivity,
  practiceAreas = [],
  primarySlug,
}) {
  const practiceItems = useMemo(() => {
    const fromRecent = recentActivity?.practice || [];
    if (fromRecent.length) return fromRecent.slice(0, 15);
    return practiceItemsFromAggregate(practiceAreas);
  }, [recentActivity?.practice, practiceAreas]);

  const mockItems = useMemo(
    () => (recentActivity?.mock || []).slice(0, 15),
    [recentActivity?.mock]
  );
  const allItems = useMemo(() => {
    const merged = [...practiceItems, ...mockItems];
    return merged
      .sort((a, b) => {
        const ta = a.at ? new Date(a.at).getTime() : 0;
        const tb = b.at ? new Date(b.at).getTime() : 0;
        return tb - ta;
      })
      .slice(0, 15);
  }, [practiceItems, mockItems]);

  const tabs = [
    { id: 'all', label: 'All', count: allItems.length },
    { id: 'practice', label: 'Practice', count: practiceItems.length },
    { id: 'mock', label: 'Mocks', count: mockItems.length },
  ];

  const [tab, setTab] = useState('all');
  const [expanded, setExpanded] = useState(false);

  const source = tab === 'practice' ? practiceItems : tab === 'mock' ? mockItems : allItems;
  const items = expanded ? source.slice(0, 12) : source.slice(0, 5);

  const emptyMessages = {
    practice: 'Nothing in practice yet. Open a topic and your first session shows up here.',
    mock: 'No mocks yet. A timed paper will land in this list after you finish it.',
    all: 'Your sessions will show up here as soon as you practice or finish a mock.',
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label="Activity type"
        className="flex gap-1.5 border-b border-black/[0.06] px-3 py-3 sm:px-4"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(t.id);
                setExpanded(false);
              }}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:bg-[#E8EDF8]'
              }`}
            >
              {t.label}
              <span className={`tabular-nums text-[11px] ${active ? 'text-white/70' : 'text-neutral-400'}`}>
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" key={tab}>
        <ActivityList items={items} emptyMessage={emptyMessages[tab]} />
        {source.length > 5 ? (
          <div className="border-t border-black/[0.06] px-4 py-2">
            <button
              type="button"
              onClick={() => setExpanded((open) => !open)}
              className="min-h-11 text-sm font-semibold text-[#3F5EB9]"
            >
              {expanded ? 'Show less' : `Show ${Math.min(source.length, 12) - 5} more`}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
