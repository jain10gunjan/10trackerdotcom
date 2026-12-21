/**
 * Update-only patch of existing examtracker rows by `_id`. Never inserts and never
 * touches status / publish columns: only PATCHABLE_FIELDS are written, and only
 * when the value differs from what is stored.
 */

export const PATCHABLE_FIELDS = [
  "question",
  "lang_hi_question_text",
  "directionHTML",
  "lang_hi_direction_html",
  "set_id",
  "set_order",
  "difficulty",
  "solutiontext",
  "lang_hi_solutiontext",
];
export const MAX_PATCH_ROWS = 200;

const DIFFICULTIES = new Set(["easy", "medium", "hard"]);
const CONCURRENCY = 8;
const SAMPLE_LIMIT = 5;

export class PatchInputError extends Error {}

function validateRow(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "Each row must be an object" };
  const id = String(raw._id ?? "").trim();
  if (!id) return { error: "Missing _id" };

  const fields = {};
  for (const key of PATCHABLE_FIELDS) {
    if (raw[key] !== undefined) fields[key] = raw[key];
  }
  if (!Object.keys(fields).length) return { error: `No patchable fields for _id=${id}` };

  if ("question" in fields && !String(fields.question ?? "").trim()) {
    return { error: `Empty question for _id=${id}` };
  }
  if ("difficulty" in fields && !DIFFICULTIES.has(fields.difficulty)) {
    return { error: `Invalid difficulty for _id=${id}` };
  }
  if ("set_order" in fields && fields.set_order !== null) {
    const n = Number(fields.set_order);
    if (!Number.isInteger(n) || n < 1) return { error: `Invalid set_order for _id=${id}` };
    fields.set_order = n;
  }
  if ("set_id" in fields && fields.set_id !== null) {
    fields.set_id = String(fields.set_id).trim() || null;
  }

  const category = raw.category ? String(raw.category).trim().toUpperCase() : null;
  return { id, category, fields };
}

function sameValue(a, b) {
  const na = a === undefined || a === "" ? null : a;
  const nb = b === undefined || b === "" ? null : b;
  if (na === null || nb === null) return na === nb;
  return String(na) === String(nb);
}

function preview(value) {
  if (value === null || value === undefined) return null;
  const s = String(value);
  return s.length > 300 ? `${s.slice(0, 300)}…` : s;
}

export function isMissingColumnError(error) {
  const msg = String(error?.message || "");
  return error?.code === "42703" || /column .* does not exist/i.test(msg) || /schema cache/i.test(msg);
}

export const MIGRATION_HINT =
  "run supabase/migrations/add_examtracker_question_sets.sql in the Supabase SQL editor first.";

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase service-role client
 * @param {object[]} list rows `{ _id, category?, ...PATCHABLE_FIELDS }`; `category`, when sent, must match the stored row
 * @param {{ dryRun?: boolean }} [options]
 */
export async function patchExamtrackerRows(supabase, list, { dryRun = true } = {}) {
  if (!Array.isArray(list) || list.length === 0) throw new PatchInputError("No rows to patch");
  if (list.length > MAX_PATCH_ROWS) throw new PatchInputError(`Too many rows in one request (max ${MAX_PATCH_ROWS})`);

  const patches = [];
  const errors = [];
  const seenIds = new Set();
  for (const raw of list) {
    const v = validateRow(raw);
    if (v.error) {
      errors.push({ id: raw?._id ?? null, error: v.error });
    } else if (seenIds.has(v.id)) {
      errors.push({ id: v.id, error: "Duplicate _id in request" });
    } else {
      seenIds.add(v.id);
      patches.push(v);
    }
  }

  const usedFields = [...new Set(patches.flatMap((p) => Object.keys(p.fields)))];
  const existing = new Map();
  if (patches.length) {
    const { data, error } = await supabase
      .from("examtracker")
      .select(["_id", "category", ...usedFields].join(", "))
      .in("_id", patches.map((p) => p.id));
    if (error) {
      if (isMissingColumnError(error)) throw new PatchInputError(`${error.message} — ${MIGRATION_HINT}`);
      throw error;
    }
    for (const row of data || []) existing.set(String(row._id), row);
  }

  const notFound = [];
  const categoryMismatch = [];
  const toUpdate = [];
  const fieldCounts = {};
  let unchanged = 0;

  for (const p of patches) {
    const current = existing.get(p.id);
    if (!current) {
      notFound.push(p.id);
      continue;
    }
    if (p.category && String(current.category ?? "").trim().toUpperCase() !== p.category) {
      categoryMismatch.push({ id: p.id, expected: p.category, actual: current.category });
      continue;
    }
    const changes = {};
    for (const [key, value] of Object.entries(p.fields)) {
      if (!sameValue(current[key], value)) changes[key] = value;
    }
    if (!Object.keys(changes).length) {
      unchanged += 1;
      continue;
    }
    for (const key of Object.keys(changes)) fieldCounts[key] = (fieldCounts[key] || 0) + 1;
    toUpdate.push({ id: p.id, changes, current });
  }

  const samples = toUpdate.slice(0, SAMPLE_LIMIT).map(({ id, changes, current }) => ({
    id,
    fields: Object.fromEntries(
      Object.keys(changes).map((k) => [k, { before: preview(current[k]), after: preview(changes[k]) }])
    ),
  }));

  let updated = 0;
  if (!dryRun && toUpdate.length) {
    const results = await mapWithConcurrency(toUpdate, CONCURRENCY, async ({ id, changes }) => {
      const { data, error } = await supabase.from("examtracker").update(changes).eq("_id", id).select("_id");
      if (error) return { id, error: error.message };
      if (!data?.length) return { id, error: "Row disappeared before update" };
      return { id };
    });
    for (const r of results) {
      if (r.error) errors.push({ id: r.id, error: r.error });
      else updated += 1;
    }
  }

  return {
    success: errors.length === 0,
    dryRun,
    checked: patches.length,
    toUpdate: toUpdate.length,
    updated,
    unchanged,
    notFound,
    categoryMismatch,
    fieldCounts,
    samples,
    errors: errors.slice(0, 50),
  };
}
