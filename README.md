# PH subcontractor accreditation doc-pack & capability profile

A free, browser-only **checklist and document vault** for Philippine supplier accreditation —
DTI or SEC registration, BIR Form 2303, mayor's and barangay permits, FSIC, ISO certificates —
with **expiry alerts**, a **readiness check per prospective buyer**, and a **one-page capability
statement** you can print or save as PDF. Part of the **Open MSME** family of free tools for
micro and small businesses in **India and the Philippines**.

Live: <https://sreenivas-sadhu-prabhakara.github.io/ph-subcontractor-accreditation-doc-pack/>

## What it does

- **Document vault.** Pick your business type (sole proprietorship → DTI; corporation / OPC /
  partnership → SEC) and the vault shows the papers that apply. For each one, record the number,
  issuer and issue date, and attach scanned copies (stored in the browser's IndexedDB). Renewals
  are kept as history; the latest issue date is the current record.
- **Expiry rules.** The last valid day comes from the expiry you type, or from the document's rule:
  *no expiry*, *valid to 31 December of the year issued*, *valid N months from issue*, or *read it
  off the document*. Every rule is editable per document type. A document is valid on its last
  day and expired the day after.
- **Alerts.** Status tiles (expired, missing, expiry not entered, expiring soon, valid, no expiry)
  with a configurable warning window, and an `.ics` calendar export with one event per expiry and
  a reminder before it.
- **Buyer checklists.** One per prospective buyer (presets for a large OEM and a PEZA-registered
  exporter, or start empty). Each required paper is checked **on the submission date** and must
  **stay valid for N days after it**, so a permit that lapses during the buyer's evaluation is a
  blocker today. Print a **doc-pack index** (transmittal sheet) to put on top of the bundle.
- **Capability statement.** Company profile, processes, machine list (`name | make & model | qty |
  capacity`), materials, quality and inspection, industries, and certifications. ISO certificates
  in the vault are listed **only while valid**; registration numbers (SEC / DTI, TIN, business
  permit) are shown only if you opt in. Warnings flag things that would not fit one page.
- **Your data.** CSV export of the vault, full JSON backup and restore (including the scanned
  files), sample data, and erase. Nothing is sent anywhere.

## Who it's for

Small Philippine machine and fabrication shops seeking subcontracts from PEZA-registered exporters
and large OEMs, who lose deals because the accreditation pack is incomplete or expired, or who have
no professional capability profile to send.

## The named rules it implements

| Document | Issuer | Named source | Default expiry rule in the tool |
|---|---|---|---|
| DTI Business Name Registration | DTI | Business Name Law (Act No. 3883, as amended) | 60 months from registration — check your certificate |
| SEC Certificate of Incorporation / Registration | SEC | Revised Corporation Code (RA 11232) | No expiry |
| SEC General Information Sheet | SEC | Revised Corporation Code (RA 11232) | Current for 12 months from filing |
| BIR Certificate of Registration (BIR Form 2303) | BIR | National Internal Revenue Code, as amended | No expiry; update via BIR Form 1905 |
| Mayor's / Business Permit | City or municipal BPLO | Local Government Code of 1991 (RA 7160) | To 31 Dec of the year issued |
| Barangay Business Clearance | Barangay | Local Government Code of 1991 (RA 7160) | To 31 Dec of the year issued |
| Fire Safety Inspection Certificate | BFP | Fire Code of the Philippines (RA 9514) | 12 months — use the date printed |
| Annual ITR (BIR Form 1701 / 1702), audited FS | BIR / SEC | NIRC, as amended; RA 11232 | Current for 12 months from filing |
| SSS, PhilHealth, Pag-IBIG employer certificates | SSS, PhilHealth, HDMF | RA 11199, RA 11223, RA 9679 | Read off the document |
| DOLE establishment registration | DOLE | OSH Standards Rule 1020; OSH Law (RA 11058) | No expiry |
| DOLE contractor registration | DOLE | DOLE Department Order No. 174, s. 2017 | 24 months — check current rules |
| ECC / Certificate of Non-Coverage | DENR-EMB | PD 1586 | No expiry |
| Permit to Operate (air pollution source) | DENR-EMB | Clean Air Act (RA 8749) | Read off the document |
| ISO 9001 / ISO 14001 certificate | Certification body | ISO 9001:2015, ISO 14001:2015 | Read off the certificate |

All default periods are **user-editable starting points** labelled "check current rules". The
expiry printed on a document always overrides the rule.

**PEZA buyers.** Selling to PEZA-registered export enterprises can affect your VAT treatment, and
those rules changed under the CREATE Act (RA 11534), the Ease of Paying Taxes Act (RA 11976) and,
most recently, the **CREATE MORE Act (RA 12066)**, in force from 28 November 2024
([lawphil.net](https://lawphil.net/statutes/repacts/ra2024/ra_12066_2024.html), read 22 Dec 2026).
Under CREATE MORE, 0% VAT on a sale to a registered export enterprise depends on the goods or
services being directly attributable to its registered activity, and a buyer whose export sales fell
below 70% of its total annual production in the preceding year loses 0% VAT on local purchases for
the following year. The tool does not decide VAT zero-rating or PEZA documentation — before billing
at 0%, ask the buyer for its current proof of entitlement and which papers they need, and check
current BIR and PEZA rules.

## Install and run

A static page — no build step, no dependencies, no network calls.

```sh
python3 -m http.server 8137
# open http://localhost:8137/
```

Tests (Node 18+) exercise the core logic in `assets/docpack.js` — expiry rules, status, buyer
readiness, validation, machine-list parsing, the capability model, ICS and CSV:

```sh
node --test
```

## Scope and accuracy

- It is a **record-keeping aid, not legal advice**. It does not file, renew or verify any document
  with a government office, and it cannot tell whether a document is genuine.
- Validity periods vary by LGU and change over time; the defaults are starting points. Always use
  the expiry printed on the document.
- The buyer presets are **typical starting lists**, not any buyer's official requirements — tick
  exactly what the buyer's accreditation form asks for.
- It does not decide VAT zero-rating, PEZA registration or customs matters for sales into
  ecozones.
- Data lives only in this browser (localStorage + IndexedDB). Clearing browser data deletes it;
  download a backup regularly. There is no sync between devices.
- Calls I made where the catalogue was open-ended: one browser profile per shop (no multi-user),
  scanned files capped at 10 MB each, and the capability statement is printed via the browser's
  Print / Save as PDF rather than generated as a PDF file.

MIT licensed.
