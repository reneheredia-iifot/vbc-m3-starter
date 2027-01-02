import { NextResponse } from "next/server";
import { getSummary } from "../../../lib/requests";

// Always compute from the current data; never serve a cached copy.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const summary = await getSummary();
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    console.error("GET /api/summary failed:", error);
    return NextResponse.json(
      { error: "Could not load the summary. Please try again." },
      { status: 500 }
    );
  }
}
