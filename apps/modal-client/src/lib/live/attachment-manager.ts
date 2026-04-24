export type AttachmentValidationIssueCode = "unsupported_type";

export type AttachmentValidationIssue = {
  file: File;
  code: AttachmentValidationIssueCode;
  message: string;
};

export type AttachmentMode = "voice" | "text";

export type AttachmentValidationResult = {
  accepted: File[];
  rejected: AttachmentValidationIssue[];
  totalBytes: number;
};

const inferMimeTypeFromName = (name: string): string => {
  const lower = name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".aac")) return "audio/aac";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mkv")) return "video/x-matroska";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".txt")) return "text/plain";
  if (lower.endsWith(".md")) return "text/markdown";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".xml")) return "application/xml";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "application/yaml";
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "text/javascript";
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "text/typescript";
  if (lower.endsWith(".jsx")) return "text/jsx";
  if (lower.endsWith(".css") || lower.endsWith(".scss")) return "text/css";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
  if (lower.endsWith(".py")) return "text/x-python";
  if (lower.endsWith(".go")) return "text/x-go";
  if (lower.endsWith(".rs")) return "text/x-rust";
  if (lower.endsWith(".java")) return "text/x-java";
  if (lower.endsWith(".c") || lower.endsWith(".h")) return "text/x-c";
  if (lower.endsWith(".cpp") || lower.endsWith(".hpp")) return "text/x-c++";
  if (lower.endsWith(".csv")) return "text/csv";
  return "";
};

export const resolveMimeType = (file: File): string =>
  file.type || inferMimeTypeFromName(file.name);

export const isSupportedMediaType = (mimeType: string): boolean =>
  mimeType.startsWith("image/") ||
  mimeType.startsWith("audio/") ||
  mimeType.startsWith("video/");

export const isSupportedTextModeAttachmentType = (mimeType: string): boolean =>
  mimeType.startsWith("image/") ||
  mimeType.startsWith("text/") ||
  mimeType === "application/pdf" ||
  mimeType === "application/json" ||
  mimeType === "application/xml" ||
  mimeType === "application/yaml" ||
  mimeType === "application/x-yaml";

const getSupportedAttachmentLabel = (mode: AttachmentMode): string =>
  mode === "voice"
    ? "images, audio, or video"
    : "images or document/code files";

export const formatBytesAsMb = (bytes: number): string =>
  `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function validateAttachmentSelection(
  incomingFiles: File[],
  existingFiles: File[] = [],
  mode: AttachmentMode = "voice",
): AttachmentValidationResult {
  const accepted: File[] = [];
  const rejected: AttachmentValidationIssue[] = [];
  const existingBytes = existingFiles.reduce((sum, file) => sum + file.size, 0);

  for (const file of incomingFiles) {
    const mimeType = resolveMimeType(file);

    const isSupported =
      mode === "voice"
        ? isSupportedMediaType(mimeType)
        : isSupportedTextModeAttachmentType(mimeType);

    if (!isSupported) {
      rejected.push({
        file,
        code: "unsupported_type",
        message: `${file.name}: Only ${getSupportedAttachmentLabel(mode)} are supported in ${mode} mode.`,
      });
      continue;
    }

    accepted.push(file);
  }

  return {
    accepted,
    rejected,
    totalBytes:
      existingBytes + accepted.reduce((sum, file) => sum + file.size, 0),
  };
}
