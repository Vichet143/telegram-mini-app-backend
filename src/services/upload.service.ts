import { randomUUID } from "node:crypto";
import { supabase } from "../config/supabase.js";
import { ApiError } from "../utils/ApiError.js";

// Public Supabase Storage bucket for product and category photos. Created on first upload.
const BUCKET = "shop-images";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Reads the real file type from the first bytes; the Content-Type header is not trusted. */
function detectType(file: Buffer) {
  if (file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: "image/png", ext: "png" };
  }
  if (file.toString("latin1", 0, 4) === "RIFF" && file.toString("latin1", 8, 12) === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export class UploadService {
  /** Stores a photo and returns its public https URL. */
  static async uploadImage(file: unknown): Promise<string> {
    const type = Buffer.isBuffer(file) ? detectType(file) : null;
    if (!type) throw new ApiError(400, "Send a JPG, PNG or WebP photo");

    const name = `${randomUUID()}.${type.ext}`;
    const put = () =>
      supabase.storage
        .from(BUCKET)
        .upload(name, file as Buffer, { contentType: type.mime, cacheControl: "31536000" });

    let { error } = await put();
    if (error && /bucket not found/i.test(error.message)) {
      const created = await supabase.storage.createBucket(BUCKET, { public: true });
      if (created.error && !/already exists/i.test(created.error.message)) {
        console.error(created.error);
        throw new ApiError(502, "Could not set up photo storage");
      }
      ({ error } = await put());
    }
    if (error) {
      console.error(error);
      throw new ApiError(502, "Could not store the photo");
    }
    return supabase.storage.from(BUCKET).getPublicUrl(name).data.publicUrl;
  }

  /** Deletes the stored file behind a URL. Links to other sites are ignored. */
  static async removeByUrl(url: string) {
    const name = url.split(`/storage/v1/object/public/${BUCKET}/`)[1];
    if (!name) return;
    const { error } = await supabase.storage.from(BUCKET).remove([name]);
    if (error) console.error(error); // a leftover file must not fail the request
  }
}
