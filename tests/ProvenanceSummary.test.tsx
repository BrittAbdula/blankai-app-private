import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import ProvenanceSummary from "../client/src/components/ProvenanceSummary";
import type { MetadataScan } from "../client/src/lib/metadataScan";
const scan: MetadataScan = { status: "complete", format: "jpeg", findings: [], hints: { c2pa:false, c2paMentions:[], aiTools:[], cnAigcLabel:false, watermarkLikely:[] } };
it.each(["partial", "unsupported"] as const)("does not show a clean verdict for %s scans", status => {
  const html = renderToStaticMarkup(<ProvenanceSummary scan={{ ...scan, status }} />);
  expect(html).not.toContain("No supported metadata containers found");
  expect(html).toContain(status === "partial" ? "incomplete" : "not supported");
});
it("explicitly labels C2PA signature as unverified", () => {
  const html = renderToStaticMarkup(<ProvenanceSummary scan={{ ...scan, hints:{ ...scan.hints, c2pa:true } }} />);
  expect(html).toContain("signature not verified");
  expect(html).not.toContain("Signed C2PA manifest present");
});
