/* PH accreditation doc-pack — browser UI. State in localStorage, scanned documents in
   IndexedDB. Nothing leaves the browser. All user text is set via textContent. */
(function () {
  "use strict";
  var D = window.DocPack;
  var KEY = "omsme-ph-docpack-v1";
  var MAX_FILE = 10 * 1024 * 1024;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- state ----------
  var state = load();
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) return D.normalizeState(s); }
    catch (e) { /* corrupt or blocked storage: start empty */ }
    return D.blankState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { window.alert("Could not save to this browser's storage (" + e.name + "). Download a backup now."); }
  }
  function today() { return D.todayISO(); }
  function win() { return state.settings.windowDays; }

  // ---------- document files (IndexedDB) ----------
  var dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      var r = indexedDB.open("omsme-ph-docpack-files", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction("files", mode), out = fn(t.objectStore("files"));
        t.oncomplete = function () { res(out && "result" in out ? out.result : undefined); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error || new Error("aborted")); };
      });
    });
  }
  var files = {
    put: function (rec) { return tx("readwrite", function (s) { s.put(rec); }); },
    get: function (id) { return tx("readonly", function (s) { return s.get(id); }); },
    del: function (ids) { return tx("readwrite", function (s) { ids.forEach(function (id) { s.delete(id); }); }); },
    all: function () { return tx("readonly", function (s) { return s.getAll(); }); },
    clear: function () { return tx("readwrite", function (s) { s.clear(); }); }
  };

  // ---------- helpers ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(label, cls, aria, fn) {
    var b = el("button", cls, label); b.type = "button";
    if (aria) b.setAttribute("aria-label", aria);
    b.addEventListener("click", fn);
    return b;
  }
  function fmtDate(iso) {
    var p = D.parseISO(iso);
    if (!p) return "—";
    return new Date(Date.UTC(p.y, p.m - 1, p.d)).toLocaleDateString("en-PH", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  }
  function untilText(s) { return s.code === "permanent" ? "No expiry" : s.code === "unknown" ? "Not entered" : fmtDate(s.until); }
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = el("a"); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function opt(sel, value, label) { var o = el("option", null, label); o.value = value; sel.appendChild(o); }
  function openFile(a) {
    files.get(a.id).then(function (rec) {
      if (!rec) { window.alert("This file is not in this browser. Restore the backup that contains it."); return; }
      var url = URL.createObjectURL(rec.blob), link = el("a");
      link.href = url; link.download = rec.name;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    }).catch(function () { window.alert("Could not read the file from browser storage."); });
  }

  // ---------- vault ----------
  var TILES = [["expired", "Expired"], ["missing", "Missing"], ["unknown", "Expiry not entered"], ["expiring", "Expiring soon"], ["valid", "Valid"], ["permanent", "No expiry"]];

  function vaultList() {
    var f = $("filter").value, q = $("q").value.trim().toLowerCase(), t = today();
    var types = f === "all" ? D.allTypes(state).filter(function (x) { return D.appliesTo(x, state.settings.entity); })
      : f === "na" ? D.allTypes(state).filter(function (x) { return state.na[x.id]; }) : D.trackedTypes(state);
    return D.sortByUrgency(state, types, t, win()).filter(function (x) {
      if (f === "attention" && x.s.code !== "expired" && x.s.code !== "missing" && x.s.code !== "unknown" && x.s.code !== "expiring") return false;
      if (!q) return true;
      var r = x.s.rec || {};
      return [x.t.name, x.t.issuer, r.number, r.issuer].join(" ").toLowerCase().indexOf(q) >= 0;
    });
  }

  function render() {
    var t = today(), sum = D.summarize(state, t, win());
    var tiles = $("tiles"); tiles.textContent = "";
    TILES.forEach(function (x) {
      var b = el("button", "tile st-" + x[0]); b.type = "button";
      b.appendChild(el("span", "n", String(sum[x[0]])));
      b.appendChild(el("span", "k", x[1]));
      b.addEventListener("click", function () { $("filter").value = x[0] === "valid" || x[0] === "permanent" ? "" : "attention"; render(); $("vault").scrollIntoView(); });
      tiles.appendChild(b);
    });
    var bad = sum.expired + sum.missing, msgs = [];
    if (bad) msgs.push(bad + " document" + (bad === 1 ? " is" : "s are") + " missing or expired.");
    if (sum.expiring) msgs.push(sum.expiring + " expire" + (sum.expiring === 1 ? "s" : "") + " within " + win() + " days — start the renewal now.");
    if (sum.unknown) msgs.push(sum.unknown + " need" + (sum.unknown === 1 ? "s" : "") + " the expiry date from the paper.");
    $("alert").hidden = !msgs.length; $("alert").textContent = msgs.join(" ");

    var rows = $("rows"); rows.textContent = "";
    var list = vaultList();
    if (!list.length) { var tr0 = el("tr"), td0 = el("td", "empty", "Nothing to show for this filter."); td0.colSpan = 7; tr0.appendChild(td0); rows.appendChild(tr0); }
    list.forEach(function (x) {
      var s = x.s, r = s.rec || {}, tr = el("tr");
      var nm = el("td"); nm.appendChild(el("div", "dname", x.t.name));
      nm.appendChild(el("div", "fine", x.t.basis || "Custom document"));
      tr.appendChild(nm);
      tr.appendChild(el("td", "mono", r.number || "—"));
      tr.appendChild(el("td", "nowrap", fmtDate(r.issued)));
      tr.appendChild(el("td", "nowrap", s.rec ? untilText(s) : "—"));
      tr.appendChild(el("td", "num", s.daysLeft == null ? "—" : String(s.daysLeft)));
      var st = el("td"); st.appendChild(el("span", "badge st-" + s.code, s.label));
      if ((r.attachments || []).length) st.appendChild(el("div", "fine", r.attachments.length + " file" + (r.attachments.length === 1 ? "" : "s")));
      tr.appendChild(st);
      var act = el("td", "acts noprint");
      act.appendChild(btn(s.rec ? "Renew / open" : "Add", "btn ghost small", "Open " + x.t.name, function () { openDoc(x.t.id); }));
      tr.appendChild(act);
      rows.appendChild(tr);
    });
    $("window").value = win();
    $("entity").value = state.settings.entity;
    renderBuyers();
    renderCap($("cap-sheet"));
  }

  // ---------- document dialog ----------
  var docFor = null;
  function openDoc(typeId) {
    var t = D.typeById(state, typeId);
    docFor = typeId;
    $("dlg-doc-title").textContent = t.name;
    $("d-basis").textContent = (t.issuer ? "Issued by " + t.issuer + ". " : "") + (t.basis ? "Rule: " + t.basis + "." : "");
    $("d-hint").textContent = t.hint || "";
    var v = D.validityOf(state, t);
    $("d-kind").value = v.kind; $("d-months").value = v.months || 12;
    $("d-na").checked = !!state.na[typeId];
    var last = D.currentRecord(state, typeId);
    $("d-number").value = ""; $("d-issuer").value = last ? last.issuer || "" : (t.custom ? "" : t.issuer || "");
    $("d-issued").value = ""; $("d-issued").max = today(); $("d-expiry").value = ""; $("d-files").value = "";
    $("d-errors").textContent = "";
    $("d-delete-type").hidden = !t.custom;
    syncKind();
    renderHistory();
    $("dlg-doc").showModal();
  }
  function syncKind() {
    var k = $("d-kind").value;
    $("d-months-wrap").hidden = k !== "months";
    $("d-expiry-hint").textContent = k === "manual" ? "from the document" : "blank = use the rule";
  }
  function saveRule() {
    var t = D.typeById(state, docFor), k = $("d-kind").value, m = parseInt($("d-months").value, 10);
    var rule = { kind: k }; if (k === "months") rule.months = m >= 1 && m <= 240 ? m : (t.validity.months || 12);
    if (rule.kind === t.validity.kind && (k !== "months" || rule.months === t.validity.months)) delete state.rules[docFor];
    else state.rules[docFor] = rule;
    if ($("d-na").checked) state.na[docFor] = true; else delete state.na[docFor];
  }

  function renderHistory() {
    var body = $("hist-rows"); body.textContent = "";
    var recs = state.records.filter(function (r) { return r.type === docFor; })
      .sort(function (a, b) { return a.issued < b.issued ? 1 : a.issued > b.issued ? -1 : 0; });
    if (!recs.length) { var tr0 = el("tr"), td = el("td", "fine", "Nothing on file yet."); td.colSpan = 6; tr0.appendChild(td); body.appendChild(tr0); }
    recs.forEach(function (r) {
      var tr = el("tr"), u = D.validUntil(state, r);
      tr.appendChild(el("td", "nowrap", fmtDate(r.issued)));
      tr.appendChild(el("td", "mono", r.number || "—"));
      tr.appendChild(el("td", null, r.issuer || "—"));
      tr.appendChild(el("td", "nowrap", u === null ? "No expiry" : u === undefined ? "Not entered" : fmtDate(u)));
      var ft = el("td");
      (r.attachments || []).forEach(function (a) { ft.appendChild(btn(a.name, "linkbtn", "Download " + a.name, function () { openFile(a); })); ft.appendChild(el("br")); });
      if (!(r.attachments || []).length) ft.textContent = "—";
      tr.appendChild(ft);
      var dt = el("td");
      dt.appendChild(btn("Delete", "btn ghost small", "Delete record issued " + r.issued, function () { deleteRecord(r.id); }));
      tr.appendChild(dt);
      body.appendChild(tr);
    });
  }

  function saveDoc(ev) {
    ev.preventDefault();
    saveRule();
    var picked = Array.prototype.slice.call($("d-files").files || []);
    var anything = $("d-number").value.trim() || $("d-issued").value || $("d-expiry").value || picked.length;
    if (!anything) { save(); render(); $("dlg-doc").close(); return; } // rule / N/A change only
    var rec = { id: D.makeId(), type: docFor, number: $("d-number").value.trim(), issuer: $("d-issuer").value.trim(),
      issued: $("d-issued").value, expiry: $("d-expiry").value, attachments: [] };
    var errs = D.validateRecord(rec, today());
    picked.forEach(function (f) { if (f.size > MAX_FILE) errs.push(f.name + " is over 10 MB."); });
    if (errs.length) { $("d-errors").textContent = errs.join(" "); return; }
    Promise.all(picked.map(function (f) {
      var meta = { id: D.makeId(), name: f.name, type: f.type || "application/octet-stream", size: f.size };
      return files.put({ id: meta.id, name: meta.name, type: meta.type, blob: f }).then(function () { return meta; });
    })).then(function (metas) {
      rec.attachments = metas;
      state.records.push(rec);
      delete state.na[docFor];
      save(); render(); $("dlg-doc").close();
    }).catch(function (e) {
      $("d-errors").textContent = "Could not store the file in this browser (" + (e && e.name || "error") + "). Nothing was saved.";
    });
  }

  function deleteRecord(id) {
    var r = state.records.find(function (x) { return x.id === id; });
    if (!window.confirm("Delete the record issued " + r.issued + " and its files?")) return;
    state.records = state.records.filter(function (x) { return x !== r; });
    save(); render(); renderHistory();
    var ids = (r.attachments || []).map(function (a) { return a.id; });
    if (ids.length) files.del(ids).catch(function () { /* orphan files are harmless */ });
  }

  function deleteType() {
    var t = D.typeById(state, docFor);
    if (!window.confirm("Delete \"" + t.name + "\", its records and files, and remove it from every buyer checklist?")) return;
    var gone = state.records.filter(function (r) { return r.type === docFor; });
    state.records = state.records.filter(function (r) { return r.type !== docFor; });
    state.custom = state.custom.filter(function (c) { return c.id !== docFor; });
    state.buyers.forEach(function (b) { b.required = b.required.filter(function (id) { return id !== docFor; }); });
    delete state.rules[docFor]; delete state.na[docFor];
    save(); render(); $("dlg-doc").close();
    var ids = gone.reduce(function (a, r) { return a.concat((r.attachments || []).map(function (x) { return x.id; })); }, []);
    if (ids.length) files.del(ids).catch(function () {});
  }

  function saveCustom(ev) {
    ev.preventDefault();
    var t = { id: "custom-" + D.makeId(), name: $("u-name").value.trim(), group: "Custom", issuer: "", basis: "", entity: "all", custom: true,
      validity: { kind: $("u-kind").value, months: parseInt($("u-months").value, 10) } };
    if (t.validity.kind !== "months") delete t.validity.months;
    var errs = D.validateCustomType(t, state);
    if (errs.length) { $("u-errors").textContent = errs.join(" "); return; }
    state.custom.push(t);
    save(); render(); $("dlg-custom").close();
  }

  // ---------- buyers ----------
  var CODE_LABEL = { ok: "Ready", lapses: "Lapses too soon", expired: "Expired", missing: "Missing", unknown: "Expiry not entered" };
  var CODE_ST = { ok: "valid", lapses: "expiring", expired: "expired", missing: "missing", unknown: "unknown" };

  function renderBuyers() {
    var box = $("buyers"); box.textContent = "";
    $("buyers-empty").hidden = state.buyers.length > 0;
    state.buyers.forEach(function (b) {
      var r = D.readiness(state, b, today());
      var card = el("div", "buyer");
      var head = el("div", "bhead");
      var h = el("h3", null, b.name); head.appendChild(h);
      head.appendChild(el("span", "badge st-" + (r.complete ? "valid" : "expired"), r.complete ? "Ready to submit" : r.ready + " of " + r.total + " ready"));
      card.appendChild(head);
      card.appendChild(el("p", "fine", "Checked on " + fmtDate(r.checkedOn) + (r.mustLastUntil !== r.checkedOn ? ", must stay valid to " + fmtDate(r.mustLastUntil) : "") + (b.notes ? " · " + b.notes : "")));
      var bar = el("div", "bar"); bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-valuenow", String(r.percent));
      bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", "100"); bar.setAttribute("aria-label", b.name + " readiness");
      var fill = el("span"); fill.style.width = r.percent + "%"; bar.appendChild(fill); card.appendChild(bar);
      var ul = el("ul", "blist");
      r.items.slice().sort(function (a, c) { return (a.code === "ok") - (c.code === "ok"); }).forEach(function (i) {
        var li = el("li");
        li.appendChild(el("span", "badge st-" + CODE_ST[i.code], CODE_LABEL[i.code]));
        li.appendChild(btn(i.type.name, "linkbtn", null, function () { openDoc(i.type.id); }));
        if (i.note) li.appendChild(el("span", "fine", " " + i.note));
        ul.appendChild(li);
      });
      card.appendChild(ul);
      var row = el("div", "btnrow");
      row.appendChild(btn("Edit", "btn ghost small", "Edit " + b.name, function () { openBuyer(b.id); }));
      row.appendChild(btn("Print doc-pack index", "btn ghost small", "Print doc-pack index for " + b.name, function () { printPack(b); }));
      card.appendChild(row);
      box.appendChild(card);
    });
  }

  var buyerFor = null, pickBase = [];
  function renderPicks(required) {
    pickBase = required.slice();
    var box = $("b-picks"); box.textContent = "";
    var groups = {};
    D.allTypes(state).filter(function (t) { return D.appliesTo(t, state.settings.entity); }).forEach(function (t) {
      (groups[t.group] = groups[t.group] || []).push(t);
    });
    Object.keys(groups).forEach(function (g) {
      box.appendChild(el("div", "pgroup", g));
      groups[g].forEach(function (t) {
        var lab = el("label", "check"), cb = el("input");
        cb.type = "checkbox"; cb.value = t.id; cb.checked = required.indexOf(t.id) >= 0;
        lab.appendChild(cb); lab.appendChild(document.createTextNode(" " + t.name));
        box.appendChild(lab);
      });
    });
  }
  function openBuyer(id) {
    var b = id ? state.buyers.find(function (x) { return x.id === id; }) : { name: "", deadline: "", coverDays: 30, notes: "", required: D.PRESETS.oem.types };
    buyerFor = id;
    $("b-name").value = b.name; $("b-deadline").value = b.deadline || ""; $("b-cover").value = b.coverDays; $("b-notes").value = b.notes || "";
    $("b-preset-wrap").hidden = !!id; $("b-preset").value = "oem";
    $("b-delete").hidden = !id; $("b-errors").textContent = "";
    renderPicks(b.required);
    $("dlg-buyer").showModal();
  }
  function saveBuyer(ev) {
    ev.preventDefault();
    var b = { id: buyerFor || D.makeId(), name: $("b-name").value.trim(), deadline: $("b-deadline").value, coverDays: $("b-cover").value.trim(),
      notes: $("b-notes").value.trim(),
      required: Array.prototype.map.call($("b-picks").querySelectorAll("input:checked"), function (c) { return c.value; })
        // keep hidden picks for the other business type (DTI vs SEC) so switching type later still works
        .concat(pickBase.filter(function (id) { return !D.appliesTo(D.typeById(state, id), state.settings.entity); })) };
    var errs = D.validateBuyer(b);
    if (errs.length) { $("b-errors").textContent = errs.join(" "); return; }
    b.coverDays = parseInt(b.coverDays || "0", 10);
    var at = state.buyers.findIndex(function (x) { return x.id === b.id; });
    if (at >= 0) state.buyers[at] = b; else state.buyers.push(b);
    save(); render(); $("dlg-buyer").close();
  }
  function deleteBuyer() {
    if (!window.confirm("Delete this buyer checklist? Your documents are kept.")) return;
    state.buyers = state.buyers.filter(function (x) { return x.id !== buyerFor; });
    save(); render(); $("dlg-buyer").close();
  }

  // ---------- printing ----------
  function printMode(cls) {
    document.body.classList.add(cls);
    window.print();
  }
  window.addEventListener("afterprint", function () { document.body.classList.remove("printing-pack", "printing-cap"); });

  function printPack(b) {
    var r = D.readiness(state, b, today()), sh = $("pack-sheet"), co = state.profile.company || "Supplier";
    sh.textContent = "";
    sh.appendChild(el("h1", null, "Supplier accreditation documents"));
    sh.appendChild(el("p", null, co + " → " + b.name));
    sh.appendChild(el("p", "fine", "Prepared " + fmtDate(today()) + (D.isDate(b.deadline) ? " · for submission " + fmtDate(b.deadline) : "") + (b.notes ? " · " + b.notes : "")));
    var tb = el("table", "breakdown"), th = el("tr");
    ["#", "Document", "No.", "Issued", "Valid until", "Status", "✓"].forEach(function (h) { th.appendChild(el("th", null, h)); });
    var thead = el("thead"); thead.appendChild(th); tb.appendChild(thead);
    var body = el("tbody");
    r.items.forEach(function (i, n) {
      var tr = el("tr"), rec = i.rec || {};
      [String(n + 1), i.type.name, rec.number || "", fmtDate(rec.issued), !i.rec ? "—" : i.until ? fmtDate(i.until) : (D.validUntil(state, i.rec) === null ? "No expiry" : "—"), CODE_LABEL[i.code], "☐"]
        .forEach(function (c) { tr.appendChild(el("td", null, c)); });
      body.appendChild(tr);
    });
    tb.appendChild(body); sh.appendChild(tb);
    sh.appendChild(el("p", "fine", r.ready + " of " + r.total + " documents ready. Copies certified true by: ______________________   Date: ____________"));
    printMode("printing-pack");
  }

  function renderCap(target) {
    var c = D.capabilityModel(state, today());
    var w = $("cap-warn"); w.textContent = "";
    c.warnings.forEach(function (m) { w.appendChild(el("li", null, m)); });
    target.textContent = "";
    var head = el("header", "cap-head");
    head.appendChild(el("h1", null, c.company || "Your company name"));
    if (c.tagline) head.appendChild(el("p", "cap-tag", c.tagline));
    var meta = [c.address].concat(c.contact).filter(Boolean).join("  ·  ");
    if (meta) head.appendChild(el("p", "cap-meta", meta));
    target.appendChild(head);
    if (c.summary) target.appendChild(el("p", "cap-sum", c.summary));
    if (c.facts.length) {
      var f = el("dl", "cap-facts");
      c.facts.forEach(function (x) { var d = el("div"); d.appendChild(el("dt", null, x[0])); d.appendChild(el("dd", null, x[1])); f.appendChild(d); });
      target.appendChild(f);
    }
    var grid = el("div", "cap-grid");
    function list(title, items) {
      if (!items.length) return;
      var s = el("section"); s.appendChild(el("h2", null, title));
      var ul = el("ul"); items.forEach(function (i) { ul.appendChild(el("li", null, i)); }); s.appendChild(ul); grid.appendChild(s);
    }
    list("Processes", c.processes);
    list("Materials", c.materials);
    list("Quality & inspection", c.quality);
    list("Industries served", c.industries);
    target.appendChild(grid);
    if (c.machines.length) {
      var s = el("section", "cap-mach"); s.appendChild(el("h2", null, "Equipment"));
      var tb = el("table"), hr = el("tr");
      ["Machine", "Make / model", "Qty", "Capacity"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      var thead = el("thead"); thead.appendChild(hr); tb.appendChild(thead);
      var body = el("tbody");
      c.machines.forEach(function (m) { var tr = el("tr"); [m.name, m.model, String(m.qty), m.capacity].forEach(function (v) { tr.appendChild(el("td", null, v)); }); body.appendChild(tr); });
      tb.appendChild(body); s.appendChild(tb); target.appendChild(s);
    }
    if (c.certifications.length || c.registrations.length) {
      var foot = el("section", "cap-cert");
      if (c.certifications.length) {
        foot.appendChild(el("h2", null, "Certifications"));
        var ul = el("ul");
        c.certifications.forEach(function (x) { ul.appendChild(el("li", null, x.name + (x.number ? " · " + x.number : "") + (x.until ? " · valid to " + fmtDate(x.until) : ""))); });
        foot.appendChild(ul);
      }
      if (c.registrations.length) foot.appendChild(el("p", "cap-regs", c.registrations.map(function (r) { return r.label + " " + r.number; }).join("  ·  ")));
      target.appendChild(foot);
    }
    target.appendChild(el("p", "cap-asof", "As of " + fmtDate(c.asOf)));
  }

  // ---------- profile ----------
  var PFIELDS = ["company", "tagline", "summary", "address", "contactName", "phone", "email", "website", "founded", "employees", "floorArea", "shifts",
    "processes", "machines", "materials", "quality", "industries", "otherCerts"];
  function fillProfile() {
    PFIELDS.forEach(function (k) { $("p-" + k).value = state.profile[k] || ""; });
    $("p-showRegs").checked = !!state.profile.showRegs;
  }
  function readProfile() {
    PFIELDS.forEach(function (k) { state.profile[k] = $("p-" + k).value; });
    state.profile.showRegs = $("p-showRegs").checked;
    save(); renderCap($("cap-sheet"));
  }

  // ---------- exports / backup ----------
  function exportICS() {
    var r = D.buildICS(state, { today: today(), windowDays: win(), calName: (state.profile.company ? state.profile.company + " — " : "") + "Accreditation document expiries" });
    if (!r.count) { window.alert("No document with an expiry date is on file yet."); return; }
    download("accreditation-expiries-" + today() + ".ics", r.text, "text/calendar");
  }
  function blobToDataURL(b) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; r.readAsDataURL(b); });
  }
  function dataURLToBlob(u) {
    var m = /^data:([^;,]*)(;base64)?,(.*)$/.exec(u || "");
    if (!m || !m[2]) throw new Error("bad data URL");
    var bin = atob(m[3]), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] || "application/octet-stream" });
  }
  function backup() {
    files.all().catch(function () { return []; }).then(function (all) {
      return Promise.all(all.map(function (r) { return blobToDataURL(r.blob).then(function (u) { return { id: r.id, name: r.name, type: r.type, data: u }; }); }));
    }).then(function (atts) {
      var out = Object.assign({ format: "openmsme-ph-accreditation-docpack", version: 1, exported: new Date().toISOString() }, state, { attachments: atts });
      download("accreditation-docpack-backup-" + today() + ".json", JSON.stringify(out), "application/json");
    });
  }
  function restore() {
    var f = $("restore").files[0];
    if (!f) return;
    f.text().then(function (text) {
      var b = JSON.parse(text);
      if (!b || b.format !== "openmsme-ph-accreditation-docpack") throw new Error("format");
      var next = D.normalizeState(b);
      if (next.records.some(function (r) { return D.validateRecord(r).length; })) throw new Error("format");
      if (!window.confirm("Replace everything here (" + state.records.length + " records) with the backup (" + next.records.length + " records, " + (b.attachments || []).length + " files)?")) return;
      var recs = (b.attachments || []).map(function (a) { return { id: a.id, name: a.name, type: a.type, blob: dataURLToBlob(a.data) }; });
      return files.clear().then(function () { return Promise.all(recs.map(files.put)); }).then(function () {
        state = next; save(); fillProfile(); render();
      });
    }).catch(function () { window.alert("That file is not a valid backup of this tool. Nothing was changed."); })
      .then(function () { $("restore").value = ""; });
  }
  function wipe() {
    if (!window.confirm("Erase every document, file, buyer and the profile from this browser? Download a backup first if you need it.")) return;
    state = D.blankState(); save(); fillProfile(); render();
    files.clear().catch(function () {});
  }

  // ---------- sample data ----------
  function demo() {
    if (state.records.length && !window.confirm("Add sample records to your existing data?")) return;
    var t = today(), y = t.slice(0, 4);
    var mk = function (type, issued, extra) { return Object.assign({ id: D.makeId(), type: type, issued: issued, expiry: "", number: "", issuer: "", attachments: [] }, extra); };
    state.settings.entity = "corp";
    state.records = state.records.concat([
      mk("sec-reg", "2016-03-14", { number: "SAMPLE-CS2016", issuer: "SEC" }),
      mk("sec-gis", D.addDays(t, -300), { issuer: "SEC" }),
      mk("bir-2303", "2016-04-02", { number: "000-000-000-000", issuer: "BIR RDO (sample)" }),
      mk("mayors-permit", y + "-01-15", { number: "SAMPLE-BP-" + y, issuer: "Sample City BPLO" }),
      mk("brgy-clearance", y + "-01-08", { issuer: "Sample Barangay" }),
      mk("fsic", D.addDays(t, -380), { number: "SAMPLE-FSIC", issuer: "BFP" }),
      mk("iso9001", D.addDays(t, -900), { number: "SAMPLE-QMS-01", issuer: "Sample certification body", expiry: D.addDays(t, 195) })
    ]);
    state.buyers.push({ id: D.makeId(), name: "Sample PEZA exporter", deadline: D.addDays(t, 21), coverDays: 60, notes: "Sample data", required: D.PRESETS.peza.types.slice() });
    if (!state.profile.company) Object.assign(state.profile, {
      company: "Sample Precision Works, Inc.", tagline: "CNC machining and light fabrication for export manufacturers",
      summary: "Job shop making jigs, fixtures, shafts and spare parts in small and medium lots from customer drawings.",
      address: "Sample Street, Sample City", contactName: "Sample Contact", phone: "0900 000 0000", email: "sales@example.com",
      founded: "2016", employees: "18", floorArea: "450 sq m", shifts: "2 shifts, 6 days",
      processes: "CNC turning\nCNC milling (3-axis)\nSurface grinding\nMIG / TIG welding\nSheet metal bending",
      machines: "CNC lathe | Sample make LT-200 | 2 | Ø250 × 500 mm\nVertical machining centre | Sample make VM-1 | 1 | 800 × 450 × 500 mm\nSurface grinder | | 1 | 600 × 300 mm\nMIG welder | | 3 | 350 A",
      materials: "Mild steel\nStainless steel 304 / 316\nAluminium 6061\nEngineering plastics", quality: "Tolerances to ±0.01 mm on turned parts\nHeight gauge, micrometers, bore gauges\nFirst-article and final inspection reports",
      industries: "", otherCerts: "", showRegs: true
    });
    save(); fillProfile(); render();
  }

  // ---------- wiring ----------
  Object.keys(D.ENTITY).forEach(function (k) { opt($("entity"), k, D.ENTITY[k]); });
  Object.keys(D.KINDS).forEach(function (k) { opt($("d-kind"), k, D.KINDS[k]); opt($("u-kind"), k, D.KINDS[k]); });
  Object.keys(D.PRESETS).forEach(function (k) { opt($("b-preset"), k, D.PRESETS[k].label); });
  $("b-preset").addEventListener("change", function () { renderPicks(D.PRESETS[$("b-preset").value].types); });
  $("d-kind").addEventListener("change", syncKind);
  $("f-doc").addEventListener("submit", saveDoc);
  $("f-custom").addEventListener("submit", saveCustom);
  $("f-buyer").addEventListener("submit", saveBuyer);
  $("d-delete-type").addEventListener("click", deleteType);
  $("b-delete").addEventListener("click", deleteBuyer);
  document.querySelectorAll("[data-close]").forEach(function (b) { b.addEventListener("click", function () { b.closest("dialog").close(); }); });
  $("add-custom").addEventListener("click", function () { $("u-name").value = ""; $("u-kind").value = "manual"; $("u-errors").textContent = ""; $("dlg-custom").showModal(); });
  $("add-buyer").addEventListener("click", function () { openBuyer(null); });
  $("ics").addEventListener("click", exportICS);
  $("csv-out").addEventListener("click", function () { download("accreditation-documents-" + today() + ".csv", "﻿" + D.vaultCSV(state, today(), win()), "text/csv"); });
  $("print-vault").addEventListener("click", function () { window.print(); });
  $("print-cap").addEventListener("click", function () {
    renderCap($("cap-print")); printMode("printing-cap");
    var cur = D.currentRecord(state, "capability");
    if ((!cur || cur.issued !== today()) && window.confirm("Record this capability statement in the vault as issued today?")) {
      state.records.push({ id: D.makeId(), type: "capability", number: "", issuer: state.profile.company || "", issued: today(), expiry: "", attachments: [] });
      save(); render();
    }
  });
  $("backup").addEventListener("click", backup);
  $("restore").addEventListener("change", restore);
  $("demo").addEventListener("click", demo);
  $("wipe").addEventListener("click", wipe);
  $("q").addEventListener("input", render);
  $("filter").addEventListener("change", render);
  $("f-profile").addEventListener("input", readProfile);
  $("entity").addEventListener("change", function () { state.settings.entity = $("entity").value; save(); render(); });
  $("window").addEventListener("change", function () {
    var v = parseInt($("window").value, 10);
    state.settings.windowDays = isFinite(v) ? Math.min(365, Math.max(0, v)) : 60;
    save(); render();
  });
  window.addEventListener("storage", function (e) { if (e.key === KEY) { state = load(); fillProfile(); render(); } });
  fillProfile();
  render();
})();
