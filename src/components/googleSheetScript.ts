// The script an organiser pastes into their Google Sheet (Extensions > Apps Script).
// It copies the registrations and reviews into the Sheet every 10 minutes.
// `connect` must stay the first function: the Apps Script editor selects it for Run.
const TEMPLATE = String.raw`// Particles Without Borders: fills this Google Sheet from the website.
// Keep this script private. The key below can read all registrations.
var SITE = "__SITE__";
var KEY = "__KEY__";

// Press Run once to connect this Sheet.
function connect() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "refresh") ScriptApp.deleteTrigger(trigger);
  });
  refresh();
  ScriptApp.newTrigger("refresh").timeBased().everyMinutes(10).create();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu("PWB").addItem("Refresh now", "refresh").addToUi();
}

function refresh() {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(30000)) return;
  try {
    var book = SpreadsheetApp.getActiveSpreadsheet();
    var response = UrlFetchApp.fetch(SITE + "/api/google-sheet", {
      headers: { Authorization: "Bearer " + KEY, "X-Sheet-Id": book.getId() },
      muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200) {
      throw new Error("The website did not send the data (" + response.getResponseCode() + "): " +
        response.getContentText().slice(0, 300));
    }
    JSON.parse(response.getContentText()).tables.forEach(function (table) {
      writeTable(book, table);
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

// The leading apostrophe marks text as text, so nothing a participant typed can
// run as a formula or turn into a date. Google Sheets does not display it.
function toCell(value, column) {
  if (value === null || value === undefined || value === "") return "";
  if (column.isDate) return new Date(value);
  if (typeof value === "string") return "'" + value;
  return value;
}

// Updates each row where it already is, and only in the website's own columns,
// so sorting, extra columns and notes are kept.
function writeTable(book, table) {
  var sheet = book.getSheetByName(table.name) || book.insertSheet(table.name);
  var isNew = sheet.getLastRow() === 0;
  var headers = isNew ? [] : sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);

  var positions = table.columns.map(function (column) {
    var index = headers.indexOf(column.header);
    if (index === -1) {
      index = headers.length;
      headers.push(column.header);
      if (index + 1 > sheet.getMaxColumns()) sheet.insertColumnAfter(sheet.getMaxColumns());
      sheet.getRange(1, index + 1).setValue(column.header)
        .setFontWeight("bold").setFontColor("#ffffff").setBackground("#0e7490").setWrap(true);
      sheet.setColumnWidth(index + 1, column.width * 7);
    }
    return index;
  });

  var keyColumns = table.keyHeaders.map(function (header) {
    return table.columns.map(function (column) { return column.header; }).indexOf(header);
  });
  var incoming = {};
  var order = [];
  table.rows.forEach(function (row) {
    var key = keyColumns.map(function (i) { return String(row[i]).trim(); }).join("|");
    incoming[key] = row;
    order.push(key);
  });

  var count = sheet.getLastRow() - 1;
  var existing = count > 0 ? sheet.getRange(2, 1, count, headers.length).getValues() : [];
  var seen = {};
  var places = [];
  existing.forEach(function (row, i) {
    var parts = keyColumns.map(function (k) { return String(row[positions[k]]).trim(); });
    var key = parts.join("|");
    if (incoming[key]) {
      seen[key] = true;
      places.push({ row: i + 2, key: key });
    } else if (table.removeMissing && parts[0]) {
      places.push({ row: i + 2, key: null });
    }
  });

  // Update from the bottom up, so removing a row does not move the ones still to do.
  for (var p = places.length - 1; p >= 0; p--) {
    var place = places[p];
    if (place.key === null) {
      if (sheet.getMaxRows() <= 2) sheet.insertRowAfter(sheet.getMaxRows());
      sheet.deleteRow(place.row);
      existing.splice(place.row - 2, 1);
      continue;
    }
    var fresh = incoming[place.key];
    var old = existing[place.row - 2];
    table.columns.forEach(function (column, c) {
      if (!sameValue(old[positions[c]], fresh[c], column)) {
        sheet.getRange(place.row, positions[c] + 1).setValue(toCell(fresh[c], column))
          .setNumberFormat(column.format || "General");
      }
    });
  }

  var added = order.filter(function (key) { return !seen[key]; });
  if (added.length) {
    var start = Math.max(sheet.getLastRow(), 1) + 1;
    var missingRows = start + added.length - 1 - sheet.getMaxRows();
    if (missingRows > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missingRows);
    table.columns.forEach(function (column, c) {
      sheet.getRange(start, positions[c] + 1, added.length, 1)
        .setNumberFormat(column.format || "General")
        .setValues(added.map(function (key) { return [toCell(incoming[key][c], column)]; }));
    });
  }

  if (isNew) {
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(1);
  }
}

function sameValue(old, fresh, column) {
  if (fresh === null || fresh === undefined) fresh = "";
  if (old instanceof Date) return column.isDate && fresh !== "" && old.getTime() === new Date(fresh).getTime();
  return String(old) === String(fresh);
}
`;

export function buildGoogleSheetScript(site: string, key: string) {
  return TEMPLATE.replace("__SITE__", () => site).replace("__KEY__", () => key);
}
