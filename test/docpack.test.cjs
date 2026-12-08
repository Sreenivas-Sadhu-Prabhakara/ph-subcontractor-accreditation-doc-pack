"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../assets/docpack.js");

function st(over) { return Object.assign(D.blankState(), over); }
function rec(type, issued, extra) {
  return Object.assign({ id: D.makeId(), type, issued, expiry: "", number: "", issuer: "", attachments: [] }, extra);
}

test("dates: validity, leap years, month clamping", () => {
  assert.equal(D.isDate("2024-02-29"), true);
  assert.equal(D.isDate("2025-02-29"), false);
  assert.equal(D.addDays("2025-12-31", 1), "2026-01-01");
  assert.equal(D.addMonths("2024-01-31", 1), "2024-02-29");
  assert.equal(D.addMonths("2025-08-31", 6), "2026-02-28");
  assert.equal(D.daysBetween("2026-01-10", "2026-01-01"), -9);
});

test("catalogue ids are unique and every type has a basis and a known validity kind", () => {
  const ids = D.TYPES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  D.TYPES.forEach((t) => {
    assert.ok(t.basis, t.id);
    assert.ok(D.KINDS[t.validity.kind], t.id);
  });
  Object.values(D.PRESETS).forEach((p) => p.types.forEach((id) => assert.ok(D.typeById(st(), id), id)));
});

test("validUntil per rule: months (day before anniversary), year end, none, manual", () => {
  const s = st();
  assert.equal(D.validUntil(s, rec("dti-bn", "2022-03-15")), "2027-03-14"); // 60 months
  assert.equal(D.validUntil(s, rec("mayors-permit", "2026-01-20")), "2026-12-31");
  assert.equal(D.validUntil(s, rec("bir-2303", "2019-05-02")), null);
  assert.equal(D.validUntil(s, rec("iso9001", "2024-06-01")), undefined);
  assert.equal(D.validUntil(s, rec("iso9001", "2024-06-01", { expiry: "2027-05-31" })), "2027-05-31");
  // explicit expiry beats the rule
  assert.equal(D.validUntil(s, rec("mayors-permit", "2026-01-20", { expiry: "2026-06-30" })), "2026-06-30");
});

test("user rule overrides change the computed expiry and are clamped", () => {
  const s = st({ rules: { "bank-cert": { months: 3 }, fsic: { kind: "manual" } } });
  assert.equal(D.validUntil(s, rec("bank-cert", "2026-01-10")), "2026-04-09");
  assert.equal(D.validUntil(s, rec("fsic", "2026-01-10")), undefined);
  assert.equal(D.validityOf(st({ rules: { "bank-cert": { months: 9999 } } }), D.typeById(st(), "bank-cert")).months, 240);
});

test("latest record wins; renewal replaces the old permit", () => {
  const s = st({ records: [rec("mayors-permit", "2025-01-15"), rec("mayors-permit", "2026-01-18", { number: "BP-26" }), rec("mayors-permit", "2024-01-10")] });
  assert.equal(D.currentRecord(s, "mayors-permit").number, "BP-26");
  assert.equal(D.statusOf(s, "mayors-permit", "2026-03-01", 30).code, "valid");
});

test("status ladder: valid, expiring, last day, expired, missing, unknown, permanent", () => {
  const s = st({ records: [rec("mayors-permit", "2026-01-18"), rec("iso9001", "2025-01-01"), rec("bir-2303", "2018-02-02")] });
  assert.equal(D.statusOf(s, "mayors-permit", "2026-06-01", 60).code, "valid");
  assert.equal(D.statusOf(s, "mayors-permit", "2026-11-15", 60).code, "expiring");
  const last = D.statusOf(s, "mayors-permit", "2026-12-31", 60);
  assert.equal(last.code, "expiring");
  assert.equal(last.daysLeft, 0);
  const late = D.statusOf(s, "mayors-permit", "2027-01-01", 60);
  assert.equal(late.code, "expired");
  assert.equal(late.ok, false);
  assert.equal(D.statusOf(s, "fsic", "2026-06-01", 60).code, "missing");
  assert.equal(D.statusOf(s, "iso9001", "2026-06-01", 60).code, "unknown");
  assert.equal(D.statusOf(s, "bir-2303", "2026-06-01", 60).code, "permanent");
});

test("entity type and N/A flags decide what applies", () => {
  const corp = st();
  assert.equal(D.statusOf(corp, "dti-bn", "2026-01-01", 30).code, "na");
  assert.equal(D.statusOf(corp, "sec-reg", "2026-01-01", 30).code, "missing");
  const sole = st({ settings: { windowDays: 30, entity: "sole" } });
  assert.equal(D.statusOf(sole, "sec-gis", "2026-01-01", 30).code, "na");
  const ids = D.trackedTypes(sole).map((t) => t.id);
  assert.ok(ids.includes("dti-bn") && !ids.includes("sec-reg"));
  assert.ok(!ids.includes("iso9001")); // optional and not asked for
  const na = st({ na: { fsic: true } });
  assert.ok(!D.trackedTypes(na).map((t) => t.id).includes("fsic"));
});

test("optional types become tracked when a buyer asks or a record exists", () => {
  const s = st({ buyers: [{ id: "b", name: "X", required: ["iso9001"] }], records: [rec("sss", "2025-05-05")] });
  const ids = D.trackedTypes(s).map((t) => t.id);
  assert.ok(ids.includes("iso9001") && ids.includes("sss"));
  const sum = D.summarize(s, "2026-01-01", 30);
  assert.equal(sum.total, ids.length);
  assert.equal(sum.unknown, 1); // sss with no expiry entered
});

test("readiness checks the submission date and the cover period", () => {
  const s = st({ records: [
    rec("sec-reg", "2015-04-01"), rec("bir-2303", "2015-05-01"),
    rec("mayors-permit", "2026-01-15"), rec("iso9001", "2024-01-01", { expiry: "2026-12-01" })
  ] });
  const b = { name: "Acme PEZA", deadline: "2026-11-01", coverDays: 60, required: ["dti-bn", "sec-reg", "bir-2303", "mayors-permit", "iso9001", "fsic"] };
  const r = D.readiness(s, b, "2026-10-01");
  assert.equal(r.checkedOn, "2026-11-01");
  assert.equal(r.mustLastUntil, "2026-12-31");
  const by = Object.fromEntries(r.items.map((i) => [i.type.id, i.code]));
  assert.equal(by["dti-bn"], undefined); // not for a corporation
  assert.equal(by["sec-reg"], "ok");
  assert.equal(by["mayors-permit"], "ok"); // valid to 31 Dec, exactly covers
  assert.equal(by["iso9001"], "lapses");
  assert.equal(by["fsic"], "missing");
  assert.equal(r.total, 5);
  assert.equal(r.ready, 3);
  assert.equal(r.percent, 60);
  assert.equal(r.complete, false);
});

test("readiness: past deadline uses today; expired and N/A-but-asked are blockers", () => {
  const s = st({ na: { fsic: true }, records: [rec("mayors-permit", "2025-01-15")] });
  const r = D.readiness(s, { name: "B", deadline: "2020-01-01", coverDays: "", required: ["mayors-permit", "fsic"] }, "2026-02-01");
  assert.equal(r.checkedOn, "2026-02-01");
  assert.equal(r.items[0].code, "expired");
  assert.equal(r.items[1].code, "missing");
  assert.match(r.items[1].note, /not applicable/);
  assert.equal(r.percent, 0);
  const done = D.readiness(st({ records: [rec("bir-2303", "2015-01-01")] }), { name: "C", required: ["bir-2303"] }, "2026-02-01");
  assert.equal(done.complete, true);
  assert.equal(done.percent, 100);
});

test("record, buyer and custom-type validation", () => {
  assert.deepEqual(D.validateRecord(rec("fsic", "2026-01-01"), "2026-02-01"), []);
  assert.equal(D.validateRecord(rec("fsic", "2026-03-01"), "2026-02-01").length, 1);
  assert.equal(D.validateRecord(rec("fsic", "2026-01-01", { expiry: "2025-12-31" }), "2026-02-01").length, 1);
  assert.equal(D.validateRecord(rec("fsic", "2026-02-30"), "2026-03-01").length, 1);
  assert.deepEqual(D.validateBuyer({ name: "X", deadline: "", coverDays: "30", required: ["fsic"] }), []);
  assert.equal(D.validateBuyer({ name: "", coverDays: "1.5", required: [] }).length, 3);
  assert.equal(D.validateCustomType({ name: "Mayor's / Business Permit", validity: { kind: "none" } }, st()).length, 1);
  assert.equal(D.validateCustomType({ name: "IATF 16949 certificate", validity: { kind: "months", months: "0" } }, st()).length, 1);
  assert.deepEqual(D.validateCustomType({ name: "IATF 16949 certificate", validity: { kind: "manual" } }, st()), []);
});

test("custom document types work end to end", () => {
  const s = D.normalizeState({ records: [], buyers: [], custom: [{ id: "c1", name: "Buyer supplier code of conduct (signed)", validity: { kind: "months", months: 12 } }] });
  s.records.push(rec("c1", "2026-01-01"));
  assert.equal(D.statusOf(s, "c1", "2026-06-01", 30).until, "2026-12-31");
  assert.ok(D.trackedTypes(s).some((t) => t.id === "c1"));
});

test("parseMachines reads pipe-separated lines and reports bad quantities", () => {
  const m = D.parseMachines("CNC lathe | Mazak QT-200 | 2 | Ø300 × 500 mm\n\nRadial drill\nVMC | Haas VF-2 | two\nMIG welder | | 3 | 350 A | 3-phase");
  assert.equal(m.rows.length, 3);
  assert.deepEqual(m.rows[0], { name: "CNC lathe", model: "Mazak QT-200", qty: 2, capacity: "Ø300 × 500 mm" });
  assert.equal(m.rows[1].qty, 1);
  assert.equal(m.rows[2].capacity, "350 A | 3-phase");
  assert.equal(m.errors.length, 1);
  assert.match(m.errors[0], /Line 4/);
});

test("capability model lists only live certifications and opted-in registrations", () => {
  const s = st({
    records: [
      rec("iso9001", "2024-01-01", { expiry: "2027-01-01", number: "QMS-123" }),
      rec("iso14001", "2020-01-01", { expiry: "2023-01-01" }),
      rec("bir-2303", "2015-01-01", { number: "000-123-456-000" }),
      rec("sec-reg", "2015-01-01", { number: "CS201500001" })
    ],
    profile: { company: "Sample Precision Works", machines: "CNC lathe | | 2\nVMC | | 3", processes: "CNC turning\nMilling; Welding", otherCerts: "AWS-certified welder (1)", showRegs: true, founded: "2015" }
  });
  const c = D.capabilityModel(s, "2026-05-01");
  assert.deepEqual(c.certifications.map((x) => x.name), ["ISO 9001", "AWS-certified welder (1)"]);
  assert.ok(c.warnings.some((w) => /ISO 14001/.test(w)));
  assert.deepEqual(c.registrations.map((r) => r.label), ["SEC reg. no.", "TIN"]);
  assert.deepEqual(c.processes, ["CNC turning", "Milling", "Welding"]);
  assert.deepEqual(c.facts, [["Established", "2015"], ["Machines", "5"]]);
  s.profile.showRegs = false;
  assert.equal(D.capabilityModel(s, "2026-05-01").registrations.length, 0);
  s.profile.company = "";
  assert.ok(D.capabilityModel(s, "2026-05-01").warnings.some((w) => /Company name/.test(w)));
});

test("ICS: one event per dated document, escaped and folded", () => {
  const s = st({ records: [rec("mayors-permit", "2026-01-18", { number: "BP-2026; A,1" }), rec("bir-2303", "2015-01-01"), rec("iso9001", "2024-01-01")] });
  const r = D.buildICS(s, { today: "2026-06-01", windowDays: 30, now: new Date(Date.UTC(2026, 5, 1)) });
  assert.equal(r.count, 1);
  assert.match(r.text, /DTSTART;VALUE=DATE:20261231/);
  assert.match(r.text, /DTEND;VALUE=DATE:20270101/);
  assert.match(r.text, /BP-2026\\; A\\,1/);
  assert.match(r.text, /TRIGGER:-P30D/);
  r.text.split("\r\n").forEach((l) => assert.ok(Buffer.byteLength(l) <= 75, l));
});

test("CSV export quotes cells and blocks formula injection", () => {
  const s = st({ records: [rec("mayors-permit", "2026-01-18", { number: "=HYPERLINK(1)", issuer: "Quezon City, BPLO" })] });
  const csv = D.vaultCSV(s, "2026-06-01", 30);
  assert.match(csv, /'=HYPERLINK\(1\)/);
  assert.match(csv, /"Quezon City, BPLO"/);
  assert.equal(csv.split("\r\n")[0].split(",")[0], "document");
});

test("normalizeState rejects foreign files and fills defaults", () => {
  assert.throws(() => D.normalizeState({ instruments: [] }));
  const s = D.normalizeState({ records: [], buyers: [], settings: { entity: "bogus" } });
  assert.equal(s.settings.entity, "corp");
  assert.equal(s.settings.windowDays, 60);
  assert.equal(s.profile.showRegs, true);
});
