import { supabase } from "../config/supabase.js";
import { ApiError } from "../utils/ApiError.js";
import { UploadService } from "./upload.service.js";

export interface BannerInput {
  image_url: string;
  title: string;
  subtitle: string;
}

// The banners table comes from migration 007.
const tableMissing = (error: { code?: string } | null) => error?.code === "PGRST205" || error?.code === "42P01";
const check = (error: { code?: string } | null) => {
  if (tableMissing(error)) throw new ApiError(503, "Banners are not set up in the database yet (run migration 007).");
  if (error) throw error;
};

export class BannerService {
  static async list() {
    const { data, error } = await supabase.from("banners").select("id, image_url, title, subtitle").order("id").limit(10);
    if (tableMissing(error)) return []; // the home screen still works before the migration
    if (error) throw error;
    return data;
  }

  static async create(input: BannerInput) {
    const { data, error } = await supabase.from("banners").insert(input).select().single();
    check(error);
    return data;
  }

  static async update(id: string, updates: Partial<BannerInput>) {
    const before = await supabase.from("banners").select("image_url").eq("id", id).maybeSingle();
    check(before.error);
    const { data, error } = await supabase.from("banners").update(updates).eq("id", id).select().maybeSingle();
    check(error);
    if (!data) throw new ApiError(404, "Banner not found");
    // The replaced photo is no longer used.
    if (before.data && before.data.image_url !== data.image_url) await UploadService.removeByUrl(before.data.image_url);
    return data;
  }

  static async delete(id: string) {
    const { data, error } = await supabase.from("banners").delete().eq("id", id).select("image_url").maybeSingle();
    check(error);
    if (!data) throw new ApiError(404, "Banner not found");
    await UploadService.removeByUrl(data.image_url);
  }
}
