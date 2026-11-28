import { getSupabaseServer, isValidServiceRoleKey } from '@/lib/supabaseServer';
import { normalizeEmail } from '@/lib/normalizeEmail';
import { isSetupError, normalizeSlug } from '@/features/og-trackers/lib/ogTrackerService';

function db() {
  return getSupabaseServer(isValidServiceRoleKey());
}

export function youtubeThumbUrl(videoId, size = 'hqdefault') {
  const id = String(videoId || '').trim();
  if (!id) return null;
  return `https://i.ytimg.com/vi/${id}/${size}.jpg`;
}

function mapEnrollmentPath(path, counts = {}, enrollment = null, thumbByPath = null) {
  const total = counts.totalResources || 0;
  const completed = counts.completedResources || 0;
  const storedThumb = path.thumbnail_url || path.meta?.thumbnailUrl || null;
  const thumb =
    storedThumb ||
    (thumbByPath && thumbByPath.get(path.id)) ||
    null;
  return {
    enrollmentId: enrollment?.id || null,
    isActive: Boolean(enrollment?.is_active),
    enrolledAt: enrollment?.enrolled_at || null,
    pathId: path.id,
    slug: path.slug,
    title: path.title,
    description: path.description || '',
    creatorName: path.creator_name || path.youtube_channel_title || null,
    youtubePlaylistId: path.youtube_playlist_id || path.playlist_id || null,
    channelTitle: path.youtube_channel_title || null,
    thumbnailUrl: thumb,
    icon: path.icon || 'Map',
    chapterId: path.chapter_id,
    totalResources: total,
    videoCount: counts.videoCount || total,
    completedResources: completed,
    percent: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

/** First VIDEO on each path → YouTube hq thumbnail. */
async function loadPathThumbnails(pathIds) {
  const thumbs = new Map();
  if (!pathIds.length) return thumbs;

  const supabase = db();
  const { data: resources } = await supabase
    .from('og_resources')
    .select('path_id, youtube_video_id, sort_order, type')
    .in('path_id', pathIds)
    .eq('type', 'VIDEO')
    .order('sort_order', { ascending: true });

  for (const row of resources || []) {
    if (thumbs.has(row.path_id)) continue;
    const url = youtubeThumbUrl(row.youtube_video_id);
    if (url) thumbs.set(row.path_id, url);
  }
  return thumbs;
}

async function loadPathProgressCounts(pathIds, email) {
  const counts = new Map();
  if (!pathIds.length) return counts;

  const supabase = db();
  const { data: resources } = await supabase
    .from('og_resources')
    .select('id, path_id, type')
    .in('path_id', pathIds);

  const resourceIdsByPath = new Map();
  for (const resource of resources || []) {
    const current = counts.get(resource.path_id) || {
      totalResources: 0,
      videoCount: 0,
      completedResources: 0,
    };
    current.totalResources += 1;
    if (resource.type === 'VIDEO') current.videoCount += 1;
    counts.set(resource.path_id, current);
    const ids = resourceIdsByPath.get(resource.path_id) || [];
    ids.push(resource.id);
    resourceIdsByPath.set(resource.path_id, ids);
  }

  const userEmail = normalizeEmail(email);
  if (!userEmail) return counts;

  const allResourceIds = (resources || []).map((r) => r.id);
  if (!allResourceIds.length) return counts;

  const { data: progress } = await supabase
    .from('og_progress')
    .select('resource_id')
    .eq('user_email', userEmail)
    .eq('status', 'COMPLETED')
    .in('resource_id', allResourceIds);

  const completedSet = new Set((progress || []).map((row) => row.resource_id));
  for (const [pathId, ids] of resourceIdsByPath.entries()) {
    const current = counts.get(pathId) || {
      totalResources: 0,
      videoCount: 0,
      completedResources: 0,
    };
    current.completedResources = ids.filter((id) => completedSet.has(id)).length;
    counts.set(pathId, current);
  }

  return counts;
}

/**
 * List playlists the user enrolled in (active first). Used for My Trackers.
 */
export async function listUserEnrollments(email) {
  const userEmail = normalizeEmail(email);
  if (!userEmail) return { enrollments: [], setupRequired: false };

  const supabase = db();
  const { data, error } = await supabase
    .from('og_enrollments')
    .select(
      'id, is_active, enrolled_at, chapter_id, path_id, og_paths!inner(id, slug, title, description, icon, chapter_id, creator_name, youtube_playlist_id, youtube_channel_title, playlist_id, is_active)'
    )
    .eq('user_email', userEmail)
    .order('is_active', { ascending: false })
    .order('enrolled_at', { ascending: false })
    .limit(100);

  if (error) {
    if (isSetupError(error)) return { enrollments: [], setupRequired: true };
    throw error;
  }

  const rows = (data || []).filter((row) => row.og_paths?.is_active !== false);
  const pathIds = rows.map((row) => row.path_id);
  const counts = await loadPathProgressCounts(pathIds, userEmail);

  return {
    enrollments: rows.map((row) =>
      mapEnrollmentPath(row.og_paths, counts.get(row.path_id), row)
    ),
    setupRequired: false,
  };
}

/**
 * Enroll in a catalog playlist. One active playlist per subject; prior progress kept.
 */
export async function enrollInPlaylist(email, pathId) {
  const userEmail = normalizeEmail(email);
  if (!userEmail) throw new Error('Sign in to add a playlist to your trackers');
  if (!pathId) throw new Error('pathId required');

  const supabase = db();
  const { data: path, error: pathErr } = await supabase
    .from('og_paths')
    .select(
      'id, slug, title, description, icon, chapter_id, creator_name, youtube_playlist_id, youtube_channel_title, playlist_id, is_active, owner_email'
    )
    .eq('id', pathId)
    .maybeSingle();

  if (pathErr) throw pathErr;
  if (!path || !path.is_active) throw new Error('Playlist not found');
  if (path.owner_email) throw new Error('That playlist is private');
  if (!path.chapter_id) {
    throw new Error('This playlist is not linked to a subject yet');
  }

  // Deactivate any other active enrollment on this subject
  const { error: deactivateErr } = await supabase
    .from('og_enrollments')
    .update({
      is_active: false,
      deactivated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('user_email', userEmail)
    .eq('chapter_id', path.chapter_id)
    .eq('is_active', true)
    .neq('path_id', path.id);

  if (deactivateErr) throw deactivateErr;

  const { data: enrollment, error } = await supabase
    .from('og_enrollments')
    .upsert(
      {
        user_email: userEmail,
        path_id: path.id,
        chapter_id: path.chapter_id,
        is_active: true,
        deactivated_at: null,
        enrolled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_email,path_id' }
    )
    .select('id, is_active, enrolled_at, chapter_id, path_id')
    .single();

  if (error) throw error;

  const counts = await loadPathProgressCounts([path.id], userEmail);
  return mapEnrollmentPath(path, counts.get(path.id), enrollment);
}

/**
 * Subject page: all creator playlists + user's active enrollment.
 */
export async function getSubjectPlaylists(examSlug, subjectSlug, email = null) {
  const exam = normalizeSlug(examSlug);
  const subject = normalizeSlug(subjectSlug);
  if (!exam || !subject) return { exam: null, subject: null, playlists: [] };

  const supabase = db();
  const userEmail = normalizeEmail(email);

  const { data: examRow, error: examErr } = await supabase
    .from('og_exams')
    .select('id, slug, title, description, icon')
    .eq('slug', exam)
    .eq('is_active', true)
    .maybeSingle();
  if (examErr) {
    if (isSetupError(examErr)) return { setupRequired: true, exam: null, subject: null, playlists: [] };
    throw examErr;
  }
  if (!examRow) return { exam: null, subject: null, playlists: [] };

  const { data: chapter, error: chErr } = await supabase
    .from('og_chapters')
    .select('*')
    .eq('exam_id', examRow.id)
    .eq('slug', subject)
    .eq('is_active', true)
    .maybeSingle();
  if (chErr) throw chErr;
  if (!chapter) return { exam: examRow, subject: null, playlists: [] };

  const { data: paths, error: pathErr } = await supabase
    .from('og_paths')
    .select(
      'id, slug, title, description, icon, chapter_id, creator_name, youtube_playlist_id, youtube_channel_title, playlist_id, sort_order, is_active'
    )
    .eq('chapter_id', chapter.id)
    .eq('is_active', true)
    .is('owner_email', null)
    .order('sort_order', { ascending: true });

  if (pathErr) throw pathErr;

  const publicPaths = paths || [];
  const pathIds = publicPaths.map((p) => p.id);
  const [counts, thumbByPath] = await Promise.all([
    loadPathProgressCounts(pathIds, userEmail),
    loadPathThumbnails(pathIds),
  ]);

  let enrollmentByPath = new Map();
  let activePathId = null;
  if (userEmail && pathIds.length) {
    const { data: enrollments } = await supabase
      .from('og_enrollments')
      .select('id, path_id, is_active, enrolled_at')
      .eq('user_email', userEmail)
      .eq('chapter_id', chapter.id)
      .in('path_id', pathIds);

    for (const row of enrollments || []) {
      enrollmentByPath.set(row.path_id, row);
      if (row.is_active) activePathId = row.path_id;
    }
  }

  const playlists = publicPaths.map((path) => {
    const enrollment = enrollmentByPath.get(path.id) || null;
    return mapEnrollmentPath(path, counts.get(path.id), enrollment, thumbByPath);
  });

  // Mark subject live when at least one playlist exists
  const status =
    playlists.length > 0
      ? 'live'
      : chapter.status || 'coming_soon';

  return {
    setupRequired: false,
    exam: {
      id: examRow.id,
      slug: examRow.slug,
      title: examRow.title,
      description: examRow.description || '',
      icon: examRow.icon || 'GraduationCap',
    },
    subject: {
      id: chapter.id,
      slug: chapter.slug,
      title: chapter.title,
      description: chapter.description || '',
      icon: chapter.icon || 'BookOpen',
      status,
      playlistCount: playlists.length,
    },
    playlists,
    activePathId,
  };
}
