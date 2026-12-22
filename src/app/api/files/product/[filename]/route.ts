import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { isLocalBackend } from "@/lib/backend";
import { getUploadsDir } from "@/lib/paths";

const FILENAME_PATTERN = /^[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/;
const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  if (!FILENAME_PATTERN.test(filename)) {
    return new NextResponse("Not found", { status: 404 });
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
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
