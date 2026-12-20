# Master Agreement Version 10.1 release — October 17, 2026

Published at https://therecordbase.com/terms-of-service and /terms after the owner's explicit agreement-only release instruction. Published source: `backend/master_agreement_v10_1.md`. The original review draft remains in `docs/master-agreement-v10.1-final-draft.md` for history.

The published agreement retains the draft's substantive language and replaces its unpublished/TBD labels with an October 17, 2026 effective date. The internal acceptance integer is 11; the displayed agreement version is 10.1 and the consent key is `master_agreement_v10_1`.

## Scope

- Public terms and the reacceptance modal load the complete text from `/api/public/current-agreement`. The existing legal-page API also returns the versioned agreement, ignoring stale saved terms. Direct admin editing of this versioned agreement is blocked to prevent changing text under an existing consent key.
- Both signup flows submit the agreement key and SHA-256. Stale signup and acceptance submissions receive 409 instead of being credited with accepting unseen terms.
- Explicit acceptance stores the full agreement text and SHA-256 in the consent record before marking the account accepted. Existing acceptance records were preserved; no accounts were accepted on their holders' behalf.
- Agreement-only deployment. Didit payout verification, payout deadline/review/notice automation, settlement accounting changes, and separate violation-fee collection were not deployed or enabled. The previously identified royalty-fee deduction mismatch still requires follow-up. Publication does not establish that operational implementation or legal review is complete.

## Verification

- Eight targeted tests passed against the exact production-based candidate, covering current/stale acceptance, failure to persist consent, signup validation, exact text recording, and existing-customer version comparison.
- The local focused agreement, fee-policy, payout-guard and bank-integrity suite passed: 49 tests.
- Production candidate and local backend Python syntax checks passed. Frontend CRACO compilation succeeded with ESLint disabled; no lint-success claim.
- Production `therecordbase-backend` is active. Public agreement API returned version 10.1, internal ID 11, and the exact expected text hash. Unauthenticated acceptance returned 401.
- All eight deployed source files and the final frontend entry/asset manifest matched the candidate hashes. Served `main.86342e92.js` matched the compiled file SHA-256 `0999b659da362af1d880bd71a52f15e1d4e50dae9a031ae62b71f83f253d91e4`.
- Live browser showed all 32 numbered sections plus Important Notice; captured public-page error log was empty. Signed-in admin browser showed the complete Version 10.1 acceptance prompt. The Accept button was not clicked during verification.

Published text SHA-256: `a082f33cc23b159afdcdb3e3c79b8cf565fd00c7b26e802b00130e8bd6dd5785`.

## Deployment and recovery

Prepared from a fresh production snapshot, with source hash guards before installation. Only agreement-related files were deployed; unrelated production and local changes were preserved. Older static chunks and SEO snapshots were retained.

Production rollback: `/home/ubuntu/trb-rollbacks/master-agreement-v10.1-20261017` contains the six previous source files and complete previous frontend build. Staged release and manifest: `/home/ubuntu/trb-agreement-v101-release`. A source/build rollback must preserve newly recorded consent evidence; do not delete or rewrite consent records or customer balances.
