/**
 * Convert "briefs" JSON exports (e.g. SSC CGL papers: id, exam, title, subject,
 * theme, subtheme, stem, choices, answer, explanation, passage, images, hi*,
 * hiPassage, explanationImages) into examtracker rows: slug subject/chapter/topic,
 * paper-slug `year`, images inlined into `question` HTML, and passage questions
 * grouped into linked sets (`set_id`, `set_order`, passage in `directionHTML`).
 */

import { difficultyForKey } from "./questionSets.js";

const OPTION_LETTERS = ["A", "B", "C", "D"];

const MONTHS = {
  jan: "jan", feb: "feb", mar: "mar", apr: "apr", may: "may", jun: "jun",
  jul: "jul", aug: "aug", sep: "sep", oct: "oct", nov: "nov", dec: "dec",
};

/** Source subject → subject slug already used by SSC-CGL rows. */
const SUBJECT_MAP = {
  english: "english-comprehension",
  "quantitative-aptitude": "quantitative-aptitude",
  "general-awareness": "general-awareness",
  reasoning: "general-intelligence-and-reasoning",
};

/** Theme slugs that duplicate an existing SSC-CGL chapter slug (same concept, different spelling). */
const CHAPTER_ALIASES = {
  "english-comprehension": {
    "idioms-phrases": "idioms-and-phrases",
    spelling: "spellings-correction",
    voice: "active-and-passive",
  },
  "quantitative-aptitude": {
    averages: "average",
    "profit-loss": "profit-and-loss",
    "ratio-proportion": "ratio-and-proportion",
    "simple-compound-interest": "interest",
    "time-work": "time-and-work",
    "time-and-distance": "speed-time-and-distance",
    "time-speed-distance": "speed-time-and-distance",
    partnership: "partnership-business",
    "mixture-and-alligation": "mixture-problems",
  },
  "general-awareness": {
    "awards-honours": "awards-and-honours",
    "books-authors": "books-and-authors",
    economics: "economy",
    "science-technology": "science-and-technology",
    "schemes-government": "government-policies-and-schemes",
    "important-schemes": "government-policies-and-schemes",
    "polity-constitution": "polity",
  },
  "general-intelligence-and-reasoning": {
    "coding-and-decoding": "coding-decoding",
    "similarities-and-differences": "similarity-and-differences",
    "statement-conclusion": "statements-and-conclusions",
    "statement-assumption": "statements-and-assumptions",
    "order-ranking": "ordering-and-ranking",
    "arithmetic-reasoning": "arithmetical-reasoning",
    "syllogistic-reasoning": "syllogism",
  },
};

export const BRIEFS_SKIP_REASONS = {
  INVALID: "invalid",
  MULTIPLE_IMAGES: "multiple_images",
  MISSING_OPTIONS: "missing_options",
  DUPLICATE: "duplicate",
};

export const BRIEFS_SKIP_LABELS = {
  invalid: "Invalid record (missing id/stem, not 4 options, or answer not A–D)",
  multiple_images: "More than one image",
  missing_options: "Option text empty (option figures are not in the export)",
  duplicate: "Duplicate of an earlier question (same passage, stem, options, image)",
};

export function slugify(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

/**
 * Plain text → HTML: escape markup characters, keep line breaks, and isolate `$`
 * in its own element so MathJax never pairs stray dollars into inline math.
 */
export function plainTextToHtml(value) {
  if (value == null) return "";
  const text = String(value).replace(/\r\n?/g, "\n").trim();
  if (!text) return "";
  return escapeHtml(text)
    .replace(/\$/g, "<span>$</span>")
    .replace(/\n/g, "<br />");
}

function imageHtml(url) {
  return `<p><img alt="" src="${escapeAttr(url)}" /></p>`;
}

/**
 * "SSC CGL Tier I - 26th September 2025 Shift 3" / "SSC CGL 2025 | 12 Sep Shift 3"
 * → "ssc-cgl-2025-held-on-26-sep-2025-shift-3" (same shape as existing SSC-CGL rows).
 */
export function paperYearLabel(record) {
  const examSlug = slugify(record.exam);
  const examYear = Number(record.year);
  const title = String(record.title ?? "");

  const date = title.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?/i
  );
  if (!examSlug || !Number.isFinite(examYear) || !date) return null;

  const day = String(Number(date[1]));
  const month = MONTHS[date[2].toLowerCase()];
  const dateYear = date[3] || String(examYear);
  const shift = title.match(/\bshift\s*(\d+)/i);
  const tier = title.match(/\btier\s*(iii|ii|iv)\b/i);

  let label = `${examSlug}-${examYear}`;
  if (tier) label += `-tier-${tier[1].toLowerCase()}`;
  label += `-held-on-${day}-${month}-${dateYear}`;
  if (shift) label += `-shift-${Number(shift[1])}`;
  return label;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function dedupeKey(record) {
  const norm = (v) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return JSON.stringify([
    norm(record.exam),
    norm(record.passage),
    norm(record.stem),
    (record.choices || []).map(norm),
    record.images || [],
  ]);
}

/** True when the array looks like a briefs export rather than examtracker rows. */
export function isBriefsFormat(list) {
  if (!Array.isArray(list) || list.length === 0) return false;
  const first = list[0];
  return Boolean(
    first &&
      typeof first === "object" &&
      typeof first.stem === "string" &&
      Array.isArray(first.choices) &&
      "answer" in first &&
      "exam" in first
  );
}

function normalizePassage(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function wordSet(text) {
  return new Set(text.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

/** Near-identical passages (source typos like "42nd" vs "42"): word-set Jaccard ≥ 0.9. */
function similarPassages(a, b) {
  const wa = wordSet(a);
  const wb = wordSet(b);
  if (!wa.size || !wb.size) return false;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common += 1;
  return common / (wa.size + wb.size - common) >= 0.9;
}

function mostCommon(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  let best = null;
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

const byNumber = (a, b) =>
  (Number(a.number) || 0) - (Number(b.number) || 0) || String(a.id).localeCompare(String(b.id));

/**
 * Passage questions of one paper (exam + title) form a linked set when their passages
 * match after whitespace/case normalisation, or are near-identical and the question
 * numbers are adjacent. Members are ordered by paper `number`; the set's passage is
 * the most common variant among its members.
 *
 * @returns {{ byId: Map<string, { setId: string, setOrder: number, passage: string, hiPassage: string|null }>, merged: string[][] }}
 */
function buildSets(kept) {
  const papers = new Map();
  for (const r of kept) {
    if (!isNonEmptyString(r.passage)) continue;
    const key = `${String(r.exam).trim()}||${String(r.title ?? "").trim()}`;
    papers.set(key, [...(papers.get(key) || []), r]);
  }

  const byId = new Map();
  const merged = [];
  for (const records of papers.values()) {
    records.sort(byNumber);
    const groups = [];
    for (const r of records) {
      const norm = normalizePassage(r.passage);
      let group = groups.find((g) => g.norms.has(norm));
      if (!group) {
        const last = groups[groups.length - 1];
        const lastNumber = Number(last?.members[last.members.length - 1].number);
        if (last && Number(r.number) === lastNumber + 1 && similarPassages(norm, [...last.norms][0])) {
          group = last;
          group.fuzzy = true;
        }
      }
      if (!group) {
        group = { norms: new Set(), members: [], fuzzy: false };
        groups.push(group);
      }
      group.norms.add(norm);
      group.members.push(r);
    }

    for (const { members, fuzzy } of groups) {
      members.sort(byNumber);
      const first = members[0];
      const prefix = paperYearLabel(first) || `${slugify(first.exam)}-${slugify(first.year)}`;
      const anchor = Number.isFinite(Number(first.number)) ? Number(first.number) : first.id.trim();
      const setId = `${prefix}-set-${anchor}`;
      const passage = mostCommon(members.map((m) => m.passage.trim()));
      const hiPassage = mostCommon(members.map((m) => m.hiPassage).filter(isNonEmptyString).map((p) => p.trim()));
      members.forEach((m, i) => byId.set(m.id.trim(), { setId, setOrder: i + 1, passage, hiPassage }));
      if (fuzzy) merged.push(members.map((m) => m.id.trim()));
    }
  }
  return { byId, merged };
}

/** Validity / image / option / duplicate checks for one file; returns records to convert. */
function filterRecords(records, skipped, seen) {
  const kept = [];
  for (let index = 0; index < (records || []).length; index++) {
    const r = records[index];
    const id = isNonEmptyString(r?.id) ? r.id.trim() : "";
    const label = id || `#${index}`;
    const choices = Array.isArray(r?.choices) ? r.choices : [];
    const answer = String(r?.answer ?? "").trim().toUpperCase();
    const images = Array.isArray(r?.images) ? r.images.filter(isNonEmptyString) : [];

    if (
      !id ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
      !isNonEmptyString(r.stem) ||
      !isNonEmptyString(r.exam) ||
      !isNonEmptyString(r.subject) ||
      !isNonEmptyString(r.theme) ||
      choices.length !== 4 ||
      !OPTION_LETTERS.includes(answer)
    ) {
      skipped.push({ id: label, reason: BRIEFS_SKIP_REASONS.INVALID });
      continue;
    }
    if (images.length > 1) {
      skipped.push({ id, reason: BRIEFS_SKIP_REASONS.MULTIPLE_IMAGES, detail: `${images.length} images` });
      continue;
    }
    if (!choices.every(isNonEmptyString)) {
      skipped.push({ id, reason: BRIEFS_SKIP_REASONS.MISSING_OPTIONS });
      continue;
    }
    const key = dedupeKey(r);
    if (seen.has(key)) {
      skipped.push({ id, reason: BRIEFS_SKIP_REASONS.DUPLICATE, detail: `same as ${seen.get(key)}` });
      continue;
    }
    seen.set(key, id);
    kept.push(r);
  }
  return kept;
}

/**
 * @param {object[]} records briefs export array
 */
export function convertBriefsToExamtracker(records) {
  return convertBriefsFiles([records], { dedupeAcrossFiles: true });
}

/**
 * Convert one or more briefs files. Linked sets are grouped across all files (a set can
 * be split between exports). Duplicate detection runs per file unless `dedupeAcrossFiles`,
 * which reproduces the `_id`s of earlier one-file-at-a-time imports when false.
 *
 * @param {object[][]} files
 * @param {{ dedupeAcrossFiles?: boolean }} [options]
 * @returns {{
 *   rows: object[],
 *   skipped: {id: string, reason: string, detail?: string}[],
 *   warnings: {id: string, message: string}[],
 *   flags: Record<string, { set: boolean, explanationImages: boolean, hiPassage: boolean }>,
 *   stats: object
 * }}
 */
export function convertBriefsFiles(files, { dedupeAcrossFiles = true } = {}) {
  const rows = [];
  const skipped = [];
  const warnings = [];
  const flags = {};
  const total = files.reduce((n, list) => n + (list || []).length, 0);

  const sharedSeen = new Map();
  const kept = files.flatMap((list) => filterRecords(list, skipped, dedupeAcrossFiles ? sharedSeen : new Map()));

  const { byId: sets, merged } = buildSets(kept);
  for (const ids of merged) {
    warnings.push({
      id: ids[0],
      message: `Passage wording differs slightly within one set — grouped together (${ids.join(", ")})`,
    });
  }

  for (const r of kept) {
    const id = r.id.trim();
    const choices = r.choices;
    const answer = String(r.answer).trim().toUpperCase();
    const images = Array.isArray(r.images) ? r.images.filter(isNonEmptyString) : [];
    const explanationImages = Array.isArray(r.explanationImages)
      ? r.explanationImages.filter(isNonEmptyString)
      : [];
    const set = sets.get(id) || null;

    const sourceSubject = slugify(r.subject);
    const subject = SUBJECT_MAP[sourceSubject] || sourceSubject;
    const themeSlug = slugify(r.theme);
    const chapter = CHAPTER_ALIASES[subject]?.[themeSlug] || themeSlug;
    const topic = slugify(r.subtheme) || themeSlug;

    const yearLabel = paperYearLabel(r);
    if (!yearLabel) {
      warnings.push({ id, message: `Could not parse paper date from title "${r.title}" — year set to ${r.year}` });
    }

    const imageBlock = images.map(imageHtml).join("");
    const explanationImageBlock = explanationImages.map(imageHtml).join("");

    const row = {
      _id: id,
      category: r.exam.trim().toUpperCase().replace(/\s+/g, "-"),
      subject,
      chapter,
      topic,
      difficulty: difficultyForKey(set ? set.setId : id),
      year: yearLabel || String(r.year ?? ""),
      question: `<p>${plainTextToHtml(r.stem)}</p>${imageBlock}`,
      options_A: plainTextToHtml(choices[0]),
      options_B: plainTextToHtml(choices[1]),
      options_C: plainTextToHtml(choices[2]),
      options_D: plainTextToHtml(choices[3]),
      correct_option: answer,
      status: "draft",
    };

    if (set) {
      row.set_id = set.setId;
      row.set_order = set.setOrder;
      row.directionHTML = `<p>${plainTextToHtml(set.passage)}</p>`;
      if (set.hiPassage) {
        row.lang_hi_direction_html = `<p>${plainTextToHtml(set.hiPassage)}</p>`;
      }
    }

    if (isNonEmptyString(r.explanation) || explanationImageBlock) {
      const text = isNonEmptyString(r.explanation) ? `<p>${plainTextToHtml(r.explanation)}</p>` : "";
      row.solutiontext = `${text}${explanationImageBlock}`;
    }

    const hiChoices = Array.isArray(r.hiChoices) ? r.hiChoices : [];
    if (isNonEmptyString(r.hiStem) && hiChoices.length === 4 && hiChoices.every(isNonEmptyString)) {
      row.lang_hi_question_text = `<p>${plainTextToHtml(r.hiStem)}</p>${imageBlock}`;
      row.lang_hi_options_a = plainTextToHtml(hiChoices[0]);
      row.lang_hi_options_b = plainTextToHtml(hiChoices[1]);
      row.lang_hi_options_c = plainTextToHtml(hiChoices[2]);
      row.lang_hi_options_d = plainTextToHtml(hiChoices[3]);
      if (isNonEmptyString(r.hiExplanation) || explanationImageBlock) {
        const text = isNonEmptyString(r.hiExplanation) ? `<p>${plainTextToHtml(r.hiExplanation)}</p>` : "";
        row.lang_hi_solutiontext = `${text}${explanationImageBlock}`;
      }
    } else if (isNonEmptyString(r.hiStem)) {
      warnings.push({ id, message: "Hindi translation incomplete (options missing) — Hindi fields left empty" });
    }

    if (/\\\$/.test(`${r.stem} ${choices.join(" ")} ${r.explanation ?? ""}`)) {
      warnings.push({ id, message: "Source text has garbled “\\$” sequences — check wording in review" });
    }

    flags[id] = {
      set: Boolean(set),
      explanationImages: explanationImages.length > 0,
      hiPassage: Boolean(row.lang_hi_direction_html),
    };
    rows.push(row);
  }

  const tally = (list, fn) =>
    list.reduce((acc, item) => {
      const k = fn(item);
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});

  const stats = {
    total,
    files: files.length,
    converted: rows.length,
    skipped: skipped.length,
    skippedByReason: tally(skipped, (s) => s.reason),
    bySubject: tally(rows, (row) => row.subject),
    byDifficulty: tally(rows, (row) => row.difficulty),
    chapters: new Set(rows.map((row) => `${row.subject}/${row.chapter}`)).size,
    papers: new Set(rows.map((row) => row.year)).size,
    withImage: rows.filter((row) => row.question.includes("<img")).length,
    withPassage: rows.filter((row) => row.set_id).length,
    linkedSets: new Set(rows.map((row) => row.set_id).filter(Boolean)).size,
    withExplanationImages: Object.values(flags).filter((f) => f.explanationImages).length,
    withHindi: rows.filter((row) => row.lang_hi_question_text).length,
    withHindiPassage: Object.values(flags).filter((f) => f.hiPassage).length,
    withoutSolution: rows.filter((row) => !row.solutiontext).length,
  };

  return { rows, skipped, warnings, flags, stats };
}
