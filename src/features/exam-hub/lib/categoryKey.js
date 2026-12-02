/** Legacy DB category spellings that differ how the URL slug is written. */
const CATEGORY_ALIASES = {
  'NEET-UG': 'NEET-(UG)',
};

/** URL slug → DB category key (e.g. gate-cse → GATE-CSE) */
export function categorySlugToDbKey(slug) {
  const key = String(slug || '')
    .trim()
    .toUpperCase()
    .replace(/_/g, '-');
  return CATEGORY_ALIASES[key] || key;
}

export function normalizeCategorySlug(slug) {
  return String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-');
}

export function categoryDisplayName(slug, fallbackName) {
  if (fallbackName) return fallbackName;
  return normalizeCategorySlug(slug)
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
