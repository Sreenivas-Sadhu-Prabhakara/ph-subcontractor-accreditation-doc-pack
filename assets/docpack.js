/* PH subcontractor accreditation doc-pack — pure logic, no DOM, no network.
   Dates are calendar dates as "YYYY-MM-DD" strings, computed in UTC day numbers so time
   zones and DST never shift an expiry. Works as a browser global and a CommonJS module. */
(function (root) {
  "use strict";

  var DAY_MS = 86400000;
  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  // ---------- dates ----------
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function daysInMonth(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function pad(n, w) { return String(n).padStart(w, "0"); }
  function parseISO(s) {
    var m = ISO_RE.exec(String(s == null ? "" : s).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }
  function fmtISO(p) { return pad(p.y, 4) + "-" + pad(p.m, 2) + "-" + pad(p.d, 2); }
  function dayNum(p) { return Math.round(Date.UTC(p.y, p.m - 1, p.d) / DAY_MS); }
  function fromDayNum(n) { var dt = new Date(n * DAY_MS); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; }
  function isDate(s) { return parseISO(s) !== null; }
  function addDays(iso, n) { var p = parseISO(iso); return p ? fmtISO(fromDayNum(dayNum(p) + n)) : null; }
  // Calendar months; the day is clamped to the end of a shorter month (31 Jan + 1 = 28/29 Feb).
  function addMonths(iso, n) {
    var p = parseISO(iso);
    if (!p) return null;
    var t = p.y * 12 + (p.m - 1) + n, y = Math.floor(t / 12), m = (t % 12) + 1;
    return fmtISO({ y: y, m: m, d: Math.min(p.d, daysInMonth(y, m)) });
  }
  function daysBetween(a, b) { var pa = parseISO(a), pb = parseISO(b); return pa && pb ? dayNum(pb) - dayNum(pa) : null; }
  function todayISO(date) { var d = date || new Date(); return fmtISO({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }); }

  // ---------- requirement catalogue ----------
  // validity.kind: "none" (no expiry), "months" (valid N months from issue), "yearEnd" (valid to
  // 31 Dec of the year issued), "manual" (read the expiry off the document). Every default
  // period is a user-editable starting point — check current rules and the document itself.
  var ENTITY = { sole: "Sole proprietorship (DTI)", corp: "Corporation / OPC / partnership (SEC)" };
  var TYPES = [
    { id: "dti-bn", group: "Registration", name: "DTI Business Name Registration certificate", issuer: "Department of Trade and Industry (DTI)",
      basis: "Business Name Law (Act No. 3883, as amended)", entity: "sole", validity: { kind: "months", months: 60 }, core: true, reg: "DTI BN no.",
      hint: "For sole proprietorships. Default validity 5 years from registration — check the date printed on your certificate." },
    { id: "sec-reg", group: "Registration", name: "SEC Certificate of Incorporation / Registration", issuer: "Securities and Exchange Commission (SEC)",
      basis: "Revised Corporation Code (RA 11232)", entity: "corp", validity: { kind: "none" }, core: true, reg: "SEC reg. no.",
      hint: "For corporations, One Person Corporations and partnerships." },
    { id: "sec-gis", group: "Registration", name: "SEC General Information Sheet (latest, received copy)", issuer: "SEC",
      basis: "Revised Corporation Code (RA 11232)", entity: "corp", validity: { kind: "months", months: 12 }, core: true,
      hint: "Filed every year. Treated as current for 12 months from filing." },
    { id: "bir-2303", group: "Tax & financial", name: "BIR Certificate of Registration (BIR Form 2303)", issuer: "Bureau of Internal Revenue (BIR)",
      basis: "National Internal Revenue Code (NIRC), as amended", entity: "all", validity: { kind: "none" }, core: true, reg: "TIN",
      hint: "Shows your TIN, registered address, line of business and VAT / non-VAT status. Update it with BIR Form 1905 when any of these change." },
    { id: "mayors-permit", group: "Permits", name: "Mayor's / Business Permit", issuer: "City or municipal BPLO",
      basis: "Local Government Code of 1991 (RA 7160)", entity: "all", validity: { kind: "yearEnd" }, core: true, reg: "Business permit no.",
      hint: "Most LGUs renew in January for the calendar year — check your LGU's deadline." },
    { id: "brgy-clearance", group: "Permits", name: "Barangay Business Clearance", issuer: "Barangay hall",
      basis: "Local Government Code of 1991 (RA 7160)", entity: "all", validity: { kind: "yearEnd" }, core: true,
      hint: "Needed before the mayor's permit; renewed yearly." },
    { id: "fsic", group: "Safety & environment", name: "Fire Safety Inspection Certificate (FSIC)", issuer: "Bureau of Fire Protection (BFP)",
      basis: "Fire Code of the Philippines (RA 9514)", entity: "all", validity: { kind: "months", months: 12 }, core: true,
      hint: "Usually issued with the business permit renewal. Use the validity printed on the certificate." },
    { id: "itr", group: "Tax & financial", name: "Latest annual Income Tax Return (BIR Form 1701 / 1702) with proof of filing", issuer: "BIR",
      basis: "National Internal Revenue Code (NIRC), as amended", entity: "all", validity: { kind: "months", months: 12 }, core: true,
      hint: "Treated as current for 12 months after filing, until the next year's return replaces it." },
    { id: "afs", group: "Tax & financial", name: "Latest Audited Financial Statements (received copy)", issuer: "Independent CPA; filed with BIR / SEC",
      basis: "NIRC, as amended; Revised Corporation Code (RA 11232)", entity: "all", validity: { kind: "months", months: 12 }, core: true,
      hint: "Buyers usually ask for the latest year, stamped received." },
    { id: "bank-cert", group: "Tax & financial", name: "Bank certificate / bank reference", issuer: "Your bank",
      basis: "Buyer requirement (no statute)", entity: "all", validity: { kind: "months", months: 6 }, core: false,
      hint: "Buyers set their own age limit; default 6 months — adjust to the buyer's form." },
    { id: "sss", group: "Labour & social", name: "SSS employer registration / certificate of remittance", issuer: "Social Security System (SSS)",
      basis: "Social Security Act of 2018 (RA 11199)", entity: "all", validity: { kind: "manual" }, core: false,
      hint: "Enter an expiry only if the certificate states one." },
    { id: "philhealth", group: "Labour & social", name: "PhilHealth employer registration / certificate of contribution", issuer: "PhilHealth",
      basis: "Universal Health Care Act (RA 11223)", entity: "all", validity: { kind: "manual" }, core: false,
      hint: "Enter an expiry only if the certificate states one." },
    { id: "pagibig", group: "Labour & social", name: "Pag-IBIG Fund employer registration / certificate of remittance", issuer: "Home Development Mutual Fund (Pag-IBIG)",
      basis: "Home Development Mutual Fund Law of 2009 (RA 9679)", entity: "all", validity: { kind: "manual" }, core: false,
      hint: "Enter an expiry only if the certificate states one." },
    { id: "dole-osh", group: "Labour & social", name: "DOLE establishment registration (OSH Standards Rule 1020)", issuer: "DOLE regional office",
      basis: "Occupational Safety and Health Standards; OSH Law (RA 11058)", entity: "all", validity: { kind: "none" }, core: false,
      hint: "Registration of the establishment with DOLE." },
    { id: "dole-174", group: "Labour & social", name: "DOLE contractor registration (D.O. 174, s. 2017)", issuer: "DOLE regional office",
      basis: "Labor Code (contracting provisions); DOLE Department Order No. 174, Series of 2017", entity: "all", validity: { kind: "months", months: 24 }, core: false,
      hint: "Only if you deploy your workers at the buyer's premises under a contracting arrangement. Default 2-year validity — check current rules." },
    { id: "ecc", group: "Safety & environment", name: "DENR ECC or Certificate of Non-Coverage (CNC)", issuer: "DENR Environmental Management Bureau",
      basis: "Philippine Environmental Impact Statement System (PD 1586)", entity: "all", validity: { kind: "none" }, core: false,
      hint: "Some buyers ask for proof the facility is covered or not covered." },
    { id: "denr-pto", group: "Safety & environment", name: "DENR-EMB Permit to Operate (air pollution source, e.g. generator set)", issuer: "DENR Environmental Management Bureau",
      basis: "Philippine Clean Air Act of 1999 (RA 8749)", entity: "all", validity: { kind: "manual" }, core: false,
      hint: "Use the validity printed on the permit." },
    { id: "iso9001", group: "Quality", name: "ISO 9001 certificate", issuer: "Accredited certification body",
      basis: "ISO 9001:2015 (3-year certificate cycle with surveillance audits)", entity: "all", validity: { kind: "manual" }, core: false, cert: true,
      hint: "Enter the expiry printed on the certificate; also keep the latest surveillance audit report." },
    { id: "iso14001", group: "Quality", name: "ISO 14001 certificate", issuer: "Accredited certification body",
      basis: "ISO 14001:2015", entity: "all", validity: { kind: "manual" }, core: false, cert: true,
      hint: "Enter the expiry printed on the certificate." },
    { id: "capability", group: "Profile", name: "Capability statement / company profile", issuer: "Your company (generate it below)",
      basis: "Buyer requirement (no statute)", entity: "all", validity: { kind: "months", months: 12 }, core: true,
      hint: "Generate it in the Capability profile section; refresh at least yearly or when machines change." }
  ];
  var KINDS = { none: "No expiry", months: "Valid N months from issue", yearEnd: "Valid to 31 Dec of year issued", manual: "Read expiry off the document" };

  // Typical starting lists; the buyer's own accreditation form always wins.
  var PRESETS = {
    oem: { label: "Large OEM / private buyer", types: ["dti-bn", "sec-reg", "sec-gis", "bir-2303", "mayors-permit", "brgy-clearance", "itr", "afs", "bank-cert", "capability"] },
    peza: { label: "PEZA-registered exporter", types: ["dti-bn", "sec-reg", "sec-gis", "bir-2303", "mayors-permit", "brgy-clearance", "fsic", "itr", "afs", "sss", "philhealth", "pagibig", "dole-osh", "iso9001", "capability"] },
    blank: { label: "Start empty", types: [] }
  };

  function allTypes(st) { return TYPES.concat((st && st.custom) || []); }
  function typeById(st, id) { return allTypes(st).find(function (t) { return t.id === id; }) || null; }
  function appliesTo(t, entity) { return !t || t.entity === "all" || !t.entity || !entity || t.entity === entity; }

  // The type's validity after the user's override (st.rules[id] = {kind, months}).
  function validityOf(st, t) {
    var o = st && st.rules && st.rules[t.id];
    var v = Object.assign({}, t.validity, o || {});
    if (v.kind === "months") v.months = Math.max(1, Math.min(240, parseInt(v.months, 10) || (t.validity.months || 12)));
    return v;
  }

  // ---------- records ----------
  // Latest record of a type by issue date (ties: the one recorded last).
  function currentRecord(st, typeId) {
    var best = null;
    (st.records || []).forEach(function (r) {
      if (r.type !== typeId || !isDate(r.issued)) return;
      if (!best || r.issued >= best.issued) best = r;
    });
    return best;
  }

  // Last day the record is valid (inclusive), or null for "no expiry", or undefined when the
  // rule is "manual" and no expiry was entered. An explicit expiry on the record always wins.
  function validUntil(st, rec) {
    if (!rec) return undefined;
    if (isDate(rec.expiry)) return rec.expiry;
    var t = typeById(st, rec.type);
    if (!t) return undefined;
    var v = validityOf(st, t);
    if (v.kind === "none") return null;
    if (v.kind === "yearEnd") return isDate(rec.issued) ? rec.issued.slice(0, 4) + "-12-31" : undefined;
    if (v.kind === "months") return isDate(rec.issued) ? addDays(addMonths(rec.issued, v.months), -1) : undefined;
    return undefined;
  }

  var STATUS = {
    expired: { label: "Expired", rank: 0, ok: false },
    missing: { label: "Missing", rank: 1, ok: false },
    unknown: { label: "Expiry not entered", rank: 2, ok: false },
    expiring: { label: "Expiring soon", rank: 3, ok: true },
    valid: { label: "Valid", rank: 4, ok: true },
    permanent: { label: "Valid · no expiry", rank: 5, ok: true },
    na: { label: "Not applicable", rank: 6, ok: true }
  };

  // Status of a document type on `onDate`. A document valid until today is still usable today.
  function statusOf(st, typeId, onDate, windowDays) {
    var t = typeById(st, typeId);
    var w = Math.max(0, windowDays | 0);
    var rec = currentRecord(st, typeId);
    var until = validUntil(st, rec), left = null, code;
    if ((st.na && st.na[typeId]) || !appliesTo(t, st.settings && st.settings.entity)) code = "na";
    else if (!rec) code = "missing";
    else if (until === undefined) code = "unknown";
    else if (until === null) code = "permanent";
    else {
      left = daysBetween(onDate, until);
      code = left < 0 ? "expired" : left <= w ? "expiring" : "valid";
    }
    return { code: code, label: STATUS[code].label, ok: STATUS[code].ok, rec: rec, until: until == null ? null : until, daysLeft: left };
  }

  // Types shown on the dashboard: applicable, not marked N/A, and either core, already on
  // file, or asked for by at least one buyer.
  function trackedTypes(st) {
    var asked = {};
    (st.buyers || []).forEach(function (b) { (b.required || []).forEach(function (id) { asked[id] = true; }); });
    return allTypes(st).filter(function (t) {
      if (!appliesTo(t, st.settings && st.settings.entity) || (st.na && st.na[t.id])) return false;
      return t.core || asked[t.id] || !!currentRecord(st, t.id) || t.custom;
    });
  }

  function summarize(st, today, windowDays) {
    var out = { total: 0 };
    Object.keys(STATUS).forEach(function (k) { out[k] = 0; });
    trackedTypes(st).forEach(function (t) { out[statusOf(st, t.id, today, windowDays).code]++; out.total++; });
    return out;
  }

  function sortByUrgency(st, types, today, windowDays) {
    return types.map(function (t) { return { t: t, s: statusOf(st, t.id, today, windowDays) }; })
      .sort(function (a, b) {
        var r = STATUS[a.s.code].rank - STATUS[b.s.code].rank;
        if (r) return r;
        var da = a.s.until || "9999-99-99", db = b.s.until || "9999-99-99";
        return da !== db ? (da < db ? -1 : 1) : a.t.name.localeCompare(b.t.name);
      });
  }

  // ---------- buyer readiness ----------
  // Checks every required document on the submission date, and that it stays valid for
  // `coverDays` after it (buyers often refuse papers that lapse during evaluation).
  function readiness(st, buyer, today) {
    var on = isDate(buyer.deadline) && buyer.deadline > today ? buyer.deadline : today;
    var cover = Math.max(0, parseInt(buyer.coverDays, 10) || 0);
    var mustLast = addDays(on, cover);
    var items = [];
    (buyer.required || []).forEach(function (id) {
      var t = typeById(st, id);
      if (!t || !appliesTo(t, st.settings && st.settings.entity)) return; // e.g. DTI line for a corporation
      var s = statusOf(st, id, on, 0), code = s.code, note = "";
      if (code === "na") { code = "missing"; note = "Marked not applicable, but this buyer asks for it."; }
      if (code === "expiring" || code === "valid") {
        if (s.until < mustLast) { code = "lapses"; note = "Lapses " + s.until + ", before " + mustLast + " — renew first."; }
        else code = "ok";
      }
      if (code === "permanent") code = "ok";
      if (code === "expired") note = "Expired " + s.until + ".";
      if (code === "unknown") note = "Enter the expiry printed on the document.";
      items.push({ type: t, code: code, until: s.until, rec: s.rec, note: note });
    });
    var ready = items.filter(function (i) { return i.code === "ok"; }).length;
    return { checkedOn: on, mustLastUntil: mustLast, items: items, ready: ready, total: items.length,
      percent: items.length ? Math.floor(ready * 100 / items.length) : 0, complete: items.length > 0 && ready === items.length };
  }

  // ---------- validation ----------
  function validateRecord(rec, today) {
    var errs = [];
    if (!rec.type) errs.push("Pick a document type.");
    if (!isDate(rec.issued)) errs.push("Issue / filing date must be a real date.");
    else if (today && rec.issued > today) errs.push("Issue date cannot be in the future.");
    if (String(rec.expiry || "").trim()) {
      if (!isDate(rec.expiry)) errs.push("Expiry must be a real date or left blank.");
      else if (isDate(rec.issued) && rec.expiry < rec.issued) errs.push("Expiry cannot be before the issue date.");
    }
    return errs;
  }
  function validateBuyer(b) {
    var errs = [];
    if (!String(b.name || "").trim()) errs.push("Buyer name is required.");
    if (String(b.deadline || "").trim() && !isDate(b.deadline)) errs.push("Submission date must be a real date.");
    var c = String(b.coverDays == null ? "" : b.coverDays).trim();
    if (c && (!/^\d+$/.test(c) || +c > 730)) errs.push("Days the papers must stay valid must be a whole number from 0 to 730.");
    if (!(b.required || []).length) errs.push("Tick at least one required document.");
    return errs;
  }
  function validateCustomType(t, st) {
    var errs = [];
    var name = String(t.name || "").trim();
    if (!name) errs.push("Document name is required.");
    else if (allTypes(st).some(function (o) { return o.id !== t.id && o.name.toLowerCase() === name.toLowerCase(); })) errs.push("That document is already in the list.");
    if (!KINDS[t.validity && t.validity.kind]) errs.push("Pick how this document expires.");
    else if (t.validity.kind === "months" && !(parseInt(t.validity.months, 10) >= 1 && parseInt(t.validity.months, 10) <= 240)) errs.push("Validity must be 1 to 240 months.");
    return errs;
  }

  // ---------- capability statement ----------
  // "CNC lathe | Mazak QT-200 | 2 | Ø300 × 500 mm" per line -> rows. Qty defaults to 1.
  function parseMachines(text) {
    var rows = [], errors = [];
    String(text || "").split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var p = line.split("|").map(function (x) { return x.trim(); });
      var qty = p[2] === undefined || p[2] === "" ? 1 : (/^\d+$/.test(p[2]) ? parseInt(p[2], 10) : NaN);
      if (!p[0]) errors.push("Line " + (i + 1) + ": machine name is missing.");
      else if (!(qty >= 1 && qty <= 999)) errors.push("Line " + (i + 1) + ": quantity \"" + p[2] + "\" must be a whole number 1–999.");
      else rows.push({ name: p[0], model: p[1] || "", qty: qty, capacity: p.slice(3).join(" | ") });
    });
    return { rows: rows, errors: errors };
  }
  function listLines(text) { return String(text || "").split(/\r?\n|;/).map(function (x) { return x.trim(); }).filter(Boolean); }

  // Everything the one-page statement shows. Certifications and registrations come from
  // documents that are valid today, so the profile never advertises a lapsed certificate.
  function capabilityModel(st, today) {
    var p = st.profile || {};
    var m = parseMachines(p.machines);
    var certs = [], regs = [], warnings = m.errors.slice();
    allTypes(st).forEach(function (t) {
      var s = statusOf(st, t.id, today, 0);
      var live = s.code === "valid" || s.code === "expiring" || s.code === "permanent";
      if (t.cert && s.rec) {
        if (live) certs.push({ name: t.name.replace(/ certificate$/, ""), number: s.rec.number || "", until: s.until, issuer: s.rec.issuer || "" });
        else warnings.push(t.name + " is " + s.label.toLowerCase() + " — left off the statement.");
      }
      if (t.reg && p.showRegs && live && s.rec && s.rec.number) regs.push({ label: t.reg, number: s.rec.number });
    });
    listLines(p.otherCerts).forEach(function (c) { certs.push({ name: c, number: "", until: null, issuer: "" }); });
    var machineCount = m.rows.reduce(function (a, r) { return a + r.qty; }, 0);
    var facts = [["Established", p.founded], ["Employees", p.employees], ["Shop floor", p.floorArea], ["Shifts", p.shifts],
      ["Machines", machineCount ? String(machineCount) : ""]].filter(function (f) { return String(f[1] || "").trim(); });
    if (!String(p.company || "").trim()) warnings.push("Company name is empty.");
    if (m.rows.length > 14) warnings.push("More than 14 machine lines may not fit on one page — group similar machines.");
    var words = String(p.summary || "").trim().split(/\s+/).filter(Boolean).length;
    if (words > 90) warnings.push("Summary is " + words + " words; keep it under 90 to fit one page.");
    return {
      company: String(p.company || "").trim(), tagline: String(p.tagline || "").trim(), summary: String(p.summary || "").trim(),
      address: String(p.address || "").trim(),
      contact: [p.contactName, p.phone, p.email, p.website].map(function (x) { return String(x || "").trim(); }).filter(Boolean),
      facts: facts, processes: listLines(p.processes), materials: listLines(p.materials), quality: listLines(p.quality),
      industries: listLines(p.industries), machines: m.rows, certifications: certs, registrations: regs,
      asOf: today, warnings: warnings
    };
  }

  // ---------- ICS (RFC 5545) ----------
  function icsEscape(s) {
    return String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
  }
  function utf8Len(ch) { var c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
  // Fold content lines at 75 octets (RFC 5545 3.1) without splitting a UTF-8 character.
  function icsFold(line) {
    var out = [], cur = "", n = 0;
    for (var ch of line) {
      var l = utf8Len(ch);
      if (n + l > 75) { out.push(cur); cur = " "; n = 1; }
      cur += ch; n += l;
    }
    out.push(cur);
    return out.join("\r\n");
  }
  function compact(iso) { return iso.replace(/-/g, ""); }
  function stamp(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1, 2) + pad(d.getUTCDate(), 2) + "T" +
      pad(d.getUTCHours(), 2) + pad(d.getUTCMinutes(), 2) + pad(d.getUTCSeconds(), 2) + "Z";
  }
  // One all-day event per expiring document on its last valid day, with a reminder
  // `windowDays` before. UID is stable per record so re-importing updates, not duplicates.
  function buildICS(st, opts) {
    var o = opts || {}, w = Math.max(0, o.windowDays | 0), now = o.now || new Date();
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Open MSME//PH Accreditation Doc-Pack//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "X-WR-CALNAME:" + icsEscape(o.calName || "Accreditation document expiries")];
    var count = 0;
    trackedTypes(st).forEach(function (t) {
      var s = statusOf(st, t.id, o.today || todayISO(now), w);
      if (!s.until || ["valid", "expiring", "expired"].indexOf(s.code) < 0) return;
      L.push("BEGIN:VEVENT", "UID:" + icsEscape(s.rec.id + "-" + compact(s.until)) + "@openmsme-ph-docpack", "DTSTAMP:" + stamp(now),
        "DTSTART;VALUE=DATE:" + compact(s.until), "DTEND;VALUE=DATE:" + compact(addDays(s.until, 1)),
        "SUMMARY:" + icsEscape("Expires: " + t.name),
        "DESCRIPTION:" + icsEscape([s.rec.number ? "No. " + s.rec.number : "", "Issuer: " + (s.rec.issuer || t.issuer), "Issued: " + s.rec.issued, "Rule: " + t.basis].filter(Boolean).join("\n")),
        "TRANSP:TRANSPARENT");
      if (w > 0) L.push("BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P" + w + "D", "DESCRIPTION:" + icsEscape("Renew within " + w + " days: " + t.name), "END:VALARM");
      L.push("END:VEVENT");
      count++;
    });
    L.push("END:VCALENDAR");
    return { text: L.map(icsFold).join("\r\n") + "\r\n", count: count };
  }

  // ---------- CSV (RFC 4180) ----------
  function csvCell(v) {
    var s = String(v == null ? "" : v);
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"; }
  function vaultCSV(st, today, windowDays) {
    var rows = [["document", "group", "status", "number", "issuer", "issued", "valid_until", "days_left", "rule", "files"]];
    sortByUrgency(st, trackedTypes(st), today, windowDays).forEach(function (x) {
      var r = x.s.rec || {};
      rows.push([x.t.name, x.t.group, x.s.label, r.number, r.issuer, r.issued, x.s.until || "", x.s.daysLeft == null ? "" : x.s.daysLeft,
        x.t.basis, (r.attachments || []).map(function (a) { return a.name; }).join("; ")]);
    });
    return toCSV(rows);
  }

  // ---------- state ----------
  function makeId() {
    var c = root.crypto;
    if (c && c.randomUUID) return c.randomUUID();
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function blankState() {
    return { settings: { windowDays: 60, entity: "corp" }, rules: {}, na: {}, custom: [], records: [], buyers: [], profile: { showRegs: true } };
  }
  // Fill gaps in a loaded or restored state; throws when it is not this tool's shape.
  function normalizeState(s) {
    if (!s || typeof s !== "object" || !Array.isArray(s.records) || !Array.isArray(s.buyers)) throw new Error("format");
    var b = blankState();
    var out = {
      settings: Object.assign(b.settings, s.settings), rules: Object.assign({}, s.rules), na: Object.assign({}, s.na),
      custom: Array.isArray(s.custom) ? s.custom : [], records: s.records, buyers: s.buyers, profile: Object.assign(b.profile, s.profile)
    };
    if (!ENTITY[out.settings.entity]) out.settings.entity = "corp";
    out.custom.forEach(function (t) { t.custom = true; t.entity = "all"; if (!t.group) t.group = "Custom"; });
    return out;
  }

  var api = {
    parseISO: parseISO, isDate: isDate, addDays: addDays, addMonths: addMonths, daysBetween: daysBetween, todayISO: todayISO,
    ENTITY: ENTITY, TYPES: TYPES, KINDS: KINDS, PRESETS: PRESETS, STATUS: STATUS,
    allTypes: allTypes, typeById: typeById, appliesTo: appliesTo, validityOf: validityOf,
    currentRecord: currentRecord, validUntil: validUntil, statusOf: statusOf, trackedTypes: trackedTypes,
    summarize: summarize, sortByUrgency: sortByUrgency, readiness: readiness,
    validateRecord: validateRecord, validateBuyer: validateBuyer, validateCustomType: validateCustomType,
    parseMachines: parseMachines, listLines: listLines, capabilityModel: capabilityModel,
    icsEscape: icsEscape, icsFold: icsFold, buildICS: buildICS, toCSV: toCSV, vaultCSV: vaultCSV,
    makeId: makeId, blankState: blankState, normalizeState: normalizeState
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DocPack = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
