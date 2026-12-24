# Incidents

Claude (an AI assistant) found and fixed these by reading the code. Each has a test commit, then a fix commit.

## 1. Late-night leads missing from the summary
**Found:** compared the start and end of the window in `digest.js`; only the end had `+05:30`.
**Cause:** the start was read in server local time. The README says Lambda runs in IST, but Lambda's clock defaults to UTC, so the window began at 05:30 IST.
**Fix:** give the start the `+05:30` offset. The test sets `TZ=UTC`.

## 2. Leads today drops to zero
**Found:** the README says several API copies run and idle ones are shut down.
**Cause:** the count lived in process memory.
**Fix:** count rows in the database since midnight IST.

## 3. Slow leads list
**Found:** queries inside a loop in `GET /api/leads`; each is a ~10 ms round trip.
**Cause:** two extra queries per lead.
**Fix:** one query with joins. The test counts queries.

## 4. Manager sees Accounts leads
**Found:** `leadScope` did not match its own comment.
**Cause:** managers were treated like admins. Opening a lead and adding a note had no scope check at all.
**Fix:** scope managers to their team and apply the scope to all three routes.

## 5. Notes empty after migration
**Found:** read `003_notes_content.sql`.
**Cause:** `WHERE content IS NOT NULL` on a new column matches no rows.
**Fix:** new migration `004` copies `body` into `content`. `003` is already applied, so it is unchanged.

## 6. Duplicate leads and thank-you messages
**Found:** the form sends a `submission_id`, but nothing checked it.
**Cause:** repeated requests each sent an email and inserted a row.
**Fix:** unique index (migration `005`), insert first, send only if a row was inserted. Existing duplicate rows are kept, without their submission ID.
**Limits:** if sending fails after the insert, a retry will not resend. Requests without a `submission_id` are not deduplicated.

## Noticed, not changed
`npm test` failed on Node 22 because of `node --test test/`, so the script is now `node --test`.
`POST /api/internal/digest` needs no authentication and returns lead details.
`x-user-id` is trusted as the login.
