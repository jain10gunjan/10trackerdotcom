"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import MetaDataJobs from "@/components/ui/Seo";
import {
  Database,
  Newspaper,
  Users,
  ListOrdered,
  GraduationCap,
  FileText,
  ClipboardList,
  AlertCircle,
  ArrowRight,
  Sparkles,
  ClipboardCheck,
  Link2,
} from "lucide-react";

const CARDS = [
  {
    href: "/admin/gktoday",
    title: "GKToday pipeline",
    desc: "Fetch current affairs, AI-rewrite, edit, and publish articles.",
    icon: Sparkles,
    accent: "from-orange-600 to-amber-600",
  },
  {
    href: "/admin/mcq-creation",
    title: "MCQ creation",
    desc: "PDF or URL → copyright-free MCQs via OpenAI. Extract, rewrite, export JSON.",
    icon: Sparkles,
    accent: "from-violet-600 to-purple-600",
  },
  {
    href: "/admin/mcq-extractor",
    title: "MCQ extractor",
    desc: "Upload PDFs, review streamed MCQs, edit, and export JSON for import.",
    icon: FileText,
    accent: "from-indigo-600 to-violet-600",
  },
  {
    href: "/admin/question-review",
    title: "Question review",
    desc: "Review draft questions, then publish one-by-one or in bulk to make them live.",
    icon: ClipboardCheck,
    accent: "from-emerald-600 to-teal-600",
  },
  {
    href: "/admin/vendors",
    title: "Vendors (institutes)",
    desc: "Multi-tenant practice-test portals — create vendors, assign admins, open /practice-tests/[slug].",
    icon: GraduationCap,
    accent: "from-teal-600 to-emerald-600",
  },
  {
    href: "/admin/mock-tests",
    title: "Mock tests",
    desc: "Create, edit, and deactivate mock tests per exam category (UPSC, GATE, etc.).",
    icon: ClipboardList,
    accent: "from-blue-600 to-indigo-600",
  },
  {
    href: "/admin/bulk-questions",
    title: "Bulk questions (JSON)",
    desc: "Import many rows into Supabase examtracker via JSON — batched & validated.",
    icon: Database,
    accent: "from-violet-600 to-indigo-600",
  },
  {
    href: "/admin/linked-sets",
    title: "Linked sets (passages)",
    desc: "Find passage-based questions in any exam and link them into ordered sets.",
    icon: Link2,
    accent: "from-sky-600 to-blue-600",
  },
  {
    href: "/admin/articles",
    title: "Articles",
    desc: "Manage articles and publishing.",
    icon: Newspaper,
    accent: "from-emerald-600 to-teal-600",
  },
  {
    href: "/admin/postable-entries",
    title: "Postable entries",
    desc: "Curate postable content.",
    icon: ListOrdered,
    accent: "from-amber-600 to-orange-600",
  },
  {
    href: "/admin/users",
    title: "Users",
    desc: "Usage analytics for registered users.",
    icon: Users,
    accent: "from-sky-600 to-blue-600",
  },
  {
    href: "/admin/lectures",
    title: "Lectures",
    desc: "Add YouTube lecture resources for the same rows that have Start.",
    icon: GraduationCap,
    accent: "from-red-600 to-rose-600",
  },
  {
    href: "/admin/og-trackers",
    title: "OG Trackers",
    desc: "Learning paths — videos, LeetCode, CodeStudio, and premium unlock.",
    icon: GraduationCap,
    accent: "from-rose-600 to-pink-600",
  },
  {
    href: "/admin/upsc-prelims",
    title: "UPSC Prelims",
    desc: "UPSC-specific admin tools.",
    icon: GraduationCap,
    accent: "from-neutral-700 to-neutral-900",
  },
  {
    href: "/admin/platform-exams",
    title: "Platform exams",
    desc: "Enable or disable exams shown on profile signup and home.",
    icon: GraduationCap,
    accent: "from-cyan-600 to-blue-600",
  },
];

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, isAdmin, loading } = useAuth();

  React.useEffect(() => {
    if (!loading && !user) {
      router.push("/sign-in?redirect=/admin");
    }
  }, [loading, user, router]);

  if (!loading && !isAdmin) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <MetaDataJobs seoTitle="Admin" seoDescription="Admin dashboard" />
        <div className="max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
          <h1 className="text-lg font-semibold text-neutral-900">Admin only</h1>
          <p className="mt-2 text-sm text-neutral-600">
            You don&apos;t have permission to access this area.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <MetaDataJobs seoTitle="Admin dashboard" seoDescription="10tracker admin" />
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">
          Dashboard
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-600">
          Quick links to admin tools. Use the sidebar on desktop or the menu on mobile.
        </p>
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {CARDS.map(({ href, title, desc, icon: Icon, accent }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full flex-col rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition-all hover:border-neutral-300 hover:shadow-md"
            >
              <div
                className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${accent} text-white shadow-sm`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-neutral-900">{title}</h2>
              <p className="mt-1 flex-1 text-sm text-neutral-600">{desc}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-neutral-900">
                Open
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
