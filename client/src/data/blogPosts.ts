/**
 * BlankAI blog posts.
 *
 * Rewritten on 2026-09-25 for accuracy: the earlier versions described a
 * "pixel fingerprint modification" step the tool no longer performs and that
 * never defeated AI detection. Every factual claim below is sourced at the
 * end of its article. Keep this file free of browser-only imports; the
 * prerender script reads it in Node.
 */

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  date: string;
  dateISO: string;
  /** Last substantive update. */
  dateModified?: string;
  dateModifiedISO?: string;
  author: {
    name: string;
    title: string;
    bio: string;
    avatar: string;
  };
  category: string;
  tags: string[];
  readTime: number;
  featured: boolean;
  coverGradient: string;
  coverImage?: string;
  sections: BlogSection[];
  relatedSlugs: string[];
  sources?: { label: string; href: string }[];
}

export interface BlogSection {
  type: "h2" | "h3" | "p" | "ul" | "ol" | "blockquote" | "callout" | "table" | "cta";
  content?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  variant?: "info" | "warning" | "success" | "tool";
  ctaText?: string;
  ctaHref?: string;
}

const AUTHOR_TEAM: BlogPost["author"] = {
  name: "BlankAI Team",
  title: "The people who build BlankAI",
  bio: "BlankAI builds browser-based tools for inspecting and cleaning image metadata. These guides are written by the same team, checked against vendor documentation, standards and independent tests, and updated when those change. Sources are listed at the end of each article. Corrections: support@blankai.app.",
  avatar: "BA",
};

const UPDATED = { dateModified: "September 25, 2026", dateModifiedISO: "2026-09-25" };

const cover = (slug: string) => `/images/blog/${slug}.webp`;

const S = {
  googleIdentify: { label: "Google: New ways to identify AI-generated media (May 2026)", href: "https://blog.google/innovation-and-ai/products/identifying-ai-generated-media-online/" },
  openaiProvenance: { label: "OpenAI: Advancing content provenance (May 2026)", href: "https://openai.com/index/advancing-content-provenance/" },
  c2paSpec: { label: "C2PA Technical Specification 2.4", href: "https://spec.c2pa.org/specifications/specifications/2.4/specs/_attachments/C2PA_Specification.pdf" },
  c2paConformance: { label: "C2PA conformance program", href: "https://c2pa.org/conformance/" },
  iptcDst: { label: "IPTC Digital Source Type vocabulary", href: "https://cv.iptc.org/newscodes/digitalsourcetype/" },
  iptcSocial: { label: "IPTC: AI disclosure on social media, a work in progress (2026)", href: "https://iptc.org/news/ai-disclosure-on-social-media-a-work-in-progress/" },
  metaMuse: { label: "Meta AI: Introducing Muse Image and Muse Video", href: "https://ai.meta.com/blog/introducing-muse-image-muse-video-msl/" },
  metaLabels: { label: "Meta: Our approach to labeling AI-generated content", href: "https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/" },
  appleSynthid: { label: "Apple Support: SynthID in Apple Intelligence (November 2026)", href: "https://support.apple.com/en-us/149520" },
  geminiHelp: { label: "Gemini Apps Help: watermarks and Content Credentials", href: "https://support.google.com/gemini/answer/17405358" },
  pixelForgery: { label: "David Buchanan: Forging C2PA credentials on Android (August 2026)", href: "https://www.da.vidbuchanan.co.uk/blog/android-c2pa.html" },
  linkedinCr: { label: "LinkedIn Help: Content Credentials", href: "https://www.linkedin.com/help/linkedin/answer/a6282984" },
  exiftool: { label: "ExifTool documentation", href: "https://exiftool.org/" },
  synthidPaper: { label: "SynthID-Image: image watermarking at internet scale (arXiv 2510.09263)", href: "https://arxiv.org/abs/2510.09263" },
  integrityClash: { label: "Integrity Clash: when provenance metadata and watermarks disagree (arXiv 2603.02378)", href: "https://arxiv.org/abs/2603.02378" },
  cooley: { label: "Cooley: EU AI Act transparency obligations take effect (August 2026)", href: "https://www.cooley.com/news/insight/2026/2026-08-03-eu-ai-act-transparency-obligations-take-effect-2-august-2026" },
  euCode: { label: "European Commission: Code of Practice on transparency of AI-generated content", href: "https://digital-strategy.ec.europa.eu/en/policies/code-practice-ai-generated-content" },
  euSignatories: { label: "European Commission: Strong backing for the Code of Practice (July 2026)", href: "https://digital-strategy.ec.europa.eu/en/news/strong-backing-code-practice-transparency-ai-generated-content" },
  euGuidelines: { label: "European Commission: Guidelines on AI transparency obligations", href: "https://digital-strategy.ec.europa.eu/en/policies/guidelines-ai-transparency-obligations" },
  omnibus: { label: "White & Case: EU AI Omnibus enters into force", href: "https://www.whitecase.com/insight-alert/eu-ai-omnibus-enters-force-amending-ai-act" },
  dlaPiper: { label: "DLA Piper: What the EU's new Code of Practice means (July 2026)", href: "https://www.dlapiper.com/en-us/insights/publications/2026/07/what-the-eus-new-code-of-practice-means" },
  ab853: { label: "California AB 853 (bill text)", href: "https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id=202520260AB853" },
  sb1000: { label: "California SB 1000 (chaptered September 2026)", href: "https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id=202520260SB1000" },
  ab2713: { label: "California AB 2713 (chaptered September 2026)", href: "https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id=202520260AB2713" },
  chinaMeasures: { label: "Bird & Bird: China's measures for labeling AI-generated content", href: "https://www.lexology.com/library/detail.aspx?g=5f3028e6-300b-4ac1-8f7a-cf9a0de62378" },
  midjourneyTest: { label: "Numonic: Midjourney metadata, what survives", href: "https://www.numonic.ai/blog/midjourney-metadata-what-survives" },
  comfyNodes: { label: "ComfyUI: nodes.py (SaveImage metadata)", href: "https://github.com/comfyanonymous/ComfyUI/blob/master/nodes.py" },
  pngSpec: { label: "W3C: PNG Specification (Third Edition)", href: "https://www.w3.org/TR/png-3/" },
};

export const blogPosts: BlogPost[] = [
  // ─── 1 ────────────────────────────────────────────────────────────────────────
  {
    slug: "what-is-ai-metadata-and-why-it-matters",
    title: "What Is AI Metadata? The Four Layers Inside an AI Image in 2026",
    description: "AI images now carry up to four kinds of marks: plain metadata, C2PA manifests, invisible watermarks and visible logos. What each one holds, and which can be removed.",
    date: "January 8, 2026",
    dateISO: "2026-01-08",
    dateModified: "November 12, 2026",
    dateModifiedISO: "2026-11-12",
    author: AUTHOR_TEAM,
    category: "Education",
    tags: ["ai metadata", "c2pa", "synthid", "iptc", "image privacy"],
    readTime: 8,
    featured: true,
    coverGradient: "linear-gradient(135deg, oklch(0.15 0.04 220) 0%, oklch(0.22 0.08 260) 100%)",
    coverImage: cover("what-is-ai-metadata-and-why-it-matters"),
    relatedSlugs: ["c2pa-vs-synthid-vs-iptc-ai-image-labels", "does-removing-metadata-remove-synthid", "what-are-content-credentials"],
    sections: [
      { type: "p", content: "An AI-generated image looks like any other JPEG or PNG. Inside, it can carry a surprising amount of information about how it was made. In 2026 that information comes in four layers, and they behave very differently: some are plain text anyone can read or delete, some are cryptographically signed, and some are woven into the pixels themselves." },
      { type: "p", content: "Start with the file you intend to share. This guide helps you distinguish a saved text field, a signed provenance record and a mark carried by the pixels, then decide what you can verify with a metadata viewer." },
      { type: "h2", content: "Layer 1: plain metadata (EXIF, XMP, IPTC, PNG text)" },
      { type: "p", content: "The oldest layer is ordinary file metadata. Cameras use EXIF for device and GPS data. Editing apps use XMP for history and IPTC for captions and credits. PNG files have free-form text chunks. AI tools reuse all of these." },
      { type: "ul", items: [
        "Midjourney writes the prompt, parameters and Job ID into the Description field, your username into Author, and the IPTC digital source type trainedAlgorithmicMedia.",
        "AUTOMATIC1111 and Forge save a “parameters” PNG chunk with prompt, seed, sampler and model. ComfyUI saves the whole workflow graph.",
        "The FLUX.1 reference code writes “AI generated;txt2img;flux” into EXIF Software and your prompt into ImageDescription.",
        "Photoshop exports that used Generative Fill carry the IPTC value compositeWithTrainedAlgorithmicMedia.",
      ] },
      { type: "p", content: "The IPTC digital source type is worth knowing by name. It is a controlled vocabulary: trainedAlgorithmicMedia means fully AI-generated, compositeWithTrainedAlgorithmicMedia means a real image with AI-edited parts. Instagram and Pinterest read it." },
      { type: "h2", content: "Layer 2: C2PA Content Credentials" },
      { type: "p", content: "C2PA manifests are signed records of how a file was made and edited. OpenAI, Google's Gemini app, Adobe Firefly, Microsoft Copilot, Black Forest Labs' API, TikTok's AI tools and Anthropic now sign their image output, as do some cameras and phones. The signature proves the record has not been altered, but the record itself sits in the file like any other metadata, so re-encoding the image leaves it behind." },
      { type: "h2", content: "Layer 3: invisible watermarks" },
      { type: "p", content: "Watermarks are the layer that changed most in 2026. Google's SynthID is embedded in the pixels of every image Google's models produce, and OpenAI has added it to ChatGPT and API images since 19 May 2026. Apple documents SynthID for selected Apple Intelligence tools starting with its 27.2 software releases; an update alone does not add it to older images. Meta uses its own Content Seal on Muse Image output, and TikTok and ByteDance use their own marks. Some local pipelines, including Stability's SDXL scripts and the FLUX.1 reference code, add a simpler DWT-DCT watermark." },
      { type: "p", content: "Watermarks are designed to survive compression, resizing, cropping and screenshots. Removing metadata does not affect them." },
      { type: "h2", content: "Layer 4: visible marks" },
      { type: "p", content: "Some services still draw a mark on the image: Grok Imagine's watermark cannot be turned off, Seedream's API adds an “AI generated” corner label by default, and the Gemini sparkle can now be switched off by most users for new images. Older Meta Imagine images carry “Imagined with AI”." },
      { type: "table", headers: ["Layer", "Stored in", "Examples", "Removed by a metadata cleaner"], rows: [
        ["Plain metadata", "EXIF, XMP, IPTC, PNG text", "Midjourney prompt and username, SD parameters, GPS", "Yes"],
        ["C2PA manifest", "JUMBF box in the file", "ChatGPT, Gemini, Firefly, Copilot", "Yes"],
        ["Invisible watermark", "The pixels", "SynthID, Content Seal, DWT-DCT", "No"],
        ["Visible mark", "The pixels", "Grok logo, Gemini sparkle, Seedream label", "No"],
      ] },
      { type: "h2", content: "How to read a metadata report" },
      { type: "table", headers: ["Finding in your file", "What to investigate", "Limit of the evidence"], rows: [
        ["parameters, prompt or workflow", "Saved generation settings or graph text", "Names and values can be edited. Their presence is not a signature."],
        ["UserComment, Software or ImageDescription", "Which exporter wrote the field and what it contains", "These general-purpose fields also occur in ordinary photos."],
        ["DigitalSourceType", "The declared source category, using the IPTC vocabulary", "A declaration describes a claim about the image. It is not an independent pixel analysis."],
        ["C2PA container", "Use a C2PA verifier to examine signature and trust information", "Detecting a container alone does not validate its signature."],
        ["No supported metadata found", "Check scan completion and whether this is the original download", "An empty report cannot establish that an image was human-made."],
      ] },
      { type: "ol", items: [
        "Keep the original download and inspect a copy in the EXIF Viewer.",
        "Record the file type, exporter, scan status and exact fields shown. Keep prompts and coordinates private when taking screenshots of the report.",
        "If the scan is incomplete, retry with the original file or another supported export before drawing a conclusion.",
        "If you create a cleaned copy, reopen that downloaded copy and compare its report with the original.",
      ] },
      { type: "callout", variant: "info", content: "The next guide explains how to evaluate an output re-scan and a remaining platform label.", ctaText: "Understand what metadata cleaning can establish", ctaHref: "/blog/undetectable-ai-images-guide" },
      { type: "h2", content: "Why the metadata layer still matters to you" },
      { type: "p", content: "Prompts can reveal a working method, account fields can identify a creator, and camera metadata can contain GPS or device details. AI editing may preserve some fields and discard others. Inspect the exported file itself before deciding which information to share." },
      { type: "h2", content: "What metadata removal cannot do" },
      { type: "p", content: "It cannot remove watermarks, it does not affect classifiers that judge an image by its appearance, and it does not change any platform's disclosure rules. If you publish realistic AI content on TikTok, YouTube or Meta's apps, their rules expect a label. Some laws also address removal directly: China's labeling measures prohibit deleting AI labels, and several generators forbid removing provenance data in their terms." },
      { type: "callout", variant: "tool", content: "Want to see which layers a specific file carries? BlankAI's EXIF Viewer and remover read the file's structure in your browser and list what they find.", ctaText: "Inspect a file", ctaHref: "/exif-viewer" },
      { type: "h2", content: "Frequently asked questions" },
      { type: "h3", content: "Does every AI image contain metadata?" },
      { type: "p", content: "No. Export settings, software versions and later conversions affect what survives. A vendor leaving a field undocumented does not establish that it is absent. Inspect the actual file, and treat an empty metadata report as a limited observation about that file." },
      { type: "h3", content: "Can AI metadata be faked?" },
      { type: "p", content: "Plain metadata can be written by anyone. C2PA manifests are signed, which makes forgery harder, but in August 2026 a researcher showed that a rooted Pixel 10 could sign arbitrary images with valid camera credentials. Treat provenance data as evidence, not proof." },
      { type: "h3", content: "Is it legal to remove AI metadata?" },
      { type: "p", content: "It depends on your location, the information being removed and how you use the file. Removing personal details such as GPS is different from removing AI-origin or copyright information. Check applicable law, the generator's terms and the platform's disclosure rules. Cleaning metadata does not cancel a disclosure duty or make an AI-generated image human-made. This is general information, not legal advice." },
      { type: "cta", variant: "tool", content: "Check what your images carry, remove the metadata you do not want to share, and get a report that re-checks the result.", ctaText: "Open the remover", ctaHref: "/#upload" },
    ],
    sources: [S.iptcDst, S.c2paSpec, S.googleIdentify, S.openaiProvenance, S.metaMuse, S.appleSynthid, S.midjourneyTest, S.pixelForgery],
  },

  // ─── 2 ────────────────────────────────────────────────────────────────────────
  {
    slug: "what-are-content-credentials",
    title: "What Are Content Credentials? A Plain-English Guide to C2PA",
    description:
      "Content Credentials are signed C2PA records of how an image was made. What they contain, who adds them, where you see them, and their limits in 2026.",
    date: "January 15, 2026",
    dateISO: "2026-01-15",
    ...UPDATED,
    author: AUTHOR_TEAM,
    category: "Education",
    tags: ["content credentials", "c2pa", "provenance", "cr icon"],
    readTime: 7,
    featured: true,
    coverGradient: "linear-gradient(135deg, oklch(0.16 0.06 210) 0%, oklch(0.23 0.08 250) 100%)",
    coverImage: cover("what-are-content-credentials"),
    relatedSlugs: ["how-to-remove-c2pa-metadata", "c2pa-vs-synthid-vs-iptc-ai-image-labels", "what-is-ai-metadata-and-why-it-matters"],
    sections: [
      { type: "p", content: "Content Credentials are a way to attach a tamper-evident history to a file. They are built on C2PA, an open standard from the Coalition for Content Provenance and Authenticity, whose members include Adobe, Google, Microsoft, OpenAI, Sony and TikTok. When an app or camera supports it, it writes a signed manifest into the file that says what made it and what happened to it since." },
      { type: "h2", content: "What a manifest records" },
      { type: "ul", items: [
        "The claim generator: the app, model or device that signed the manifest.",
        "Actions such as created, edited, cropped or converted, with an IPTC digital source type when AI was involved.",
        "Ingredients: earlier versions of the file and their own manifests, so a chain of edits can be followed.",
        "A digital signature and certificate chain, which lets a verifier check that nothing was changed after signing.",
      ] },
      { type: "p", content: "The current specification is version 2.4, dated April 2026. The C2PA now runs a conformance program and an official trust list of certificate authorities, replacing the interim list it froze on 1 January 2026." },
      { type: "h2", content: "Where you see them" },
      { type: "p", content: "Most of the time you do not see them at all. LinkedIn is the main exception: it shows a CR icon on images and videos with credentials, and clicking it opens the details. You can inspect any file at contentcredentials.org/verify, with Adobe's Content Authenticity app, or with BlankAI's EXIF Viewer. Google added C2PA checks to the Gemini app in May 2026 and has said Search and Chrome will follow." },
      { type: "h2", content: "Who adds them in 2026" },
      { type: "p", content: "OpenAI signs every ChatGPT, Codex and API image. Google says all media made in the Gemini app carries them. Adobe adds them to Firefly images and to Photoshop exports that used generative features. Microsoft adds them in Copilot, Designer and Bing Image Creator. Black Forest Labs signs FLUX API output, TikTok signs content made with its AI tools, and Anthropic has signed image files created by Claude since August 2026. On the camera side, recent Sony, Leica, Canon and Fujifilm bodies and the Pixel 10 can sign photos at capture." },
      { type: "h2", content: "Durable Content Credentials" },
      { type: "p", content: "Because a manifest is file data, it is lost whenever a file is re-encoded, screenshotted or uploaded to a service that strips metadata. Durable Content Credentials address this by pairing the manifest with an invisible watermark or a fingerprint, so a verifier can look the manifest up again from a cloud copy. Removing the manifest from a file does not remove that watermark." },
      { type: "h2", content: "Their limits" },
      { type: "ul", items: [
        "Absence proves nothing: most images online have no credentials, and any re-encode removes them.",
        "Presence is evidence, not proof: in August 2026 a researcher forged valid camera credentials on a rooted Pixel 10, and Google classed the issue as won't fix.",
        "Credentials describe the file's history as recorded by the signing apps. They say nothing about whether the scene is true.",
      ] },
      { type: "h2", content: "Should you keep them?" },
      { type: "p", content: "Keep them when they work for you: a photojournalist's capture record, a portfolio that shows your process, a client who asks for provenance. Consider removing them from copies when they expose things you did not intend, such as a tool chain, account names or a minor AI retouch that triggers a label. If the image is AI-generated and presented as real, keep the label." },
      { type: "callout", variant: "tool", content: "BlankAI shows whether a file has a C2PA manifest and which organizations it mentions, without uploading the file.", ctaText: "Check a file", ctaHref: "/remove-ai-content-credentials" },
    ],
    sources: [S.c2paSpec, S.c2paConformance, S.linkedinCr, S.googleIdentify, S.openaiProvenance, S.pixelForgery],
  },

  // ─── 3 ────────────────────────────────────────────────────────────────────────
  {
    slug: "how-to-remove-c2pa-metadata",
    title: "How to Remove C2PA Metadata from Images (and What Stays)",
    description: "Remove embedded C2PA metadata with a separate export, compare the available methods, and verify the downloaded file without confusing container removal with provenance.",
    date: "January 22, 2026",
    dateISO: "2026-01-22",
    dateModified: "December 23, 2026",
    dateModifiedISO: "2026-12-23",
    author: AUTHOR_TEAM,
    category: "Technical Guide",
    tags: ["remove c2pa", "content credentials", "jumbf", "c2pa remover"],
    readTime: 7,
    featured: true,
    coverGradient: "linear-gradient(135deg, oklch(0.14 0.05 240) 0%, oklch(0.20 0.10 200) 100%)",
    coverImage: cover("how-to-remove-c2pa-metadata"),
    relatedSlugs: ["what-are-content-credentials", "does-removing-metadata-remove-synthid", "c2pa-vs-synthid-vs-iptc-ai-image-labels"],
    sections: [
      { type: "p", content: "To remove an embedded C2PA manifest, create a separate export that omits its provenance container, then inspect the saved output. Decide first whether you need to preserve the original encoding or whether a new PNG, JPEG or WebP export is acceptable. Keep the original with its credentials for your records." },
      { type: "h2", content: "Where C2PA lives in each format" },
      { type: "table", headers: ["Format", "Where the manifest is stored"], rows: [
        ["JPEG", "APP11 segments holding JUMBF boxes"],
        ["PNG", "A caBX chunk"],
        ["WebP", "A C2PA chunk in the RIFF container"],
        ["HEIC, AVIF", "A uuid box in the ISO base media container"],
        ["Any", "Or remotely: a URL in XMP pointing to a cloud manifest"],
      ] },
      { type: "h2", content: "Choose the method for your file" },
      { type: "table", headers: ["Your requirement", "Practical route", "Check before sharing"], rows: [
        ["Keep the original encoding", "BlankAI for JPG, PNG and WebP, or a metadata editor that supports your file", "Confirm exactly which containers were removed. Support varies by format and version."],
        ["Change the format as well", "Convert with BlankAI, for example HEIC to JPEG", "Check format, transparency, orientation and the output scan."],
        ["Keep provenance while removing personal details", "Inspect individual fields and use a tool that supports the required edit", "Changes may invalidate signed credentials. Keep the signed original."],
      ] },
      { type: "h2", content: "Method 1: a clean copy in the browser" },
      { type: "p", content: "For JPG, PNG and WebP, BlankAI copies the compressed picture into a new file and leaves the metadata containers out, so the pixels do not change. HEIC, AVIF and files you convert are decoded and encoded again. It then scans the output for supported metadata containers. Review the output report because an incomplete scan cannot certify that every kind of information is absent." },
      { type: "h2", content: "Method 2: a command-line tool" },
      { type: "p", content: "Command-line tools such as ExifTool can delete metadata blocks without touching the image data, which avoids re-compression. Support for deleting JUMBF differs by version and file format, so check the documentation for your version and verify the output afterwards." },
      { type: "h2", content: "Method 3: export without metadata" },
      { type: "p", content: "An editor may offer a metadata-free export, but another export setting or provenance feature can add information to the new file. Check the exact downloaded output. A screenshot creates its own file and can change resolution, color and metadata." },
      { type: "h2", content: "Verify the downloaded copy" },
      { type: "ol", items: [
        "Inspect the original in the EXIF Viewer and record its file type and scan status. A reported C2PA container indicates a container was detected, without establishing signature validity.",
        "Keep the original. Open a copy in the Content Credentials remover and leave the output format on “Same as original”. Converting to JPEG introduces another lossy encoding.",
        "Run Remove Metadata, download the result and reopen that downloaded file in the viewer. Confirm you selected the new filename rather than the original.",
        "Read the output re-scan status. If it is incomplete or reports remaining containers, investigate that result before treating the file as cleaned.",
        "For signature validation or external provenance lookup, use a dedicated C2PA verifier with a file you are comfortable sharing with that service. A remote match can survive removal of an embedded manifest.",
      ] },
      { type: "table", headers: ["Result", "What you can conclude", "Next action"], rows: [
        ["Complete scan, no supported containers found", "The local scan did not find supported metadata containers in this output", "Keep the result and the original as separate files."],
        ["C2PA still detected", "A supported provenance container remains", "Check the chosen output and whether another editor added credentials."],
        ["Incomplete or unsupported scan", "The inspection cannot establish absence", "Try the original download and a supported export format."],
        ["A verifier still shows credentials", "It may resolve external provenance or use a different discovery method", "Read its report to identify how the record was found."],
      ] },
      { type: "callout", variant: "info", content: "The remover performs the export and output re-scan described above.", ctaText: "Open the C2PA removal tool", ctaHref: "/remove-ai-content-credentials" },
      { type: "callout", variant: "info", content: "A signed record, a plain IPTC field and a pixel watermark answer different questions.", ctaText: "Read the four-layer metadata guide", ctaHref: "/blog/what-is-ai-metadata-and-why-it-matters" },
      { type: "h2", content: "What stays after removal" },
      { type: "p", content: "Invisible watermarks stay. ChatGPT and Gemini images carry SynthID, which both companies' checkers can still read. Durable Content Credentials can be looked up again from a watermark. Verifiers are also starting to cross-check layers: a 2026 paper describes how a watermark that says “AI” next to missing or contradicting credentials is itself a signal." },
      { type: "p", content: "Rules stay too. Platform disclosure rules for AI content apply regardless of metadata. China's labeling measures prohibit removing AI labels, and generators such as Black Forest Labs and xAI forbid removing provenance data in their terms." },
      { type: "cta", variant: "tool", content: "Remove C2PA manifests and other metadata in your browser, keep PNG and WebP formats, and get a verified report.", ctaText: "Remove Content Credentials", ctaHref: "/remove-ai-content-credentials" },
    ],
    sources: [S.c2paSpec, S.exiftool, S.integrityClash, S.openaiProvenance, S.chinaMeasures],
  },

  // ─── 4 ────────────────────────────────────────────────────────────────────────
  {
    slug: "remove-exif-data-complete-guide",
    title: "How to Remove EXIF Data from Photos: The 2026 Guide",
    description:
      "What EXIF reveals, which apps and platforms strip it, and how to remove it on iPhone, Android, Windows, Mac, in the browser or with ExifTool.",
    date: "February 5, 2026",
    dateISO: "2026-02-05",
    ...UPDATED,
    author: AUTHOR_TEAM,
    category: "Technical Guide",
    tags: ["remove exif data", "gps", "photo privacy", "exif remover"],
    readTime: 8,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.13 0.06 260) 0%, oklch(0.19 0.09 230) 100%)",
    coverImage: cover("remove-exif-data-complete-guide"),
    relatedSlugs: ["what-is-ai-metadata-and-why-it-matters", "how-to-remove-c2pa-metadata", "does-removing-metadata-remove-synthid"],
    sections: [
      { type: "p", content: "EXIF is the metadata cameras and phones write into every photo. It was designed to help photographers, and it still does, but it also records where a photo was taken, on which device, and when. This guide covers what is in it, when it leaks, and how to remove it on each platform." },
      { type: "h2", content: "What EXIF contains" },
      { type: "table", headers: ["Field", "Example", "Why it matters"], rows: [
        ["GPSLatitude / GPSLongitude", "Coordinates to a few meters", "Reveals home, work, routines"],
        ["Make / Model / LensModel", "Apple iPhone 15 Pro", "Identifies your device"],
        ["BodySerialNumber", "Camera serial", "Links photos to one camera"],
        ["DateTimeOriginal", "2026:09:12 18:04:11", "Reveals when you were somewhere"],
        ["Software", "Adobe Photoshop, AI tools", "Reveals your workflow"],
        ["MakerNote", "Vendor-specific data", "Can hold internal identifiers"],
      ] },
      { type: "p", content: "EXIF lives in an APP1 segment in JPEG, an eXIf chunk in PNG, an EXIF chunk in WebP, and an Exif item in HEIC and AVIF files." },
      { type: "h2", content: "When EXIF leaks" },
      { type: "p", content: "Large social networks such as Instagram, Facebook and public LinkedIn posts do not show EXIF to other users, according to independent tests, although the platform still receives your original file. The leaks happen elsewhere: email attachments, cloud share links, forums, marketplace listings, and messaging apps when you send a photo as a document or file rather than as a photo." },
      { type: "h2", content: "How to remove EXIF on each platform" },
      { type: "h3", content: "iPhone" },
      { type: "p", content: "In Photos, open a photo, swipe up or tap the info button, then Adjust next to the location and choose No Location. When sharing, tap Options at the top of the share sheet and turn off Location. This removes location but not the rest of EXIF." },
      { type: "h3", content: "Android" },
      { type: "p", content: "Turn off location tags in your camera app's settings to stop recording them. Google Photos can remove an estimated location from a photo's details, but a full clean needs a separate tool." },
      { type: "h3", content: "Windows" },
      { type: "p", content: "Right-click the file, open Properties, then Details, and choose Remove Properties and Personal Information. You can create a cleaned copy or remove selected properties." },
      { type: "h3", content: "Mac" },
      { type: "p", content: "In Preview, open Tools, Show Inspector, then the GPS tab and choose Remove Location Info. Other EXIF fields remain." },
      { type: "h3", content: "In the browser" },
      { type: "p", content: "BlankAI removes all of EXIF, plus XMP, IPTC, C2PA and PNG text, from up to 20 files at once, without uploading them. It shows what each file contained and re-checks the output." },
      { type: "h3", content: "Command line" },
      { type: "p", content: "ExifTool is the reference tool. Running exiftool -all= on a file removes writable metadata in place and keeps a backup copy of the original. It does not re-encode the image." },
      { type: "h2", content: "Keep a private original" },
      { type: "p", content: "EXIF is useful to you: it sorts your library by date and place and records the settings you used. Clean the copies you share, not your archive." },
      { type: "cta", variant: "tool", content: "Remove EXIF and GPS from photos in your browser. Works with iPhone HEIC files too.", ctaText: "Remove EXIF data", ctaHref: "/image-metadata-remover" },
    ],
    sources: [S.exiftool, { label: "ExifTool: EXIF tag reference", href: "https://exiftool.org/TagNames/EXIF.html" }],
  },

  // ─── 5 ────────────────────────────────────────────────────────────────────────
  {
    slug: "undetectable-ai-images-guide",
    title: "Can AI Images Be Undetectable? What Metadata Removal Changes",
    description: "Understand what a clean metadata report proves, why AI labels can remain, and how to verify a private copy without claiming an image is undetectable.",
    date: "February 18, 2026",
    dateISO: "2026-02-18",
    dateModified: "November 12, 2026",
    dateModifiedISO: "2026-11-12",
    author: AUTHOR_TEAM,
    category: "Creator Guide",
    tags: ["remove ai metadata", "ai metadata remover", "c2pa", "synthid", "disclosure"],
    readTime: 6,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.16 0.07 280) 0%, oklch(0.22 0.09 240) 100%)",
    coverImage: cover("undetectable-ai-images-guide"),
    relatedSlugs: ["does-removing-metadata-remove-synthid", "what-is-ai-metadata-and-why-it-matters", "eu-ai-act-article-50-ai-labels-explained"],
    sections: [
      { type: "p", content: "Removing file metadata cannot establish that an AI image is undetectable. A clean report addresses the fields and containers the scanner supports. Pixel watermarks, image-based classifiers and a platform's own records can provide other signals." },
      { type: "callout", variant: "info", content: "Correction to the earlier version of this guide: the claim that “pixel fingerprint modification” makes images harder to detect was unsupported. BlankAI exports a new file and scans its metadata containers." },
      { type: "h2", content: "Define the result you need" },
      { type: "table", headers: ["Your goal", "What to check", "How to judge the result"], rows: [
        ["Remove a saved prompt or workflow", "PNG text fields or EXIF UserComment", "Inspect the downloaded copy and confirm a complete scan."],
        ["Reduce location or device exposure", "GPS, camera and editing metadata", "Review visible text in the image as well as file metadata."],
        ["Preserve an editable workflow", "Your original PNG and a separate workflow export", "Archive both before making a cleaned copy."],
        ["Explain an AI label after uploading", "The platform notice and its current disclosure guidance", "A local metadata report cannot predict every platform decision."],
        ["Prove human authorship", "Documented capture and editing history", "Missing metadata alone cannot establish authorship."],
      ] },
      { type: "h2", content: "Read the output report precisely" },
      { type: "p", content: "BlankAI reports findings from the original, then scans the encoded output. “No supported metadata found” has a useful meaning only when the relevant scan completed. If it was incomplete, absence has not been established. The report does not run a universal watermark detector or validate C2PA signatures." },
      { type: "ol", items: [
        "Inspect the original before cleaning and note the information you want to remove.",
        "Choose the output format and save a separate copy. Check transparency, orientation and visible detail.",
        "Reopen the saved copy in the EXIF Viewer. Confirm its scan completed and review the remaining fields.",
        "Use Image Diff when you need to compare decoded pixels. A different file hash can result from changed containers or encoding even when the visible image looks the same.",
      ] },
      { type: "callout", variant: "info", content: "This walkthrough covers local container checks, signature verification and external provenance lookup.", ctaText: "Verify C2PA removal step by step", ctaHref: "/blog/how-to-remove-c2pa-metadata" },
      { type: "h2", content: "Why a platform may still show an AI label" },
      { type: "p", content: "A platform may consider file metadata, pixel watermarks, its own generation or editing history, automated analysis, or a disclosure supplied by the uploader. A label appearing after cleaning does not reveal which signal was used. Read the platform's notice and keep the exported file and processing report if you need to investigate." },
      { type: "callout", variant: "info", content: "Use the platform guides to find the relevant disclosure and Content Credentials documentation.", ctaText: "Check AI labeling guidance by platform", ctaHref: "/platform-ai-labels" },
      { type: "h2", content: "A repeatable check with a small PNG" },
      { type: "p", content: "Our downloadable PNG example contains three deliberately added text fields. The documented test removes those fields while preserving its decoded RGBA values. That result demonstrates file-container cleaning on one controlled input. It does not test whether a detector can identify AI-generated content." },
      { type: "callout", variant: "info", content: "The Stable Diffusion guide includes both files, field names, dimensions and the measured result.", ctaText: "Try the PNG metadata example", ctaHref: "/blog/stable-diffusion-metadata-guide" },
      { type: "h2", content: "Before sharing a cleaned copy" },
      { type: "ul", items: [
        "Keep the original and any credentials you may need to document the work.",
        "Read the image itself for personal information that is visible in text or faces.",
        "Check the generator terms, platform disclosure requirements and rules that apply to your use.",
        "Describe your result accurately, such as “the output scan found no supported metadata containers.”",
      ] },
      { type: "cta", variant: "tool", content: "Inspect the information in a file and review the output after cleaning.", ctaText: "Open the metadata remover", ctaHref: "/#upload" },
    ],
    sources: [S.c2paSpec, S.googleIdentify, S.iptcDst],
  },

  // ─── 6 ────────────────────────────────────────────────────────────────────────
  {
    slug: "midjourney-metadata-removal",
    title: "Midjourney Metadata: What's in Your Downloads and How to Remove It",
    description:
      "Midjourney downloads carry your prompt, Job ID, username and an IPTC AI label in plain metadata. How to see it, what platforms read, and how to remove it.",
    date: "March 3, 2026",
    dateISO: "2026-03-03",
    ...UPDATED,
    author: AUTHOR_TEAM,
    category: "Tool-Specific Guide",
    tags: ["midjourney metadata", "midjourney job id", "iptc", "remove metadata"],
    readTime: 6,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.15 0.06 300) 0%, oklch(0.21 0.08 260) 100%)",
    coverImage: cover("midjourney-metadata-removal"),
    relatedSlugs: ["stable-diffusion-metadata-guide", "what-is-ai-metadata-and-why-it-matters", "c2pa-vs-synthid-vs-iptc-ai-image-labels"],
    sections: [
      { type: "p", content: "Midjourney has not published documentation about the metadata in its downloads, but independent tests of files from midjourney.com since about October 2025 show a consistent set of fields. All of it is plain, unsigned metadata that anyone can read." },
      { type: "h2", content: "What a Midjourney download contains" },
      { type: "table", headers: ["Field", "Contents"], rows: [
        ["Description", "Your full prompt, every parameter, and the Job ID"],
        ["Digital Image GUID", "The Job ID as a UUID"],
        ["Author", "Your Midjourney username"],
        ["Creation time", "When the image was generated"],
        ["IPTC Digital Source Type", "trainedAlgorithmicMedia (AI-generated)"],
      ] },
      { type: "p", content: "Midjourney adds no C2PA manifest and has not documented any invisible watermark. Images saved from Discord usually lose these fields, because Discord re-processes uploads." },
      { type: "h2", content: "Why it matters" },
      { type: "p", content: "Your username links the file to your account and public gallery, and the Job ID identifies the exact generation. The prompt is your working method. When you send a file to a client, post it on a forum or sell it as a print, all of this travels with it." },
      { type: "h2", content: "What platforms read" },
      { type: "p", content: "The IPTC digital source type is the field platforms look for. Instagram and Facebook treat it as an AI signal, and Pinterest names IPTC metadata as one of the inputs to its “AI modified” label, next to its own classifiers. Removing the field removes that automatic signal, but platform rules on disclosing AI content still apply." },
      { type: "h2", content: "How to see and remove it" },
      { type: "ol", items: [
        "Download the image from midjourney.com.",
        "Drop it into the EXIF Viewer to read the Description, Author and GUID fields.",
        "Open the Midjourney guide page or the main remover and select Remove Metadata.",
        "Keep your original if you want the prompt for your records.",
      ] },
      { type: "cta", variant: "tool", content: "Remove your prompt, Job ID and username from Midjourney images in your browser.", ctaText: "Clean Midjourney images", ctaHref: "/remove-metadata-from-midjourney-images" },
    ],
    sources: [S.midjourneyTest, S.iptcDst, S.iptcSocial],
  },

  // ─── 7 ────────────────────────────────────────────────────────────────────────
  {
    slug: "stable-diffusion-metadata-guide",
    title: "Stable Diffusion Metadata: PNG Text Chunks, Prompts and Workflows",
    description: "Find AUTOMATIC1111 parameters and ComfyUI workflow fields, inspect a downloadable PNG example, and verify cleaned output while keeping your editable originals.",
    date: "March 10, 2026",
    dateISO: "2026-03-10",
    dateModified: "December 23, 2026",
    dateModifiedISO: "2026-12-23",
    author: AUTHOR_TEAM,
    category: "Tool-Specific Guide",
    tags: ["stable diffusion metadata", "png info", "comfyui workflow", "automatic1111"],
    readTime: 7,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.14 0.05 160) 0%, oklch(0.20 0.08 200) 100%)",
    coverImage: cover("stable-diffusion-metadata-guide"),
    relatedSlugs: ["midjourney-metadata-removal", "what-is-ai-metadata-and-why-it-matters", "how-to-remove-c2pa-metadata"],
    sections: [
      { type: "p", content: "Stable Diffusion metadata depends on the application, save settings and file format. For PNG output, start by checking the text keys parameters, prompt and workflow. These can expose generation settings or graph data that a viewer's EXIF-only panel may not show." },
      { type: "h2", content: "Which fields to inspect" },
      { type: "table", headers: ["Export path", "Field or container to inspect", "What it may contain"], rows: [
        ["AUTOMATIC1111 PNG with metadata enabled", "PNG text key parameters", "Prompt and saved generation settings"],
        ["AUTOMATIC1111 JPEG or WebP with metadata enabled", "EXIF UserComment", "Generation text stored outside PNG text chunks"],
        ["ComfyUI SaveImage PNG", "prompt and extra PNG information such as workflow", "Executed graph data and supplied workflow information"],
        ["Converted or re-saved image", "Inspect the actual output file", "The original fields may have been omitted, changed or replaced"],
      ] },
      { type: "p", content: "The AUTOMATIC1111 image-saving code controls text fields through its metadata setting. ComfyUI's SaveImage code writes prompt when supplied and extra fields when supplied, unless metadata is disabled. Custom nodes and other interfaces can use different export paths." },
      { type: "h2", content: "Inspect and clean a copy" },
      { type: "ol", items: [
        "Keep the original image and export an editable workflow separately if you will need it later.",
        "Open the file in the EXIF Viewer. Check PNG text as well as camera-style EXIF fields.",
        "Use the Stable Diffusion remover and keep “Same as original”, so the picture and its transparency are copied unchanged.",
        "Download the cleaned file and reopen it. Confirm the output scan completed and check whether parameters, prompt or workflow remain.",
        "Compare the picture, dimensions and transparency. Keep the original if the new format or appearance does not meet your needs.",
      ] },
      { type: "callout", variant: "info", content: "The tool shows what it finds before cleaning and re-scans the result.", ctaText: "Open the Stable Diffusion metadata remover", ctaHref: "/remove-metadata-from-stable-diffusion-images" },
      { type: "h2", content: "Downloadable example and measured result" },
      { type: "p", content: "On November 12, 2026 we tested a 32×32 RGBA PNG created for this guide. It contains a cyan rectangle, a transparent region and three text keys: parameters, prompt and workflow. The values are illustrative placeholders. This is a synthetic container example, not an image generated by Stable Diffusion or a runnable ComfyUI graph." },
      { type: "callout", variant: "info", content: "Save this small PNG, then select it in the viewer or remover to inspect the three fields.", ctaText: "Open the original PNG example", ctaHref: "/examples/png-metadata-demo.png" },
      { type: "table", headers: ["Check", "Original example", "Cleaned PNG"], rows: [
        ["Dimensions", "32×32", "32×32"],
        ["PNG text keys", "parameters, prompt, workflow", "None found"],
        ["Scan status", "Complete", "Complete"],
        ["Decoded RGBA values", "Reference pixels", "All values equal to the original in this test"],
        ["Transparent region", "Alpha 0", "Alpha 0"],
      ] },
      { type: "p", content: "The test used BlankAI's image processing code of that date in Chrome 157 with PNG output. Both input and output scans completed, and the output had no reported residual containers. Equality was checked across all 4,096 RGBA byte values. These observations apply to this small example. Test your own images, especially when changing formats or using unusual color profiles." },
      { type: "callout", variant: "info", content: "Compare this output with the original, or inspect it again locally.", ctaText: "Open the cleaned PNG example", ctaHref: "/examples/png-metadata-demo-clean.png" },
      { type: "callout", variant: "info", content: "The short Pillow script reproduces the original example and its three text fields. Save it in a working folder and run it with Python and Pillow installed.", ctaText: "Download the example creation script", ctaHref: "/examples/png-metadata-demo.py" },
      { type: "h2", content: "When the expected metadata is missing" },
      { type: "table", headers: ["Symptom", "Possible explanation", "Useful next check"], rows: [
        ["PNG Info is empty", "Metadata saving was disabled or the file was converted", "Inspect the original local export and the application save settings."],
        ["A workflow will not reload", "The workflow field is missing or incomplete", "Use the separately saved workflow and original image. Cleaning intentionally discards these fields."],
        ["The scan is incomplete", "The file structure could not be fully read", "Try a fresh supported export before concluding that the metadata is absent."],
        ["An AI label remains", "The label may use signals outside these fields", "Review the platform notice and the distinction between containers and pixels."],
      ] },
      { type: "h2", content: "Keep the scope of the test clear" },
      { type: "p", content: "This example checks PNG text removal and pixel equality. It does not test invisible watermark removal, model detection, arbitrary steganography or every custom-node export. A metadata cleaner's result cannot establish that an image is undetectable." },
      { type: "callout", variant: "info", content: "Use this checklist to interpret a clean report and a remaining AI label.", ctaText: "Understand the limits of metadata removal", ctaHref: "/blog/undetectable-ai-images-guide" },
    ],
    sources: [{ label: "AUTOMATIC1111 image-saving source", href: "https://github.com/AUTOMATIC1111/stable-diffusion-webui/blob/master/modules/images.py" }, S.comfyNodes, S.pngSpec],
  },

  // ─── 8 (new) ──────────────────────────────────────────────────────────────────
  {
    slug: "does-removing-metadata-remove-synthid",
    title: "Does Removing Metadata Remove SynthID? How to Check",
    description:
      "Removing metadata leaves SynthID in the pixels. Learn how to check ChatGPT and Gemini images, compare C2PA and watermark results, and interpret a missing signal.",
    date: "September 25, 2026",
    dateISO: "2026-09-25",
    dateModified: "December 29, 2026",
    dateModifiedISO: "2026-12-29",
    author: AUTHOR_TEAM,
    category: "Education",
    tags: ["synthid", "ai watermark", "remove synthid", "google", "openai"],
    readTime: 6,
    featured: true,
    coverGradient: "linear-gradient(135deg, oklch(0.16 0.06 200) 0%, oklch(0.22 0.09 170) 100%)",
    coverImage: cover("does-removing-metadata-remove-synthid"),
    relatedSlugs: ["c2pa-vs-synthid-vs-iptc-ai-image-labels", "what-is-ai-metadata-and-why-it-matters", "undetectable-ai-images-guide"],
    sections: [
      { type: "p", content: "No. Removing metadata leaves a SynthID watermark intact when the image pixels stay the same. That’s why a photo can pass a metadata scan with no findings and still show up as made or edited with OpenAI in a watermark check." },
      { type: "h2", content: "What is SynthID and who uses it?" },
      { type: "p", content: "Google DeepMind developed SynthID to mark generated media. For images, a model embeds a pattern in the pixels that a detector can read even after some common edits. Google uses it for Gemini images. OpenAI also uses it for supported ChatGPT and API images. Other participating providers include Apple, NVIDIA and Kakao." },
      { type: "h2", content: "How to check an image for SynthID" },
      { type: "ol", items: [
        "Start with the original download. A screenshot records what was on your screen and can lose the source file’s credentials. A crop or a converted copy can also weaken a watermark.",
        "Choose the checker for the source you suspect. OpenAI checks its own tools, including ChatGPT. Google’s SynthID Detector covers Gemini and participating providers, including OpenAI.",
        "Only upload an image you can share with the service. If you need to keep a private photo on your device, inspect the embedded metadata locally and leave the watermark question open.",
        "Read the provider name and the signal type separately. A result on Google’s site can attribute the image to OpenAI. That does not mean Gemini created it.",
      ] },
      { type: "callout", content: "Checking a ChatGPT image? Preview the file locally first. If you choose to upload it, BlankAI sends the original to OpenAI and displays the C2PA and SynthID results separately.", ctaText: "Open the OpenAI Image Checker", ctaHref: "/openai-image-checker" },
      { type: "p", content: "For a Gemini image or an unknown source, Google’s checker looks for supported watermarks and also reads Content Credentials. Finding a credential from a camera or editor alone tells you nothing about whether OpenAI processed the picture." },
      { type: "callout", content: "The Google tool opens on a separate site. You choose which file to upload there.", ctaText: "Open Google’s SynthID Detector", ctaHref: "https://synthid.com/" },
      { type: "h2", content: "Why two checkers can identify the same ChatGPT image" },
      { type: "p", content: "Suppose OpenAI Verify names a ChatGPT image model and Google reports a SynthID watermark from OpenAI on the same drawing. Both tools may have read the same watermark. Two matching screens do not necessarily give you two independent pieces of evidence. Look at the details to see whether the file also has signed credentials." },
      { type: "p", content: "A match tells you an OpenAI tool likely contributed to the file. Someone could have started with their own photograph or sketch and requested an edit. The match cannot tell you who drew the original, how much the model changed or whether the scene is real." },
      { type: "h2", content: "How to read OpenAI verification results" },
      { type: "table", headers: ["OpenAI C2PA", "OpenAI SynthID", "What you can conclude"], rows: [
        ["Detected", "Detected", "Both the signed record and the watermark point to OpenAI. They do not establish the full edit history."],
        ["Not detected", "Detected", "The checker found a watermark. A sharing app may have discarded the credentials, or the file may have credentials from another issuer."],
        ["Detected", "Not detected", "The signed record identifies OpenAI. The checker found no supported watermark in this copy."],
        ["Not detected", "Not detected", "Neither check found an OpenAI signal. Older files, edits and other generators can all give this result."],
      ] },
      { type: "p", content: "An invalid signature means the checker could not validate the record. Treat the claimed issuer as unverified. If the service times out or returns an error, you have no completed result for that check." },
      { type: "h2", content: "What survives a metadata-only copy?" },
      { type: "p", content: "A JPEG, PNG or WebP file can hold both compressed picture data and separate records such as EXIF location, XMP tags or a C2PA manifest. BlankAI’s same-format cleaner can copy the picture data without re-encoding it while dropping those records. An invisible pattern in that picture data stays with the copy." },
      { type: "p", content: "Try the crane sample in the local AI label checker. The original PNG contains an OpenAI manifest. The local scan shows the manifest and the AI creation declaration. After cleaning, the file scan can no longer find them. Neither local scan runs a SynthID detector, so neither result tells you whether the pixels carry a watermark." },
      { type: "cta", variant: "tool", content: "Compare the sample’s metadata before and after cleaning without uploading a file.", ctaText: "Try the local AI label checker", ctaHref: "/ai-info-remover" },
      { type: "h2", content: "Can a metadata remover erase SynthID?" },
      { type: "p", content: "A tool that preserves the pixels cannot erase a signal embedded in them. An export that changes the pixels can affect detection, but a missed detection does not prove the watermark is gone. Keep the original if you may need to document the source later." },
      { type: "p", content: "Use a cleaned copy when you want to keep location, device details or editing history private. If the platform asks how the image was made, describe the actual work, including any AI edits, regardless of what a checker found." },
    ],
    sources: [
      { label: "Google DeepMind’s SynthID Detector and Content Credentials update", href: "https://blog.google/innovation-and-ai/technology/ai/new-updates-to-synthid-detector/" },
      { label: "OpenAI Verify and its supported signals", href: "https://openai.com/research/verify/" },
      { label: "OpenAI’s guide to interpreting provenance checks", href: "https://developers.openai.com/api/docs/guides/content-provenance" },
      S.synthidPaper, S.openaiProvenance,
    ],
  },

  // ─── 9 (new) ──────────────────────────────────────────────────────────────────
  {
    slug: "c2pa-vs-synthid-vs-iptc-ai-image-labels",
    title: "C2PA vs SynthID vs IPTC: The Three Ways AI Images Are Labeled",
    description:
      "IPTC tags, C2PA manifests and invisible watermarks label AI images in different ways. Where each lives, what survives a screenshot, and what can be removed.",
    date: "September 25, 2026",
    dateISO: "2026-09-25",
    dateModified: "December 29, 2026",
    dateModifiedISO: "2026-12-29",
    author: AUTHOR_TEAM,
    category: "Education",
    tags: ["c2pa", "synthid", "iptc digital source type", "ai labels"],
    readTime: 6,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.15 0.05 230) 0%, oklch(0.22 0.08 290) 100%)",
    coverImage: cover("c2pa-vs-synthid-vs-iptc-ai-image-labels"),
    relatedSlugs: ["does-removing-metadata-remove-synthid", "what-are-content-credentials", "what-is-ai-metadata-and-why-it-matters"],
    sections: [
      { type: "p", content: "When a platform decides an image is AI-generated, it is usually reading one of three things: an IPTC tag, a C2PA manifest, or an invisible watermark. They were designed for different jobs, and they fail in different ways." },
      { type: "table", headers: ["", "IPTC digital source type", "C2PA manifest", "Invisible watermark (SynthID etc.)"], rows: [
        ["Stored in", "XMP or IPTC metadata", "JUMBF box in the file", "The pixels"],
        ["Signed", "No", "Yes", "No, but proprietary"],
        ["Survives re-encoding", "No", "No", "Yes"],
        ["Survives a screenshot", "No", "No", "Designed to"],
        ["Who writes it", "Midjourney, Photoshop, Apple, many apps", "OpenAI, Google, Adobe, Microsoft, TikTok, cameras", "Google, OpenAI, Meta, TikTok, ByteDance"],
        ["Who reads it", "Instagram, Pinterest", "LinkedIn, TikTok, Meta, verifiers", "The vendor's own checker"],
        ["Removed by a metadata cleaner", "Yes", "Yes", "No"],
      ] },
      { type: "h2", content: "IPTC: a simple, standard word" },
      { type: "p", content: "The IPTC digital source type is a field with a value from a fixed vocabulary. trainedAlgorithmicMedia means an image made by AI; compositeWithTrainedAlgorithmicMedia means a real image with AI-edited parts. It is easy to write and easy to read, which is why platforms adopted it first, and just as easy to lose." },
      { type: "h2", content: "C2PA: a signed history" },
      { type: "p", content: "A C2PA manifest describes what made a file and what was done to it, and it is signed, so tampering is detectable. It can carry the same digital source type inside its actions. But it is still file data: re-encoding or stripping the file removes it, and its absence proves nothing." },
      { type: "h2", content: "Watermarks: a mark that travels with the pixels" },
      { type: "p", content: "Watermarks exist because metadata is fragile. SynthID, Meta's Content Seal and ByteDance's watermarks sit in the pixel values and survive the things that remove metadata. The trade-off is that each vendor mostly detects its own: Meta's detector does not read SynthID, and Google's does not read Content Seal." },
      { type: "callout", content: "For a ChatGPT image, compare the OpenAI signature check and the pixel watermark result. Verification requires uploading the image to OpenAI.", ctaText: "Check a ChatGPT image for C2PA and SynthID", ctaHref: "/openai-image-checker" },
      { type: "h2", content: "Why platforms combine them" },
      { type: "p", content: "The EU Code of Practice on AI-generated content asks providers for at least two layers, signed metadata plus an imperceptible watermark, precisely because each covers the other's weakness. Verifiers are starting to cross-check them: a 2026 paper describes how a watermark that contradicts a file's credentials, or appears where credentials are missing, is itself informative." },
      { type: "h2", content: "What you can control" },
      { type: "p", content: "The first two columns are file metadata, so you can see and remove them. The watermark is not in your control once the image is generated. If a label came from an editing tool's metadata on a genuine photo, cleaning a copy removes that signal. If the image is AI-generated, the watermark and the platforms' disclosure rules still apply." },
      { type: "cta", variant: "tool", content: "BlankAI reports IPTC source types and C2PA manifests in any file, and tells you which watermark its generator uses.", ctaText: "Check a file", ctaHref: "/exif-viewer" },
    ],
    sources: [S.iptcDst, S.c2paSpec, S.googleIdentify, S.metaMuse, S.iptcSocial, S.integrityClash, S.euCode],
  },

  // ─── 10 (new) ─────────────────────────────────────────────────────────────────
  {
    slug: "eu-ai-act-article-50-ai-labels-explained",
    title: "EU AI Act Article 50: What the AI Labeling Rules Mean for Creators",
    description:
      "Article 50 has applied since 2 August 2026. What AI providers must mark, what deepfake publishers must disclose, and what the Code of Practice adds.",
    date: "September 25, 2026",
    dateISO: "2026-09-25",
    author: AUTHOR_TEAM,
    category: "Regulation",
    tags: ["eu ai act", "article 50", "ai labeling", "code of practice"],
    readTime: 7,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.16 0.05 250) 0%, oklch(0.21 0.07 210) 100%)",
    coverImage: cover("eu-ai-act-article-50-ai-labels-explained"),
    relatedSlugs: ["california-ai-transparency-act-sb-942-explained", "c2pa-vs-synthid-vs-iptc-ai-image-labels", "does-removing-metadata-remove-synthid"],
    sections: [
      { type: "p", content: "The EU AI Act's transparency rules for AI-generated content became applicable on 2 August 2026. They mostly bind the companies that build AI systems, but one part applies to anyone who publishes deepfakes. This is a plain summary, not legal advice." },
      { type: "h2", content: "Providers must mark AI output" },
      { type: "p", content: "Article 50(2) requires providers of generative AI systems to mark synthetic audio, images, video and text in a machine-readable format so it can be detected as AI-generated. Fines can reach 15 million euros or 3% of worldwide turnover. The Digital Omnibus on AI, in force since late July 2026, gives systems already on the market before 2 August until 2 December 2026 to comply." },
      { type: "h2", content: "Deployers must disclose deepfakes" },
      { type: "p", content: "Article 50(4) is the part that reaches creators. If you use an AI system to generate or manipulate image, audio or video content that is a deepfake, meaning it resembles real people, places or events and could falsely appear authentic, you must disclose that it was artificially generated or manipulated. For evidently artistic, creative, satirical or fictional work, the disclosure can be made in a way that does not spoil the work." },
      { type: "h2", content: "The Code of Practice" },
      { type: "p", content: "The Commission's Code of Practice on transparency of AI-generated content was finalized on 10 June 2026. The first signatories, published on 31 July, included Google, OpenAI, Meta, Microsoft, Anthropic, Black Forest Labs, Mistral and others, and signing remains open. Its technical section asks providers to:" },
      { type: "ul", items: [
        "use at least two marking layers: signed, timestamped metadata and an imperceptible watermark, with fingerprinting optional;",
        "offer free detection through a public specification, software or API;",
        "preserve existing markings and prohibit removing or tampering with them in their terms of service;",
        "not market or promote tools whose purpose is to circumvent markings;",
        "make watermark detection interoperable by 2 February 2027.",
      ] },
      { type: "h2", content: "What is exempt" },
      { type: "p", content: "The Commission's guidelines of 20 July 2026 exempt assistive and standard editing that does not substantially alter content, among other cases. Resizing, format conversion and ordinary retouching are not what the marking duty is about." },
      { type: "h2", content: "What it means in practice" },
      { type: "ul", items: [
        "Expect nearly all images from major AI services to carry both a manifest and a watermark by December 2026.",
        "Generator terms of service will prohibit removing those markings.",
        "If you publish realistic AI content that could pass as real, disclose it. Removing metadata does not change that duty.",
        "Removing personal metadata, such as GPS or device details, from your own photos is unaffected.",
      ] },
      { type: "cta", variant: "tool", content: "See what a file already carries before you publish it in the EU.", ctaText: "Inspect a file", ctaHref: "/exif-viewer" },
    ],
    sources: [S.cooley, S.omnibus, S.euCode, S.euSignatories, S.euGuidelines, S.dlaPiper],
  },

  // ─── 11 (new) ─────────────────────────────────────────────────────────────────
  {
    slug: "california-ai-transparency-act-sb-942-explained",
    title: "California's AI Transparency Act (SB 942): What Changes for Images",
    description:
      "California's AI Transparency Act after the September 2026 amendments: provider duties, provenance data and platform rules taking effect in 2027.",
    date: "September 25, 2026",
    dateISO: "2026-09-25",
    dateModified: "November 12, 2026",
    dateModifiedISO: "2026-11-12",
    author: AUTHOR_TEAM,
    category: "Regulation",
    tags: ["sb 942", "ab 853", "california ai transparency act", "ai disclosure"],
    readTime: 6,
    featured: false,
    coverGradient: "linear-gradient(135deg, oklch(0.17 0.06 60) 0%, oklch(0.21 0.07 20) 100%)",
    coverImage: cover("california-ai-transparency-act-sb-942-explained"),
    relatedSlugs: ["eu-ai-act-article-50-ai-labels-explained", "what-are-content-credentials", "c2pa-vs-synthid-vs-iptc-ai-image-labels"],
    sections: [
      { type: "p", content: "California's AI Transparency Act became operative on 2 August 2026 under AB 853. SB 1000 changed the provider rules immediately when it was signed on 30 September 2026. AB 2713, signed the same day, revised the platform rules that start in 2027. This guide summarizes the chaptered laws as reviewed on 12 November 2026; it is not legal advice." },
      { type: "h2", content: "Who the provider rules cover" },
      { type: "p", content: "SB 1000 removed the one-million-monthly-user threshold. A covered provider is now a person that creates, codes or otherwise produces a generative AI system publicly accessible in California. The law has specific exclusions, including a temporary exclusion before 1 January 2029 for systems designed primarily as assistive technology for people with disabilities." },
      { type: "h2", content: "Latent disclosures and verification" },
      { type: "p", content: "To the extent technically feasible, providers must include a latent disclosure in images, video and audio their systems create or alter, except for minor modifications defined by the law. The disclosure identifies the provider, system and version, creation or alteration time, a unique identifier, and whether the content was created or altered. It must meet the law's durability, compatibility and standards requirements." },
      { type: "p", content: "Providers must make a disclosure verification tool available at no cost. It must support checks on uploaded content or a URL and access through technology such as an API, subject to the law's access and privacy rules. A qualifying third-party tool can satisfy this requirement. SB 1000 removed this chapter's earlier requirement to offer a visible manifest-disclosure option; other disclosure rules can still apply." },
      { type: "h2", content: "What happens if a licensee disables compliance" },
      { type: "p", content: "If a provider knows an identifiable licensee modified a licensed system so it no longer complies, the provider must terminate authorization or send a noncompliance notice within 72 hours of discovery. A notified licensee has 96 hours after receiving the notice to bring the system into compliance or stop using or making it available, and report its action. The provider must report specified failures to respond or comply to the Attorney General." },
      { type: "h2", content: "Platform and device requirements" },
      { type: "ul", items: [
        "From 1 January 2027, covered large online platforms must detect and surface qualifying provenance information. AB 2713 also prohibits knowingly stripping qualifying system provenance data or digital signatures from uploads, distributed content or downloads, to the extent technically feasible. These duties do not require platforms to retain, display or provide downloads of personal information.",
        "From 1 January 2027, GenAI hosting platforms must not knowingly make available systems that do not place the disclosures required by the Act.",
        "From 1 January 2028, the capture-device rules apply to devices first produced for sale in California on or after that date. Manufacturers must offer latent-disclosure functionality and enable it by default, within the law's technical-feasibility and standards limits. This is not a blanket requirement to retrofit every existing device.",
      ] },
      { type: "h2", content: "Enforcement" },
      { type: "p", content: "The Act provides for public civil enforcement by the Attorney General, a city attorney or county counsel. Its general penalty is $5,000 per violation, with each day of continuing violations by specified regulated entities counted separately. False claims that a system primarily serves as assistive technology are subject to a separate rule and higher penalty. Consult the statute for the applicable provision." },
      { type: "h2", content: "What this means for image users" },
      { type: "p", content: "Personal metadata such as GPS coordinates is different from system provenance that identifies how content was created. The Act assigns different duties to providers, licensees, hosting platforms, large online platforms and device manufacturers. It does not establish a blanket permission to remove AI-origin or copyright information. Check the rules that apply to your role, location and intended publication, along with the generator's terms and the platform's disclosure requirements." },
      { type: "cta", variant: "tool", content: "Inspect the metadata and provenance containers in a file before deciding what to share.", ctaText: "Inspect a file", ctaHref: "/exif-viewer" },
    ],
    sources: [S.ab853, S.sb1000, S.ab2713],
  },
];

export function getPostBySlug(slug: string): BlogPost | undefined {
  return blogPosts.find((post) => post.slug === slug);
}

export function getRelatedPosts(slugs: string[]): BlogPost[] {
  return slugs.map((slug) => getPostBySlug(slug)).filter((post): post is BlogPost => Boolean(post));
}

export const categories = Array.from(new Set(blogPosts.map((post) => post.category)));
