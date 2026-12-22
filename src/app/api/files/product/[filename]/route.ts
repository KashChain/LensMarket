import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { isLocalBackend, isSupabaseBackend } from "@/lib/backend";
import { getUploadsDir } from "@/lib/paths";
import { createAdminClient } from "@/lib/supabase/admin";
import { PRODUCT_IMAGE_BUCKET } from "@/lib/uploads";

const FILENAME_PATTERN = /^[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/;
const STORAGE_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/;
const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function imageResponse(buffer: Buffer, filename: string): NextResponse {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "jpg";
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
      "Content-Length": String(buffer.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  if (!FILENAME_PATTERN.test(filename)) {
    return new NextResponse("Not found", { status: 404 });
  }

  if (isSupabaseBackend()) {
    const storagePath = request.nextUrl.searchParams.get("path") ?? "";
    if (
      !STORAGE_PATH_PATTERN.test(storagePath) ||
      !storagePath.endsWith(`/${filename}`)
    ) {
      return new NextResponse("Not found", { status: 404 });
    }
    try {
      const admin = createAdminClient();
      const { data, error } = await admin.storage.from(PRODUCT_IMAGE_BUCKET).download(storagePath);
      if (error || !data) return new NextResponse("Not found", { status: 404 });
      const buffer = Buffer.from(await data.arrayBuffer());
      return imageResponse(buffer, filename);
    } catch {
      return new NextResponse("Not found", { status: 404 });
    }
  }

  if (!isLocalBackend()) {
    return new NextResponse("Not found", { status: 404 });
  }
  const base = path.join(getUploadsDir(), "products");
  const resolved = path.resolve(base, filename);
  if (!resolved.startsWith(path.resolve(base) + path.sep)) {
    return new NextResponse("Not found", { status: 404 });
  }
  try {
    const buffer = await fs.readFile(resolved);
    return imageResponse(buffer, filename);
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
