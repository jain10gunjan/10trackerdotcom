import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { auth } from "@/auth";
import { isAdminEmail } from "@/features/mock-test/lib/mockTestUtils";
import {
  isMissingColumnError,
  MAX_PATCH_ROWS,
  MIGRATION_HINT,
  PatchInputError,
  patchExamtrackerRows,
} from "@/lib/examtrackerPatch";
import { buildSetPatches, findSetCandidates, SCAN_SELECT } from "@/lib/linkedSetScan";

const PAGE = 1000;
const SCAN_SELECT_PRE_MIGRATION =
  "_id, subject, chapter, topic, year, difficulty, question, lang_hi_question_text, directionHTML";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminEmail(session.user.email)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/** GET ?category=SSC-CGL[&subject=…][&chapter=…] — read-only scan for passage groups. */
export async function GET(request) {
  try {
    const denied = await requireAdmin();
    if (denied) return denied;
    const supabase = getServiceClient();
    if (!supabase) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is required" }, { status: 500 });

    const { searchParams } = new URL(request.url);
    const category = String(searchParams.get("category") || "").trim();
    const subject = String(searchParams.get("subject") || "").trim();
    const chapter = String(searchParams.get("chapter") || "").trim();
    if (!category) return NextResponse.json({ error: "category is required" }, { status: 400 });

    let migrationNeeded = false;
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const run = (cols) => {
        let q = supabase.from("examtracker").select(cols).eq("category", category);
        if (subject) q = q.eq("subject", subject);
        if (chapter) q = q.eq("chapter", chapter);
        return q.order("_id", { ascending: true }).range(from, from + PAGE - 1);
      };
      let { data, error } = await run(migrationNeeded ? SCAN_SELECT_PRE_MIGRATION : SCAN_SELECT);
      if (error && !migrationNeeded && isMissingColumnError(error)) {
        migrationNeeded = true;
        ({ data, error } = await run(SCAN_SELECT_PRE_MIGRATION));
      }
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }

    return NextResponse.json({
      category,
      subject: subject || null,
      chapter: chapter || null,
      scanned: rows.length,
      migrationNeeded,
      groups: findSetCandidates(rows),
    });
  } catch (e) {
    console.error("[linked-sets:scan]", e);
    return NextResponse.json({ error: e?.message || "Internal error" }, { status: 500 });
  }
}

/**
 * POST { category, groups: [{ kind, ids: [ordered _id], unifyDifficulty?: boolean }], dryRun?: boolean }
 * Rows are re-read and re-validated before patching; update-only, status untouched.
 */
export async function POST(request) {
  try {
    const denied = await requireAdmin();
    if (denied) return denied;
    const supabase = getServiceClient();
    if (!supabase) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is required" }, { status: 500 });

    const body = await request.json();
    const category = String(body?.category || "").trim();
    const groups = Array.isArray(body?.groups) ? body.groups : [];
    const dryRun = body?.dryRun !== false;
    if (!category || !groups.length) {
      return NextResponse.json({ error: "category and groups are required" }, { status: 400 });
    }
    const allIds = groups.flatMap((g) => (Array.isArray(g?.ids) ? g.ids.map(String) : []));
    if (allIds.length > MAX_PATCH_ROWS) {
      return NextResponse.json({ error: `Too many questions in one request (max ${MAX_PATCH_ROWS})` }, { status: 400 });
    }
    if (new Set(allIds).size !== allIds.length) {
      return NextResponse.json({ error: "A question appears in more than one group" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("examtracker")
      .select(SCAN_SELECT)
      .eq("category", category)
      .in("_id", allIds);
    if (error) {
      if (isMissingColumnError(error)) {
        return NextResponse.json({ error: `${error.message} — ${MIGRATION_HINT}` }, { status: 400 });
      }
      throw error;
    }
    const byId = new Map((data || []).map((r) => [String(r._id), r]));

    const groupResults = [];
    const patches = [];
    for (const g of groups) {
      const ids = (g.ids || []).map(String);
      const missing = ids.filter((id) => !byId.has(id));
      if (!ids.length || missing.length) {
        groupResults.push({ ids, error: missing.length ? `Not found in ${category}: ${missing.join(", ")}` : "No ids" });
        continue;
      }
      const built = buildSetPatches(g.kind, ids.map((id) => byId.get(id)), {
        category,
        unifyDifficulty: Boolean(g.unifyDifficulty),
      });
      if (built.error) {
        groupResults.push({ ids, error: built.error });
        continue;
      }
      patches.push(...built.patches);
      groupResults.push({ ids, setId: built.setId });
    }

    const patch = patches.length
      ? await patchExamtrackerRows(supabase, patches, { dryRun })
      : null;

    return NextResponse.json({
      success: groupResults.every((g) => !g.error) && (patch ? patch.success : true),
      dryRun,
      groups: groupResults,
      patch,
    });
  } catch (e) {
    if (e instanceof PatchInputError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    console.error("[linked-sets:apply]", e);
    return NextResponse.json({ success: false, error: e?.message || "Internal error" }, { status: 500 });
  }
}
