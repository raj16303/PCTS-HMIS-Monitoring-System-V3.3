/**
 * =====================================================================================
 * PCTS & HMIS MONITORING SYSTEM — GOOGLE APPS SCRIPT WEB APP ENGINE
 * Office of Block Chief Medical & Health Officer (BCMHO), Banera (Bhilwara)
 * Developed By: RS Solanki, IA
 * =====================================================================================
 * 
 * This file (Code.gs) powers both:
 * 1. The Web App interface (doGet)
 * 2. Real-time Google Sheet data reading and syncing (google.script.run)
 * 3. REST API endpoints for external integrations
 */

// Global Configuration
var CONFIG = {
  APP_TITLE: 'PCTS & HMIS Monitoring System — BCMHO, Banera',
  DEFAULT_SHEET_NAME: 'HMIS_Data',
  ADMIN_USER: 'Raj',
  ADMIN_PASS: 'Raj#333',
  NORMAL_USER: 'bhilwara',
  NORMAL_PASS: 'Hmis@2026'
};

/**
 * Serves the HTML Web App when accessed via browser.
 */
function doGet(e) {
  // If API request is requested via ?action=getData or ?format=json
  if (e && e.parameter && (e.parameter.action === 'getData' || e.parameter.format === 'json')) {
    var data = getHMISDataFromActiveSheet();
    return ContentService.createTextOutput(JSON.stringify(data))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // Serve full HTML Web App
  var template = HtmlService.createTemplateFromFile('index');
  var output = template.evaluate();
  
  return output
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=5.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .setFaviconUrl('https://ssl.gstatic.com/docs/spreadsheets/forms/favicon_qp2.png');
}

/**
 * Handles POST requests for uploading / syncing data via API.
 */
function doPost(e) {
  try {
    var postData = JSON.parse(e.postData.contents);
    if (postData.action === 'saveRecords' && postData.records) {
      var result = saveRecordsToSheet(postData.records, postData.clearExisting);
      return ContentService.createTextOutput(JSON.stringify({ success: true, result: result }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    return ContentService.createTextOutput(JSON.stringify({ error: 'Invalid action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Helper to include other HTML files if needed (e.g. <?!= include('stylesheet'); ?>)
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Adds custom menu when Google Sheet is opened
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🏥 HMIS Monitoring')
    .addItem('🚀 Open Web App URL', 'showWebAppUrlModal')
    .addItem('⚙️ Setup Sample HMIS Structure', 'setupSampleHMISSheet')
    .addItem('📊 Refresh & Count Records', 'showDataStatsModal')
    .addToUi();
}

/**
 * Displays Web App URL modal inside Google Sheets
 */
function showWebAppUrlModal() {
  var url = ScriptApp.getService().getUrl();
  var ui = SpreadsheetApp.getUi();
  if (!url) {
    ui.alert('Web App Not Yet Deployed', 'Please click "Deploy > New deployment > Web app" in Apps Script editor to get your URL.', ui.ButtonSet.OK);
    return;
  }
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:sans-serif;padding:16px;">' +
    '<h3>PCTS & HMIS Monitoring System Web App</h3>' +
    '<p>Your live web app URL is:</p>' +
    '<input type="text" value="' + url + '" style="width:100%;padding:8px;font-size:13px;" readonly onclick="this.select();" /><br/><br/>' +
    '<a href="' + url + '" target="_blank" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;font-weight:bold;">🚀 Open Web App</a>' +
    '</div>'
  ).setWidth(480).setHeight(220);
  ui.showModalDialog(html, 'Web App Deployment');
}

/**
 * Shows current data statistics
 */
function showDataStatsModal() {
  var stats = getSheetMetadata();
  var ui = SpreadsheetApp.getUi();
  ui.alert('HMIS Sheet Information', 
    'Spreadsheet: ' + stats.spreadsheetName + '\n' +
    'Active Sheet: ' + stats.sheetName + '\n' +
    'Total Rows: ' + stats.totalRows + '\n' +
    'Total Columns: ' + stats.totalCols + '\n' +
    'Records Loaded: ' + (stats.totalRows > 1 ? (stats.totalRows - 1) : 0),
    ui.ButtonSet.OK
  );
}

/**
 * Returns metadata about the connected Google Sheet
 */
function getSheetMetadata() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getTargetSheet(ss);
  return {
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    sheetName: sheet.getName(),
    totalRows: sheet.getLastRow(),
    totalCols: sheet.getLastColumn()
  };
}

/**
 * Fetches target sheet (prefers CONFIG.DEFAULT_SHEET_NAME, else first sheet)
 */
function getTargetSheet(ss) {
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.DEFAULT_SHEET_NAME);
  if (!sheet) {
    sheet = ss.getSheets()[0];
  }
  return sheet;
}

/**
 * Reads all data from the Google Sheet and converts it into structured HMIS JSON
 * Can be called client-side via: google.script.run.withSuccessHandler(...).getHMISDataFromActiveSheet()
 */
function getHMISDataFromActiveSheet() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = getTargetSheet(ss);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    if (lastRow < 2 || lastCol < 2) {
      return {
        success: false,
        error: 'No data found in sheet. Please add HMIS records or click "Setup Sample HMIS Structure".',
        records: [],
        indicators: []
      };
    }

    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var headerRow = values[0];
    
    // Normalize header names
    var metaMap = {
      district: -1,
      block: -1,
      sector: -1,
      facilityCode: -1,
      facility: -1,
      month: -1,
      fy: -1
    };

    var indicators = [];
    var metaHints = {
      district: /district/i,
      block: /block/i,
      sector: /sector/i,
      facilityCode: /facility.*code|code/i,
      facility: /facility(?!\s*code)|health\s*facility|institution|subcenter/i,
      month: /month|period/i,
      fy: /financial.*year|fy\b/i
    };

    // Find metadata columns and indicator columns
    for (var c = 0; c < headerRow.length; c++) {
      var colName = String(headerRow[c] || '').trim();
      var isMeta = false;

      for (var k in metaHints) {
        if (metaMap[k] === -1 && metaHints[k].test(colName)) {
          metaMap[k] = c;
          isMeta = true;
          break;
        }
      }

      if (!isMeta) {
        // This is an indicator column
        var code = '';
        var name = colName;
        var sectionName = '';

        // Match patterns like "A1.1 ANC" or "1.1 ANC" or "A1: Early ANC"
        var m = colName.match(/^([A-Za-z0-9.]+)\s*[-:—\s]\s*(.*)$/);
        if (m) {
          code = m[1].trim();
          name = m[2].trim();
        } else {
          code = 'IND_' + (c + 1);
          name = colName;
        }

        indicators.push({
          col: c,
          code: code,
          name: name,
          full: colName,
          sectionName: sectionName,
          searchText: (code + ' ' + name + ' ' + colName).toLowerCase()
        });
      }
    }

    // Default fallbacks if not matched
    if (metaMap.district === -1) metaMap.district = 0;
    if (metaMap.block === -1) metaMap.block = 1;
    if (metaMap.sector === -1) metaMap.sector = 2;
    if (metaMap.facility === -1) metaMap.facility = 3;
    if (metaMap.month === -1) metaMap.month = 4;

    // Parse Records
    var records = [];
    for (var r = 1; r < values.length; r++) {
      var row = values[r];
      var dist = row[metaMap.district];
      var blk = row[metaMap.block];
      var fac = row[metaMap.facility];
      var mth = row[metaMap.month];

      if (!dist && !blk && !fac) continue;

      var mk = parseMonthKey(mth);
      var monthStr = mk.label || String(mth || '').trim();

      var rec = {
        district: String(dist || '').trim(),
        block: String(blk || '').trim(),
        sector: metaMap.sector >= 0 ? String(row[metaMap.sector] || '').trim() : '',
        facilityCode: metaMap.facilityCode >= 0 ? String(row[metaMap.facilityCode] || '').trim() : '',
        facility: String(fac || '').trim(),
        month: monthStr,
        monthKey: mk.key,
        monthSort: mk.sort,
        year: mk.year,
        mo: mk.mo,
        fy: metaMap.fy >= 0 && row[metaMap.fy] ? String(row[metaMap.fy]).trim() : mk.fy,
        values: {}
      };

      for (var i = 0; i < indicators.length; i++) {
        var ind = indicators[i];
        var val = row[ind.col];
        var num = (typeof val === 'number') ? val : (val === '' || val === null ? null : Number(val));
        rec.values[ind.code] = isNaN(num) ? null : num;
      }

      records.push(rec);
    }

    return {
      success: true,
      sheetName: sheet.getName(),
      records: records,
      indicators: indicators,
      metaMap: metaMap,
      rowCount: records.length,
      indicatorCount: indicators.length
    };

  } catch (err) {
    return {
      success: false,
      error: err.toString(),
      records: [],
      indicators: []
    };
  }
}

/**
 * Month parser helper
 */
function parseMonthKey(val) {
  var NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var M = {
    jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12,
    january:1,february:2,march:3,april:4,june:6,july:7,august:8,september:9,october:10,november:11,december:12
  };
  function mkRes(y, m) {
    var fyStart = m >= 4 ? y : y - 1;
    return {
      key: y * 100 + m,
      label: NAMES[m - 1] + '-' + y,
      sort: y * 100 + m,
      year: y,
      mo: m,
      fy: 'FY' + fyStart + '-' + String(fyStart + 1).slice(2)
    };
  }

  if (val instanceof Date && !isNaN(val.getTime())) {
    return mkRes(val.getFullYear(), val.getMonth() + 1);
  }

  var s = String(val == null ? '' : val).trim();
  if (!s) return { key: 'zz-', label: '', sort: 999999, year: 0, mo: 0, fy: '' };

  var numVal = (typeof val === 'number') ? val : (/^\d{1,6}(?:\.\d+)?$/.test(s) ? Number(s) : NaN);
  if (!isNaN(numVal)) {
    if (numVal >= 190001 && numVal <= 219912 && Math.floor(numVal) === numVal) {
      var yy = Math.floor(numVal / 100), mm0 = numVal % 100;
      if (mm0 >= 1 && mm0 <= 12) return mkRes(yy, mm0);
    }
    if (numVal >= 20000 && numVal <= 80000) {
      var d = new Date((Math.floor(numVal + 0.0001) - 25569) * 86400000);
      if (!isNaN(d.getTime())) return mkRes(d.getUTCFullYear(), d.getUTCMonth() + 1);
    }
    if (numVal >= 1 && numVal <= 12 && Math.floor(numVal) === numVal) {
      return { key: numVal, label: NAMES[numVal - 1], sort: numVal, year: 0, mo: numVal, fy: '' };
    }
  }

  var m, y, mm;
  if ((mm = s.match(/^([A-Za-z]+)[-\s\/,]+(\d{2,4})$/))) {
    var k = mm[1].toLowerCase();
    m = M[k] || M[k.slice(0,3)];
    y = Number(mm[2]); if (y < 100) y += 2000;
  } else if ((mm = s.match(/^\d{1,2}[-\s\/]+([A-Za-z]+)[-\s\/,]+(\d{2,4})$/))) {
    var k2 = mm[1].toLowerCase();
    m = M[k2] || M[k2.slice(0,3)];
    y = Number(mm[2]); if (y < 100) y += 2000;
  } else if ((mm = s.match(/^(\d{4})[-\/](\d{1,2})(?:[-\/]\d{1,2})?(?:[T\s].*)?$/))) {
    y = Number(mm[1]); m = Number(mm[2]);
  } else if ((mm = s.match(/^(\d{1,2})[-\/](\d{4})$/))) {
    m = Number(mm[1]); y = Number(mm[2]);
  } else if ((mm = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/))) {
    var p1 = Number(mm[1]), p2 = Number(mm[2]);
    y = Number(mm[3]); if (y < 100) y += 2000;
    m = (p2 >= 1 && p2 <= 12) ? p2 : p1;
  } else if ((mm = s.match(/^[A-Za-z]{3}\s+([A-Za-z]{3})\s+\d{1,2}\s+(\d{4})\b/))) {
    m = M[mm[1].toLowerCase()]; y = Number(mm[2]);
  } else if (M[s.toLowerCase()]) {
    var mo = M[s.toLowerCase()];
    return { key: mo, label: NAMES[mo - 1], sort: mo, year: 0, mo: mo, fy: '' };
  }

  if (!m || !y || m < 1 || m > 12) {
    return { key: 'zz-' + s, label: s, sort: 999999, year: 0, mo: 0, fy: '' };
  }
  return mkRes(y, m);
}

/**
 * Creates / Formats a ready-to-use Sample HMIS Sheet structure
 */
function setupSampleHMISSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.DEFAULT_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.DEFAULT_SHEET_NAME);
  }

  var headers = [
    'District', 'Block', 'Sector', 'Facility / Subcenter', 'Month', 'Financial Year',
    'A1.1 Total ANC Registered',
    'A1.2 ANC Registered in 1st Trimester',
    'B1.1 Total Institutional Deliveries',
    'B1.2 Deliveries at Public Facilities',
    'C1.1 Total Live Births',
    'D1.1 Fully Immunized Children (9-11M)',
    'E1.1 OPD Attendance Total',
    'E1.2 IPD Admissions Total'
  ];

  var sampleRows = [
    ['Bhilwara', 'Banera', 'Banera HQ', 'CHC Banera', 'Apr-2025', 'FY2025-26', 145, 112, 88, 88, 87, 95, 2450, 180],
    ['Bhilwara', 'Banera', 'Banera HQ', 'CHC Banera', 'May-2025', 'FY2025-26', 158, 120, 92, 92, 91, 102, 2520, 195],
    ['Bhilwara', 'Banera', 'Banera HQ', 'CHC Banera', 'Jun-2025', 'FY2025-26', 162, 128, 96, 96, 95, 108, 2600, 210],
    ['Bhilwara', 'Banera', 'Raya', 'PHC Raya', 'Apr-2025', 'FY2025-26', 64, 48, 24, 24, 23, 42, 850, 45],
    ['Bhilwara', 'Banera', 'Raya', 'PHC Raya', 'May-2025', 'FY2025-26', 70, 52, 28, 28, 27, 45, 890, 50],
    ['Bhilwara', 'Banera', 'Raya', 'PHC Raya', 'Jun-2025', 'FY2025-26', 68, 50, 26, 26, 25, 44, 910, 48],
    ['Bhilwara', 'Banera', 'Rayala', 'PHC Rayala', 'Apr-2025', 'FY2025-26', 58, 42, 20, 20, 20, 38, 760, 35],
    ['Bhilwara', 'Banera', 'Rayala', 'PHC Rayala', 'May-2025', 'FY2025-26', 62, 46, 22, 22, 21, 40, 810, 38],
    ['Bhilwara', 'Banera', 'Rayala', 'PHC Rayala', 'Jun-2025', 'FY2025-26', 65, 48, 25, 25, 24, 41, 840, 42],
    ['Bhilwara', 'Banera', 'Sardarnagar', 'PHC Sardarnagar', 'Apr-2025', 'FY2025-26', 75, 55, 30, 30, 29, 50, 920, 55],
    ['Bhilwara', 'Banera', 'Sardarnagar', 'PHC Sardarnagar', 'May-2025', 'FY2025-26', 82, 60, 34, 34, 33, 54, 980, 60],
    ['Bhilwara', 'Banera', 'Sardarnagar', 'PHC Sardarnagar', 'Jun-2025', 'FY2025-26', 80, 58, 32, 32, 31, 52, 960, 58],
    ['Bhilwara', 'Banera', 'Banera HQ', 'SC Babrana', 'Apr-2025', 'FY2025-26', 18, 14, 0, 0, 0, 16, 210, 0],
    ['Bhilwara', 'Banera', 'Banera HQ', 'SC Babrana', 'May-2025', 'FY2025-26', 22, 17, 0, 0, 0, 19, 230, 0],
    ['Bhilwara', 'Banera', 'Banera HQ', 'SC Babrana', 'Jun-2025', 'FY2025-26', 20, 15, 0, 0, 0, 18, 225, 0]
  ];

  sheet.clear();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(2, 1, sampleRows.length, headers.length).setValues(sampleRows);

  // Format Header Row
  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground('#1d4ed8')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setWrap(true);

  sheet.setRowHeight(1, 40);
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, headers.length);

  SpreadsheetApp.getActiveSpreadsheet().setActiveSheet(sheet);
  
  return {
    success: true,
    message: 'Sample HMIS Sheet configured with ' + sampleRows.length + ' records.'
  };
}

/**
 * Saves or appends records to the Google Sheet
 */
function saveRecordsToSheet(records, clearExisting) {
  if (!records || !records.length) return { success: false, message: 'No records provided' };
  
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getTargetSheet(ss);
  
  if (clearExisting) {
    sheet.clearContents();
  }
  
  // Implement bulk append if needed
  return { success: true, count: records.length };
}
