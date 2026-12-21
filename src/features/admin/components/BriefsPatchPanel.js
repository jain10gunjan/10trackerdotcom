"use client";

import React, { useCallback, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { AlertCircle, CheckCircle2, FileUp, Loader2, SearchCheck, Wrench } from "lucide-react";
import { convertBriefsFiles, isBriefsFormat } from "@/lib/briefsToExamtracker";

const PATCH_CHUNK = 100;

const SET_FIELDS = [
  "question",
  "lang_hi_question_text",
  "directionHTML",
  "lang_hi_direction_html",
  "set_id",
  "set_order",
  "difficulty",
];
const SOLUTION_FIELDS = ["solutiontext", "lang_hi_solutiontext"];

function extractArray(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
  if (parsed && Array.isArray(parsed.data)) return parsed.data;
  return null;
}

/** Only rows that need fixing: linked-set members and rows with explanation images. */
function buildPatchRows(rows, flags) {
  const out = [];
  for (const row of rows) {
    const f = flags[row._id];
    if (!f || (!f.set && !f.explanationImages)) continue;
    const patch = { _id: row._id, category: row.category };
    const fields = [...(f.set ? SET_FIELDS : []), ...(f.explanationImages ? SOLUTION_FIELDS : [])];
    for (const key of fields) {
      if (row[key] !== undefined) patch[key] = row[key];
    }
    out.push(patch);
  }
  return out;
}

function emptyTotals() {
  return { checked: 0, toUpdate: 0, updated: 0, unchanged: 0, notFound: [], categoryMismatch: [], fieldCounts: {}, samples: [], errors: [] };
}

/**
 * Fix rows that were imported from briefs files before linked sets existed:
 * passage → directionHTML (+ Hindi), set_id / set_order, one difficulty per set,
 * explanation images appended to solutions. Update-only by `_id`; status untouched.
 */
export default function BriefsPatchPanel() {
  const [converted, setConverted] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [dryResult, setDryResult] = useState(null);
  const [applyResult, setApplyResult] = useState(null);

  const patchRows = useMemo(
    () => (converted ? buildPatchRows(converted.rows, converted.flags) : []),
    [converted]
  );

  const handleFiles = useCallback(async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setError("");
    setConverted(null);
    setDryResult(null);
    setApplyResult(null);
    setLoading(true);
    try {
      const lists = [];
      for (const file of files) {
        const arr = extractArray(JSON.parse(await file.text()));
        if (!arr || !arr.length || !isBriefsFormat(arr)) {
          throw new Error(`${file.name} is not a briefs export`);
        }
        lists.push(arr);
      }
      const result = convertBriefsFiles(lists, { dedupeAcrossFiles: false });
      setConverted({ fileNames: files.map((f) => f.name), ...result });
    } catch (e) {
      setError(e?.message || "Could not read files");
      toast.error("Could not convert files");
    } finally {
      setLoading(false);
    }
  }, []);

  const runPatch = useCallback(
    async (dryRun) => {
      if (!patchRows.length) return;
      const chunks = [];
      for (let i = 0; i < patchRows.length; i += PATCH_CHUNK) chunks.push(patchRows.slice(i, i + PATCH_CHUNK));

      setRunning(dryRun ? "dry" : "apply");
      setProgress({ done: 0, total: chunks.length });
      if (dryRun) setDryResult(null);
      else setApplyResult(null);

      const totals = emptyTotals();
      try {
        for (let c = 0; c < chunks.length; c++) {
          const res = await fetch("/api/admin/examtracker-patch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ rows: chunks[c], dryRun }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `Batch ${c + 1} failed (${res.status})`);
          totals.checked += data.checked || 0;
          totals.toUpdate += data.toUpdate || 0;
          totals.updated += data.updated || 0;
          totals.unchanged += data.unchanged || 0;
          totals.notFound.push(...(data.notFound || []));
          totals.categoryMismatch.push(...(data.categoryMismatch || []));
          totals.errors.push(...(data.errors || []));
          for (const [k, n] of Object.entries(data.fieldCounts || {})) {
            totals.fieldCounts[k] = (totals.fieldCounts[k] || 0) + n;
          }
          if (totals.samples.length < 5) totals.samples.push(...(data.samples || []).slice(0, 5 - totals.samples.length));
          setProgress({ done: c + 1, total: chunks.length });
        }
        if (dryRun) {
          setDryResult({ ok: true, ...totals });
          toast.success(`Dry run: ${totals.toUpdate} row(s) would change`);
        } else {
          setApplyResult({ ok: totals.errors.length === 0, ...totals });
          toast.success(`Patched ${totals.updated} row(s)`);
        }
      } catch (e) {
        const result = { ok: false, message: e?.message || "Patch failed", ...totals };
        if (dryRun) setDryResult(result);
        else setApplyResult(result);
        toast.error(result.message);
      } finally {
        setRunning(null);
      }
    },
    [patchRows]
  );

  const confirmAndApply = useCallback(() => {
    if (!dryResult?.ok) return;
    const ok = window.confirm(
      `Update ${dryResult.toUpdate} existing row(s) in examtracker?\n\n` +
        "Only the listed fields change; status and other columns are untouched. No rows are inserted."
    );
    if (ok) runPatch(false);
  }, [dryResult, runPatch]);

  const fuzzyWarnings = converted?.warnings.filter((w) => w.message.startsWith("Passage wording")) || [];
  const busy = loading || Boolean(running);

  return (
    <div className="mb-6 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Patch already-imported briefs rows</h2>
          <p className="mt-1 max-w-xl text-xs text-neutral-600">
            For rows imported before linked sets existed. Select <strong>every</strong> briefs file of
            the exam together (a set can be split across files). Passage questions get the passage
            moved to <code>directionHTML</code> (Hindi passage too), a <code>set_id</code> /{" "}
            <code>set_order</code> and one difficulty per set; explanation images are added to
            solutions. Update-only by <code>_id</code> — nothing is inserted and status is not touched.
            Run the SQL migration and deploy the display code first.
          </p>
        </div>
        <label
          className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-800 hover:bg-neutral-50 ${
            busy ? "pointer-events-none opacity-50" : ""
          }`}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
          {loading ? "Converting…" : "Choose .json file(s)"}
          <input
            type="file"
            accept=".json,application/json"
            multiple
            className="hidden"
            onChange={handleFiles}
            disabled={busy}
          />
        </label>
      </div>

      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

      {converted && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {[
              ["Files", converted.fileNames.join(", ")],
              ["Records", converted.stats.total],
              ["Rows converted", converted.stats.converted],
              ["Rows to patch", patchRows.length],
              ["Linked sets", converted.stats.linkedSets],
              ["Set questions", converted.stats.withPassage],
              ["Hindi passages", converted.stats.withHindiPassage],
              ["Explanation images", converted.stats.withExplanationImages],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5">
                <p className="text-[11px] text-neutral-500">{label}</p>
                <p className="mt-0.5 break-words font-semibold text-neutral-900">{value}</p>
              </div>
            ))}
          </div>

          {fuzzyWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <p className="font-semibold">Sets grouped despite small wording differences ({fuzzyWarnings.length})</p>
              <ul className="mt-1 space-y-0.5 font-mono text-[11px]">
                {fuzzyWarnings.map((w) => (
                  <li key={w.id}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => runPatch(true)}
              disabled={busy || !patchRows.length}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-3 text-sm font-semibold text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
            >
              {running === "dry" ? <Loader2 className="h-4 w-4 animate-spin" /> : <SearchCheck className="h-4 w-4" />}
              Dry run (no changes)
            </button>
            <button
              type="button"
              onClick={confirmAndApply}
              disabled={busy || !dryResult?.ok || dryResult.toUpdate === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
            >
              {running === "apply" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wrench className="h-4 w-4" />}
              Apply patch{dryResult?.ok ? ` (${dryResult.toUpdate})` : ""}
            </button>
            {running && progress.total > 0 && (
              <p className="text-xs text-neutral-600">
                Batch {progress.done} / {progress.total}
              </p>
            )}
          </div>

          {[
            ["Dry run", dryResult],
            ["Patch", applyResult],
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
                  {title}: {r.message || (title === "Patch" ? `${r.updated} updated` : `${r.toUpdate} would change`)}
                </p>
                <ul className="mt-1 space-y-0.5">
                  <li>Checked: {r.checked}</li>
                  <li>Already up to date: {r.unchanged}</li>
                  <li>Not found in DB: {r.notFound.length}</li>
                  <li>Category mismatch (skipped): {r.categoryMismatch.length}</li>
                  {Object.keys(r.fieldCounts).length > 0 && (
                    <li>
                      Fields:{" "}
                      {Object.entries(r.fieldCounts)
                        .map(([k, n]) => `${k} ${n}`)
                        .join(" · ")}
                    </li>
                  )}
                </ul>
                {(r.notFound.length > 0 || r.categoryMismatch.length > 0 || r.errors.length > 0) && (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-medium">Show ids</summary>
                    <ul className="mt-1 max-h-40 overflow-y-auto font-mono text-[11px]">
                      {r.notFound.map((id) => (
                        <li key={`nf-${id}`}>{id} — not found</li>
                      ))}
                      {r.categoryMismatch.map((m) => (
                        <li key={`cm-${m.id}`}>
                          {m.id} — category {m.actual} (expected {m.expected})
                        </li>
                      ))}
                      {r.errors.map((e, i) => (
                        <li key={`er-${e.id}-${i}`}>
                          {e.id} — {e.error}
                        </li>
                      ))}
                    </ul>
                  </details>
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
        </div>
      )}
    </div>
  );
}
