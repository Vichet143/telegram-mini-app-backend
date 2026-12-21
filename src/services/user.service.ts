import { supabase } from "../config/supabase.js";
import type { TelegramUser } from "../middleware/telegramAuth.js";

export interface UserRow {
  id: number;
  telegram_id: number;
  first_name: string;
  username: string | null;
}

const COLUMNS = "id, telegram_id, first_name, username";

export async function findOrCreateUser(tg: TelegramUser): Promise<UserRow> {
  // Telegram names can be odd; keep within the database limits.
  const first_name = tg.first_name.trim().slice(0, 128) || "User";
  const username = tg.username ? tg.username.slice(0, 64) : null;

  const { data: existing, error } = await supabase
    .from("users")
    .select(COLUMNS)
    .eq("telegram_id", tg.id)
    .maybeSingle();
  if (error) throw error;

  // Common case: nothing changed => no write on every request.
  if (existing && existing.first_name === first_name && existing.username === username) {
    return existing as UserRow;
  }

  // First visit, or the person changed their Telegram name.
  const { data, error: upsertError } = await supabase
    .from("users")
    .upsert({ telegram_id: tg.id, first_name, username }, { onConflict: "telegram_id" })
    .select(COLUMNS)
    .single();
  if (upsertError) throw upsertError;
  return data as UserRow;
}
