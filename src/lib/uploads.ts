import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { isSupabaseBackend } from "./backend";
import { MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES } from "./constants";
import { getUploadsDir } from "./paths";
import { createAdminClient } from "./supabase/admin";

export const PRODUCT_IMAGE_BUCKET = "product-images";
export const VERIFICATION_BUCKET = "verification-documents";

export type BinaryCheck =
  | { ok: true; ext: "jpg" | "png" | "webp" | "pdf"; mime: string; buffer: Buffer }
  | { ok: false; error: string };

function startsWith(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) return false;
  return bytes.every((byte, index) => buffer[index] === byte);
}

function sniffImage(buffer: Buffer): { ext: "jpg" | "png" | "webp"; mime: string } | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return { ext: "jpg", mime: "image/jpeg" };
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ext: "png", mime: "image/png" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

function isPdf(buffer: Buffer): boolean {
  return startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
}

/**
 * Validates an uploaded product image. Both the declared MIME type and the
 * file's magic bytes must agree; SVG uploads are rejected (stored XSS risk).
 */
export async function validateImageUpload(file: File): Promise<BinaryCheck> {
  if (!file || file.size === 0) return { ok: false, error: "The image file is empty." };
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: `Images must be ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB or smaller.` };
  }
  const declared = file.type.toLowerCase();
  if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(declared)) {
    return { ok: false, error: "Only JPG, PNG or WebP images are accepted." };
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffImage(buffer);
  if (!sniffed) return { ok: false, error: "The file is not a valid JPG, PNG or WebP image." };
  const declaredMatches =
    (declared === "image/png" && sniffed.ext === "png") ||
    (declared === "image/webp" && sniffed.ext === "webp") ||
    ((declared === "image/jpeg" || declared === "image/jpg") && sniffed.ext === "jpg");
  if (!declaredMatches) {
    return { ok: false, error: "The image content does not match its file type." };
  }
  return { ok: true, ...sniffed, buffer };
}

/** Validates a business verification document (PDF, JPG or PNG). */
export async function validateDocumentUpload(file: File): Promise<BinaryCheck> {
  if (!file || file.size === 0) return { ok: false, error: "The document file is empty." };
  if (file.size > MAX_DOCUMENT_BYTES) {
    return { ok: false, error: "Documents must be 10MB or smaller." };
  }
  const declared = file.type.toLowerCase();
  const allowed = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
  if (declared && !allowed.includes(declared)) {
    return { ok: false, error: "Only PDF, JPG or PNG documents are accepted." };
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  if (isPdf(buffer)) return { ok: true, ext: "pdf", mime: "application/pdf", buffer };
  const sniffed = sniffImage(buffer);
  if (sniffed && sniffed.ext !== "webp") {
    return { ok: true, ext: sniffed.ext, mime: sniffed.mime, buffer };
  }
  return { ok: false, error: "The file is not a valid PDF, JPG or PNG document." };
}

export async function storeProductImage(
  buffer: Buffer,
  ext: string,
  mime: string,
  userId: string,
): Promise<{ url: string; storagePath: string }> {
  const filename = `${randomUUID()}.${ext}`;
  if (isSupabaseBackend()) {
    const storagePath = `${userId}/${filename}`;
    const admin = createAdminClient();
    const { error } = await admin.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .upload(storagePath, buffer, { contentType: mime, upsert: false });
    if (error) throw new Error(`Image upload failed: ${error.message}`);
    // The bucket is private. Serve the image through the app route, which
    // validates the storage path and streams the object with the service role.
    const base = `/api/files/product/${encodeURIComponent(filename)}`;
    return { url: `${base}?path=${encodeURIComponent(storagePath)}`, storagePath };
  }
  const dir = path.join(getUploadsDir(), "products");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);
  return { url: `/api/files/product/${filename}`, storagePath: `products/${filename}` };
}

export async function storeVerificationDocument(
  buffer: Buffer,
  ext: string,
  mime: string,
  userId: string,
): Promise<string> {
  const filename = `${randomUUID()}.${ext}`;
  const storagePath = `verifications/${userId}/${filename}`;
  if (isSupabaseBackend()) {
    const admin = createAdminClient();
    const { error } = await admin.storage
      .from(VERIFICATION_BUCKET)
      .upload(storagePath, buffer, { contentType: mime, upsert: false });
    if (error) throw new Error(`Document upload failed: ${error.message}`);
    return storagePath;
  }
  const dir = path.join(getUploadsDir(), "verifications", userId);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);
  return storagePath;
}

/** Deletes a previously stored file. Safe to call for seed/static paths (no-op). */
export async function deleteStoredFile(storagePath: string | null | undefined): Promise<void> {
  if (!storagePath) return;
  try {
    if (isSupabaseBackend()) {
      const admin = createAdminClient();
      const bucket = storagePath.startsWith("verifications/") ? VERIFICATION_BUCKET : PRODUCT_IMAGE_BUCKET;
      await admin.storage.from(bucket).remove([storagePath]);
      return;
    }
    if (!storagePath.startsWith("products/")) return;
    const filename = path.basename(storagePath);
    await fs.rm(path.join(getUploadsDir(), "products", filename), { force: true });
  } catch (error) {
    console.warn("[LensMarket] Could not delete stored file", storagePath, error);
  }
}

/** Reads a verification document for local or Supabase storage. */
export async function readVerificationDocument(storagePath: string): Promise<Buffer | null> {
  if (!storagePath.startsWith("verifications/")) return null;
  if (isSupabaseBackend()) {
    const admin = createAdminClient();
    const { data, error } = await admin.storage.from(VERIFICATION_BUCKET).download(storagePath);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  }
  const relative = storagePath.split("/").slice(1).join(path.sep);
  const base = path.join(getUploadsDir(), "verifications");
  const resolved = path.resolve(base, relative);
  if (!resolved.startsWith(path.resolve(base) + path.sep)) return null;
  try {
    return await fs.readFile(resolved);
  } catch {
    return null;
  }
}

/** Builds a minimal, clearly-labelled placeholder PDF for seeded demo documents. */
export function buildSeedPlaceholderPdf(title: string, reference: string): Buffer {
  const safe = (text: string) => text.replace(/[()\\]/g, " ").slice(0, 120);
  const lines = [
    "LensMarket - Demo Verification Document (Placeholder)",
    `Document: ${safe(title)}`,
    `Reference: ${safe(reference)}`,
    "This placeholder exists only for seeded demo shops.",
    "It is not a real business certificate or KRA document.",
    "In production, shops upload real PDF/JPG/PNG documents during registration.",
  ];
  let content = "BT /F1 12 Tf 56 760 Td 18 TL\n";
  for (const line of lines) content += `(${safe(line)}) Tj T*\n`;
  content += "ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}
