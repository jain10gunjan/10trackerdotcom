import { getSupabaseServer, isValidServiceRoleKey } from '@/lib/supabaseServer';
import {
  isValidSlug,
  normalizeSlug,
} from '@/features/og-trackers/lib/ogTrackerService';
import { fetchYouTubePlaylist } from '@/features/og-trackers/lib/youtubePlaylist';
import { normalizeIcon } from '@/features/og-trackers/lib/trackerMeta';

function db() {
  return getSupabaseServer(isValidServiceRoleKey());
}

function slugFromParts(...parts) {
  const base = normalizeSlug(parts.filter(Boolean).join('-'));
  return base.slice(0, 64);
}

/**
 * Admin: import a YouTube playlist under an exam subject (chapter).
 */
export async function adminImportYouTubePlaylist({
  examSlug,
  subjectSlug,
  playlistUrl,
  creatorName = null,
  title = null,
  slug = null,
  description = null,
  sortOrder = 0,
  isActive = true,
} = {}) {
  const exam = normalizeSlug(examSlug);
  const subject = normalizeSlug(subjectSlug);
  if (!exam || !subject) throw new Error('examSlug and subjectSlug are required');
  if (!playlistUrl) throw new Error('playlistUrl is required');

  const supabase = db();
  const { data: examRow, error: examErr } = await supabase
    .from('og_exams')
    .select('id, slug, title')
    .eq('slug', exam)
    .maybeSingle();
  if (examErr) throw examErr;
  if (!examRow) throw new Error(`Exam not found: ${exam}`);

  const { data: chapter, error: chErr } = await supabase
    .from('og_chapters')
    .select('id, slug, title, status')
    .eq('exam_id', examRow.id)
    .eq('slug', subject)
    .maybeSingle();
  if (chErr) throw chErr;
  if (!chapter) throw new Error(`Subject not found: ${subject}`);

  const playlist = await fetchYouTubePlaylist(playlistUrl);
  if (!playlist.videos.length) {
    throw new Error('Playlist has no public videos');
  }

  const pathTitle =
    String(title || '').trim() ||
    `${creatorName || playlist.channelTitle || 'Creator'} — ${chapter.title}`;
  const pathSlug =
    (slug && isValidSlug(normalizeSlug(slug)) && normalizeSlug(slug)) ||
    slugFromParts(exam, subject, playlist.channelTitle || 'playlist', playlist.playlistId.slice(-6));

  if (!isValidSlug(pathSlug)) {
    throw new Error('Could not build a valid slug for this playlist');
  }

  const creator =
    String(creatorName || '').trim() || playlist.channelTitle || 'YouTuber';

  // Upsert by youtube_playlist_id when possible
  const { data: existing } = await supabase
    .from('og_paths')
    .select('id, slug')
    .eq('youtube_playlist_id', playlist.playlistId)
    .is('owner_email', null)
    .maybeSingle();

  const pathRow = {
    slug: existing?.slug || pathSlug,
    title: pathTitle,
    description:
      String(description || '').trim() ||
      `YouTube playlist by ${creator} for ${chapter.title}.`,
    category: examRow.title,
    tags: ['youtube', exam, subject],
    icon: normalizeIcon('PlayCircle'),
    sort_order: Number(sortOrder) || 0,
    is_premium: false,
    is_active: isActive !== false,
    chapter_id: chapter.id,
    source: 'catalog',
    owner_email: null,
    playlist_id: playlist.playlistId,
    youtube_playlist_id: playlist.playlistId,
    youtube_channel_title: playlist.channelTitle || null,
    creator_name: creator,
    updated_at: new Date().toISOString(),
  };

  let path;
  if (existing?.id) {
    const { data, error } = await supabase
      .from('og_paths')
      .update(pathRow)
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw error;
    path = data;

    // Replace videos for a clean re-import
    const { error: delErr } = await supabase
      .from('og_resources')
      .delete()
      .eq('path_id', path.id)
      .eq('type', 'VIDEO');
    if (delErr) throw delErr;
  } else {
    const { data, error } = await supabase
      .from('og_paths')
      .insert(pathRow)
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new Error('A playlist with this slug already exists — pick another slug');
      }
      throw error;
    }
    path = data;
  }

  const resources = playlist.videos.map((video, index) => ({
    path_id: path.id,
    type: 'VIDEO',
    sort_order: index + 1,
    title: video.title,
    youtube_video_id: video.videoId,
    duration_seconds: video.durationSeconds,
    section_label: creator,
    meta: {
      playlistId: playlist.playlistId,
      position: video.position,
      channelTitle: video.channelTitle || playlist.channelTitle || null,
    },
  }));

  // Insert in chunks
  for (let i = 0; i < resources.length; i += 100) {
    const chunk = resources.slice(i, i + 100);
    const { error: resErr } = await supabase.from('og_resources').insert(chunk);
    if (resErr) throw resErr;
  }

  // Flip subject live when first playlist lands
  if (chapter.status !== 'live') {
    await supabase
      .from('og_chapters')
      .update({ status: 'live', updated_at: new Date().toISOString() })
      .eq('id', chapter.id);
  }

  return {
    path,
    videoCount: resources.length,
    exam: { slug: examRow.slug, title: examRow.title },
    subject: { slug: chapter.slug, title: chapter.title },
    playlist: {
      id: playlist.playlistId,
      title: playlist.title,
      channelTitle: playlist.channelTitle,
    },
  };
}
