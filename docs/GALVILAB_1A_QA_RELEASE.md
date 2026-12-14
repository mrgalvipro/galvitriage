# GalviLab 1.0A — QA release boundary

Base QA SHA: `2575a35c2fed9cdec02857195810fa553e6973fd`. Existing QA branch only; no production promotion, new branch or payment changes.

## Scope

- GalviChart patient-initiated and requested evidence; contextual GalviRx link; secure-return uses the existing exact record entitlement.
- GalviVault Care Plan separate GalviLab and GalviAudit objects, clinician upload, request, review, and authorized download. Operating BMR records only; principal-only pre-founder evidence must not create a venture/BMR and remains an explicit future scope decision.
- Additive `0902_galvilab_intake.sql` migration; governed review and original-file metadata are kept separate from canonical accepted observations. The clinician-approved observation becomes canonical Day 3 evidence with a source locator and claim relationship. Existing GalviEngine bundle/fingerprint can consume it on a subsequent governed generation; no automatic alteration to deterministic score, already accepted findings, entitlements or physician-authored treatment. Full document/OCR extraction and automated versioned cross-product reassessment remain 1.0B work.

## QA resource and safety gate

Cloudflare dashboard verified `galvilab-evidence-qa` created with Standard storage, automatic Eastern North America location and public access disabled. Both QA Worker deployment configs reference the same private bucket; the clinician config receives only the new non-secret flags and binding in the existing QA workflow's ephemeral checkout so the enrollment-bearing source file is not republished. Production config is unchanged. Do not enable public access or introduce public download URLs.

Metadata-only QA is enabled. `GALVILAB_UPLOAD_ENABLED=false` intentionally fails closed. The file path additionally requires `GALVILAB_FILES` and an approved, private `GALVILAB_SCANNER` service binding. Scanner contract: POST `/scan` with original bytes and `X-Galvi-SHA256`, return JSON `{ "sha256": "<matching lowercase SHA-256>", "verdict": "clean" | "malicious" }`; timeout, mismatch, malformed response or other verdict stays quarantined. The test scanner is synthetic and must never be deployed or used as malware clearance. Real scanner must validate content, malformed packages, malicious files and active content, with an approved handling and retention policy. Never send patient originals to an unapproved public scanning service.

## Controlled deployment and E2E

Use one existing `Deploy GalviCare QA Browser E2E` workflow on `qa-revamped-galvicare-0-5`. It checks QA D1/R2 config, runs GalviLab tests, applies additive migration before both Worker deployments, then deploys cumulative browser. Do not run competing Worker workflows. Keep production, Stripe, payment, account email, analytics, SPUR and launch gates unchanged.

Local results: core 171/171, Day 5 45/45, Day 8 68/68, GalviLab 4/4; cumulative browser build generated; clean canonical migrations 0001–0007 plus 0902 applied in local in-memory SQLite. Local scanner/storage doubles do not constitute live R2, live security, patient login or rendered Human E2E acceptance.

QA human acceptance: authenticate same operating record in initial journey and secure return; submit plain-text evidence; request specific evidence with physician; respond via GalviChart; submit contextual GalviRx evidence while existing check-in works; verify both views persist after refresh; denied cross-BMR access; original upload/download only after approved scanner configured. Use synthetic documents exclusively in QA. Validate claim lineage, reviewed observation, explicit reassessment and unchanged current score/authorized care until governed revision. Verify existing launch paths remain unchanged. Rollback via QA feature flag `GALVILAB_ENABLED=false`, preserving additive tables and all accepted history; no destructive rollback or manual record repair.
