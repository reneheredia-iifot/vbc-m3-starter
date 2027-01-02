import { NextResponse } from "next/server";
import { STATUSES, updateRequestStatus } from "../../../../lib/requests";

export const dynamic = "force-dynamic";

export async function PATCH(request, { params }) {
  try {
    const { id } = await params;

    let body;
    try {
      body = await request.json();
    } catch (error) {
      return NextResponse.json(
        { error: "Status could not be read. Please try again." },
        { status: 400 }
      );
    }

    const status = body && typeof body.status === "string" ? body.status.trim() : "";
    if (!STATUSES.includes(status)) {
      return NextResponse.json(
        { error: "Status must be New, In Progress, or Complete." },
        { status: 400 }
      );
    }

    // Ids are whole numbers starting at 1; anything else cannot exist.
    const updated = /^\d+$/.test(id)
      ? await updateRequestStatus(Number(id), status)
      : null;

    if (!updated) {
      return NextResponse.json(
        { error: "That request could not be found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ request: updated }, { status: 200 });
  } catch (error) {
    console.error("PATCH /api/requests/[id] failed:", error);
    return NextResponse.json(
      { error: "Could not update that status. Please try again." },
      { status: 500 }
    );
  }
}
