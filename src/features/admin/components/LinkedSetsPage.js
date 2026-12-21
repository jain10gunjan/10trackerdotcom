"use client";

import React, { useCallback, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Link2, Loader2, Search, SearchCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import MetaDataJobs from "@/components/ui/Seo";

const MAX_IDS_PER_REQUEST = 200;
const LARGE_GROUP = 8;

const KIND_LABELS = {
  inline: "Passage inside question",
  direction: "Shared directionHTML",
  linked: "Already linked",
};

function batchGroups(groups) {
  const batches = [];
  let current = [];
  let size = 0;
  for (const g of groups) {
    if (size + g.ids.length > MAX_IDS_PER_REQUEST && current.length) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(g);
    size += g.ids.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

export default function LinkedSetsPage() {
  const { isAdmin, loading } = useAuth();

  const [category, setCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [chapter, setChapter] = useState("");
  const [scan, setScan] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [filter, setFilter] = useState("suggested");
  const [unifyDifficulty, setUnifyDifficulty] = useState(true);

  const [selected, setSelected] = useState({});
  const [orders, setOrders] = useState({});
  const [excluded, setExcluded] = useState({});

  const [running, setRunning] = useState(null);
  const [dryResult, setDryResult] = useState(null);
  const [applyResult, setApplyResult] = useState(null);

  const resetResults = useCallback(() => {
    setDryResult(null);
    setApplyResult(null);
  }, []);

  const runScan = useCallback(async () => {
    if (!category.trim()) {
      toast.error("Enter a category, e.g. SSC-CGL");
      return;
    }
    setScanning(true);
    setScanError("");
    setScan(null);
    setSelected({});
    setOrders({});
    setExcluded({});
    resetResults();
    try {
      const params = new URLSearchParams({ category: category.trim() });
      if (subject.trim()) params.set("subject", subject.trim());
      if (chapter.trim()) params.set("chapter", chapter.trim());
      const res = await fetch(`/api/admin/linked-sets?${params}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Scan failed (${res.status})`);
      setScan(data);
      setOrders(Object.fromEntries(data.groups.map((g) => [g.key, g.members.map((m) => m._id)])));
      toast.success(`Scanned ${data.scanned} question(s), ${data.groups.length} group(s)`);
    } catch (e) {
      setScanError(e?.message || "Scan failed");
    } finally {
      setScanning(false);
    }
  }, [category, subject, chapter, resetResults]);

  const counts = useMemo(() => {
    const c = { inline: 0, direction: 0, linked: 0 };
    for (const g of scan?.groups || []) c[g.kind] += 1;
    return c;
  }, [scan]);

  const visibleGroups = useMemo(() => {
    const groups = scan?.groups || [];
    if (filter === "suggested") return groups.filter((g) => g.kind !== "linked");
    if (filter === "linked") return groups.filter((g) => g.kind === "linked");
    return groups;
  }, [scan, filter]);

  const groupByKey = useMemo(() => new Map((scan?.groups || []).map((g) => [g.key, g])), [scan]);

  const selectedPayload = useMemo(
    () =>
      Object.entries(selected)
        .filter(([, on]) => on)
        .map(([key]) => {
          const g = groupByKey.get(key);
          const ex = excluded[key] || {};
          const ids = (orders[key] || []).filter((id) => !ex[id]);
          return g && ids.length ? { key, kind: g.kind, ids, unifyDifficulty } : null;
        })
        .filter(Boolean),
    [selected, groupByKey, excluded, orders, unifyDifficulty]
  );

  const toggleGroup = (key) => {
    setSelected((s) => ({ ...s, [key]: !s[key] }));
    resetResults();
  };
  const selectAllVisible = (on) => {
    setSelected((s) => ({ ...s, ...Object.fromEntries(visibleGroups.map((g) => [g.key, on])) }));
    resetResults();
  };
  const toggleMember = (key, id) => {
    setExcluded((e) => ({ ...e, [key]: { ...(e[key] || {}), [id]: !e[key]?.[id] } }));
    resetResults();
  };
  const move = (key, index, delta) => {
    setOrders((o) => {
      const list = [...(o[key] || [])];
      const j = index + delta;
      if (j < 0 || j >= list.length) return o;
      [list[index], list[j]] = [list[j], list[index]];
      return { ...o, [key]: list };
    });
    resetResults();
  };

  const runApply = useCallback(
    async (dryRun) => {
      if (!selectedPayload.length) return;
      setRunning(dryRun ? "dry" : "apply");
      if (dryRun) setDryResult(null);
      else setApplyResult(null);

      const totals = { groups: [], toUpdate: 0, updated: 0, unchanged: 0, notFound: [], errors: [], samples: [] };
      try {
        for (const batch of batchGroups(selectedPayload)) {
          const res = await fetch("/api/admin/linked-sets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              category: scan.category,
              dryRun,
              groups: batch.map(({ kind, ids, unifyDifficulty: u }) => ({ kind, ids, unifyDifficulty: u })),
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
          totals.groups.push(...(data.groups || []));
          if (data.patch) {
            totals.toUpdate += data.patch.toUpdate || 0;
            totals.updated += data.patch.updated || 0;
            totals.unchanged += data.patch.unchanged || 0;
            totals.notFound.push(...(data.patch.notFound || []));
            totals.errors.push(...(data.patch.errors || []));
            if (totals.samples.length < 3) totals.samples.push(...(data.patch.samples || []).slice(0, 3 - totals.samples.length));
          }
        }
        const groupErrors = totals.groups.filter((g) => g.error);
        const ok = groupErrors.length === 0 && totals.errors.length === 0;
        const result = { ok, ...totals, groupErrors };
        if (dryRun) {
          setDryResult(result);
          toast.success(`Dry run: ${totals.toUpdate} question(s) would change`);
        } else {
          setApplyResult(result);
          toast.success(`Updated ${totals.updated} question(s) — scan again to refresh`);
        }
      } catch (e) {
        const result = { ok: false, message: e?.message || "Failed", ...totals, groupErrors: [] };
        if (dryRun) setDryResult(result);
        else setApplyResult(result);
        toast.error(result.message);
      } finally {
        setRunning(null);
      }
    },
    [selectedPayload, scan]
  );

  const confirmAndApply = () => {
    if (!dryResult?.ok) return;
    const ok = window.confirm(
      `Link ${selectedPayload.length} group(s) in ${scan.category}? ${dryResult.toUpdate} question(s) will be updated.\n\n` +
        "Only passage / set / difficulty fields change; status is untouched; nothing is inserted."
    );
    if (ok) runApply(false);
  };

  if (!loading && !isAdmin) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center px-4">
        <div className="max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
          <h1 className="text-lg font-semibold text-neutral-900">Admin only</h1>
        </div>
      </div>
    );
  }

  const busy = scanning || Boolean(running);

  return (
    <div className="mx-auto max-w-5xl">
      <MetaDataJobs seoTitle="Linked sets" seoDescription="Link passage-based questions into sets" />
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-neutral-900 sm:text-2xl">
          <Link2 className="h-5 w-5" /> Linked sets (passage questions)
        </h1>
        <p className="mt-2 text-sm text-neutral-600">
          Scan an exam for questions that share a passage — either as the first paragraph of the
          question or as the same <code>directionHTML</code> — and link them into ordered sets. The
          passage moves to <code>directionHTML</code> (Hindi too when every Hindi question starts with
          the same passage); practice and mock tests then show it above each question and keep the set
          together. Scanning is read-only; applying updates only those fields.
        </p>
      </div>

      <div className="mb-6 grid gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        {[
          ["Category (exact)", category, setCategory, "SSC-CGL"],
          ["Subject (optional)", subject, setSubject, "english-comprehension"],
          ["Chapter (optional)", chapter, setChapter, "reading-comprehension"],
        ].map(([label, value, setter, placeholder]) => (
          <label key={label} className="text-xs font-medium text-neutral-700">
            {label}
            <input
              value={value}
              onChange={(e) => setter(e.target.value)}
              placeholder={placeholder}
              className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
              onKeyDown={(e) => e.key === "Enter" && runScan()}
            />
          </label>
        ))}
        <button
          type="button"
          onClick={runScan}
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 self-end rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Scan
        </button>
      </div>

      {scanError && <p className="mb-4 text-sm text-red-600">{scanError}</p>}

      {scan && (
        <div className="space-y-4">
          {scan.migrationNeeded && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              The set columns do not exist yet. Run{" "}
              <code>supabase/migrations/add_examtracker_question_sets.sql</code> in the Supabase SQL
              editor before applying.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-neutral-600">
              {scan.scanned} question(s) scanned ·{" "}
              {Object.entries(counts)
                .map(([k, n]) => `${KIND_LABELS[k]}: ${n}`)
                .join(" · ")}
            </span>
            <div className="ml-auto flex gap-1">
              {[
                ["suggested", "Suggested"],
                ["linked", "Already linked"],
                ["all", "All"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-lg border px-2.5 py-1 font-medium ${
                    filter === value ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="sticky top-0 z-10 flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white/95 p-3 shadow-sm backdrop-blur sm:flex-row sm:items-center">
            <div className="flex items-center gap-3 text-xs">
              <button type="button" className="underline" onClick={() => selectAllVisible(true)}>
                Select all shown
              </button>
              <button type="button" className="underline" onClick={() => selectAllVisible(false)}>
                Clear shown
              </button>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={unifyDifficulty}
                  onChange={(e) => {
                    setUnifyDifficulty(e.target.checked);
                    resetResults();
                  }}
                />
                One random difficulty per set
              </label>
            </div>
            <div className="flex gap-2 sm:ml-auto">
              <button
                type="button"
                onClick={() => runApply(true)}
                disabled={busy || !selectedPayload.length || scan.migrationNeeded}
                className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-800 disabled:opacity-50"
              >
                {running === "dry" ? <Loader2 className="h-4 w-4 animate-spin" /> : <SearchCheck className="h-4 w-4" />}
                Dry run ({selectedPayload.length})
              </button>
              <button
                type="button"
                onClick={confirmAndApply}
                disabled={busy || !dryResult?.ok || dryResult.toUpdate === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {running === "apply" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                Apply{dryResult?.ok ? ` (${dryResult.toUpdate})` : ""}
              </button>
            </div>
          </div>

          {[
            ["Dry run", dryResult],
            ["Apply", applyResult],
          ].map(([title, r]) =>
            r ? (
              <div
                key={title}
                className={`rounded-xl border p-3 text-xs ${
                  r.ok ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-red-200 bg-red-50 text-red-950"
                }`}
              >
                <p className="flex items-center gap-1.5 font-semibold">
                  {r.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                  {title}:{" "}
                  {r.message ||
                    (title === "Apply"
                      ? `${r.updated} question(s) updated`
                      : `${r.toUpdate} question(s) would change, ${r.unchanged} already up to date`)}
                </p>
                {[...r.groupErrors.map((g) => `${g.ids[0]}… — ${g.error}`), ...r.errors.map((e) => `${e.id} — ${e.error}`)].length > 0 && (
                  <ul className="mt-1 max-h-40 overflow-y-auto font-mono text-[11px]">
                    {r.groupErrors.map((g) => (
                      <li key={`g-${g.ids[0]}`}>
                        {g.ids[0]}… — {g.error}
                      </li>
                    ))}
                    {r.errors.map((e, i) => (
                      <li key={`e-${e.id}-${i}`}>
                        {e.id} — {e.error}
                      </li>
                    ))}
                  </ul>
                )}
                {title === "Dry run" && r.samples.length > 0 && (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-medium">Before / after samples</summary>
                    <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white/70 p-2 font-mono text-[11px]">
                      {JSON.stringify(r.samples, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            ) : null
          )}

          {visibleGroups.length === 0 && (
            <p className="rounded-xl border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
              No groups in this view.
            </p>
          )}

          {visibleGroups.map((g) => {
            const order = orders[g.key] || [];
            const memberById = new Map(g.members.map((m) => [m._id, m]));
            const ex = excluded[g.key] || {};
            return (
              <div
                key={g.key}
                className={`rounded-2xl border bg-white p-4 shadow-sm ${selected[g.key] ? "border-blue-400 ring-1 ring-blue-200" : "border-neutral-200"}`}
              >
                <div className="flex flex-wrap items-start gap-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
                    <input type="checkbox" checked={Boolean(selected[g.key])} onChange={() => toggleGroup(g.key)} />
                    {g.size} question(s)
                  </label>
                  <span className="rounded-lg bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700">
                    {KIND_LABELS[g.kind]}
                  </span>
                  {g.year && (
                    <span className="max-w-xs truncate rounded-lg bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-700" title={String(g.year)}>
                      {g.year}
                    </span>
                  )}
                  <span className="text-[11px] text-neutral-500">
                    {g.chapters.join(", ")} ·{" "}
                    {Object.entries(g.difficulties)
                      .map(([d, n]) => `${d} ${n}`)
                      .join(" / ")}
                  </span>
                  {g.size > LARGE_GROUP && (
                    <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                      Large group — may be shared instructions, not a passage
                    </span>
                  )}
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-neutral-700">Passage</summary>
                  <p className="mt-1 whitespace-pre-wrap rounded-lg bg-blue-50 p-2 text-xs text-neutral-800">{g.passagePreview}</p>
                </details>
                <ol className="mt-2 space-y-1">
                  {order.map((id, index) => {
                    const m = memberById.get(id);
                    if (!m) return null;
                    return (
                      <li key={id} className={`flex items-start gap-2 text-xs ${ex[id] ? "opacity-40" : ""}`}>
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={!ex[id]}
                          disabled={g.kind === "linked"}
                          onChange={() => toggleMember(g.key, id)}
                        />
                        <span className="w-5 shrink-0 text-right font-semibold text-neutral-500">{index + 1}.</span>
                        <span className="min-w-0 flex-1 text-neutral-800">
                          {m.stemPreview}
                          <span className="ml-1 font-mono text-[10px] text-neutral-400">{id}</span>
                        </span>
                        <span className="flex shrink-0 gap-0.5">
                          <button type="button" aria-label="Move up" onClick={() => move(g.key, index, -1)} disabled={index === 0} className="rounded p-0.5 hover:bg-neutral-100 disabled:opacity-30">
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="Move down" onClick={() => move(g.key, index, 1)} disabled={index === order.length - 1} className="rounded p-0.5 hover:bg-neutral-100 disabled:opacity-30">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
