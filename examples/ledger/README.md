# Ledger: a Moorp example

A small invoicing app to try Moorp's three workspaces:

- **Design**: the components and screens, on canvases under `Ledger/`.
- **Data**: the mock tables (`customers`, `invoices`, `invoice_items`, `settings`).
- **Prototype**: `Ledger`, the screens wired into a working app. New invoices, payments and settings
  changes show up on every screen while it runs (`useTable`), and reset on reload.

```bash
pnpm --filter @moorp/example-ledger dev
```

Then open http://localhost:5174/__moorp/.
