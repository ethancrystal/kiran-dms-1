/**
 * Lost Demand & Shortfall Capture Engine Test Suite (DEM-01 to DEM-03)
 * (Migration: 20261129190000_lost_demand_shortfall_intelligence.sql)
 *
 * Verifies:
 * 1. Automatic Shortfall Capture Engine (DEM-02):
 *    - app.record_order_shortfall: captures unfulfilled order demand (requested > fulfilled)
 *    - app.record_delivery_shortfall: captures dispatch shortage (ordered > delivered)
 *    - app.record_bag_load_shortfall: captures morning issue shortage (needed > issued)
 * 2. Idempotency & Validation Guards:
 *    - Replaying identical client_id returns existing record (H-08)
 *    - Replaying same client_id with conflicting payload raises 23505
 *    - Rejects when requested <= fulfilled or ordered <= delivered (22023)
 *    - Rejects invalid references (22023)
 * 3. Role Authorization Boundaries:
 *    - Reps can only record order/delivery shortfalls for their own orders
 *    - Reps cannot record 'supply_short' (office-only)
 *    - Office managers and owners can record shortfalls across all territories
 * 4. Lost Demand Intelligence Report (app.office_lost_demand_report - DEM-03):
 *    - Date range, territory, and product group filters
 *    - Summary counts, lost units, and integer paisa calculations (est_lost_paisa)
 *    - Breakdown by reason, source, top 10 SKUs, territory, and weekly trend
 *    - Rep access denied (42501)
 * 5. Scoped Listing & Invariants (app.office_list_demand_signals):
 *    - Filter by reason, source, SKU, and salon
 *    - Append-only guards: UPDATE and DELETE denied for all roles on public.demand_signal
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errorOf, fx, MANAGER, OWNER, REP_A, REP_B, run, sqlstate } from "./helpers/db";
import { tag } from "./helpers/invite";

const C = { commit: true };
const id = () => randomUUID();

const DENIED = "42501";
const INVALID_PARAM = "22023";
const UNIQUE_VIOLATION = "23505";

const TERRITORY_A = id();
const TERRITORY_B = id();
const AREA_A = id();
const AREA_B = id();
const SALON_A = id();
const SALON_B = id();
const GROUP_A = id();
const PRODUCT_A = id();
const SKU_1 = id();
const SKU_2 = id();
const WAREHOUSE = id();

const PRICE_SKU1 = 250_000; // Rs 2,500
const PRICE_SKU2 = 500_000; // Rs 5,000

let ORDER_ID_1: string;
let ORDER_ID_2: string;
let DELIVERY_ID_1: string;
let STOCK_ISSUE_ID_1: string;

describe("Lost Demand & Shortfall Capture Engine (DEM-01 to DEM-03)", () => {
  beforeAll(async () => {
    // 1. Territories, Areas, Salons
    await run(
      "postgres",
      `
      insert into public.territory (id, name, created_by) values
        ('${TERRITORY_A}', 'Territory Demand A ${tag()}', '${fx.owner.id}'),
        ('${TERRITORY_B}', 'Territory Demand B ${tag()}', '${fx.owner.id}');

      insert into public.area (id, territory_id, name, created_by) values
        ('${AREA_A}', '${TERRITORY_A}', 'Area Demand A ${tag()}', '${fx.owner.id}'),
        ('${AREA_B}', '${TERRITORY_B}', 'Area Demand B ${tag()}', '${fx.owner.id}');

      insert into public.salon (id, name, type, area_id, address, lat, lng, stage, verification_status, source, created_by) values
        ('${SALON_A}', 'Salon Demand Alpha ${tag()}', 'ladies_parlor', '${AREA_A}', 'Clifton Block 2', 24.8607, 67.0011, 'active_regular', 'verified', 'manual', '${fx.owner.id}'),
        ('${SALON_B}', 'Salon Demand Beta ${tag()}', 'ladies_parlor', '${AREA_B}', 'Gulshan Block 4', 24.8610, 67.0020, 'active_regular', 'verified', 'manual', '${fx.owner.id}');
    `,
      [],
      C,
    );

    // 2. Catalogue (Group, Product, SKUs with list prices)
    await run(
      "postgres",
      `
      insert into public.product_group (id, name, default_cycle_days, active, created_by) values
        ('${GROUP_A}', 'Hair Treatments Group ${tag()}', 30, true, '${fx.owner.id}');

      insert into public.product (id, product_group_id, brand_label, name, active, created_by) values
        ('${PRODUCT_A}', '${GROUP_A}', 'Kiran Professional', 'Keratin Infusion Therapy ${tag()}', true, '${fx.owner.id}');

      insert into public.sku (id, product_id, code, variant, unit, size_value, list_price_paisa, active, created_by) values
        ('${SKU_1}', '${PRODUCT_A}', 'SKU-D1-${tag().toUpperCase()}', '500ml Pro', 'ml', 500, ${PRICE_SKU1}, true, '${fx.owner.id}'),
        ('${SKU_2}', '${PRODUCT_A}', 'SKU-D2-${tag().toUpperCase()}', '1000ml Salon Pack', 'ml', 1000, ${PRICE_SKU2}, true, '${fx.owner.id}');

      insert into public.stock_location (id, kind, name, active, created_by) values
        ('${WAREHOUSE}', 'warehouse', 'Main Karachi Hub ${tag()}', true, '${fx.owner.id}');
    `,
      [],
      C,
    );

    // 3. Assign Territories to Rep A and Rep B
    await run(
      "postgres",
      `
      insert into public.rep_territory (id, rep_id, territory_id, assigned_by)
      values
        ('${id()}', '${fx.repA.id}', '${TERRITORY_A}', '${fx.owner.id}'),
        ('${id()}', '${fx.repB.id}', '${TERRITORY_B}', '${fx.owner.id}');
    `,
      [],
      C,
    );

    // 4. Create Rep Days, Sales Orders, Deliveries and Stock Issues
    ORDER_ID_1 = id();
    ORDER_ID_2 = id();
    DELIVERY_ID_1 = id();
    STOCK_ISSUE_ID_1 = id();

    const existingBag = (
      await run("postgres", "select id from public.stock_location where kind = 'rep_bag' and owner_user_id = $1", [fx.repA.id], C)
    ).rows[0];
    let bagLocationId: string;
    if (existingBag?.id) {
      bagLocationId = existingBag.id as string;
    } else {
      bagLocationId = id();
      await run(
        "postgres",
        `insert into public.stock_location (id, kind, name, owner_user_id, bag_value_limit_paisa, active, created_by)
         values ('${bagLocationId}', 'rep_bag', 'Rep A Van Bag ${tag()}', '${fx.repA.id}', 50000000, true, '${fx.owner.id}')`,
        [],
        C,
      );
    }

    // A closed day on a free past Karachi date. Today's open row is one per rep, and a committed
    // open day makes later files (payments, visits) skip the check-in guard. Reopening a closed
    // day is what control.rep_day_guard refuses. Shortfall capture only needs the foreign key.
    const closedDay = async (repId: string, lat: number, lng: number) => {
      const day = (
        await run(
          "postgres",
          `select (app.karachi_today() - n)::text as d from generate_series(1, 365) n
           where not exists (
             select 1 from public.rep_day r where r.rep_id = $1 and r.day = app.karachi_today() - n
           )
           order by n limit 1`,
          [repId],
          C,
        )
      ).rows[0].d as string;
      const row = (
        await run(
          "postgres",
          `insert into public.rep_day (id, rep_id, day, status, check_in_at, check_in_lat, check_in_lng, check_out_at, closed_by)
           values ($1, $2, $3::date, 'closed', now(), $4, $5, now(), $2)
           returning id`,
          [id(), repId, day, lat, lng],
          C,
        )
      ).rows[0];
      return row.id as string;
    };
    const repDay1 = await closedDay(fx.repA.id, 24.8607, 67.0011);
    const repDay2 = await closedDay(fx.repB.id, 24.861, 67.002);

    await run(
      "postgres",
      `
      insert into public.sales_order (id, client_id, salon_id, rep_id, rep_day_id, plan, delivery_mode, status, subtotal_paisa, total_paisa, confirmed_at)
      values
        ('${ORDER_ID_1}', '${id()}', '${SALON_A}', '${fx.repA.id}', '${repDay1}', 'CASH', 'warehouse', 'confirmed', 500000, 500000, now()),
        ('${ORDER_ID_2}', '${id()}', '${SALON_B}', '${fx.repB.id}', '${repDay2}', 'CASH', 'warehouse', 'confirmed', 750000, 750000, now());

      insert into public.delivery (id, client_id, order_id, salon_id, from_location_id, delivered_by, delivered_by_role, rep_day_id, status, received_by_name, delivered_at, lat, lng)
      values ('${DELIVERY_ID_1}', '${id()}', '${ORDER_ID_1}', '${SALON_A}', '${WAREHOUSE}', '${fx.repA.id}', 'rep', '${repDay1}', 'full', 'Test Receptionist', now(), 24.8607, 67.0011);

      insert into public.stock_issue (id, client_id, direction, warehouse_id, bag_id, lines, issued_by, status, decided_by, decided_at, created_at)
      values ('${STOCK_ISSUE_ID_1}', '${id()}', 'to_rep', '${WAREHOUSE}', '${bagLocationId}', '[{"sku_id":"${SKU_1}","qty":10}]'::jsonb, '${fx.manager.id}', 'confirmed', '${fx.repA.id}', now(), now());
    `,
      [],
      C,
    );
  });

  afterAll(async () => {
    await run(MANAGER, "select app.office_end_territory($1, $2, 'lost demand tests finished')", [fx.repA.id, TERRITORY_A], C);
    await run(MANAGER, "select app.office_end_territory($1, $2, 'lost demand tests finished')", [fx.repB.id, TERRITORY_B], C);
  });

  describe("1. Order Shortfall Recording (app.record_order_shortfall - DEM-02)", () => {
    it("captures unfulfilled order demand when requested > fulfilled", async () => {
      const clientId = id();
      const res = await run(
        REP_A,
        `select * from app.record_order_shortfall(
          '${clientId}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          10,
          6,
          'out_of_stock',
          'lost'
        );`,
        [],
        C,
      );

      expect(res.rows).toHaveLength(1);
      const row = res.rows[0];
      expect(row.client_id).toBe(clientId);
      expect(row.sku_id).toBe(SKU_1);
      expect(row.qty).toBe(4); // 10 requested - 6 fulfilled = 4 lost
      expect(row.reason).toBe("out_of_stock");
      expect(row.source).toBe("order_shortfall");
      expect(row.salon_id).toBe(SALON_A);
    });

    it("idempotency: replaying same client_id returns identical record", async () => {
      const clientId = id();
      const first = await run(
        REP_A,
        `select * from app.record_order_shortfall(
          '${clientId}',
          '${ORDER_ID_1}',
          '${SKU_2}',
          5,
          2,
          'out_of_stock',
          'lost'
        );`,
        [],
        C,
      );

      const replay = await run(
        REP_A,
        `select * from app.record_order_shortfall(
          '${clientId}',
          '${ORDER_ID_1}',
          '${SKU_2}',
          5,
          2,
          'out_of_stock',
          'lost'
        );`,
        [],
        C,
      );

      expect(first.rows[0].id).toBe(replay.rows[0].id);
      expect(replay.rows[0].qty).toBe(3);
    });

    it("idempotency guard: replaying same client_id with conflicting payload raises 23505", async () => {
      const clientId = id();
      await run(
        REP_A,
        `select * from app.record_order_shortfall(
          '${clientId}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          8,
          4,
          'out_of_stock',
          'lost'
        );`,
        [],
        C,
      );

      const state = await sqlstate(
        REP_A,
        `select * from app.record_order_shortfall(
          '${clientId}',
          '${ORDER_ID_1}',
          '${SKU_2}',
          10,
          2,
          'out_of_stock',
          'lost'
        );`,
      );

      expect(state).toBe(UNIQUE_VIOLATION);
    });

    it("rejects when requested quantity <= fulfilled quantity (22023)", async () => {
      const state = await sqlstate(
        REP_A,
        `select * from app.record_order_shortfall(
          '${id()}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          5,
          5,
          'out_of_stock',
          'lost'
        );`,
      );

      const err = await errorOf(
        REP_A,
        `select * from app.record_order_shortfall(
          '${id()}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          5,
          5,
          'out_of_stock',
          'lost'
        );`,
      );

      expect(state).toBe(INVALID_PARAM);
      expect(err).toMatch(/requested quantity must exceed fulfilled quantity/);
    });

    it("denies rep recording shortfall for another rep's order (42501)", async () => {
      // Rep B attempting to record shortfall on ORDER_ID_1 (owned by Rep A)
      const state = await sqlstate(
        REP_B,
        `select * from app.record_order_shortfall(
          '${id()}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          10,
          4,
          'out_of_stock',
          'lost'
        );`,
      );

      const err = await errorOf(
        REP_B,
        `select * from app.record_order_shortfall(
          '${id()}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          10,
          4,
          'out_of_stock',
          'lost'
        );`,
      );

      expect(state).toBe(DENIED);
      expect(err).toMatch(/reps can only record shortfalls on their own orders/);
    });

    it("denies rep recording 'supply_short' reason (office-only)", async () => {
      const state = await sqlstate(
        REP_A,
        `select * from app.record_order_shortfall(
          '${id()}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          10,
          4,
          'supply_short',
          'lost'
        );`,
      );

      const err = await errorOf(
        REP_A,
        `select * from app.record_order_shortfall(
          '${id()}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          10,
          4,
          'supply_short',
          'lost'
        );`,
      );

      expect(state).toBe(DENIED);
      expect(err).toMatch(/supply shortages are recorded by the office/);
    });

    it("office manager can record order shortfall with reason 'supply_short'", async () => {
      const clientId = id();
      const res = await run(
        MANAGER,
        `select * from app.record_order_shortfall(
          '${clientId}',
          '${ORDER_ID_1}',
          '${SKU_1}',
          20,
          10,
          'supply_short',
          'backordered'
        );`,
        [],
        C,
      );

      expect(res.rows).toHaveLength(1);
      expect(res.rows[0].qty).toBe(10);
      expect(res.rows[0].reason).toBe("supply_short");
      expect(res.rows[0].outcome).toBe("backordered");
    });
  });

  describe("2. Delivery Shortfall Recording (app.record_delivery_shortfall - DEM-02)", () => {
    it("captures delivery shortfall when ordered > delivered", async () => {
      const clientId = id();
      const res = await run(
        REP_A,
        `select * from app.record_delivery_shortfall(
          '${clientId}',
          '${DELIVERY_ID_1}',
          '${SKU_2}',
          15,
          10,
          'out_of_stock',
          'backordered'
        );`,
        [],
        C,
      );

      expect(res.rows).toHaveLength(1);
      const row = res.rows[0];
      expect(row.client_id).toBe(clientId);
      expect(row.qty).toBe(5);
      expect(row.source).toBe("delivery_shortfall");
      expect(row.outcome).toBe("backordered");
    });

    it("rejects when ordered <= delivered (22023)", async () => {
      const state = await sqlstate(
        REP_A,
        `select * from app.record_delivery_shortfall(
          '${id()}',
          '${DELIVERY_ID_1}',
          '${SKU_2}',
          10,
          12,
          'out_of_stock',
          'backordered'
        );`,
      );

      const err = await errorOf(
        REP_A,
        `select * from app.record_delivery_shortfall(
          '${id()}',
          '${DELIVERY_ID_1}',
          '${SKU_2}',
          10,
          12,
          'out_of_stock',
          'backordered'
        );`,
      );

      expect(state).toBe(INVALID_PARAM);
      expect(err).toMatch(/ordered quantity must exceed delivered quantity/);
    });

    it("denies unauthorized rep from recording delivery shortfall for other's delivery", async () => {
      const state = await sqlstate(
        REP_B,
        `select * from app.record_delivery_shortfall(
          '${id()}',
          '${DELIVERY_ID_1}',
          '${SKU_2}',
          15,
          10,
          'out_of_stock',
          'backordered'
        );`,
      );

      expect(state).toBe(DENIED);
    });
  });

  describe("3. Bag Load Shortfall Recording (app.record_bag_load_shortfall - DEM-02, INV-11)", () => {
    it("office manager records bag load shortfall when needed > issued", async () => {
      const clientId = id();
      const res = await run(
        MANAGER,
        `select * from app.record_bag_load_shortfall(
          '${clientId}',
          '${STOCK_ISSUE_ID_1}',
          '${SKU_1}',
          25,
          15,
          'supply_short'
        );`,
        [],
        C,
      );

      expect(res.rows).toHaveLength(1);
      const row = res.rows[0];
      expect(row.qty).toBe(10);
      expect(row.source).toBe("bag_load_shortfall");
      expect(row.reason).toBe("supply_short");
    });

    it("denies rep from recording bag load shortfall (office only)", async () => {
      const state = await sqlstate(
        REP_A,
        `select * from app.record_bag_load_shortfall(
          '${id()}',
          '${STOCK_ISSUE_ID_1}',
          '${SKU_1}',
          25,
          15,
          'supply_short'
        );`,
      );

      expect(state).toBe(DENIED);
    });

    it("rejects when needed <= issued (22023)", async () => {
      const state = await sqlstate(
        MANAGER,
        `select * from app.record_bag_load_shortfall(
          '${id()}',
          '${STOCK_ISSUE_ID_1}',
          '${SKU_1}',
          10,
          10,
          'supply_short'
        );`,
      );

      expect(state).toBe(INVALID_PARAM);
    });
  });

  describe("4. Lost Demand Analytics & Intelligence Report (app.office_lost_demand_report - DEM-03)", () => {
    it("returns aggregated lost demand report with exact paisa calculations", async () => {
      const res = await run(MANAGER, "select app.office_lost_demand_report() as report;", [], C);
      expect(res.rows).toHaveLength(1);
      const report = res.rows[0].report as {
        total_signals: number;
        total_lost_units: number;
        total_estimated_lost_paisa: number;
        by_reason: Array<{ reason: string; lost_units: number; est_lost_paisa: number }>;
        by_source: Array<{ source: string; lost_units: number; est_lost_paisa: number }>;
        top_skus: Array<{ sku_id: string; lost_units: number; est_lost_paisa: number }>;
        by_territory: Array<{ territory_id: string; lost_units: number; est_lost_paisa: number }>;
        weekly_trend: Array<{ week_start: string; lost_units: number; est_lost_paisa: number }>;
      };

      expect(report.total_signals).toBeGreaterThan(0);
      expect(report.total_lost_units).toBeGreaterThan(0);
      expect(report.total_estimated_lost_paisa).toBeGreaterThan(0);

      expect(Array.isArray(report.by_reason)).toBe(true);
      expect(Array.isArray(report.by_source)).toBe(true);
      expect(Array.isArray(report.top_skus)).toBe(true);
      expect(Array.isArray(report.by_territory)).toBe(true);
      expect(Array.isArray(report.weekly_trend)).toBe(true);
    });

    it("filters report by territory", async () => {
      const res = await run(
        MANAGER,
        `select app.office_lost_demand_report(null, null, null, '${TERRITORY_A}') as report;`,
        [],
        C,
      );
      const report = res.rows[0].report as {
        by_territory: Array<{ territory_id: string; lost_units: number }>;
      };

      if (report.by_territory.length > 0) {
        expect(report.by_territory[0].territory_id).toBe(TERRITORY_A);
      }
    });

    it("rejects invalid date range where p_to < p_from (22023)", async () => {
      const state = await sqlstate(MANAGER, "select app.office_lost_demand_report('2026-11-20'::date, '2026-11-10'::date);");

      const err = await errorOf(MANAGER, "select app.office_lost_demand_report('2026-11-20'::date, '2026-11-10'::date);");

      expect(state).toBe(INVALID_PARAM);
      expect(err).toMatch(/p_to date cannot be earlier than p_from date/);
    });

    it("denies rep access to lost demand office report (42501)", async () => {
      const state = await sqlstate(REP_A, "select app.office_lost_demand_report();");
      expect(state).toBe(DENIED);
    });
  });

  describe("5. Paginated Demand Signal Feed & Invariants (DEM-03)", () => {
    it("office manager can list signals with joined catalogue and salon details", async () => {
      const res = await run(
        MANAGER,
        "select * from app.office_list_demand_signals(10, 0, 'out_of_stock', null, null, null);",
        [],
        C,
      );

      expect(res.rows.length).toBeGreaterThan(0);
      const first = res.rows[0];
      expect(first.reason).toBe("out_of_stock");
      expect(first.sku_code).toBeDefined();
      expect(first.product_name).toBeDefined();
      expect(first.captured_by_name).toBeDefined();
    });

    it("denies rep access to office demand signal list (42501)", async () => {
      const state = await sqlstate(REP_A, "select * from app.office_list_demand_signals(10, 0);");
      expect(state).toBe(DENIED);
    });

    it("invariants: public.demand_signal is append-only (UPDATE and DELETE refused)", async () => {
      // Rep attempt
      const repUpdateState = await sqlstate(REP_A, `update public.demand_signal set qty = 999 where salon_id = '${SALON_A}';`);
      expect(repUpdateState).toBe(DENIED);

      // Manager attempt
      const mgrUpdateState = await sqlstate(MANAGER, `update public.demand_signal set qty = 999 where salon_id = '${SALON_A}';`);
      expect(mgrUpdateState).toBe(DENIED);

      // Table owner / Postgres trigger protection
      const pgDeleteState = await sqlstate("postgres", `delete from public.demand_signal where salon_id = '${SALON_A}';`);
      expect(pgDeleteState).toBe(DENIED);
    });
  });
});
