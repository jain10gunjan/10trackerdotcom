import { lectureQuery } from '@/features/lectures/lib/lecturePg';
import { normalizeEmail } from '@/lib/normalizeEmail';
import { extractYouTubeVideoId } from '@/features/lectures/lib/youtubeId';
import {
  LECTURE_COMPLETE_PERCENT,
  lectureCategorySlug,
  lectureItemKindForCategory,
  lectureItemSlug,
  lectureSubjectSlug,
} from '@/features/lectures/lib/lectureSlug';

function mapResource(row, progress = null) {
  const percent = Math.max(0, Math.min(100, Number(progress?.percent_watched) || 0));
  return {
    id: row.id,
    category: row.category,
    subjectSlug: row.subject_slug,
    itemKind: row.item_kind,
    itemSlug: row.item_slug,
    itemTitle: row.item_title || '',
    creatorName: row.creator_name,
    title: row.title,
    youtubeVideoId: row.youtube_video_id,
    youtubeUrl: row.youtube_url || `https://www.youtube.com/watch?v=${row.youtube_video_id}`,
    durationSeconds: row.duration_seconds,
    sortOrder: row.sort_order,
    isActive: Boolean(row.is_active),
    percentWatched: percent,
    resumeSeconds: Math.max(0, Number(progress?.resume_seconds) || 0),
    status:
      progress?.status ||
      (percent >= LECTURE_COMPLETE_PERCENT ? 'COMPLETED' : percent > 0 ? 'IN_PROGRESS' : 'NOT_STARTED'),
    isCompleted: percent >= LECTURE_COMPLETE_PERCENT || progress?.status === 'COMPLETED',
  };
}

async function progressMap(email, resourceIds) {
  const map = new Map();
  if (!email || !resourceIds.length) return map;
  const rows = await lectureQuery(
    `SELECT resource_id, percent_watched, resume_seconds, status
     FROM lecture_progress
     WHERE user_email = $1 AND resource_id = ANY($2::uuid[])`,
    [email, resourceIds]
  );
  for (const row of rows) map.set(row.resource_id, row);
  return map;
}

export async function pgListSubjectLectures({ category, subject, email = null } = {}) {
  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const itemKind = lectureItemKindForCategory(cat);
  if (!cat || !sub) return { setupRequired: false, itemKind, items: {} };

  const rows = await lectureQuery(
    `SELECT * FROM lecture_resources
     WHERE category = $1 AND subject_slug = $2 AND item_kind = $3 AND is_active = true
     ORDER BY sort_order ASC, created_at ASC`,
    [cat, sub, itemKind]
  );

  const userEmail = normalizeEmail(email);
  const ids = rows.map((row) => row.id);
  const progress = await progressMap(userEmail, ids);
  const choiceRows = userEmail
    ? await lectureQuery(
        `SELECT item_kind, item_slug, resource_id
         FROM lecture_choices
         WHERE user_email = $1 AND category = $2 AND subject_slug = $3 AND item_kind = $4`,
        [userEmail, cat, sub, itemKind]
      )
    : [];
  const choiceMap = new Map(choiceRows.map((row) => [`${row.item_kind}:${row.item_slug}`, row.resource_id]));

  const items = {};
  for (const row of rows) {
    const slug = row.item_slug;
    if (!items[slug]) {
      items[slug] = {
        itemKind: row.item_kind,
        itemSlug: slug,
        itemTitle: row.item_title || slug,
        resources: [],
        choiceResourceId: choiceMap.get(`${row.item_kind}:${slug}`) || null,
        lecturePercent: 0,
        chosenCreator: null,
        chosenTitle: null,
      };
    }
    items[slug].resources.push(mapResource(row, progress.get(row.id)));
  }

  for (const item of Object.values(items)) {
    const chosen = item.resources.find((resource) => resource.id === item.choiceResourceId);
    if (chosen) {
      item.lecturePercent = chosen.percentWatched;
      item.chosenCreator = chosen.creatorName;
      item.chosenTitle = chosen.title;
    }
  }

  return { setupRequired: false, itemKind, items };
}

export async function pgGetLectureItem({ category, subject, itemKind, itemSlug, email = null } = {}) {
  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const kind = itemKind === 'topic' ? 'topic' : lectureItemKindForCategory(cat);
  const slug = lectureItemSlug(itemSlug);
  if (!cat || !sub || !slug) return { setupRequired: false, item: null };

  const rows = await lectureQuery(
    `SELECT * FROM lecture_resources
     WHERE category = $1 AND subject_slug = $2 AND item_kind = $3 AND item_slug = $4 AND is_active = true
     ORDER BY sort_order ASC, created_at ASC`,
    [cat, sub, kind, slug]
  );
  const userEmail = normalizeEmail(email);
  const progress = await progressMap(
    userEmail,
    rows.map((row) => row.id)
  );

  let choiceResourceId = null;
  if (userEmail) {
    const choice = await lectureQuery(
      `SELECT resource_id FROM lecture_choices
       WHERE user_email = $1 AND category = $2 AND subject_slug = $3 AND item_kind = $4 AND item_slug = $5
       LIMIT 1`,
      [userEmail, cat, sub, kind, slug]
    );
    choiceResourceId = choice[0]?.resource_id || null;
  }

  const resources = rows.map((row) => mapResource(row, progress.get(row.id)));
  const chosen = resources.find((resource) => resource.id === choiceResourceId) || null;
  return {
    setupRequired: false,
    item: {
      category: cat,
      subjectSlug: sub,
      itemKind: kind,
      itemSlug: slug,
      itemTitle: rows[0]?.item_title || slug,
      resources,
      choiceResourceId,
      lecturePercent: chosen?.percentWatched || 0,
      chosenCreator: chosen?.creatorName || null,
    },
  };
}

export async function pgSetLectureChoice(email, { category, subject, itemKind, itemSlug, resourceId }) {
  const userEmail = normalizeEmail(email);
  if (!userEmail) throw new Error('Sign in to choose a lecture resource');
  if (!resourceId) throw new Error('resourceId required');

  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const kind = itemKind === 'topic' ? 'topic' : 'chapter';
  const slug = lectureItemSlug(itemSlug);

  const resources = await lectureQuery(
    `SELECT id, category, subject_slug, item_kind, item_slug, is_active
     FROM lecture_resources WHERE id = $1 LIMIT 1`,
    [resourceId]
  );
  const resource = resources[0];
  if (!resource || !resource.is_active) throw new Error('Lecture resource not found');
  if (
    resource.category !== cat ||
    resource.subject_slug !== sub ||
    resource.item_kind !== kind ||
    resource.item_slug !== slug
  ) {
    throw new Error('That lecture does not belong to this chapter or topic');
  }

  const rows = await lectureQuery(
    `INSERT INTO lecture_choices (user_email, category, subject_slug, item_kind, item_slug, resource_id, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (user_email, category, subject_slug, item_kind, item_slug)
     DO UPDATE SET resource_id = EXCLUDED.resource_id, updated_at = NOW()
     RETURNING resource_id`,
    [userEmail, cat, sub, kind, slug, resource.id]
  );
  return rows[0];
}

export async function pgUpsertLectureProgress(
  email,
  { resourceId, percentWatched, resumeSeconds = null, status = null } = {}
) {
  const userEmail = normalizeEmail(email);
  if (!userEmail) throw new Error('Authentication required');
  if (!resourceId) throw new Error('resourceId required');

  const resources = await lectureQuery(
    `SELECT id, category, subject_slug, item_kind, item_slug, is_active
     FROM lecture_resources WHERE id = $1 LIMIT 1`,
    [resourceId]
  );
  const resource = resources[0];
  if (!resource || !resource.is_active) throw new Error('Lecture resource not found');

  const choice = await lectureQuery(
    `SELECT resource_id FROM lecture_choices
     WHERE user_email = $1 AND category = $2 AND subject_slug = $3 AND item_kind = $4 AND item_slug = $5
     LIMIT 1`,
    [userEmail, resource.category, resource.subject_slug, resource.item_kind, resource.item_slug]
  );
  if (!choice[0]?.resource_id) throw new Error('Choose a lecture resource before tracking progress');
  if (choice[0].resource_id !== resource.id) {
    throw new Error('Progress is saved only for the lecture resource you chose to study');
  }

  const existingRows = await lectureQuery(
    `SELECT percent_watched, resume_seconds, status
     FROM lecture_progress WHERE user_email = $1 AND resource_id = $2 LIMIT 1`,
    [userEmail, resource.id]
  );
  const existing = existingRows[0];
  const prevPercent = existing?.percent_watched ?? 0;
  let nextPercent =
    percentWatched != null
      ? Math.max(0, Math.min(100, Math.floor(Number(percentWatched))))
      : prevPercent;
  if (nextPercent < prevPercent) nextPercent = prevPercent;

  let nextResume = existing?.resume_seconds ?? 0;
  if (resumeSeconds != null && Number.isFinite(Number(resumeSeconds))) {
    nextResume = Math.max(nextResume, Math.floor(Number(resumeSeconds)));
  }

  let nextStatus = status || existing?.status || 'NOT_STARTED';
  if (nextPercent >= LECTURE_COMPLETE_PERCENT) nextStatus = 'COMPLETED';
  else if (nextPercent > 0) nextStatus = 'IN_PROGRESS';

  const rows = await lectureQuery(
    `INSERT INTO lecture_progress (user_email, resource_id, percent_watched, resume_seconds, status, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (user_email, resource_id)
     DO UPDATE SET percent_watched = EXCLUDED.percent_watched,
                   resume_seconds = EXCLUDED.resume_seconds,
                   status = EXCLUDED.status,
                   updated_at = NOW()
     RETURNING *`,
    [userEmail, resource.id, nextPercent, nextResume, nextStatus]
  );
  return rows[0];
}

export async function pgAdminListLectureResources({ category, subject } = {}) {
  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const clauses = [];
  const params = [];
  if (cat) {
    params.push(cat);
    clauses.push(`category = $${params.length}`);
  }
  if (sub) {
    params.push(sub);
    clauses.push(`subject_slug = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await lectureQuery(
    `SELECT * FROM lecture_resources ${where}
     ORDER BY category, subject_slug, item_slug, sort_order`,
    params
  );
  return { setupRequired: false, resources: rows.map((row) => mapResource(row)) };
}

export async function pgAdminCreateLectureResource(input = {}) {
  const category = lectureCategorySlug(input.category);
  const subjectSlug = lectureSubjectSlug(input.subjectSlug || input.subject);
  const itemKind =
    input.itemKind === 'topic' || input.itemKind === 'chapter'
      ? input.itemKind
      : lectureItemKindForCategory(category);
  const itemTitle = String(input.itemTitle || input.itemSlug || '').trim();
  const itemSlug = lectureItemSlug(input.itemSlug || itemTitle);
  const creatorName = String(input.creatorName || '').trim();
  const title = String(input.title || '').trim();
  const youtubeVideoId = extractYouTubeVideoId(input.youtubeUrl || input.youtubeVideoId || '');

  if (!category) throw new Error('Category is required');
  if (!subjectSlug) throw new Error('Subject is required');
  if (!itemSlug) throw new Error('Chapter or topic is required');
  if (!creatorName) throw new Error('Creator name is required');
  if (!title) throw new Error('Lecture title is required');
  if (!youtubeVideoId) throw new Error('Paste a valid YouTube URL or video ID');

  const duration =
    input.durationSeconds === '' || input.durationSeconds == null
      ? null
      : Math.max(0, Math.floor(Number(input.durationSeconds)));

  const rows = await lectureQuery(
    `INSERT INTO lecture_resources (
       category, subject_slug, item_kind, item_slug, item_title, creator_name, title,
       youtube_video_id, youtube_url, duration_seconds, sort_order, is_active, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
     RETURNING *`,
    [
      category,
      subjectSlug,
      itemKind,
      itemSlug,
      itemTitle || itemSlug,
      creatorName,
      title,
      youtubeVideoId,
      String(input.youtubeUrl || '').trim() || null,
      duration,
      Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 0,
      input.isActive !== false,
    ]
  );
  return mapResource(rows[0]);
}

export async function pgAdminUpdateLectureResource(id, input = {}) {
  if (!id) throw new Error('id required');
  const current = await lectureQuery(`SELECT * FROM lecture_resources WHERE id = $1 LIMIT 1`, [id]);
  if (!current[0]) throw new Error('Lecture resource not found');

  const next = { ...current[0] };
  if (input.creatorName !== undefined) next.creator_name = String(input.creatorName || '').trim();
  if (input.title !== undefined) next.title = String(input.title || '').trim();
  if (input.itemTitle !== undefined) next.item_title = String(input.itemTitle || '').trim();
  if (input.sortOrder !== undefined) next.sort_order = Number(input.sortOrder) || 0;
  if (input.isActive !== undefined) next.is_active = Boolean(input.isActive);
  if (input.youtubeUrl !== undefined || input.youtubeVideoId !== undefined) {
    const youtubeVideoId = extractYouTubeVideoId(input.youtubeUrl || input.youtubeVideoId || '');
    if (!youtubeVideoId) throw new Error('Paste a valid YouTube URL or video ID');
    next.youtube_video_id = youtubeVideoId;
    if (input.youtubeUrl !== undefined) next.youtube_url = String(input.youtubeUrl || '').trim() || null;
  }

  const rows = await lectureQuery(
    `UPDATE lecture_resources
     SET creator_name = $2, title = $3, item_title = $4, sort_order = $5, is_active = $6,
         youtube_video_id = $7, youtube_url = $8, updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      next.creator_name,
      next.title,
      next.item_title,
      next.sort_order,
      next.is_active,
      next.youtube_video_id,
      next.youtube_url,
    ]
  );
  return mapResource(rows[0]);
}

export async function pgAdminDeleteLectureResource(id) {
  if (!id) throw new Error('id required');
  await lectureQuery(`DELETE FROM lecture_resources WHERE id = $1`, [id]);
  return { id };
}
