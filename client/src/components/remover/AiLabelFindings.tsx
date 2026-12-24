import type { MetadataScan, ProvenanceHints } from "@/lib/metadataScan";

export const AI_LABEL_PLATFORMS = {
  instagram: "Instagram / Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
} as const;

export type AiLabelPlatform = keyof typeof AI_LABEL_PLATFORMS;
type LabelScan = Pick<MetadataScan, "status" | "hints">;

const sourceTypeMeanings: Record<string, string> = {
  trainedAlgorithmicMedia: "Created with generative AI",
  compositeWithTrainedAlgorithmicMedia: "Edited with generative AI",
  compositeSynthetic: "Includes a generative AI element",
  algorithmicMedia: "Created by an algorithm without training data",
};

const guidanceLinks: Record<AiLabelPlatform, string> = {
  instagram: "https://transparency.meta.com/enforcement/taking-action/transparency-for-ai-generated-media",
  tiktok: "https://newsroom.tiktok.com/en-us/partnering-with-our-industry-to-advance-ai-transparency-and-literacy",
  linkedin: "https://www.linkedin.com/help/linkedin/answer/a6282984",
  pinterest: "https://newsroom.pinterest.com/news/introducing-gen-ai-labels/",
};

function platformGuidance(platform: AiLabelPlatform, scan: LabelScan | null) {
  const hints = scan?.status === "unsupported" ? undefined : scan?.hints;
  switch (platform) {
    case "instagram":
      if (hints?.aiSourceType?.toLowerCase().includes("trainedalgorithmicmedia")) {
        return "The source-type code above is one of the signals Meta reads to add its AI label. Editing apps can write it even after a small retouch. If the image is AI-made and looks like a photo, it needs the label whatever the file says.";
      }
      return "Meta adds an AI label based on signals in the file or your own disclosure. Since December 2, 2026, photorealistic AI images without the label can lose recommendations on Instagram and Facebook, so turn it on yourself if it applies. Minor AI edits, such as color correction, do not need one.";
    case "tiktok":
      return hints?.c2pa
        ? "This file contains the kind of credential TikTok reads to identify AI-generated uploads. Its meaning depends on what the credential says about the image."
        : "TikTok can label images using AI information inside Content Credentials. Creator disclosures and TikTok’s own AI effects can also produce a label.";
    case "linkedin":
      return hints?.c2pa
        ? "This file contains a credential container. LinkedIn can show a CR icon for supported credentials, including those issued by cameras."
        : "LinkedIn’s CR icon opens a file’s Content Credentials. These can document a camera capture, editing history or the use of AI.";
    case "pinterest":
      return hints?.aiSourceType
        ? "The source-type code above is part of this image’s metadata. Pinterest checks metadata and also analyzes the image itself when applying “AI modified.”"
        : "Pinterest can apply “AI modified” using image classifiers as well as file metadata. It can label a Pin even when the uploaded image has no readable metadata.";
  }
}

const signals: { name: string; read: (hints: ProvenanceHints) => string | undefined }[] = [
  {
    name: "AI-related source type (IPTC)",
    read: ({ aiSourceType }) => {
      if (!aiSourceType) return;
      const meaning = sourceTypeMeanings[aiSourceType];
      return meaning ? `${meaning} · ${aiSourceType}` : aiSourceType;
    },
  },
  {
    name: "Content Credentials (C2PA)",
    read: ({ c2pa, c2paMentions }) => {
      if (!c2pa) return;
      return c2paMentions.length ? `Manifest present · mentions ${c2paMentions.join(", ")}` : "Manifest present";
    },
  },
  { name: "AI tool or workflow", read: (hints) => hints.aiTools.join(", ") || undefined },
  { name: "AIGC marker", read: (hints) => hints.cnAigcLabel ? "AIGC metadata present" : undefined },
];

function SignalValue({ scan, read }: { scan: LabelScan | null; read: (hints: ProvenanceHints) => string | undefined }) {
  const value = scan && scan.status !== "unsupported" ? read(scan.hints) : undefined;
  if (value) return <span className="font-medium text-foreground">{value}</span>;
  if (scan?.status === "complete") return <span className="text-muted-foreground">Not found</span>;
  return <span className="text-amber-200">Unknown</span>;
}

export function AiLabelFindings({ platform, original, cleaned }: {
  platform: AiLabelPlatform;
  original: LabelScan | null;
  cleaned?: LabelScan | null;
}) {
  const comparing = cleaned !== undefined;
  const platformName = AI_LABEL_PLATFORMS[platform];
  const limited = original?.status !== "complete" || (comparing && cleaned?.status !== "complete");
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <table aria-label="Embedded label signals" className="w-full table-fixed border-collapse text-left text-xs leading-relaxed sm:text-sm">
          <thead className="bg-muted/50 text-foreground">
            <tr>
              <th className="px-3 py-2.5 font-semibold sm:px-4" scope="col">Signal</th>
              <th className="px-3 py-2.5 font-semibold sm:px-4" scope="col">Original</th>
              {comparing && <th className="px-3 py-2.5 font-semibold sm:px-4" scope="col">Cleaned copy</th>}
            </tr>
          </thead>
          <tbody>
            {signals.map(({ name, read }) => (
              <tr key={name} className="border-t border-border/70 align-top">
                <th scope="row" className="px-3 py-2.5 font-medium text-foreground sm:px-4">{name}</th>
                <td className="px-3 py-2.5 [overflow-wrap:anywhere] sm:px-4"><SignalValue scan={original} read={read} /></td>
                {comparing && <td className="px-3 py-2.5 [overflow-wrap:anywhere] sm:px-4"><SignalValue scan={cleaned} read={read} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limited && (
        <p className="text-xs leading-relaxed text-amber-200">Unknown means the file could only be partly scanned or its metadata was unavailable.</p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">
        The scan looks for known source-type codes, tool names and workflow markers in metadata. Cameras and editing tools can both add C2PA credentials. Signature verification requires a credential verifier.
      </p>
      <section className="rounded-xl border border-cyan/20 bg-cyan/5 p-4">
        <h3 className="font-display text-sm font-semibold text-foreground">What this means for {platformName}</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {comparing && <strong className="font-medium text-foreground">Cleaned copy. </strong>}
          {platformGuidance(platform, comparing ? cleaned : original)}
        </p>
        <a href={guidanceLinks[platform]} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-medium text-cyan underline underline-offset-4">
          {platform === "instagram" ? "Meta" : platformName} labeling guidance
        </a>
      </section>
    </div>
  );
}
