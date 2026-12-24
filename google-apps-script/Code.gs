/**
 * AEROSS Website Data API — Google Apps Script Web App
 *
 * Attach this script to spreadsheet:
 *   https://docs.google.com/spreadsheets/d/1hfjHmQ4u2HCCCrgNghDziwo1vYY92K-80DSQFHHOjnY/edit
 *
 * Setup (takes ~2 minutes):
 *   1. Open the spreadsheet -> Extensions -> Apps Script.
 *   2. Paste this file into Code.gs and save.
 *   3. Project Settings -> Script Properties -> add `API_TOKEN` with a strong random secret
 *      (used only for POST edits; GET reads remain public for the static website).
 *   4. Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   5. Paste the Web app URL into `DATA_API_URL` at the top of `js/aeross.js`.
 *
 * Endpoints:
 *   GET  /exec                 -> { team, alumni, achievements, learn }
 *   GET  /exec?sheet=Members   -> array of row objects for that tab
 *   POST /exec                 -> JSON body:
 *        { token, action: "append" | "update" | "delete", sheet, row?, data? }
 *        - append: adds `data` object as a new row
 *        - update: updates 1-based sheet `row` (>= 2) with keys from `data`
 *        - delete: deletes 1-based sheet `row` (>= 2)
 */

const ALLOWED_SHEETS = ["Members", "Alumni", "Achievements", "Learn"];
const SOCIAL_KEYS = ["linkedin", "instagram", "github", "email", "discord", "spotify", "pinterest", "bereal"];

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function readSheetRows_(sheetName) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return [];
  const headers = values[0].map((h) => h.trim());
  return values.slice(1)
    .filter((r) => r.some((cell) => String(cell).trim() !== ""))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] || ""])));
}

function groupByYear_(rows, mapItem) {
  const map = new Map();
  for (const r of rows) {
    const yr = String(r.year || "").trim();
    if (!yr) continue;
    if (!map.has(yr)) map.set(yr, []);
    map.get(yr).push(mapItem(r));
  }
  return Array.from(map.entries()).map(([year, members]) => ({ year, members }));
}

function buildAerossPayload_() {
  const teamRows = readSheetRows_("Members");
  const alumniRows = readSheetRows_("Alumni");
  const achievements = readSheetRows_("Achievements").map((r) => ({
    competition: r.competition,
    award: r.award,
    year: r.year,
    project: r.project,
  }));
  const learn = readSheetRows_("Learn").map((r) => ({
    title: r.title,
    author: r.author,
    date: r.date,
    link: r.link,
    description: r.description,
    icon: r.icon,
    colorClass: r.colorClass,
  }));

  const team = groupByYear_(teamRows, (r) => {
    const socials = {};
    for (const k of SOCIAL_KEYS) {
      if (r[k]) socials[k] = r[k];
    }
    const member = { name: r.name, role: r.role, image: r.image, socials };
    if (String(r.hidden).toUpperCase() === "TRUE") member.hidden = true;
    return member;
  });

  const alumni = groupByYear_(alumniRows, (r) => ({ name: r.name, role: r.role }));
  return { team, alumni, achievements, learn };
}

function doGet(e) {
  const tab = e && e.parameter && e.parameter.sheet;
  if (tab) {
    if (!ALLOWED_SHEETS.includes(tab)) return jsonOut_({ error: "Unknown sheet" });
    return jsonOut_(readSheetRows_(tab));
  }
  return jsonOut_(buildAerossPayload_());
}

function doPost(e) {
  const expected = PropertiesService.getScriptProperties().getProperty("API_TOKEN");
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return jsonOut_({ ok: false, error: "Invalid JSON body" });
  }
  if (!expected || body.token !== expected) {
    return jsonOut_({ ok: false, error: "Unauthorized" });
  }
  if (!ALLOWED_SHEETS.includes(body.sheet)) {
    return jsonOut_({ ok: false, error: "Invalid sheet" });
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(body.sheet);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map((h) => h.trim());
  const action = String(body.action || "").toLowerCase();

  if (action === "append") {
    const data = body.data || {};
    sheet.appendRow(headers.map((h) => (data[h] !== undefined ? data[h] : "")));
    return jsonOut_({ ok: true, action: "append", row: sheet.getLastRow() });
  }

  const rowNum = Number(body.row);
  if (!Number.isInteger(rowNum) || rowNum < 2 || rowNum > sheet.getLastRow()) {
    return jsonOut_({ ok: false, error: "Valid row (>= 2) required" });
  }

  if (action === "update") {
    const data = body.data || {};
    const existing = sheet.getRange(rowNum, 1, 1, headers.length).getValues()[0];
    const updated = headers.map((h, i) => (Object.prototype.hasOwnProperty.call(data, h) ? data[h] : existing[i]));
    sheet.getRange(rowNum, 1, 1, headers.length).setValues([updated]);
    return jsonOut_({ ok: true, action: "update", row: rowNum });
  }

  if (action === "delete") {
    sheet.deleteRow(rowNum);
    return jsonOut_({ ok: true, action: "delete", row: rowNum });
  }

  return jsonOut_({ ok: false, error: "Unknown action" });
}
