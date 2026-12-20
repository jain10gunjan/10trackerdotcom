import { getSupabaseServer, isValidServiceRoleKey } from '@/lib/supabaseServer';
import { normalizeEmail } from '@/lib/normalizeEmail';
import { extractYouTubeVideoId } from '@/features/lectures/lib/youtubeId';
import { hasLecturePg } from '@/features/lectures/lib/lecturePg';
import {
  pgAdminCreateLectureResource,
  pgAdminDeleteLectureResource,
  pgAdminListLectureResources,
  pgAdminUpdateLectureResource,
  pgGetLectureItem,
  pgListSubjectLectures,
  pgSetLectureChoice,
  pgUpsertLectureProgress,
} from '@/features/lectures/lib/lecturePgOps';
import {
  LECTURE_COMPLETE_PERCENT,
  lectureCategorySlug,
  lectureItemKindForCategory,
  lectureItemSlug,
  lectureSubjectSlug,
} from '@/features/lectures/lib/lectureSlug';

function db() {
  return getSupabaseServer(isValidServiceRoleKey());
}

export function isLectureSetupError(error) {
  const msg = String(error?.message || error || '');
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /lecture_resources|lecture_choices|lecture_progress/i.test(msg) ||
    /schema cache/i.test(msg) ||
    /does not exist/i.test(msg)
  );
}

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
    status: progress?.status || (percent >= LECTURE_COMPLETE_PERCENT ? 'COMPLETED' : percent > 0 ? 'IN_PROGRESS' : 'NOT_STARTED'),
    isCompleted: percent >= LECTURE_COMPLETE_PERCENT || progress?.status === 'COMPLETED',
  };
}

function itemKey(kind, slug) {
  return `${kind}:${slug}`;
}

async function loadProgressMap(email, resourceIds) {
  const map = new Map();
  if (!email || !resourceIds.length) return map;
  const supabase = db();
  const { data, error } = await supabase
    .from('lecture_progress')
    .select('resource_id, percent_watched, resume_seconds, status')
    .eq('user_email', email)
    .in('resource_id', resourceIds);
  if (error) throw error;
  for (const row of data || []) {
    map.set(row.resource_id, row);
  }
  return map;
}

async function loadChoiceMap(email, category, subjectSlug, itemKind) {
  const map = new Map();
  if (!email) return map;
  const supabase = db();
  const { data, error } = await supabase
    .from('lecture_choices')
    .select('item_kind, item_slug, resource_id')
    .eq('user_email', email)
    .eq('category', category)
    .eq('subject_slug', subjectSlug)
    .eq('item_kind', itemKind);
  if (error) throw error;
  for (const row of data || []) {
    map.set(itemKey(row.item_kind, row.item_slug), row.resource_id);
  }
  return map;
}

export async function listSubjectLectures({ category, subject, email = null } = {}) {
  if (hasLecturePg()) return pgListSubjectLectures({ category, subject, email });
  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const itemKind = lectureItemKindForCategory(cat);
  if (!cat || !sub) {
    return { setupRequired: false, itemKind, items: {} };
  }

  const supabase = db();
  const { data, error } = await supabase
    .from('lecture_resources')
    .select('*')
    .eq('category', cat)
    .eq('subject_slug', sub)
    .eq('item_kind', itemKind)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    if (isLectureSetupError(error)) {
      return { setupRequired: true, itemKind, items: {} };
    }
    throw error;
  }

  const rows = data || [];
  const userEmail = normalizeEmail(email);
  const resourceIds = rows.map((row) => row.id);
  const [progressMap, choiceMap] = await Promise.all([
    loadProgressMap(userEmail, resourceIds),
    loadChoiceMap(userEmail, cat, sub, itemKind),
  ]);

  const items = {};
  for (const row of rows) {
    const slug = row.item_slug;
    if (!items[slug]) {
      items[slug] = {
        itemKind: row.item_kind,
        itemSlug: slug,
        itemTitle: row.item_title || slug,
        resources: [],
        choiceResourceId: choiceMap.get(itemKey(row.item_kind, slug)) || null,
        lecturePercent: 0,
        chosenCreator: null,
        chosenTitle: null,
      };
    }
    items[slug].resources.push(mapResource(row, progressMap.get(row.id)));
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

export async function getLectureItem({
  category,
  subject,
  itemKind,
  itemSlug,
  email = null,
} = {}) {
  if (hasLecturePg()) {
    return pgGetLectureItem({ category, subject, itemKind, itemSlug, email });
  }
  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const kind = itemKind === 'topic' ? 'topic' : lectureItemKindForCategory(cat);
  const slug = lectureItemSlug(itemSlug);
  if (!cat || !sub || !slug) {
    return { setupRequired: false, item: null };
  }

  const supabase = db();
  const { data, error } = await supabase
    .from('lecture_resources')
    .select('*')
    .eq('category', cat)
    .eq('subject_slug', sub)
    .eq('item_kind', kind)
    .eq('item_slug', slug)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    if (isLectureSetupError(error)) {
      return { setupRequired: true, item: null };
    }
    throw error;
  }

  const rows = data || [];
  const userEmail = normalizeEmail(email);
  const progressMap = await loadProgressMap(
    userEmail,
    rows.map((row) => row.id)
  );

  let choiceResourceId = null;
  if (userEmail) {
    const { data: choice, error: choiceErr } = await supabase
      .from('lecture_choices')
      .select('resource_id')
      .eq('user_email', userEmail)
      .eq('category', cat)
      .eq('subject_slug', sub)
      .eq('item_kind', kind)
      .eq('item_slug', slug)
      .maybeSingle();
    if (choiceErr) throw choiceErr;
    choiceResourceId = choice?.resource_id || null;
  }

  const resources = rows.map((row) => mapResource(row, progressMap.get(row.id)));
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

export async function setLectureChoice(email, { category, subject, itemKind, itemSlug, resourceId }) {
  if (hasLecturePg()) {
    return pgSetLectureChoice(email, { category, subject, itemKind, itemSlug, resourceId });
  }
  const userEmail = normalizeEmail(email);
  if (!userEmail) throw new Error('Sign in to choose a lecture resource');
  if (!resourceId) throw new Error('resourceId required');

  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const kind = itemKind === 'topic' ? 'topic' : 'chapter';
  const slug = lectureItemSlug(itemSlug);

  const supabase = db();
  const { data: resource, error: resErr } = await supabase
    .from('lecture_resources')
    .select('id, category, subject_slug, item_kind, item_slug, is_active')
    .eq('id', resourceId)
    .maybeSingle();
  if (resErr) throw resErr;
  if (!resource || !resource.is_active) throw new Error('Lecture resource not found');
  if (
    resource.category !== cat ||
    resource.subject_slug !== sub ||
    resource.item_kind !== kind ||
    resource.item_slug !== slug
  ) {
    throw new Error('That lecture does not belong to this chapter or topic');
  }

  const { data, error } = await supabase
    .from('lecture_choices')
    .upsert(
      {
        user_email: userEmail,
        category: cat,
        subject_slug: sub,
        item_kind: kind,
        item_slug: slug,
        resource_id: resource.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_email,category,subject_slug,item_kind,item_slug' }
    )
    .select('resource_id')
    .single();
  if (error) throw error;
  return data;
}

export async function upsertLectureProgress(
  email,
  { resourceId, percentWatched, resumeSeconds = null, status = null } = {}
) {
  if (hasLecturePg()) {
    return pgUpsertLectureProgress(email, { resourceId, percentWatched, resumeSeconds, status });
  }
  const userEmail = normalizeEmail(email);
  if (!userEmail) throw new Error('Authentication required');
  if (!resourceId) throw new Error('resourceId required');

  const supabase = db();
  const { data: resource, error: resErr } = await supabase
    .from('lecture_resources')
    .select('id, category, subject_slug, item_kind, item_slug, is_active')
    .eq('id', resourceId)
    .maybeSingle();
  if (resErr) throw resErr;
  if (!resource || !resource.is_active) throw new Error('Lecture resource not found');

  const { data: choice, error: choiceErr } = await supabase
    .from('lecture_choices')
    .select('resource_id')
    .eq('user_email', userEmail)
    .eq('category', resource.category)
    .eq('subject_slug', resource.subject_slug)
    .eq('item_kind', resource.item_kind)
    .eq('item_slug', resource.item_slug)
    .maybeSingle();
  if (choiceErr) throw choiceErr;
  if (!choice?.resource_id) {
    throw new Error('Choose a lecture resource before tracking progress');
  }
  if (choice.resource_id !== resource.id) {
    throw new Error('Progress is saved only for the lecture resource you chose to study');
  }

  const { data: existing } = await supabase
    .from('lecture_progress')
    .select('percent_watched, resume_seconds, status')
    .eq('user_email', userEmail)
    .eq('resource_id', resource.id)
    .maybeSingle();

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

  const row = {
    user_email: userEmail,
    resource_id: resource.id,
    percent_watched: nextPercent,
    resume_seconds: nextResume,
    status: nextStatus,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('lecture_progress')
    .upsert(row, { onConflict: 'user_email,resource_id' })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function adminListLectureResources({ category, subject } = {}) {
  if (hasLecturePg()) return pgAdminListLectureResources({ category, subject });
  const supabase = db();
  let query = supabase
    .from('lecture_resources')
    .select('*')
    .order('category', { ascending: true })
    .order('subject_slug', { ascending: true })
    .order('item_slug', { ascending: true })
    .order('sort_order', { ascending: true });

  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  if (cat) query = query.eq('category', cat);
  if (sub) query = query.eq('subject_slug', sub);

  const { data, error } = await query;
  if (error) {
    if (isLectureSetupError(error)) return { setupRequired: true, resources: [] };
    throw error;
  }
  return {
    setupRequired: false,
    resources: (data || []).map((row) => mapResource(row)),
  };
}

export async function adminCreateLectureResource(input = {}) {
  if (hasLecturePg()) return pgAdminCreateLectureResource(input);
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

  const supabase = db();
  const { data, error } = await supabase
    .from('lecture_resources')
    .insert({
      category,
      subject_slug: subjectSlug,
      item_kind: itemKind,
      item_slug: itemSlug,
      item_title: itemTitle || itemSlug,
      creator_name: creatorName,
      title,
      youtube_video_id: youtubeVideoId,
      youtube_url: String(input.youtubeUrl || '').trim() || null,
      duration_seconds:
        input.durationSeconds === '' || input.durationSeconds == null
          ? null
          : Math.max(0, Math.floor(Number(input.durationSeconds))),
      sort_order: Number.isFinite(Number(input.sortOrder)) ? Number(input.sortOrder) : 0,
      is_active: input.isActive !== false,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (error) throw error;
  return mapResource(data);
}

export async function adminUpdateLectureResource(id, input = {}) {
  if (hasLecturePg()) return pgAdminUpdateLectureResource(id, input);
  if (!id) throw new Error('id required');
  const patch = { updated_at: new Date().toISOString() };

  if (input.creatorName !== undefined) patch.creator_name = String(input.creatorName || '').trim();
  if (input.title !== undefined) patch.title = String(input.title || '').trim();
  if (input.itemTitle !== undefined) patch.item_title = String(input.itemTitle || '').trim();
  if (input.sortOrder !== undefined) patch.sort_order = Number(input.sortOrder) || 0;
  if (input.isActive !== undefined) patch.is_active = Boolean(input.isActive);
  if (input.youtubeUrl !== undefined || input.youtubeVideoId !== undefined) {
    const youtubeVideoId = extractYouTubeVideoId(input.youtubeUrl || input.youtubeVideoId || '');
    if (!youtubeVideoId) throw new Error('Paste a valid YouTube URL or video ID');
    patch.youtube_video_id = youtubeVideoId;
    if (input.youtubeUrl !== undefined) patch.youtube_url = String(input.youtubeUrl || '').trim() || null;
  }

  const supabase = db();
  const { data, error } = await supabase
    .from('lecture_resources')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return mapResource(data);
}

export async function adminDeleteLectureResource(id) {
  if (hasLecturePg()) return pgAdminDeleteLectureResource(id);
  if (!id) throw new Error('id required');
  const supabase = db();
  const { error } = await supabase.from('lecture_resources').delete().eq('id', id);
  if (error) throw error;
  return { id };
}
