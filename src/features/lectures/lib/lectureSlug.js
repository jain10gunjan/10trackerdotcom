/** Only category `gate` lists topics on the subject page. GATE CSE/EE/EC list chapters, same as SSC. */
export function lectureItemKindForCategory(category) {
  return String(category || '')
    .trim()
    .toLowerCase() === 'gate'
    ? 'topic'
    : 'chapter';
}

export function lectureCategorySlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');
}

export function lectureSubjectSlug(value) {
  let raw = String(value || '').trim();
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  return raw.toLowerCase().replace(/\s+/g, '-');
}

/** Match the chapter slug used on SSC-style subject pages. */
export function lectureItemSlug(value) {
  let raw = String(value || '').trim();
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  return raw.toLowerCase().replace(/\s+/g, '-');
}

export function lectureWatchPath({ category, subject, itemKind, itemSlug }) {
  const cat = lectureCategorySlug(category);
  const sub = lectureSubjectSlug(subject);
  const item = lectureItemSlug(itemSlug);
  if (!cat || !sub || !item) return '#';
  if (itemKind === 'topic') {
    return `/${cat}/${sub}/lecture/${encodeURIComponent(item)}`;
  }
  return `/${cat}/${sub}/${encodeURIComponent(item)}/lecture`;
}

export const LECTURE_COMPLETE_PERCENT = 90;
export const LECTURE_SETUP_HINT =
  'Run setup_lecture_resources.sql in the Supabase SQL Editor, then reload the API schema.';
