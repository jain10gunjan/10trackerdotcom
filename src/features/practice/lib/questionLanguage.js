export const PRACTICE_LANGS = ['en', 'hi'];

export function hasHindiQuestionContent(question) {
  return Boolean(String(question?.lang_hi_question_text || '').trim());
}

export function normalizePracticeLang(value) {
  return value === 'hi' ? 'hi' : 'en';
}

/** Overlay Hindi fields for display. Answer keys stay English letters. */
export function localizeQuestionForDisplay(question, lang = 'en') {
  if (!question || normalizePracticeLang(lang) !== 'hi' || !hasHindiQuestionContent(question)) {
    return question;
  }

  return {
    ...question,
    question: question.lang_hi_question_text || question.question,
    options_A: question.lang_hi_options_a || question.options_A,
    options_B: question.lang_hi_options_b || question.options_B,
    options_C: question.lang_hi_options_c || question.options_C,
    options_D: question.lang_hi_options_d || question.options_D,
    solutiontext: question.lang_hi_solutiontext || question.solutiontext,
    directionHTML: question.lang_hi_direction_html || question.directionHTML,
  };
}

export function practiceLangStorageKey(category) {
  return `practice-display-lang:${String(category || 'exam').toLowerCase()}`;
}
