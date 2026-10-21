# 0022: Print designer

Date: 2026-10-22. Status: accepted.

## Context

Each company wants its bilty and load manifest to look like its own paperwork. One may call the bilty a "G.R.", another may leave the payment QR off or print two copies per sheet to save paper. OnlineLR offers some of this. The plan asks for a designer covering sections, columns, copies and terms (docs/PLAN.md 9d, 3F-4). Copies, terms, bank details and which copies hide amounts already live in Settings → Company.

## Decision

- **A layout, not a template language.** `CompanyProfile.printLayouts` keeps a JSON layout for the bilty and one for the manifest. Shared `resolvePrintLayouts` turns what is stored, or nothing, into a complete layout. With nothing stored it reproduces the standard print exactly. Layouts choose among the parts Railivo already prints: sections and their order, headings, details to leave off, a note, text size, and for the bilty one or two copies per A4 sheet. Free HTML or a drag-and-drop canvas was not chosen. It would let a company break a tax document, and it would make every print a support case.
- **Protected parts.** The company heading always prints first. The GSTIN and number, the parties, and the goods with charges and GST can be moved but never left off. The manifest always shows bilty numbers. `resolve*` enforces this even if stored data says otherwise, so an old or hand-edited layout can't produce a document without them. Amounts always come from the bilty, never from the layout.
- **Safe to change.**
  - A layout that no longer validates prints with the defaults instead of failing.
  - Sections or columns added to Railivo later appear in a sensible default place: shown, except the new hub dispatch column, which starts off.
  - "Back to standard print" stores an empty layout.
- **Who:** anyone who prints bilties or loads reads the layout; settings editors change it. Changes are audited with before and after.
- **Where it applies:** the bilty print page and shared links (the API includes the layouts in the public share data), and the load manifest print.

## Consequences

- One bilty component serves every print, so a design change shows everywhere at once.
- Two copies per sheet relies on the company keeping each copy short (small text, fewer details). The print breaks between pairs of copies rather than cutting a copy off.
- The shared-link manifest keeps its short, fixed form for the receiving agent. Only the printed manifest follows the designer.
