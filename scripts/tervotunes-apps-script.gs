/**
 * TervoTunes Public Title & Status Feed (Google Apps Script)
 *
 * Keeps your TervoTunes spreadsheet completely private while exposing ONLY
 * the Title and Status columns from the "Tunes" tab for the four categories
 * displayed on briantervo.com: Know, Recent, Shedding, and Rehearsal.
 *
 * Setup (60 seconds):
 *   1. Open TervoTunes in Google Sheets -> Extensions -> Apps Script.
 *   2. Paste this script and save.
 *   3. Click Deploy -> New deployment -> Web app.
 *      - Execute as: Me
 *      - Who has access: Anyone
 *   4. Copy the Web App URL and paste it into js/data.js (BT_TERVOTUNES_CONFIG.appsScriptUrl)
 *      or test it directly via the "Sync Sheet" button on the site.
 */

var ALLOWED_STATUSES = {
  know: "Know",
  recent: "Recent",
  shedding: "Shedding",
  rehearsal: "Rehearsal",
};

function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Tunes");
  if (!sheet) {
    return ContentService.createTextOutput(
      JSON.stringify({ error: "Tunes sheet not found" })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  var values = sheet.getDataRange().getDisplayValues();
  if (!values || values.length < 2) {
    return ContentService.createTextOutput(
      JSON.stringify({ updatedAt: new Date().toISOString(), tunes: [] })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  var headers = values[0].map(function (h) {
    return String(h || "").trim().toLowerCase();
  });
  var titleIdx = headers.indexOf("title");
  var statusIdx = headers.indexOf("status");
  if (titleIdx === -1) titleIdx = 0;
  if (statusIdx === -1) statusIdx = 2;

  var tunes = [];
  for (var i = 1; i < values.length; i++) {
    var title = String(values[i][titleIdx] || "").trim();
    var rawStatus = String(values[i][statusIdx] || "").trim();
    var canonical = ALLOWED_STATUSES[rawStatus.toLowerCase()];
    if (title && canonical) {
      tunes.push([title, canonical]);
    }
  }

  var payload = {
    updatedAt: new Date().toISOString(),
    source: "TervoTunes (Live)",
    tunes: tunes,
  };

  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}
