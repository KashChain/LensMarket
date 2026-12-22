import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { withStore } from "@/lib/store";
import { buildSeedPlaceholderPdf, readVerificationDocument } from "@/lib/uploads";

/**
 * Serves business verification documents. Access is restricted to the shop
 * that uploaded the document and to administrators — these files are never
 * public because they contain registration certificates and KRA PIN details.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;

  const doc = await withStore((store) => store.get("business_verifications", id));
  if (!doc) return new NextResponse("Not found", { status: 404 });
  if (user.role !== "admin" && doc.business_id !== user.id) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  let buffer: Buffer | null = null;
  let contentType = "application/octet-stream";
  if (doc.file_ref.startsWith("seed/")) {
    buffer = buildSeedPlaceholderPdf(doc.document_name, doc.file_ref);
    contentType = "application/pdf";
  } else {
    buffer = await readVerificationDocument(doc.file_ref);
    const lower = doc.file_ref.toLowerCase();
    if (lower.endsWith(".pdf")) contentType = "application/pdf";
    else if (lower.endsWith(".png")) contentType = "image/png";
    else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) contentType = "image/jpeg";
  }
  if (!buffer) return new NextResponse("Document file could not be read.", { status: 404 });

  const safeName = (doc.document_name || "document").replace(/[^\w.\- ()]/g, "_").slice(0, 100);
  const isSeed = doc.file_ref.startsWith("seed/");
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buffer.length),
      "Content-Disposition": `inline; filename="${safeName}${isSeed ? ".demo.pdf" : ""}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
