import type { useInvoiceDocumentPackageWorkspace } from "../../src/features/invoices/useInvoiceDocumentPackageWorkspace.ts";

type Options = Parameters<typeof useInvoiceDocumentPackageWorkspace>[0];
type Dependencies = Pick<Options, "client" | "templates" | "feedback">;

export const documentOutputContext = {
  businessDate: "2026-12-01",
  customerId: 1,
  rowVersion: "v1",
};

// Browser harnesses are bundled from JavaScript; keep their complete hook input
// in the TypeScript project so a newly required production field fails the build.
export function documentPackageOptions(overrides: Dependencies & Partial<Options>): Options {
  return {
    ...documentOutputContext,
    invoiceId: 7,
    previewAllowed: true,
    exportAllowed: true,
    emailAllowed: true,
    desktopAvailable: false,
    defaultExportDirectory: "",
    onPreviewGenerated() {},
    ...overrides,
  };
}
