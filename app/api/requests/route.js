import { NextResponse } from "next/server";
import { addRequest, getRequests, validateNewRequest } from "../../../lib/requests";

// Always read the data fresh; never serve a cached copy.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const requests = await getRequests();
    return NextResponse.json({ requests }, { status: 200 });
  } catch (error) {
    console.error("GET /api/requests failed:", error);
    return NextResponse.json(
      { error: "Could not load requests. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch (error) {
      return NextResponse.json(
        { error: "Request details could not be read. Please try again." },
        { status: 400 }
      );
    }

    const { values, error } = validateNewRequest(body);
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const created = await addRequest(values);
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/requests failed:", error);
    return NextResponse.json(
      { error: "Could not save the request. Please try again." },
      { status: 500 }
    );
  }
}
