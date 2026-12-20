import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyAdminAuth } from '@/middleware/adminAuth';
import { getSupabaseServer, isValidServiceRoleKey } from '@/lib/supabaseServer';
import { revalidateExamCatalogCache } from '@/features/exams/lib/examCatalogCache';
import { fetchExamHubContent } from '@/features/exam-hub/lib/fetchExamHubContent';
import {
  EXAM_HUB_CONTENT_SETUP_HINT,
  isMissingExamHubContentTable,
  mapExamHubContentRow,
  normalizeExamHubSlug,
  parseExamHubContentInput,
} from '@/features/exam-hub/lib/examHubContent';

function setupResponse() {
  return NextResponse.json(
    {
      success: false,
      error: `Hub content table missing. ${EXAM_HUB_CONTENT_SETUP_HINT}.`,
      dbSetupRequired: true,
      setupHint: EXAM_HUB_CONTENT_SETUP_HINT,
    },
    { status: 400 }
  );
}

async function requireExam(supabase, slug) {
  const { data, error } = await supabase
    .from('platform_exams')
    .select('slug, name, description')
    .eq('slug', slug)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function GET(request) {
  const { isAdmin, error: authError } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error: authError || 'Admin required' }, { status: 403 });
  }

  try {
    const slug = normalizeExamHubSlug(new URL(request.url).searchParams.get('slug'));
    if (!slug) {
      return NextResponse.json({ success: false, error: 'slug is required' }, { status: 400 });
    }

    const supabase = getSupabaseServer(isValidServiceRoleKey());
    const exam = await requireExam(supabase, slug);
    if (!exam) {
      return NextResponse.json({ success: false, error: 'Exam not found' }, { status: 404 });
    }

    const content = await fetchExamHubContent(slug, { admin: true });
    if (content.missingTable) {
      return NextResponse.json({
        success: true,
        exam,
        content,
        dbSetupRequired: true,
        setupHint: EXAM_HUB_CONTENT_SETUP_HINT,
      });
    }

    return NextResponse.json({
      success: true,
      exam,
      content,
    });
  } catch (err) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  const { isAdmin, error: authError } = await verifyAdminAuth();
  if (!isAdmin) {
    return NextResponse.json({ success: false, error: authError || 'Admin required' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = parseExamHubContentInput(body);
    if (parsed.error) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
    }

    const supabase = getSupabaseServer(isValidServiceRoleKey());
    const exam = await requireExam(supabase, parsed.slug);
    if (!exam) {
      return NextResponse.json({ success: false, error: 'Exam not found' }, { status: 404 });
    }

    if (parsed.description != null) {
      const { error: descriptionError } = await supabase
        .from('platform_exams')
        .update({
          description: parsed.description || null,
          updated_at: new Date().toISOString(),
        })
        .eq('slug', parsed.slug);
      if (descriptionError) throw descriptionError;
    }

    const { data, error } = await supabase
      .from('exam_hub_content')
      .upsert(
        {
          slug: parsed.slug,
          seo_title: parsed.seoTitle,
          seo_description: parsed.seoDescription,
          content_html: parsed.contentHtml,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'slug' }
      )
      .select('slug, seo_title, seo_description, content_html, updated_at')
      .single();

    if (error) {
      if (isMissingExamHubContentTable(error)) return setupResponse();
      throw error;
    }

    revalidateExamCatalogCache();
    try {
      revalidatePath(`/${parsed.slug}`);
    } catch (revalidateError) {
      console.error('[exam-hub-content] revalidatePath failed', revalidateError);
    }

    const nextExam = {
      ...exam,
      description: parsed.description != null ? parsed.description || null : exam.description,
    };

    return NextResponse.json({
      success: true,
      exam: nextExam,
      content: mapExamHubContentRow(data, parsed.slug),
    });
  } catch (err) {
    if (isMissingExamHubContentTable(err)) return setupResponse();
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
