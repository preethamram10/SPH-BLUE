import { NextRequest, NextResponse } from "next/server";
import { uploadMediaBufferToS3 } from "@/utils/s3Upload";

export const dynamic = "force-dynamic";

const ALLOWED_FOLDERS = new Set(["banners", "branches", "doctors"]);

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const rawFolder = String(formData.get("folder") || "banners").trim().toLowerCase();
    const folder = ALLOWED_FOLDERS.has(rawFolder)
      ? (rawFolder as "banners" | "branches" | "doctors")
      : "banners";

    if (!file) {
      return NextResponse.json({ success: false, error: "Image file is required" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const fileName = file.name || `${folder}_${Date.now()}.jpg`;
    const contentType = file.type || "image/jpeg";

    const url = await uploadMediaBufferToS3(buffer, folder, fileName, contentType);
    return NextResponse.json({ success: true, url });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to upload image to AWS S3" },
      { status: 500 }
    );
  }
}
