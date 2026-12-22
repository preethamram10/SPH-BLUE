import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { deleteMediaFromS3, uploadMediaBufferToS3 } from "@/utils/s3Upload";

export const dynamic = "force-dynamic";

export interface BannerRecord {
  id: string;
  title: string;
  subtitle?: string;
  cta?: string;
  targetAudience: string;
  imageUrl: string;
  status: "Active" | "Inactive";
  createdAt: string;
}

function getBannersStorePath(): string {
  const webCache = path.resolve(process.cwd(), "apps/web/node_modules/.cache");
  if (fs.existsSync(webCache)) {
    return path.join(webCache, "patient_app_banners.json");
  }
  const rootCache = path.resolve(process.cwd(), "node_modules/.cache");
  if (!fs.existsSync(rootCache)) {
    fs.mkdirSync(rootCache, { recursive: true });
  }
  return path.join(rootCache, "patient_app_banners.json");
}

function getBannersUploadDir(): string {
  const webPublic = path.resolve(process.cwd(), "apps/web/public/uploads/banners");
  if (fs.existsSync(path.resolve(process.cwd(), "apps/web/public"))) {
    if (!fs.existsSync(webPublic)) fs.mkdirSync(webPublic, { recursive: true });
    return webPublic;
  }
  const localPublic = path.resolve(process.cwd(), "public/uploads/banners");
  if (!fs.existsSync(localPublic)) fs.mkdirSync(localPublic, { recursive: true });
  return localPublic;
}

function readBanners(): BannerRecord[] {
  try {
    const file = getBannersStorePath();
    if (!fs.existsSync(file)) return [];
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeBanners(list: BannerRecord[]) {
  const file = getBannersStorePath();
  fs.writeFileSync(file, JSON.stringify(list, null, 2), "utf8");
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const activeOnly = searchParams.get("activeOnly") === "true";
  const all = readBanners();
  const banners = activeOnly ? all.filter((b) => b.status === "Active") : all;
  return NextResponse.json({ success: true, banners });
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const multiFiles = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    const singleFile = formData.get("file");
    const files =
      multiFiles.length > 0
        ? multiFiles
        : singleFile instanceof File && singleFile.size > 0
          ? [singleFile]
          : [];

    const title = String(formData.get("title") || "").trim();
    const subtitle = String(formData.get("subtitle") || "").trim();
    const cta = String(formData.get("cta") || "").trim();
    const targetAudience = String(formData.get("targetAudience") || "Patient App Home").trim();

    if (files.length === 0) {
      return NextResponse.json({ success: false, error: "At least one banner image file is required" }, { status: 400 });
    }

    const list = readBanners();
    const created: BannerRecord[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);
      const imageUrl = await uploadMediaBufferToS3(
        buffer,
        "banners",
        file.name || `banner_${Date.now()}_${i}.jpg`,
        file.type || "image/jpeg"
      );

      const newBanner: BannerRecord = {
        id: `BN-${Date.now().toString().slice(-6)}-${i}`,
        title: title ? (files.length > 1 ? `${title} (${i + 1})` : title) : "",
        subtitle,
        cta,
        targetAudience,
        imageUrl,
        status: "Active",
        createdAt: new Date().toISOString(),
      };
      created.push(newBanner);
    }

    const updated = [...created, ...list];
    writeBanners(updated);

    return NextResponse.json({ success: true, banner: created[0], banners: created });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Failed to upload banner" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, status } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: "Banner ID is required" }, { status: 400 });
    }
    const list = readBanners();
    const idx = list.findIndex((b) => b.id === id);
    if (idx === -1) {
      return NextResponse.json({ success: false, error: "Banner not found" }, { status: 404 });
    }
    if (status === "Active" || status === "Inactive") {
      list[idx].status = status;
    } else {
      list[idx].status = list[idx].status === "Active" ? "Inactive" : "Active";
    }
    writeBanners(list);
    return NextResponse.json({ success: true, banner: list[idx] });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Failed to update banner" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "Banner ID is required" }, { status: 400 });
    }
    const list = readBanners();
    const target = list.find((b) => b.id === id);
    const next = list.filter((b) => b.id !== id);
    writeBanners(next);

    if (target?.imageUrl?.startsWith("/uploads/banners/")) {
      try {
        const fname = path.basename(target.imageUrl);
        const fpath = path.join(getBannersUploadDir(), fname);
        if (fs.existsSync(fpath)) fs.unlinkSync(fpath);
      } catch {}
    } else if (target?.imageUrl?.includes("amazonaws.com")) {
      try {
        await deleteMediaFromS3(target.imageUrl);
      } catch {}
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || "Failed to delete banner" }, { status: 500 });
  }
}
