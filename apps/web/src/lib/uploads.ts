import crypto from "crypto";
import fs from "fs";
import path from "path";
import { ApiError } from "./users";

export const MAX_PROOF_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

export type SupportedImageExt = "png" | "jpg" | "webp";

export interface ValidatedProofImage {
  buffer: Buffer;
  ext: SupportedImageExt;
}

export function getProofUploadsDir(): string {
  const cwd = process.cwd();
  const webRoot = fs.existsSync(path.join(cwd, "apps/web/package.json"))
    ? path.join(cwd, "apps/web")
    : cwd;
  return path.join(webRoot, "public", "uploads", "proofs");
}

export function detectImageExtension(
  bytes: Uint8Array
): SupportedImageExt | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  // JPEG: FF D8 FF
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }

  return null;
}

export function validateProofImageBuffer(
  bytes: Uint8Array
): SupportedImageExt {
  if (bytes.byteLength === 0) {
    throw new ApiError(400, "empty_upload");
  }
  if (bytes.byteLength > MAX_PROOF_IMAGE_BYTES) {
    throw new ApiError(400, "file_too_large");
  }
  const ext = detectImageExtension(bytes);
  if (!ext) {
    throw new ApiError(400, "invalid_image_type");
  }
  return ext;
}

export async function parseAndValidateProofFile(
  file: File
): Promise<ValidatedProofImage> {
  if (file.size > MAX_PROOF_IMAGE_BYTES) {
    throw new ApiError(400, "file_too_large");
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = validateProofImageBuffer(buffer);
  return { buffer, ext };
}

export async function writeValidatedProofImage(
  image: ValidatedProofImage
): Promise<string> {
  const dir = getProofUploadsDir();
  await fs.promises.mkdir(dir, { recursive: true });
  const filename = `${crypto.randomUUID()}.${image.ext}`;
  const fullPath = path.join(dir, filename);
  await fs.promises.writeFile(fullPath, image.buffer);
  return `/uploads/proofs/${filename}`;
}

export async function saveProofImage(file: File): Promise<string> {
  const validated = await parseAndValidateProofFile(file);
  return writeValidatedProofImage(validated);
}
