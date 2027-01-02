import { appendFile, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const DATA_PATH = path.join(process.cwd(), "data", "seed-requests.csv");

// Splits CSV text into rows of fields. Handles quoted fields, which may
// contain commas, line breaks, and doubled quotes ("").
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop blank lines.
  return rows.filter((r) => r.some((value) => value.trim() !== ""));
}

function newestFirst(a, b) {
  const difference = new Date(b.created_at) - new Date(a.created_at);
  return difference !== 0 ? difference : b.id - a.id;
}

// Reads the CSV file, which is where the requests are stored. It has no id
// column, so ids are assigned in file order: the first data row is 1. New
// requests are appended to the end, so existing ids never change.
async function loadRequests() {
  const text = (await readFile(DATA_PATH, "utf8")).replace(/^\uFEFF/, "");
  const [header, ...rows] = parseCsv(text);
  const columns = header.map((name) => name.trim());

  return rows.map((row, index) => {
    const record = {};
    columns.forEach((name, position) => {
      record[name] = (row[position] ?? "").trim();
    });

    return {
      id: index + 1,
      created_at: record.created_at,
      requester_name: record.requester_name,
      location: record.location,
      description: record.description,
      priority: record.priority,
      status: record.status,
    };
  });
}

// Returns every request, newest first.
export async function getRequests() {
  const requests = await loadRequests();
  return requests.sort(newestFirst);
}

export const LOCATIONS = ["Minneapolis", "Chicago", "Denver", "Austin"];
export const PRIORITIES = ["Low", "Medium", "High", "Urgent"];
export const MAX_DESCRIPTION_LENGTH = 500;

// Checks a new-request body. Returns { values } with the trimmed fields when
// it is valid, or { error } with a plain-English message when it is not.
export function validateNewRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request details are missing." };
  }

  const text = (value) => (typeof value === "string" ? value.trim() : "");
  const values = {
    requester_name: text(body.requester_name),
    location: text(body.location),
    description: text(body.description),
    priority: text(body.priority),
  };

  if (!values.requester_name) {
    return { error: "Requester name is required." };
  }
  if (!values.location) {
    return { error: "Location is required." };
  }
  if (!LOCATIONS.includes(values.location)) {
    return { error: "Location must be Minneapolis, Chicago, Denver, or Austin." };
  }
  if (!values.description) {
    return { error: "Description is required." };
  }
  if (values.description.length > MAX_DESCRIPTION_LENGTH) {
    return { error: "Description must be 500 characters or fewer." };
  }
  if (!values.priority) {
    return { error: "Priority is required." };
  }
  if (!PRIORITIES.includes(values.priority)) {
    return { error: "Priority must be Low, Medium, High, or Urgent." };
  }

  return { values };
}

// Writes one value as a CSV field, quoting it when it contains a comma, a
// quote, a line break, or leading/trailing spaces.
function toCsvField(value) {
  const text = String(value ?? "");
  return /[",\r\n]|^\s|\s$/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

// Saves run one at a time, so two submissions arriving together cannot get
// the same id or interleave their rows in the file.
let saveQueue = Promise.resolve();

// Saves a new request (already validated) as a new row at the end of the CSV
// file, with status "New", and returns the saved request.
export function addRequest(values) {
  const save = saveQueue.then(async () => {
    const existing = await loadRequests();
    const text = await readFile(DATA_PATH, "utf8");

    const request = {
      id: existing.length + 1,
      // Same format as the seed rows: 2026-08-27T15:40:00Z
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      requester_name: values.requester_name,
      location: values.location,
      description: values.description,
      priority: values.priority,
      status: "New",
    };

    const row = [
      request.created_at,
      request.requester_name,
      request.location,
      request.description,
      request.priority,
      request.status,
    ]
      .map(toCsvField)
      .join(",");

    // Start on a fresh line even if the file does not end with one.
    const lineBreak = text === "" || /[\r\n]$/.test(text) ? "" : "\n";
    await appendFile(DATA_PATH, lineBreak + row + "\n", "utf8");

    return request;
  });

  // Keep the queue going even if this save fails.
  saveQueue = save.catch(() => {});
  return save;
}

const EXPORT_COLUMNS = [
  "id",
  "created_at",
  "requester_name",
  "location",
  "description",
  "priority",
  "status",
];

// Spreadsheet apps treat a cell starting with = + - or @ as a formula. The
// text here is typed in by people, so a leading apostrophe makes those cells
// open as plain text instead of running.
function toExportField(value) {
  const text = String(value ?? "");
  return toCsvField(/^[=+\-@\t\r]/.test(text) ? "'" + text : text);
}

// Returns every request, newest first, as CSV text: a header row plus one
// row per request.
export async function getRequestsCsv() {
  const requests = await getRequests();
  const lines = [
    EXPORT_COLUMNS.join(","),
    ...requests.map((request) =>
      EXPORT_COLUMNS.map((column) => toExportField(request[column])).join(",")
    ),
  ];
  return lines.join("\r\n") + "\r\n";
}

export const STATUSES = ["New", "In Progress", "Complete"];

// Changes one request's status in the CSV file and returns the updated
// request, or null when no request has that id. Only the status cell of that
// one row changes; every other row keeps its position, so ids stay the same.
export function updateRequestStatus(id, status) {
  const save = saveQueue.then(async () => {
    const raw = await readFile(DATA_PATH, "utf8");
    const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "";
    const rows = parseCsv(raw.replace(/^\uFEFF/, ""));
    const header = rows[0] ?? [];
    const statusColumn = header.findIndex((name) => name.trim() === "status");

    // Data row for id N is rows[N] (rows[0] is the header).
    if (statusColumn === -1 || id < 1 || id >= rows.length) {
      return null;
    }

    const row = rows[id];
    while (row.length <= statusColumn) {
      row.push("");
    }
    row[statusColumn] = status;

    const text =
      bom + rows.map((fields) => fields.map(toCsvField).join(",")).join("\n") + "\n";

    // Write to a temporary file first, then swap it in, so a crash mid-write
    // cannot leave a half-written data file.
    const temporaryPath = DATA_PATH + ".tmp";
    await writeFile(temporaryPath, text, "utf8");
    await rename(temporaryPath, DATA_PATH);

    const requests = await loadRequests();
    return requests.find((request) => request.id === id) ?? null;
  });

  saveQueue = save.catch(() => {});
  return save;
}

// Counts for the three tiles at the top of the page.
// "This month" means the month (in UTC) of the most recent request in the
// data, not today's month.
export async function getSummary() {
  const requests = await getRequests(); // newest first
  const open = requests.filter((request) => request.status !== "Complete");

  const monthOf = (request) => {
    const date = new Date(request.created_at);
    return isNaN(date.getTime()) ? null : date.toISOString().slice(0, 7);
  };
  const latestMonth = requests.map(monthOf).find((month) => month !== null);

  return {
    open_requests: open.length,
    urgent_open: open.filter((request) => request.priority === "Urgent").length,
    completed_this_month: latestMonth
      ? requests.filter(
          (request) =>
            request.status === "Complete" && monthOf(request) === latestMonth
        ).length
      : 0,
  };
}
