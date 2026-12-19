import { NextResponse } from 'next/server';
import { verifyAdminAuth } from '@/middleware/adminAuth';
import {
  isAllowedExternalApiUrl,
  slugifyExamCategory,
  slugifyExamField,
  taxonomyFromTestbook,
} from '@/features/mock-test/lib/mockTestUtils';

export async function POST(request) {
  const { isAdmin, error: authError } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error: authError || 'Admin access required' }, { status: 403 });
  }

  try {
    const { action, questionsApiUrl, solutionsApiUrl, apiKey, questions, solutions } = await request.json();

    if (action === 'fetch-questions') {
      if (!isAllowedExternalApiUrl(questionsApiUrl)) {
        return NextResponse.json({
          success: false,
          error: 'URL not allowed. Set MOCK_TEST_API_ALLOWLIST env (comma-separated hostnames).',
        }, { status: 400 });
      }
      // Fetch questions from external API
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1'
      };
      
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }

      try {
        console.log('Fetching from:', questionsApiUrl);
        const response = await fetch(questionsApiUrl, { 
          headers,
          method: 'GET'
        });
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('API Response:', JSON.stringify(data, null, 2));

        // Check if we have the expected structure
        if (!data.success) {
          return NextResponse.json({ 
            success: false, 
            error: data.message || 'API response indicates failure' 
          });
        }

        // Transform the data to match our schema
        const transformedQuestions = transformQuestionsData(data.data || data);
        
        return NextResponse.json({
          success: true,
          questions: transformedQuestions,
          count: transformedQuestions.length
        });
      } catch (fetchError) {
        console.error('Fetch error:', fetchError);
        return NextResponse.json({ 
          success: false, 
          error: `Failed to fetch from API: ${fetchError.message}` 
        });
      }
    }

    if (action === 'fetch-solutions') {
      if (!isAllowedExternalApiUrl(solutionsApiUrl)) {
        return NextResponse.json({
          success: false,
          error: 'URL not allowed. Set MOCK_TEST_API_ALLOWLIST env (comma-separated hostnames).',
        }, { status: 400 });
      }
      // Fetch solutions from external API
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1'
      };
      
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }

      try {
        console.log('Fetching solutions from:', solutionsApiUrl);
        const response = await fetch(solutionsApiUrl, { 
          headers,
          method: 'GET'
        });
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('Solutions API Response:', data);

        if (!data.success && !data.data) {
          return NextResponse.json({ 
            success: false, 
            error: data.message || 'API response format not recognized' 
          });
        }

        return NextResponse.json({
          success: true,
          solutions: data.data || data,
          count: Object.keys(data.data || data).length
        });
      } catch (fetchError) {
        console.error('Fetch solutions error:', fetchError);
        return NextResponse.json({ 
          success: false, 
          error: `Failed to fetch solutions: ${fetchError.message}` 
        });
      }
    }

    if (action === 'save-to-database') {
      // Save questions to Supabase examtracker table
      try {
        if (!questions || !Array.isArray(questions) || questions.length === 0) {
          return NextResponse.json({ 
            success: false, 
            error: 'No questions provided to save' 
          });
        }

        const { getSupabaseServer } = require('@/lib/supabaseServer');
        const supabase = getSupabaseServer(true);

        // Prepare questions for database insertion
        const questionsToInsert = questions.map(q => {
          const taxonomy = taxonomyFromTestbook(q, null, q.subject);
          return {
            _id: q._id,
            topic: slugifyExamField(q.topic) || taxonomy.topic,
            chapter: slugifyExamField(q.chapter) || taxonomy.chapter,
            category: slugifyExamCategory(q.category),
            difficulty: normalizeDifficulty(q.difficulty),
            year: slugifyExamField(q.year) || q.year,
            subject: slugifyExamField(q.subject) || taxonomy.subject,
            question: q.question,
            options_A: q.options_A,
            options_B: q.options_B,
            options_C: q.options_C,
            options_D: q.options_D,
            correct_option: q.correct_option,
            solution: q.solution,
            questionCode: q.questionCode,
            questionImage: q.questionImage,
            solutiontext: q.solutiontext,
            lang_hi_question_text: q.lang_hi_question_text || null,
            lang_hi_options_a: q.lang_hi_options_a || null,
            lang_hi_options_b: q.lang_hi_options_b || null,
            lang_hi_options_c: q.lang_hi_options_c || null,
            lang_hi_options_d: q.lang_hi_options_d || null,
            lang_hi_solutiontext: q.lang_hi_solutiontext || null,
            topicList: q.topicList,
            topic_list: q.topic_list
          };
        });

        const existingById = await loadExistingQuestions(supabase, questionsToInsert.map((q) => q._id));
        const questionsToSave = questionsToInsert.map((incoming) => (
          mergeSavedQuestion(incoming, existingById.get(String(incoming._id)))
        ));

        // Upsert merged rows: keep stored English, fill Hindi only when the DB value is empty.
        const { data: insertData, error: insertError } = await supabase
          .from('examtracker')
          .upsert(questionsToSave, { 
            onConflict: '_id',
            ignoreDuplicates: false 
          })
          .select();

        if (insertError) {
          console.error('Supabase insert error:', insertError);
          return NextResponse.json({ 
            success: false, 
            error: `Database insert failed: ${insertError.message}` 
          });
        }

        const insertedCount = questionsToSave.filter((q) => !existingById.has(String(q._id))).length;
        const hindiAddedCount = questionsToInsert.filter((incoming) => {
          const existing = existingById.get(String(incoming._id));
          if (!existing) return false;
          return HINDI_FIELDS.some((field) => !isFilled(existing[field]) && isFilled(incoming[field]));
        }).length;

        console.log(`Successfully saved ${questionsToSave.length} questions to database`);
        
        return NextResponse.json({
          success: true,
          savedCount: questionsToSave.length,
          insertedCount,
          hindiAddedCount,
          message: `Successfully saved ${questionsToSave.length} questions to database`
        });

      } catch (dbError) {
        console.error('Database save error:', dbError);
        return NextResponse.json({ 
          success: false, 
          error: `Database operation failed: ${dbError.message}` 
        });
      }
    }



    return NextResponse.json({ 
      success: false, 
      error: 'Invalid action' 
    });

  } catch (error) {
    console.error('API Integration error:', error);
    return NextResponse.json({ 
      success: false, 
      error: error.message || 'Internal server error' 
    });
  }
}

const ENGLISH_FIELDS = ['question', 'options_A', 'options_B', 'options_C', 'options_D', 'solution', 'solutiontext'];
const HINDI_FIELDS = [
  'lang_hi_question_text',
  'lang_hi_options_a',
  'lang_hi_options_b',
  'lang_hi_options_c',
  'lang_hi_options_d',
  'lang_hi_solutiontext',
];
const PRESERVED_FIELDS = [
  'topic',
  'chapter',
  'category',
  'difficulty',
  'year',
  'subject',
  'correct_option',
  'questionCode',
  'questionImage',
  'topicList',
  'topic_list',
];
const SAVE_SELECT = ['_id', ...ENGLISH_FIELDS, ...HINDI_FIELDS, ...PRESERVED_FIELDS].join(', ');

function isFilled(value) {
  if (value == null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

async function loadExistingQuestions(supabase, ids) {
  const existingById = new Map();
  const uniqueIds = [...new Set(ids.filter(Boolean).map((id) => String(id)))];

  for (let i = 0; i < uniqueIds.length; i += 100) {
    const chunk = uniqueIds.slice(i, i + 100);
    const { data, error } = await supabase
      .from('examtracker')
      .select(SAVE_SELECT)
      .in('_id', chunk);

    if (error) {
      throw new Error(`Could not read existing questions: ${error.message}`);
    }

    for (const row of data || []) {
      existingById.set(String(row._id), row);
    }
  }

  return existingById;
}

function mergeSavedQuestion(incoming, existing) {
  if (!existing) return incoming;

  const merged = { ...incoming };

  if (isFilled(existing.question)) {
    for (const field of ENGLISH_FIELDS) {
      merged[field] = existing[field];
    }
  }

  for (const field of HINDI_FIELDS) {
    if (isFilled(existing[field])) {
      merged[field] = existing[field];
    } else if (isFilled(incoming[field])) {
      merged[field] = incoming[field];
    } else {
      merged[field] = null;
    }
  }

  for (const field of PRESERVED_FIELDS) {
    if (isFilled(existing[field])) {
      merged[field] = existing[field];
    }
  }

  return merged;
}

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard'];

function randomDifficulty() {
  return DIFFICULTY_LEVELS[Math.floor(Math.random() * DIFFICULTY_LEVELS.length)];
}

function normalizeDifficulty(value) {
  const difficulty = String(value || '').trim().toLowerCase();
  return DIFFICULTY_LEVELS.includes(difficulty) ? difficulty : randomDifficulty();
}

function localizedText(block, decodeHtml) {
  const value = block?.value || '';
  const comp = block?.comp || '';
  const text = value && comp ? `${value} ${comp}` : (value || comp || '');
  const decoded = decodeHtml(text);
  return decoded.trim() ? decoded : null;
}

function hindiFieldsFromTestbook(question, decodeHtml) {
  const hn = question?.hn;
  const option = (index) => {
    const decoded = decodeHtml(hn?.options?.[index]?.value || '');
    return decoded.trim() ? decoded : null;
  };
  const solution = decodeHtml(question?.sol?.hn?.value || '');
  return {
    lang_hi_question_text: localizedText(hn, decodeHtml),
    lang_hi_options_a: option(0),
    lang_hi_options_b: option(1),
    lang_hi_options_c: option(2),
    lang_hi_options_d: option(3),
    lang_hi_solutiontext: solution.trim() ? solution : null,
  };
}

// Transform questions data to match our schema
function transformQuestionsData(data) {
  console.log('Transforming data:', JSON.stringify(data, null, 2));
  const transformed = [];
  
  const transformField = (value) => slugifyExamField(value);
  const transformCategoryField = (value) => slugifyExamCategory(value);

  // Helper function to decode HTML entities
  const decodeHtml = (html) => {
    if (!html) return '';
    
    // First, handle double-encoded entities (common issue)
    let decoded = html
      .replace(/&amp;lt;/g, '<')
      .replace(/&amp;gt;/g, '>')
      .replace(/&amp;amp;/g, '&')
      .replace(/&amp;quot;/g, '"')
      .replace(/&amp;#39;/g, "'")
      .replace(/&amp;nbsp;/g, ' ');
    
    // Then handle regular HTML entities
    decoded = decoded
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#x27;/g, "'")
      .replace(/&#x2F;/g, '/')
      .replace(/&#x60;/g, '`')
      .replace(/&#x3D;/g, '=')
      .replace(/&#x2B;/g, '+');
    
    return decoded;
  };
  
  // Handle different data structures
  if (Array.isArray(data)) {
    // If data is an array of questions
    data.forEach(q => {
      if (q._id) {

        const taxonomy = taxonomyFromTestbook(q, null, q.subject || q.globalConcept?.[0]?.s?.title);
        transformed.push({
          _id: q._id,
          topic: taxonomy.topic || transformField(q.topic || ''),
          chapter: taxonomy.chapter,
          category: transformCategoryField(q.course || q.category || ''),
          difficulty: normalizeDifficulty(q.difficulty),
          year: transformField(q.title || q.year || ''),
          subject: taxonomy.subject,
          question: decodeHtml((() => {
            const value = q.en?.value || '';
            const comp = q.en?.comp || '';
            if (value && comp) {
              return `${value} ${comp}`;
            }
            return value || comp || q.question || '';
          })()),
          options_A: decodeHtml(q.en?.options?.[0]?.value || q.options_A || ''),
          options_B: decodeHtml(q.en?.options?.[1]?.value || q.options_B || ''),
          options_C: decodeHtml(q.en?.options?.[2]?.value || q.options_C || ''),
          options_D: decodeHtml(q.en?.options?.[3]?.value || q.options_D || ''),
          correct_option: q.correctOption || q.correct_option || '',
          solution: q.solution || '',
          questionCode: q.questionCode || null,
          questionImage: q.questionImage || null,
          solutiontext: decodeHtml(q.sol?.en?.value || q.solutiontext || ''),
          ...hindiFieldsFromTestbook(q, decodeHtml),
          topicList: q.topicList || null,
          topic_list: taxonomy.topic_list
        });
      }
    });
  } else if (data.sections) {
    // If data has sections with questions (Testbook API format)
    console.log('Processing sections structure, found', data.sections.length, 'sections');
    data.sections.forEach((section, sectionIndex) => {
      console.log(`Section ${sectionIndex}:`, section.title, 'with', section.questions?.length || 0, 'questions');
      if (section.questions && Array.isArray(section.questions)) {
        section.questions.forEach((q, qIndex) => {
          console.log(`Question ${qIndex}:`, q._id, q.en?.value?.substring(0, 50) + '...');
          if (q._id) {

            const taxonomy = taxonomyFromTestbook(q, null, section.title);
            transformed.push({
              _id: q._id,
              topic: taxonomy.topic,
              chapter: taxonomy.chapter,
              category: transformCategoryField(data.course || data.category || ''),
              difficulty: normalizeDifficulty(q.difficulty),
              year: transformField(data.title || data.year || ''),
              subject: taxonomy.subject,
              question: decodeHtml((() => {
                const value = q.en?.value || '';
                const comp = q.en?.comp || '';
                if (value && comp) {
                  return `${value} ${comp}`;
                }
                return value || comp || q.question || '';
              })()),
              options_A: decodeHtml(q.en?.options?.[0]?.value || q.options_A || ''),
              options_B: decodeHtml(q.en?.options?.[1]?.value || q.options_B || ''),
              options_C: decodeHtml(q.en?.options?.[2]?.value || q.options_C || ''),
              options_D: decodeHtml(q.en?.options?.[3]?.value || q.options_D || ''),
              correct_option: q.correctOption || q.correct_option || '',
              solution: q.solution || '',
              questionCode: q.questionCode || null,
              questionImage: q.questionImage || null,
              solutiontext: decodeHtml(q.sol?.en?.value || q.solutiontext || ''),
              ...hindiFieldsFromTestbook(q, decodeHtml),
              topicList: q.topicList || null,
              topic_list: taxonomy.topic_list || [section.title].filter(Boolean)
            });
          }
        });
      }
    });
  } else if (data._id) {
    // Single question object

    const taxonomy = taxonomyFromTestbook(data, null, data.subject || data.globalConcept?.[0]?.s?.title);
    transformed.push({
      _id: data._id,
      topic: taxonomy.topic || transformField(data.topic || ''),
      chapter: taxonomy.chapter,
      category: transformCategoryField(data.course || data.category || ''),
      difficulty: normalizeDifficulty(data.difficulty),
      year: transformField(data.title || data.year || ''),
      subject: taxonomy.subject,
      question: decodeHtml((() => {
        const value = data.en?.value || '';
        const comp = data.en?.comp || '';
        if (value && comp) {
          return `${value} ${comp}`;
        }
        return value || comp || data.question || '';
      })()),
      options_A: decodeHtml(data.en?.options?.[0]?.value || data.options_A || ''),
      options_B: decodeHtml(data.en?.options?.[1]?.value || data.options_B || ''),
      options_C: decodeHtml(data.en?.options?.[2]?.value || data.options_C || ''),
      options_D: decodeHtml(data.en?.options?.[3]?.value || data.options_D || ''),
      correct_option: data.correctOption || data.correct_option || '',
      solution: data.solution || '',
      questionCode: data.questionCode || null,
      questionImage: data.questionImage || null,
      solutiontext: decodeHtml(data.sol?.en?.value || data.solutiontext || ''),
      ...hindiFieldsFromTestbook(data, decodeHtml),
      topicList: data.topicList || null,
      topic_list: taxonomy.topic_list
    });
  }

  console.log('Transformed questions:', transformed.length);
  
  // If no questions were transformed, log the data structure for debugging
  if (transformed.length === 0) {
    console.log('No questions transformed. Data structure:', {
      hasData: !!data,
      dataType: typeof data,
      isArray: Array.isArray(data),
      hasSections: data && !!data.sections,
      sectionsCount: data && data.sections ? data.sections.length : 0,
      dataKeys: data ? Object.keys(data) : []
    });
  }
  
  return transformed;
}
