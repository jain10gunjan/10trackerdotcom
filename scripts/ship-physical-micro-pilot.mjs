/**
 * Physical Layer pilot for Gate Smashers CN path:
 * 1) Generate + auto-publish micro-check + chapter-pack MCQs
 * 2) Insert PRACTICE_CHAPTER checks after Lec 7/10/14/16/21
 * 3) Log every question id + resource id (readable)
 *
 *   node --env-file=.env.local scripts/ship-physical-micro-pilot.mjs
 *   node --env-file=.env.local scripts/ship-physical-micro-pilot.mjs --dry-run
 */

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  buildGeneratedQuestions,
  insertGeneratedDrafts,
} from '../src/lib/question-gen/generateExamQuestions.js';
import { GATE_CSE_CN_PHYSICAL_MICRO_CONFIG } from '../src/lib/question-gen/config.js';
import {
  buildPracticeChapterUrl,
  normalizePracticeMeta,
} from '../src/features/og-trackers/lib/platformUrls.js';

const PATH_SLUG = 'gate-cse-computer-networks-gate-smashers-dlvvv';
const AREA = 'gate-cse';
const SUBJECT = 'computer-networks';
const CHAPTER = 'physical-layer';
const COMPLETION = 60; // micro-checks are small; 60% ≈ 4/6–5/8

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const skipPath = args.includes('--skip-path');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(url, key);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const logDir = path.join(process.cwd(), 'logs');
const logFile = path.join(logDir, `physical-micro-pilot-${stamp}.json`);
const logTxt = path.join(logDir, `physical-micro-pilot-${stamp}.txt`);

function line(...parts) {
  const s = parts.join(' ');
  console.log(s);
  return s;
}

function findAnchor(resources, lecNum) {
  const re = new RegExp(`lec[-\\s]?${lecNum}\\b`, 'i');
  const videos = resources.filter((r) => r.type === 'VIDEO');
  // Prefer exact Lec-N in title
  let hit = videos.find((r) => re.test(String(r.title || '')));
  if (hit) return hit;
  // Fallback: playlist order — Gate Smashers titles are Lec-N
  return null;
}

async function loadPath() {
  const { data: pathRow, error } = await supabase
    .from('og_paths')
    .select('id, slug, title')
    .eq('slug', PATH_SLUG)
    .maybeSingle();
  if (error) throw error;
  if (!pathRow) throw new Error(`Path not found: ${PATH_SLUG}`);
  return pathRow;
}

async function loadResources(pathId) {
  const { data, error } = await supabase
    .from('og_resources')
    .select('id, type, title, sort_order, meta, external_url, section_label')
    .eq('path_id', pathId)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

async function insertMicroChecks(pathRow, resources, microChapters) {
  const inserted = [];
  const skipped = [];

  // Work on a mutable ordered list
  let ordered = resources.map((r) => ({ ...r }));

  for (const ch of microChapters) {
    if (!ch.afterLec || !ch.checkTitle) continue;

    const already = ordered.find(
      (r) =>
        r.type === 'PRACTICE_CHAPTER' &&
        (r.meta?.topic === ch.topic || r.title === ch.checkTitle)
    );
    if (already) {
      skipped.push({ topic: ch.topic, reason: 'already_exists', id: already.id });
      continue;
    }

    const anchor = findAnchor(ordered, ch.afterLec);
    if (!anchor) {
      skipped.push({ topic: ch.topic, reason: `anchor_lec_${ch.afterLec}_not_found` });
      continue;
    }

    const meta = normalizePracticeMeta({
      area: AREA,
      subject: SUBJECT,
      chapter: CHAPTER,
      topic: ch.topic,
      completionPercent: COMPLETION,
    });
    const externalUrl = buildPracticeChapterUrl(meta);

    const insertAt = ordered.findIndex((r) => r.id === anchor.id) + 1;
    const row = {
      path_id: pathRow.id,
      type: 'PRACTICE_CHAPTER',
      title: ch.checkTitle,
      external_url: externalUrl,
      external_slug: `${AREA}/${SUBJECT}/${CHAPTER}`,
      section_label: anchor.section_label || '2 · Physical Layer',
      is_premium: false,
      sort_order: insertAt, // temporary; renumber below
      meta,
    };

    if (dryRun) {
      inserted.push({ dryRun: true, after: anchor.title, ...row });
      ordered.splice(insertAt, 0, { id: `dry-${ch.afterLec}`, ...row });
      continue;
    }

    const { data, error } = await supabase
      .from('og_resources')
      .insert(row)
      .select('id, title, sort_order, meta, external_url')
      .single();
    if (error) throw error;

    ordered.splice(insertAt, 0, data);
    inserted.push({
      id: data.id,
      title: data.title,
      afterLec: ch.afterLec,
      afterVideo: anchor.title,
      topic: ch.topic,
      external_url: data.external_url,
    });
  }

  // Renumber sort_order 0..n-1 so inserts stay in place
  if (!dryRun && inserted.length) {
    const fresh = await loadResources(pathRow.id);
    for (let i = 0; i < fresh.length; i++) {
      if (fresh[i].sort_order === i) continue;
      const { error } = await supabase
        .from('og_resources')
        .update({ sort_order: i })
        .eq('id', fresh[i].id);
      if (error) throw error;
    }
  }

  return { inserted, skipped };
}

// ── Main ──────────────────────────────────────────────────────────────────
const report = {
  startedAt: new Date().toISOString(),
  dryRun,
  pathSlug: PATH_SLUG,
  config: GATE_CSE_CN_PHYSICAL_MICRO_CONFIG,
  questions: [],
  pathInserts: null,
  errors: [],
};

line('═══════════════════════════════════════════════════════════');
line(' Physical Layer micro-check pilot — Gate Smashers');
line('═══════════════════════════════════════════════════════════');
line('Mode:', dryRun ? 'DRY RUN (no DB writes)' : 'LIVE auto-publish');
line('');

const { rows, errors, config } = buildGeneratedQuestions(GATE_CSE_CN_PHYSICAL_MICRO_CONFIG);
report.errors = errors;

line(`Generated ${rows.length} questions (${errors.length} gen errors)`);
if (errors.length) {
  console.error(errors);
  process.exit(1);
}

const byTopic = {};
for (const r of rows) {
  const t = r.topic || '(none)';
  if (!byTopic[t]) byTopic[t] = [];
  byTopic[t].push(r);
}

line('');
line('── Questions by topic ──');
for (const [topic, list] of Object.entries(byTopic)) {
  line(`• ${topic}  (${list.length} Q)`);
  for (const q of list) {
    line(`    ${q._id}  [${q.difficulty}]  chapter=${q.chapter}`);
  }
}

let insertResult = null;
if (!dryRun) {
  line('');
  line('── Inserting as published ──');
  insertResult = await insertGeneratedDrafts(supabase, GATE_CSE_CN_PHYSICAL_MICRO_CONFIG);
  if (!insertResult.success) {
    console.error('Insert failed', insertResult.errors);
    process.exit(1);
  }
  line(`Inserted ${insertResult.inserted} published rows`);
  report.insertResult = {
    inserted: insertResult.inserted,
    ids: insertResult.ids,
  };
  // Source of truth = rows actually returned from DB insert
  report.questions = (insertResult.ids || []).map((r) => ({
    _id: r._id,
    chapter: r.chapter,
    topic: r.topic,
    difficulty: r.difficulty,
    status: 'published',
    verification_status: null,
    source: 'db_confirmed',
  }));
  line('');
  line('── Confirmed DB ids ──');
  for (const row of insertResult.ids || []) {
    line(`    ${row._id}  topic="${row.topic}"  ${row.difficulty}`);
  }
} else {
  report.questions = rows.map((r) => ({
    _id: r._id,
    chapter: r.chapter,
    topic: r.topic,
    difficulty: r.difficulty,
    status: r.status,
    verification_status: r.verification_status,
    source: 'dry_run_generated',
  }));
  line('');
  line('(dry-run) skipping insert');
}

if (!skipPath) {
  line('');
  line('── Path micro-check inserts ──');
  const pathRow = await loadPath();
  line(`Path: ${pathRow.title} (${pathRow.id})`);
  const resources = await loadResources(pathRow.id);
  line(`Existing resources: ${resources.length}`);

  const microOnly = GATE_CSE_CN_PHYSICAL_MICRO_CONFIG.chapters.filter((c) => c.afterLec);
  const pathResult = await insertMicroChecks(pathRow, resources, microOnly);
  report.pathInserts = pathResult;

  line(`Inserted checks: ${pathResult.inserted.length}`);
  for (const row of pathResult.inserted) {
    line(
      `    ${row.id || '(dry)'}  ${row.title}  after Lec-${row.afterLec}`
    );
    if (row.external_url) line(`      → ${row.external_url}`);
  }
  if (pathResult.skipped.length) {
    line(`Skipped: ${pathResult.skipped.length}`);
    for (const s of pathResult.skipped) {
      line(`    ${s.topic}: ${s.reason}${s.id ? ` (${s.id})` : ''}`);
    }
  }
}

report.finishedAt = new Date().toISOString();
fs.mkdirSync(logDir, { recursive: true });
fs.writeFileSync(logFile, JSON.stringify(report, null, 2), 'utf8');

const txt = [
  `Physical micro pilot log — ${report.startedAt}`,
  `dryRun=${dryRun}`,
  '',
  'QUESTIONS',
  ...report.questions.map(
    (q) => `${q._id}\t${q.difficulty}\t${q.topic}`
  ),
  '',
  'PATH INSERTS',
  ...(report.pathInserts?.inserted || []).map((r) =>
    `${r.id || 'dry'}\t${r.title}\tafterLec=${r.afterLec}\t${r.topic || ''}`
  ),
  '',
  `JSON: ${logFile}`,
].join('\n');
fs.writeFileSync(logTxt, txt, 'utf8');

line('');
line('── Logs written ──');
line('JSON:', logFile);
line('TXT :', logTxt);
line('Done.');
