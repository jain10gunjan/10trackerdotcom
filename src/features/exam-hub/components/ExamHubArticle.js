import '@/styles/article-content.css';

function formatUpdatedAt(value) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function ExamHubArticle({ examName, html, updatedAt }) {
  if (!html) return null;
  const updatedLabel = formatUpdatedAt(updatedAt);

  return (
    <section id="exam-guide" className="scroll-mt-24 pb-6 sm:pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <article className="rounded-3xl border border-neutral-200 bg-white p-5 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                Exam guide
              </p>
              <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-neutral-900">
                About {examName || 'this exam'}
              </h2>
            </div>
            {updatedLabel ? (
              <p className="text-xs text-neutral-400">Updated {updatedLabel}</p>
            ) : null}
          </div>
          <div
            className="article-content exam-hub-article"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </article>
      </div>
    </section>
  );
}
