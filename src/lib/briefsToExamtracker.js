/**
 * Convert "briefs" JSON exports (e.g. SSC CGL papers: id, exam, title, subject,
 * theme, subtheme, stem, choices, answer, explanation, passage, images, hi*)
 * into examtracker rows matching the existing SSC-CGL conventions:
 * slug subject/chapter/topic, paper-slug `year`, and images / passages inlined
 * into `question` HTML (practice queries do not select questionImage/directionHTML).
 */

const OPTION_LETTERS = ["A", "B", "C", "D"];
const DIFFICULTIES = ["easy", "medium", "hard"];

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

/** FNV-1a hash → stable pseudo-random difficulty per question id (re-imports keep the same value). */
export function difficultyForId(id) {
  let hash = 0x811c9dc5;
  const s = String(id);
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return DIFFICULTIES[(hash >>> 0) % DIFFICULTIES.length];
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

/**
 * @param {object[]} records briefs export array
 * @returns {{ rows: object[], skipped: {id: string, reason: string, detail?: string}[], warnings: {id: string, message: string}[], stats: object }}
 */
export function convertBriefsToExamtracker(records) {
  const rows = [];
  const skipped = [];
  const warnings = [];
  const seen = new Map();
  let passageCount = 0;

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
    const passageBlock = isNonEmptyString(r.passage) ? `<p>${plainTextToHtml(r.passage)}</p>` : "";
    const question = `${passageBlock}<p>${plainTextToHtml(r.stem)}</p>${imageBlock}`;

    const row = {
      _id: id,
      category: r.exam.trim().toUpperCase().replace(/\s+/g, "-"),
      subject,
      chapter,
      topic,
      difficulty: difficultyForId(id),
      year: yearLabel || String(r.year ?? ""),
      question,
      options_A: plainTextToHtml(choices[0]),
      options_B: plainTextToHtml(choices[1]),
      options_C: plainTextToHtml(choices[2]),
      options_D: plainTextToHtml(choices[3]),
      correct_option: answer,
      status: "draft",
    };

    if (isNonEmptyString(r.explanation)) {
      row.solutiontext = `<p>${plainTextToHtml(r.explanation)}</p>`;
    }

    const hiChoices = Array.isArray(r.hiChoices) ? r.hiChoices : [];
    if (isNonEmptyString(r.hiStem) && hiChoices.length === 4 && hiChoices.every(isNonEmptyString)) {
      row.lang_hi_question_text = `${passageBlock}<p>${plainTextToHtml(r.hiStem)}</p>${imageBlock}`;
      row.lang_hi_options_a = plainTextToHtml(hiChoices[0]);
      row.lang_hi_options_b = plainTextToHtml(hiChoices[1]);
      row.lang_hi_options_c = plainTextToHtml(hiChoices[2]);
      row.lang_hi_options_d = plainTextToHtml(hiChoices[3]);
      if (isNonEmptyString(r.hiExplanation)) {
        row.lang_hi_solutiontext = `<p>${plainTextToHtml(r.hiExplanation)}</p>`;
      }
    } else if (isNonEmptyString(r.hiStem)) {
      warnings.push({ id, message: "Hindi translation incomplete (options missing) — Hindi fields left empty" });
    }

    if (/\\\$/.test(`${r.stem} ${choices.join(" ")} ${r.explanation ?? ""}`)) {
      warnings.push({ id, message: "Source text has garbled “\\$” sequences — check wording in review" });
    }

    if (passageBlock) passageCount += 1;
    rows.push(row);
  }

  const tally = (list, fn) =>
    list.reduce((acc, item) => {
      const k = fn(item);
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});

  const stats = {
    total: (records || []).length,
    converted: rows.length,
    skipped: skipped.length,
    skippedByReason: tally(skipped, (s) => s.reason),
    bySubject: tally(rows, (row) => row.subject),
    byDifficulty: tally(rows, (row) => row.difficulty),
    chapters: new Set(rows.map((row) => `${row.subject}/${row.chapter}`)).size,
    papers: new Set(rows.map((row) => row.year)).size,
    withImage: rows.filter((row) => row.question.includes("<img")).length,
    withPassage: passageCount,
    withHindi: rows.filter((row) => row.lang_hi_question_text).length,
    withoutSolution: rows.filter((row) => !row.solutiontext).length,
  };

  return { rows, skipped, warnings, stats };
}
