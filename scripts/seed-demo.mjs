// Demo data: 2-4 rows per table so the shop has something to show.
//   node scripts/seed-demo.mjs --check    look only, change nothing
//   node scripts/seed-demo.mjs            insert demo data (refuses if data already exists)
//   node scripts/seed-demo.mjs --remove   delete exactly the rows this script created
// Uses SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env. Images are placeholder photos.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";

const IDS_FILE = new URL("./.seed-ids.json", import.meta.url);
const TABLES = [
  "categories", "products", "product_variants", "product_images",
  "users", "cart_items", "orders", "order_items", "payments",
];
const DEMO_TELEGRAM_IDS = [900000001, 900000002];

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const mode = process.argv[2] ?? "seed";

const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};
const img = (seed) => `https://picsum.photos/seed/${seed}/600/600`;

async function counts() {
  const result = {};
  for (const t of TABLES) {
    const { count, error } = await db.from(t).select("*", { count: "exact", head: true });
    result[t] = error ? `ERROR: ${error.message}` : count;
  }
  return result;
}

if (mode === "--check") {
  console.table(await counts());
  process.exit(0);
}

// ---------------------------------------------------------------- remove
if (mode === "--remove") {
  if (!existsSync(IDS_FILE)) {
    console.log("No .seed-ids.json found, nothing to remove.");
    process.exit(0);
  }
  const ids = JSON.parse(readFileSync(IDS_FILE, "utf8"));
  const del = async (table, col, values) => {
    if (!values?.length) return;
    must(await db.from(table).delete().in(col, values), `delete ${table}`);
  };
  await del("payments", "order_id", ids.orders);
  await del("order_items", "order_id", ids.orders);
  await del("orders", "id", ids.orders);
  await del("cart_items", "user_id", ids.users);
  await del("users", "id", ids.users);
  await del("product_images", "product_id", ids.products);
  await del("product_variants", "product_id", ids.products);
  await del("products", "id", ids.products);
  await del("categories", "id", ids.categories);
  unlinkSync(IDS_FILE);
  console.log("Demo data removed.");
  console.table(await counts());
  process.exit(0);
}

// ---------------------------------------------------------------- seed
const before = await counts();
const broken = Object.entries(before).filter(([, v]) => typeof v === "string");
if (broken.length) {
  console.error("These tables are not ready. Run the SQL files 001, 002, 003 in the Supabase SQL editor first:");
  console.table(Object.fromEntries(broken));
  process.exit(1);
}
// Existing categories are fine (they are left untouched); every other table must be empty.
const nonEmpty = Object.entries(before).filter(([t, v]) => t !== "categories" && v > 0);
if (nonEmpty.length) {
  console.error("Tables already contain data, refusing to add demo rows on top of it:");
  console.table(Object.fromEntries(nonEmpty));
  process.exit(1);
}

const created = { categories: [], products: [], users: [], orders: [] };
try {
  // categories (3)
  const categories = must(
    await db.from("categories").insert([
      { name: "Tops", description: "Jackets, shirts and tees", image_url: img("thrift-tops") },
      { name: "Bottoms", description: "Jeans, trousers and skirts", image_url: img("thrift-bottoms") },
      { name: "Shoes", description: "Sneakers, boots and sandals", image_url: img("thrift-shoes") },
    ]).select(),
    "categories",
  );
  created.categories = categories.map((c) => c.id);
  const cat = Object.fromEntries(categories.map((c) => [c.name, c.id]));

  // products (3)
  const products = must(
    await db.from("products").insert([
      { category_id: cat.Tops, name: "Vintage Denim Jacket", description: "90s washed denim jacket in great condition. Relaxed fit.", price: 24.5 },
      { category_id: cat.Bottoms, name: "High-Waist Mom Jeans", description: "Light blue, high waist, straight leg. Soft worn-in cotton.", price: 22 },
      { category_id: cat.Shoes, name: "Retro Running Sneakers", description: "Classic retro runners, lightly worn, cleaned and ready to go.", price: 35 },
    ]).select(),
    "products",
  );
  created.products = products.map((p) => p.id);
  const prod = Object.fromEntries(products.map((p) => [p.name, p.id]));

  // variants (4)
  const variants = must(
    await db.from("product_variants").insert([
      { product_id: prod["Vintage Denim Jacket"], size: "M", color: "Blue", sku: "JKT-DEN-M-BLU", stock_quantity: 3 },
      { product_id: prod["Vintage Denim Jacket"], size: "L", color: "Blue", sku: "JKT-DEN-L-BLU", stock_quantity: 2 },
      { product_id: prod["High-Waist Mom Jeans"], size: "30", color: "Light blue", sku: "JNS-MOM-30-LBL", stock_quantity: 4 },
      { product_id: prod["Retro Running Sneakers"], size: "42", color: "White", sku: "SNK-RET-42-WHT", stock_quantity: 4 },
    ]).select(),
    "product_variants",
  );
  const v = Object.fromEntries(variants.map((x) => [x.sku, x.id]));

  // images (3, one primary each)
  must(
    await db.from("product_images").insert([
      { product_id: prod["Vintage Denim Jacket"], image_url: img("denim-jacket"), is_primary: true },
      { product_id: prod["High-Waist Mom Jeans"], image_url: img("mom-jeans"), is_primary: true },
      { product_id: prod["Retro Running Sneakers"], image_url: img("retro-sneakers"), is_primary: true },
    ]),
    "product_images",
  );

  // users (2 clearly fake demo customers)
  const users = must(
    await db.from("users").insert([
      { telegram_id: DEMO_TELEGRAM_IDS[0], first_name: "Demo Buyer One", username: "demo_buyer_one" },
      { telegram_id: DEMO_TELEGRAM_IDS[1], first_name: "Demo Buyer Two", username: "demo_buyer_two" },
    ]).select(),
    "users",
  );
  created.users = users.map((u) => u.id);
  const [u1, u2] = users;

  // Orders go through the real database function, so totals and stock stay correct.
  // Buyer one: jacket M + sneakers -> order -> bank transfer -> confirmed (paid)
  must(await db.from("cart_items").insert([
    { user_id: u1.id, variant_id: v["JKT-DEN-M-BLU"], quantity: 1 },
    { user_id: u1.id, variant_id: v["SNK-RET-42-WHT"], quantity: 1 },
  ]), "cart (buyer one)");
  const order1 = must(await db.rpc("create_order_from_cart", { p_user_id: u1.id }), "order 1");
  created.orders.push(order1);
  const order1Row = must(await db.from("orders").select("total_amount").eq("id", order1).single(), "order 1 total");
  const pay1 = must(
    await db.from("payments").insert({ order_id: order1, amount: order1Row.total_amount, payment_method: "bank_transfer" }).select("id").single(),
    "payment 1",
  );
  must(await db.rpc("set_payment_status", { p_payment_id: pay1.id, p_status: "completed" }), "confirm payment 1");

  // Buyer two: 2x jeans -> order stays pending with a payment waiting for confirmation
  must(await db.from("cart_items").insert({ user_id: u2.id, variant_id: v["JNS-MOM-30-LBL"], quantity: 2 }), "cart (buyer two)");
  const order2 = must(await db.rpc("create_order_from_cart", { p_user_id: u2.id }), "order 2");
  created.orders.push(order2);
  const order2Row = must(await db.from("orders").select("total_amount").eq("id", order2).single(), "order 2 total");
  must(await db.from("payments").insert({ order_id: order2, amount: order2Row.total_amount, payment_method: "cash_on_delivery" }), "payment 2");

  // Leave something in each cart so cart_items has rows too
  must(await db.from("cart_items").insert([
    { user_id: u1.id, variant_id: v["JKT-DEN-L-BLU"], quantity: 1 },
    { user_id: u2.id, variant_id: v["SNK-RET-42-WHT"], quantity: 1 },
  ]), "cart leftovers");

  writeFileSync(IDS_FILE, JSON.stringify(created, null, 2));
  console.log("Demo data inserted. Row counts:");
  console.table(await counts());
  console.log("To delete exactly these rows later: node scripts/seed-demo.mjs --remove");
} catch (e) {
  console.error("Seed failed:", e.message);
  writeFileSync(IDS_FILE, JSON.stringify(created, null, 2));
  console.error("Partial data may exist. Clean it with: node scripts/seed-demo.mjs --remove");
  process.exit(1);
}
