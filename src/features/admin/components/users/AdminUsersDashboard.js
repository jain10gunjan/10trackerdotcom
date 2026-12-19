"use client";

import { useMemo, useState } from "react";
import {
  Search,
  Users,
  AlertCircle,
  Loader2,
  TrendingUp,
  UserCheck,
  UserX,
  Sparkles,
  CreditCard,
  ShoppingBag,
  Wallet,
  CircleDollarSign,
} from "lucide-react";
import AdminUsersTable from "./AdminUsersTable";
import AdminUserDetailDrawer, { formatMoneyPaise } from "./AdminUserDetailDrawer";
import {
  formatCategoryLabel,
  getUserCategories,
  userMatchesCategory,
} from "./userCategories";

const TIER_META = {
  regular: { label: "Regular", className: "bg-emerald-50 text-emerald-800 border-emerald-100" },
  returning: { label: "Returning", className: "bg-sky-50 text-sky-800 border-sky-100" },
  new: { label: "New", className: "bg-violet-50 text-violet-800 border-violet-100" },
  at_risk: { label: "At risk", className: "bg-amber-50 text-amber-900 border-amber-100" },
  dormant: { label: "Dormant", className: "bg-neutral-100 text-neutral-600 border-neutral-200" },
  never: { label: "No activity", className: "bg-neutral-50 text-neutral-500 border-neutral-200" },
};

const PURCHASE_RANK = { purchased: 3, assigned: 2, tried: 1, none: 0 };

function formatRelativeTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function filterAndSortUsers(
  users,
  { search, areaFilter, authFilter, tierFilter, purchaseFilter, sortBy }
) {
  const q = search.trim().toLowerCase();
  let list = users;

  if (tierFilter !== "all") {
    list = list.filter((u) => u.engagement?.tier === tierFilter);
  }

  if (purchaseFilter !== "all") {
    list = list.filter(
      (u) => (u.billing?.purchaseStatus || "none") === purchaseFilter
    );
  }

  if (authFilter === "clerk") {
    list = list.filter((u) => (u.authSources || []).includes("clerk"));
  } else if (authFilter === "oauth") {
    list = list.filter(
      (u) =>
        (u.authSources || []).includes("oauth") &&
        !(u.authSources || []).includes("clerk")
    );
  } else if (authFilter === "both") {
    list = list.filter((u) => (u.authSources || []).length > 1);
  }

  if (areaFilter !== "all") {
    list = list.filter((u) => userMatchesCategory(u, areaFilter));
  }

  if (q) {
    list = list.filter((u) => {
      const email = (u.email || "").toLowerCase();
      const name = (u.name || "").toLowerCase();
      const id = (u.id || "").toLowerCase();
      const legacy = (u.legacyId || "").toLowerCase();
      const phone = (u.profile?.phoneNumber || "").toLowerCase();
      const cats = getUserCategories(u)
        .all.map((c) => formatCategoryLabel(c).toLowerCase())
        .join(" ");
      return (
        email.includes(q) ||
        name.includes(q) ||
        id.includes(q) ||
        legacy.includes(q) ||
        phone.includes(q) ||
        cats.includes(q) ||
        getUserCategories(u).all.some((c) => c.includes(q))
      );
    });
  }

  const sorted = [...list];
  sorted.sort((a, b) => {
    if (sortBy === "practice") {
      return (b.usage?.totalCompleted || 0) - (a.usage?.totalCompleted || 0);
    }
    if (sortBy === "active_days") {
      return (b.engagement?.activeDays30 || 0) - (a.engagement?.activeDays30 || 0);
    }
    if (sortBy === "credits") {
      return (b.wallet?.credits || 0) - (a.wallet?.credits || 0);
    }
    if (sortBy === "signup") {
      return String(b.signedUpAt || "").localeCompare(String(a.signedUpAt || ""));
    }
    if (sortBy === "purchase") {
      const diff =
        (PURCHASE_RANK[b.billing?.purchaseStatus] ?? 0) -
        (PURCHASE_RANK[a.billing?.purchaseStatus] ?? 0);
      if (diff !== 0) return diff;
      return (
        (b.billing?.totals?.revenuePaise || 0) -
        (a.billing?.totals?.revenuePaise || 0)
      );
    }
    if (sortBy === "category") {
      const aCat = getUserCategories(a).primary || "";
      const bCat = getUserCategories(b).primary || "";
      return aCat.localeCompare(bCat);
    }
    const aTime = a.engagement?.lastActiveAt || a.lastSignInAt || "";
    const bTime = b.engagement?.lastActiveAt || b.lastSignInAt || "";
    return String(bTime).localeCompare(String(aTime));
  });

  return sorted;
}

function reportLine(bucket) {
  const paid = formatMoneyPaise(bucket?.paidPaise || 0);
  const grants = bucket?.grantCount || 0;
  const list = formatMoneyPaise(bucket?.grantListPaise || 0);
  return `${paid} paid · ${bucket?.paidCount || 0} checkouts · ${grants} admin grant${grants === 1 ? "" : "s"} (list ${list}, not revenue)`;
}

function SubscriptionReport({ report }) {
  if (!report) return null;
  return (
    <div className="mb-6 rounded-2xl border border-neutral-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
        Subscription report · Asia/Kolkata
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-neutral-900">This month · {report.monthLabel}</p>
          <p className="mt-1 text-sm text-neutral-600">{reportLine(report.month)}</p>
        </div>
        <div>
          <p className="text-sm font-medium text-neutral-900">This year · {report.yearLabel}</p>
          <p className="mt-1 text-sm text-neutral-600">{reportLine(report.year)}</p>
        </div>
      </div>
      {report.grantsAvailable === false ? (
        <p className="mt-3 text-xs text-amber-800">
          Admin grant columns are not installed yet. Re-run supabase/migrations/setup_credits_subscriptions.sql
          so assigned plans are logged separately from paid revenue.
        </p>
      ) : null}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, hint, tone = "neutral" }) {
  const tones = {
    neutral: "border-neutral-200 bg-white",
    emerald: "border-emerald-100 bg-emerald-50/50",
    sky: "border-sky-100 bg-sky-50/50",
    amber: "border-amber-100 bg-amber-50/50",
    violet: "border-violet-100 bg-violet-50/50",
  };
  return (
    <div className={`rounded-2xl border p-4 ${tones[tone] || tones.neutral}`}>
      <div className="flex items-center gap-2 text-neutral-500 text-xs font-medium uppercase tracking-wide">
        <Icon className="w-4 h-4" />
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold text-neutral-900 tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-neutral-500">{hint}</p> : null}
    </div>
  );
}

export default function AdminUsersDashboard({
  users,
  summary,
  counts,
  fetching,
  error,
  clerkWarning,
  onAdjustCredits,
  onAssignSubscription,
  onRefresh,
}) {
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("all");
  const [authFilter, setAuthFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const [purchaseFilter, setPurchaseFilter] = useState("all");
  const [sortBy, setSortBy] = useState("signup");
  const [selectedUser, setSelectedUser] = useState(null);

  const allAreas = useMemo(() => {
    const set = new Set();
    users.forEach((u) => {
      getUserCategories(u).all.forEach((c) => {
        if (c) set.add(c);
      });
    });
    return Array.from(set).sort();
  }, [users]);

  const filtered = useMemo(
    () =>
      filterAndSortUsers(users, {
        search,
        areaFilter,
        authFilter,
        tierFilter,
        purchaseFilter,
        sortBy,
      }),
    [users, search, areaFilter, authFilter, tierFilter, purchaseFilter, sortBy]
  );

  return (
    <div>
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-neutral-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-neutral-700" />
            Users & subscriptions
          </h1>
          <p className="text-sm text-neutral-600 max-w-2xl mt-1">
            Signup, contact, subscriptions, and checkout attempts (purchased vs tried) —
            one row per email.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={fetching}
          className="self-start rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-60"
        >
          {fetching ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {clerkWarning && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Clerk legacy fetch: {clerkWarning}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <StatCard icon={Users} label="Total users" value={summary?.total ?? users.length} />
        <StatCard
          icon={TrendingUp}
          label="Active (7d)"
          value={summary?.activeLast7 ?? 0}
          hint="At least 1 practice/mock day"
          tone="emerald"
        />
        <StatCard
          icon={UserCheck}
          label="Regular"
          value={summary?.regular ?? 0}
          hint="3+ active days in 14d"
          tone="sky"
        />
        <StatCard
          icon={UserX}
          label="At risk + dormant"
          value={(summary?.at_risk ?? 0) + (summary?.dormant ?? 0)}
          hint={`${summary?.never ?? 0} never practiced`}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <StatCard
          icon={CreditCard}
          label="Active subs"
          value={summary?.activeSubs ?? 0}
          tone="violet"
        />
        <StatCard
          icon={ShoppingBag}
          label="Purchased"
          value={summary?.purchased ?? 0}
          hint="Completed checkout"
          tone="emerald"
        />
        <StatCard
          icon={Wallet}
          label="Tried checkout"
          value={summary?.tried ?? 0}
          hint="Pending / abandoned"
          tone="amber"
        />
        <StatCard
          icon={CircleDollarSign}
          label="Revenue"
          value={formatMoneyPaise(summary?.revenuePaise ?? 0)}
          hint="Paid checkouts only"
          tone="sky"
        />
      </div>

      <p className="mb-6 text-xs leading-relaxed text-neutral-500 max-w-3xl">
        Purchased is a completed payment. Tried checkout is a Razorpay order that was opened and
        not paid. If Tried stays at 0, people are not reaching checkout. If Tried rises and
        Purchased stays flat, they are leaving the Razorpay window.
      </p>

      <SubscriptionReport report={summary?.subscriptionReport} />

      <div className="mb-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-violet-50 text-violet-800 px-2.5 py-1 border border-violet-100">
          Clerk: {counts?.clerkOnly ?? 0}
        </span>
        <span className="rounded-full bg-sky-50 text-sky-800 px-2.5 py-1 border border-sky-100">
          Google only: {counts?.oauthOnly ?? 0}
        </span>
        <span className="rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-1 border border-neutral-200">
          Both: {counts?.both ?? 0}
        </span>
      </div>

      <div className="flex flex-col xl:flex-row gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone, category…"
            className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-neutral-900"
          />
        </div>
        <select
          value={purchaseFilter}
          onChange={(e) => setPurchaseFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white"
        >
          <option value="all">All purchase status</option>
          <option value="purchased">Purchased</option>
          <option value="assigned">Assigned (no payment)</option>
          <option value="tried">Tried checkout</option>
          <option value="none">No purchase</option>
        </select>
        <select
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white"
        >
          <option value="all">All engagement</option>
          <option value="regular">Regular</option>
          <option value="returning">Returning</option>
          <option value="new">New</option>
          <option value="at_risk">At risk</option>
          <option value="dormant">Dormant</option>
          <option value="never">No activity</option>
        </select>
        <select
          value={authFilter}
          onChange={(e) => setAuthFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white"
        >
          <option value="all">All auth</option>
          <option value="clerk">Clerk (incl. merged)</option>
          <option value="oauth">Google only</option>
          <option value="both">Clerk + Google</option>
        </select>
        <select
          value={areaFilter}
          onChange={(e) => setAreaFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white"
        >
          <option value="all">All categories</option>
          {allAreas.map((area) => (
            <option key={area} value={area}>
              {formatCategoryLabel(area)}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white"
        >
          <option value="last_active">Sort: last active</option>
          <option value="signup">Sort: signed up</option>
          <option value="category">Sort: category</option>
          <option value="purchase">Sort: purchase status</option>
          <option value="active_days">Sort: active days (30d)</option>
          <option value="practice">Sort: questions done</option>
          <option value="credits">Sort: credits</option>
        </select>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {Object.entries(TIER_META).map(([key, meta]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTierFilter(tierFilter === key ? "all" : key)}
            className={`text-xs rounded-full border px-2.5 py-1 font-medium transition ${
              tierFilter === key ? meta.className : "bg-white text-neutral-600 border-neutral-200"
            }`}
          >
            {meta.label}
            <span className="ml-1 tabular-nums opacity-70">{summary?.[key] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 overflow-hidden">
        <div className="border-b border-neutral-100 px-4 sm:px-6 py-3 text-xs sm:text-sm text-neutral-600 flex items-center justify-between">
          <span>
            {fetching
              ? "Loading…"
              : `${filtered.length} of ${users.length} user${users.length === 1 ? "" : "s"}`}
          </span>
          <span className="hidden sm:inline text-neutral-400">
            <Sparkles className="inline w-3.5 h-3.5 mr-1" />
            Click a row for full billing history
          </span>
        </div>

        {fetching ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-6 h-6 text-neutral-700 animate-spin mr-2" />
            <span className="text-sm text-neutral-700">Building dashboard…</span>
          </div>
        ) : (
          <AdminUsersTable
            users={filtered}
            onAdjustCredits={onAdjustCredits}
            onSelectUser={setSelectedUser}
            emptyMessage="No users match the current filters."
            formatRelativeTime={formatRelativeTime}
            tierMeta={TIER_META}
          />
        )}
      </div>

      <AdminUserDetailDrawer
        user={selectedUser}
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        onAdjustCredits={(u) => {
          setSelectedUser(null);
          onAdjustCredits?.(u);
        }}
        onAssignSubscription={(u) => {
          setSelectedUser(null);
          onAssignSubscription?.(u);
        }}
        formatRelativeTime={formatRelativeTime}
      />
    </div>
  );
}
