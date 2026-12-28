import { useState } from "react";
import { trackEvent } from "@/lib/analytics";
import type { MetadataScan, ProvenanceHints } from "@/lib/metadataScan";

export const AI_LABEL_PLATFORMS = {
  instagram: "Instagram / Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
} as const;

export type AiLabelPlatform = keyof typeof AI_LABEL_PLATFORMS;
type LabelScan = Pick<MetadataScan, "status" | "hints">;

export const sourceTypeMeanings: Record<string, string> = {
  trainedAlgorithmicMedia: "Created with generative AI",
  compositeWithTrainedAlgorithmicMedia: "Edited with generative AI",
  compositeSynthetic: "Includes a generative AI element",
  algorithmicMedia: "Created by an algorithm without training data",
};

const guidanceLinks: Record<AiLabelPlatform, string> = {
  instagram: "https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/",
  tiktok: "https://newsroom.tiktok.com/en-us/partnering-with-our-industry-to-advance-ai-transparency-and-literacy",
  linkedin: "https://www.linkedin.com/help/linkedin/answer/a6282984",
  pinterest: "https://help.pinterest.com/en/article/gen-ai-labels",
};

function platformGuidance(platform: AiLabelPlatform, scan: LabelScan | null) {
  const hints = scan?.status === "unsupported" ? undefined : scan?.hints;
  switch (platform) {
    case "instagram":
      if (hints?.aiSourceType?.toLowerCase().includes("trainedalgorithmicmedia")) {
        return "Meta can use this source declaration as a labeling signal. Editing apps may write one after a small retouch. Disclose photorealistic AI creations and material AI changes, even if you clean the file.";
      }
      return "Meta adds an AI label based on signals in the file or your own disclosure. Since December 2, 2026, photorealistic AI images without the label can lose recommendations on Instagram and Facebook, so turn it on yourself if it applies. Minor AI edits, such as color correction, do not need one.";
    case "tiktok":
      return hints?.c2pa
        ? "TikTok can read AI declarations inside Content Credentials. A credential alone does not mean AI generation. Check each photo in your carousel and disclose realistic AI content."
        : "TikTok can label images using AI information inside Content Credentials. Check each slide. Creator disclosures and TikTok’s own AI effects can also produce a label.";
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
    name: "Digital source type (IPTC)",
    read: ({ aiSourceType, digitalCapture }) => {
      if (!aiSourceType) return digitalCapture ? "Camera capture · digitalCapture" : undefined;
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

const reviewSteps: Record<AiLabelPlatform, string> = {
  instagram: "Check the post’s AI label and Account Status separately. A label alone does not establish that recommendations are restricted. If you received a restriction notice, add any required disclosure or use the review option in the notice if it is wrong.",
  tiktok: "Check whether the post used an AI effect, an automatic label or your own disclosure. Save each carousel image in order. If TikTok sent an enforcement notice, use the appeal option offered in that notice.",
  linkedin: "Open the CR icon to inspect the recorded source and edits. A camera credential can also produce this icon. Check any separate moderation notice for review options.",
  pinterest: "Open the Pin’s AI modified label and look for the appeal option. Pinterest may also use image analysis, so metadata alone cannot settle a disputed label.",
};

export function AiLabelFindings({ platform, original, cleaned, page, inputSource }: {
  page: string;
  inputSource: string;
  platform: AiLabelPlatform;
  original: LabelScan | null;
  cleaned?: LabelScan | null;
}) {
  const [review, setReview] = useState(false);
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
        The scan looks for known source-type codes, tool names and workflow markers in metadata. Cameras and editing tools can both add C2PA credentials. Signatures are unverified. This scan cannot detect pixel watermarks or predict a platform’s decision.
      </p>
      <section className="rounded-xl border border-cyan/20 bg-cyan/5 p-4">
        <h3 className="font-display text-sm font-semibold text-foreground">What this means for {platformName}</h3>
        <div className="my-3 flex flex-wrap gap-1.5">
          {["Before posting", "Already labeled"].map((label, i) => (
            <button type="button" key={label} aria-pressed={review === Boolean(i)}
              className="min-h-9 rounded-lg border border-border px-2.5 text-xs font-medium aria-pressed:border-cyan/50 aria-pressed:bg-cyan/10 aria-pressed:text-cyan"
              onClick={() => {
                if (i && !review) trackEvent("ai_label_review_opened", { page, input_source: inputSource, platform });
                setReview(Boolean(i));
              }}>{label}</button>
          ))}
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {review ? reviewSteps[platform] : platformGuidance(platform, original)}
        </p>
        {review ? (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Keep the original file, export history, work in progress and a screenshot of the notice. Describe only edits you made. A cleaned copy cannot prove the original’s history.</p>
        ) : (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {platform === "tiktok" && "This check does not read VeraDura watermarks. "}
            Follow the platform’s disclosure rules even if the file has no AI tag.
          </p>
        )}
        {platform === "tiktok" && (
          <a href="https://www.tiktok.com/safety/en/transparency/ai-content-identification" target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs font-medium text-cyan underline underline-offset-4">
            Check TikTok AI tools and VeraDura (external upload)
          </a>
        )}
        <a href={guidanceLinks[platform]} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-medium text-cyan underline underline-offset-4">
          {platform === "instagram" ? "Meta" : platformName} labeling guidance
        </a>
      </section>
    </div>
  );
}
