import { NextResponse } from "next/server";
import { getRequestsCsv } from "../../../lib/requests";

// Always export the current data; never serve a cached copy.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const csv = await getRequestsCsv();

    // The leading byte-order mark tells Excel the file is UTF-8, so
    // characters like dashes and accents open correctly.
    return new Response("\uFEFF" + csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="morrowlane-requests.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/export failed:", error);
    return NextResponse.json(
      { error: "Could not export requests. Please try again." },
      { status: 500 }
    );
  }
}
