import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { auth } from "@/auth";
import { isAdminEmail } from "@/features/mock-test/lib/mockTestUtils";
import { PatchInputError, patchExamtrackerRows } from "@/lib/examtrackerPatch";

/**
 * Update-only patch of existing examtracker rows by `_id` (see lib/examtrackerPatch).
 * POST { rows: [{ _id, category?, ...fields }], dryRun?: boolean } — dryRun defaults to true.
 */
export async function POST(request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isAdminEmail(session.user.email)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is required for patching" }, { status: 500 });
    }

    const body = await request.json();
    const result = await patchExamtrackerRows(createClient(supabaseUrl, supabaseKey), body?.rows, {
      dryRun: body?.dryRun !== false,
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof PatchInputError) {
      return NextResponse.json({ success: false, error: e.message }, { status: 400 });
    }
    console.error("[examtracker-patch]", e);
    return NextResponse.json({ success: false, error: e?.message || "Internal error" }, { status: 500 });
  }
}
