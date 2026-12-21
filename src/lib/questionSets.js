/**
 * Linked question sets: sub-questions are separate examtracker rows sharing
 * `set_id`, ordered by `set_order`; the shared passage is in `directionHTML`
 * (Hindi: `lang_hi_direction_html`).
 */

import { applyPublishedOnly } from "./examtrackerStatus.js";

const DIFFICULTIES = ["easy", "medium", "hard"];
const BATCH = 200;

/** FNV-1a 32-bit hash. */
export function hashString(value) {
  let hash = 0x811c9dc5;
  const s = String(value ?? "");
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable pseudo-random difficulty for a key (question id or set id). */
export function difficultyForKey(key) {
  return DIFFICULTIES[hashString(key) % DIFFICULTIES.length];
}

export function slugifySetPart(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Set id from category + paper label + passage text, for sets found in existing DB rows. */
export function setIdFromPassage(category, year, passageHtml) {
  const parts = [slugifySetPart(category), slugifySetPart(year)].filter(Boolean);
  parts.push(`set-${hashString(passageHtml).toString(36)}`);
  return parts.join("-").slice(0, 120);
}

function isMissingSetColumnError(error) {
  const msg = String(error?.message || "");
  return error?.code === "42703" || /set_id|set_order/i.test(msg) || /column .* does not exist/i.test(msg);
}

/**
 * Expand an ordered list of mock-test items so every linked set appears whole,
 * contiguous and in set_order, at the position of its first selected member.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {Array<{ question_id: string }>} items
 * @param {(row: object) => object} makeItem builds an item for a sibling that was not selected
 * @returns {Promise<{ items: object[], added: number }>}
 */
export async function expandToWholeSets(supabase, items, makeItem) {
  const ids = [...new Set((items || []).map((it) => String(it.question_id)).filter(Boolean))];
  if (!ids.length) return { items: items || [], added: 0 };

  const setOf = new Map();
  for (let i = 0; i < ids.length; i += BATCH) {
    const { data, error } = await supabase
      .from("examtracker")
      .select("_id, set_id")
      .in("_id", ids.slice(i, i + BATCH));
    if (error) {
      if (isMissingSetColumnError(error)) return { items, added: 0 };
      throw error;
    }
    for (const row of data || []) {
      if (row.set_id) setOf.set(String(row._id), row.set_id);
    }
  }
  const setIds = [...new Set(setOf.values())];
  if (!setIds.length) return { items, added: 0 };

  const members = new Map();
  for (let i = 0; i < setIds.length; i += BATCH) {
    const { data, error } = await applyPublishedOnly(
      supabase
        .from("examtracker")
        .select("_id, set_id, set_order, subject, topic, difficulty")
        .in("set_id", setIds.slice(i, i + BATCH))
    );
    if (error) throw error;
    for (const row of data || []) {
      const list = members.get(row.set_id) || [];
      list.push(row);
      members.set(row.set_id, list);
    }
  }
  for (const list of members.values()) {
    list.sort(
      (a, b) =>
        (a.set_order ?? Number.MAX_SAFE_INTEGER) - (b.set_order ?? Number.MAX_SAFE_INTEGER) ||
        String(a._id).localeCompare(String(b._id))
    );
  }

  const byId = new Map(items.map((it) => [String(it.question_id), it]));
  const emitted = new Set();
  const doneSets = new Set();
  const out = [];
  let added = 0;

  for (const item of items) {
    const id = String(item.question_id);
    if (emitted.has(id)) continue;
    const setId = setOf.get(id);
    if (!setId || doneSets.has(setId) || !members.get(setId)?.length) {
      out.push(item);
      emitted.add(id);
      continue;
    }
    doneSets.add(setId);
    for (const row of members.get(setId)) {
      const memberId = String(row._id);
      if (emitted.has(memberId)) continue;
      const existing = byId.get(memberId);
      if (!existing) added += 1;
      out.push(existing || makeItem(row));
      emitted.add(memberId);
    }
    if (!emitted.has(id)) {
      out.push(item);
      emitted.add(id);
    }
  }

  return {
    items: out.map((it, index) => ({ ...it, question_order: index + 1 })),
    added,
  };
}
