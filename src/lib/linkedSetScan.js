/**
 * Find passage-based question groups in examtracker rows of one exam and build the
 * update-only patches that turn a group into a linked set
 * (`set_id`, `set_order`, shared passage in `directionHTML`).
 *
 * Group kinds:
 *  - "inline":    passage is the leading <p> of `question`, shared by rows of one paper
 *  - "direction": rows of one paper share the same `directionHTML`
 *  - "linked":    rows already linked by `set_id` (reorder / unify difficulty)
 */

import { difficultyForKey, setIdFromPassage } from "./questionSets.js";

export const MIN_PASSAGE_CHARS = 120;
export const SCAN_SELECT =
  "_id, subject, chapter, topic, year, difficulty, question, lang_hi_question_text, directionHTML, lang_hi_direction_html, set_id, set_order";

const LEADING_P = /^\s*<p>([\s\S]*?)<\/p>/i;

export function htmlToText(html) {
  return String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function normHtml(html) {
  return String(html ?? "").replace(/\s+/g, " ").trim();
}

/** `<p>lead</p>rest` → { lead, rest } when both parts are non-empty and the lead is not just an image. */
export function splitLeadingParagraph(html) {
  const source = String(html ?? "");
  const m = source.match(LEADING_P);
  if (!m) return null;
  const rest = source.slice(m[0].length).trim();
  if (!rest || /^\s*<img\b/i.test(m[1])) return null;
  return { lead: `<p>${m[1]}</p>`, rest };
}

function clip(text, n) {
  return text.length > n ? `${text.slice(0, n)}…` : text;
}

function tally(values) {
  const out = {};
  for (const v of values) out[v ?? "—"] = (out[v ?? "—"] || 0) + 1;
  return out;
}

function summarize(kind, key, members, passageHtml, extra = {}) {
  const first = members[0];
  return {
    key,
    kind,
    year: first.year ?? null,
    subjects: [...new Set(members.map((m) => m.subject).filter(Boolean))],
    chapters: [...new Set(members.map((m) => m.chapter).filter(Boolean))],
    size: members.length,
    difficulties: tally(members.map((m) => m.difficulty)),
    passagePreview: clip(htmlToText(passageHtml), 600),
    members: members.map((m) => {
      const stemHtml = kind === "inline" ? splitLeadingParagraph(m.question)?.rest : m.question;
      return {
        _id: m._id,
        set_order: m.set_order ?? null,
        difficulty: m.difficulty ?? null,
        chapter: m.chapter ?? null,
        topic: m.topic ?? null,
        stemPreview: clip(htmlToText(stemHtml), 220),
      };
    }),
    ...extra,
  };
}

const byIdAsc = (a, b) => String(a._id).localeCompare(String(b._id));

export function findSetCandidates(rows) {
  const linked = new Map();
  const direction = new Map();
  const inline = new Map();
  const add = (map, key, row) => map.set(key, [...(map.get(key) || []), row]);

  for (const row of rows) {
    if (row.set_id) {
      add(linked, row.set_id, row);
      continue;
    }
    const year = String(row.year ?? "");
    if (String(row.directionHTML ?? "").trim()) {
      add(direction, `${year}||${normHtml(row.directionHTML)}`, row);
      continue;
    }
    const split = splitLeadingParagraph(row.question);
    if (split && htmlToText(split.lead).length >= MIN_PASSAGE_CHARS) {
      add(inline, `${year}||${normHtml(split.lead)}`, row);
    }
  }

  const groups = [];
  for (const [setId, members] of linked) {
    members.sort((a, b) => (a.set_order ?? 1e9) - (b.set_order ?? 1e9) || byIdAsc(a, b));
    groups.push(summarize("linked", setId, members, members[0].directionHTML, { setId }));
  }
  for (const [key, members] of direction) {
    if (members.length < 2) continue;
    members.sort(byIdAsc);
    groups.push(summarize("direction", key, members, members[0].directionHTML));
  }
  for (const [key, members] of inline) {
    if (members.length < 2) continue;
    members.sort(byIdAsc);
    groups.push(summarize("inline", key, members, splitLeadingParagraph(members[0].question).lead));
  }

  const kindRank = { inline: 0, direction: 1, linked: 2 };
  groups.sort(
    (a, b) =>
      kindRank[a.kind] - kindRank[b.kind] ||
      String(a.year ?? "").localeCompare(String(b.year ?? "")) ||
      String(a.members[0]._id).localeCompare(String(b.members[0]._id))
  );
  return groups;
}

/**
 * Patches for one group, members in the wanted order. Re-validates against current rows
 * so a stale scan cannot write a wrong passage.
 *
 * @returns {{ patches?: object[], setId?: string, error?: string }}
 */
export function buildSetPatches(kind, orderedRows, { category, unifyDifficulty = false }) {
  if (!orderedRows.length) return { error: "No rows" };
  const year = orderedRows[0].year ?? "";
  const patches = orderedRows.map((r) => ({ _id: r._id, category }));
  let setId;

  if (kind === "linked") {
    const ids = new Set(orderedRows.map((r) => r.set_id));
    if (ids.size !== 1 || !orderedRows[0].set_id) return { error: "Rows are not all in the same linked set" };
    setId = orderedRows[0].set_id;
  } else if (kind === "direction") {
    const passages = new Set(orderedRows.map((r) => normHtml(r.directionHTML)));
    if (passages.size !== 1 || !normHtml(orderedRows[0].directionHTML)) {
      return { error: "Rows no longer share the same directionHTML" };
    }
    if (orderedRows.some((r) => r.set_id)) return { error: "Some rows are already linked" };
    setId = setIdFromPassage(category, year, normHtml(orderedRows[0].directionHTML));
  } else if (kind === "inline") {
    if (orderedRows.some((r) => r.set_id || String(r.directionHTML ?? "").trim())) {
      return { error: "Some rows already have a set or directionHTML" };
    }
    const splits = orderedRows.map((r) => splitLeadingParagraph(r.question));
    if (splits.some((s) => !s) || new Set(splits.map((s) => normHtml(s.lead))).size !== 1) {
      return { error: "Rows no longer share the same leading passage" };
    }
    const hindi = orderedRows.filter((r) => String(r.lang_hi_question_text ?? "").trim());
    const hiSplits = hindi.map((r) => splitLeadingParagraph(r.lang_hi_question_text));
    const hiShared =
      hindi.length > 0 &&
      hiSplits.every(Boolean) &&
      new Set(hiSplits.map((s) => normHtml(s.lead))).size === 1 &&
      htmlToText(hiSplits[0].lead).length >= MIN_PASSAGE_CHARS / 2;
    if (hindi.length > 0 && !hiShared) {
      return { error: "Hindi text does not start with one shared passage — fix Hindi manually first" };
    }

    setId = setIdFromPassage(category, year, normHtml(splits[0].lead));
    orderedRows.forEach((r, i) => {
      patches[i].question = splits[i].rest;
      patches[i].directionHTML = splits[i].lead;
      if (hiShared && String(r.lang_hi_question_text ?? "").trim()) {
        const s = splitLeadingParagraph(r.lang_hi_question_text);
        patches[i].lang_hi_question_text = s.rest;
        patches[i].lang_hi_direction_html = s.lead;
      }
    });
  } else {
    return { error: `Unknown group kind "${kind}"` };
  }

  const difficulty = unifyDifficulty ? difficultyForKey(setId) : null;
  patches.forEach((p, i) => {
    p.set_id = setId;
    p.set_order = i + 1;
    if (difficulty) p.difficulty = difficulty;
  });
  return { patches, setId };
}
