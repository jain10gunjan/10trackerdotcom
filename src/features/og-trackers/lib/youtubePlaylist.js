import { parsePlaylistId } from '@/features/og-trackers/lib/ai/playlistId';

const MAX_VIDEOS = 200;

function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

async function youtubeGet(apiPath, params) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) {
    const err = new Error('YouTube Data API key is not configured');
    err.code = 'youtube_api_key_missing';
    throw err;
  }
  const url = new URL(`https://www.googleapis.com/youtube/v3/${apiPath}`);
  for (const [name, value] of Object.entries(params)) {
    if (value != null && value !== '') url.searchParams.set(name, String(value));
  }
  url.searchParams.set('key', key);
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || 'YouTube request failed');
    err.code = 'youtube_fetch_failed';
    throw err;
  }
  return json;
}

/**
 * Fetch a public YouTube playlist + video list for catalog import.
 */
export async function fetchYouTubePlaylist(playlistUrlOrId) {
  const playlistId = parsePlaylistId(playlistUrlOrId);
  if (!playlistId) {
    const err = new Error('Paste a valid YouTube playlist URL or ID');
    err.code = 'playlist_invalid';
    throw err;
  }

  const meta = await youtubeGet('playlists', {
    part: 'snippet,contentDetails',
    id: playlistId,
  });
  const snippet = meta.items?.[0]?.snippet;
  if (!snippet) {
    const err = new Error('Playlist not found or not public');
    err.code = 'playlist_not_found';
    throw err;
  }

  const title = snippet.title || 'YouTube playlist';
  const channelTitle = snippet.channelTitle || '';
  const description = snippet.description || '';
  const videos = [];
  let pageToken = '';

  while (videos.length < MAX_VIDEOS) {
    const page = await youtubeGet('playlistItems', {
      part: 'snippet,contentDetails',
      maxResults: 50,
      playlistId,
      pageToken,
    });
    for (const item of page.items || []) {
      const videoId = item.contentDetails?.videoId;
      const itemTitle = item.snippet?.title || '';
      if (!videoId) continue;
      if (itemTitle === 'Private video' || itemTitle === 'Deleted video') continue;
      videos.push({
        videoId,
        title: itemTitle || 'Untitled',
        position: Number.isFinite(item.snippet?.position)
          ? item.snippet.position
          : videos.length,
        channelTitle: item.snippet?.videoOwnerChannelTitle || channelTitle,
      });
      if (videos.length >= MAX_VIDEOS) break;
    }
    pageToken = page.nextPageToken || '';
    if (!pageToken) break;
  }

  for (let i = 0; i < videos.length; i += 50) {
    const slice = videos.slice(i, i + 50);
    const details = await youtubeGet('videos', {
      part: 'contentDetails',
      id: slice.map((video) => video.videoId).join(','),
    });
    const durations = new Map(
      (details.items || []).map((item) => [
        item.id,
        parseIsoDuration(item.contentDetails?.duration),
      ])
    );
    for (const video of slice) {
      video.durationSeconds = durations.get(video.videoId) || null;
    }
  }

  videos.sort((a, b) => a.position - b.position);
  return {
    playlistId,
    title,
    channelTitle,
    description,
    videos,
  };
}

export { parsePlaylistId };
