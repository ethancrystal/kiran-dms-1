import pg from "pg";
const c = new pg.Client({ host: "127.0.0.1", port: 54322, user: "postgres", password: "postgres", database: "postgres" });
await c.connect();
const q = async (s, p) => (await c.query(s, p)).rows;

console.log("KIRAN_TEST_DATABASE_URL =", process.env.KIRAN_TEST_DATABASE_URL || "(unset -> ephemeral fresh DB)");
console.log("\n=== 202612 migrations recorded on 54322 ===");
let r = await q("select version from supabase_migrations.schema_migrations where version like $1 order by version", ["202612%"]);
console.log(r.length ? r.map(x => `${x.version}`).join("\n") : "(none recorded on 54322)");

console.log("\n=== KH groups present on 54322? ===");
r = await q("select id, name, active from public.product_group where name = any($1)", ["Lunex Keratin System", "Lunex Home Care", "Kits", "Rica Wax", "Mocheqi Musk"]);
console.log(r.length ? r.map(x => `${x.name} active=${x.active}`).join("\n") : "NONE of the 5 KH groups exist");

console.log("\n=== LNX-SYS-BOTOX-S1: price/product/group/wh_net on 54322 ===");
r = await q(`select s.list_price_paisa, p.name as product, g.name as grp,
  (select coalesce(sum(case when m.kind in ('receipt','return_in') then m.qty else -m.qty end),0)
     from public.stock_movement m where m.sku_id = s.id
       and m.to_location_id = (select id from public.stock_location where kind='warehouse' order by created_at limit 1)) as wh_net
  from public.sku s join public.product p on p.id = s.product_id join public.product_group g on g.id = p.product_group_id
  where s.code = $1`, ["LNX-SYS-BOTOX-S1"]);
console.log(r[0] ? JSON.stringify(r[0]) : "SKU not found");
await c.end();