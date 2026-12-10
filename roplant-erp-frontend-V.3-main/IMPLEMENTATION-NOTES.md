# ROPLANT ERP implementation notes

## Included changes

- Quotation/proforma `Subject` is persisted separately from the customer (`M/s`) name. Existing `deliver_to` data is left in place for historical compatibility but is no longer written by the new quotation flow.
- Quotation `Ref` continues to use the existing `your_reference` column, preserving historical values.
- Quotation numbering is editable and transaction-safe. Automatic numbering starts at 4255, is advanced beyond existing numeric document numbers, and is locked/updated in the same database transaction as quotation creation. A duplicate manual number returns HTTP 409 and does not advance the counter.
- The quotation PDF endpoint uses the shared A4 PDF renderer and includes Subject, Ref, expiry, item lines, totals and E&O.E on the TOTAL baseline. The quotation PDF download and Print action both use this same server-rendered PDF.
- Role/module permissions are stored in `role_module_permissions`; owner changes are audited. Protected API requests reload the current user role/status and enforce module access against the database, so stale JWT role claims cannot preserve access after a role change or revocation.
- Backdating migrations and transaction logic were not rewritten. Existing backdating files are retained.

## WhatsApp proforma workflow

The WhatsApp module now fetches the saved quotation PDF and invokes the Android/browser file share sheet with a real `application/pdf` file. Select WhatsApp and then the intended customer chat. If file sharing is unsupported, it downloads the PDF and opens the customer chat with a short attachment note; it does not send the invoice line items as a text message. The customer must still confirm Send. Automatic server-side sending requires WhatsApp Business Cloud API credentials and is not claimed by this implementation.

## Required database migration

Run the backend migration command against the target database before deploying either service:

```bash
cd backend
npm run migrate
```

This now includes migrations `014_quotation_subject_numbering.sql` and `015_role_module_permissions.sql`. Take a database backup first. Do not deploy the frontend before the backend migration has completed successfully.

## Verification performed in this workspace

- `node --check` passed for every backend JavaScript source file.
- Frontend `App.jsx` JSX syntax parsing passed using the installed TypeScript parser.
- Backend unit suite: 36 tests passed; the remaining test file could not load because the `pg` dependency is not installed in this workspace (`MODULE_NOT_FOUND`).
- Frontend dependency installation timed out, so a Vite production build and browser/device test could not be completed here.
- No production database migration, live WhatsApp send, deployment, or end-to-end browser test was run.

These ZIPs are source packages for review/staging, not a claim that production deployment or live integration testing has succeeded.
