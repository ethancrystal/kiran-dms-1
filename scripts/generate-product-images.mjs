import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pkg from "../apps/web/node_modules/@playwright/test/index.js";
import { KH_PRODUCTS, KH_SKUS } from "./lib/kh-catalogue.mjs";

const { chromium } = pkg;

function toUuid(str) {
  const h = crypto.createHash("md5").update(str).digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20, 32)].join("-");
}

function getStyleForProduct(sku) {
  const name = sku.productName.toLowerCase();
  const group = sku.groupName.toLowerCase();

  let bottleType = "bottle";
  if (name.includes("mask") || name.includes("powder")) {
    bottleType = "jar";
  } else if (name.includes("kit") || name.includes("plastia") || name.includes("straight")) {
    bottleType = "box";
  } else if (name.includes("oil") || name.includes("serum")) {
    bottleType = "dropper";
  } else if (name.includes("tube") || name.includes("color")) {
    bottleType = "tube";
  }

  let theme = {
    bgFrom: "#ffffff",
    bgTo: "#f1f5f9",
    bottleBg: "#1e293b",
    accentColor: "#f59e0b",
    textColor: "#f8fafc",
    subtextColor: "#94a3b8",
    capColor: "#0f172a",
    glowColor: "rgba(245, 158, 11, 0.2)",
  };

  if (group.includes("lunex keratin")) {
    theme = {
      bgFrom: "#ffffff",
      bgTo: "#f8fafc",
      bottleBg: "linear-gradient(145deg, #18181b, #09090b)",
      accentColor: "#fbbf24",
      textColor: "#ffffff",
      subtextColor: "#d4d4d8",
      capColor: "#27272a",
      glowColor: "rgba(251, 191, 36, 0.25)",
    };
  } else if (group.includes("home care")) {
    theme = {
      bgFrom: "#ffffff",
      bgTo: "#f1f5f9",
      bottleBg: "linear-gradient(145deg, #ffffff, #e2e8f0)",
      accentColor: "#f43f5e",
      textColor: "#0f172a",
      subtextColor: "#64748b",
      capColor: "#cbd5e1",
      glowColor: "rgba(244, 63, 94, 0.2)",
    };
  } else if (group.includes("kits")) {
    theme = {
      bgFrom: "#ffffff",
      bgTo: "#f8fafc",
      bottleBg: "linear-gradient(145deg, #0f172a, #020617)",
      accentColor: "#38bdf8",
      textColor: "#ffffff",
      subtextColor: "#94a3b8",
      capColor: "#1e293b",
      glowColor: "rgba(56, 189, 248, 0.25)",
    };
  } else if (group.includes("rica")) {
    theme = {
      bgFrom: "#ffffff",
      bgTo: "#fdf1e7",
      bottleBg: "linear-gradient(145deg, #7c2d12, #431407)",
      accentColor: "#fbbf24",
      textColor: "#ffffff",
      subtextColor: "#fde68a",
      capColor: "#92400e",
      glowColor: "rgba(251, 191, 36, 0.3)",
    };
  } else {
    // Mocheqi Musk
    if (name.includes("argan") || name.includes("macadamia")) {
      theme = {
        bgFrom: "#ffffff",
        bgTo: "#fef3c7",
        bottleBg: "linear-gradient(145deg, #78350f, #451a03)",
        accentColor: "#fbbf24",
        textColor: "#ffffff",
        subtextColor: "#fde68a",
        capColor: "#92400e",
        glowColor: "rgba(251, 191, 36, 0.3)",
      };
    } else if (name.includes("ginger") || name.includes("collagen")) {
      theme = {
        bgFrom: "#ffffff",
        bgTo: "#ecfdf5",
        bottleBg: "linear-gradient(145deg, #064e3b, #022c22)",
        accentColor: "#34d399",
        textColor: "#ffffff",
        subtextColor: "#a7f3d0",
        capColor: "#047857",
        glowColor: "rgba(52, 211, 153, 0.25)",
      };
    } else if (name.includes("developer") || name.includes("peroxide")) {
      theme = {
        bgFrom: "#ffffff",
        bgTo: "#f8fafc",
        bottleBg: "linear-gradient(145deg, #334155, #1e293b)",
        accentColor: "#e2e8f0",
        textColor: "#ffffff",
        subtextColor: "#cbd5e1",
        capColor: "#475569",
        glowColor: "rgba(226, 232, 240, 0.3)",
      };
    } else {
      theme = {
        bgFrom: "#ffffff",
        bgTo: "#f8fafc",
        bottleBg: "linear-gradient(145deg, #1e1b4b, #0f0e26)",
        accentColor: "#a855f7",
        textColor: "#ffffff",
        subtextColor: "#c084fc",
        capColor: "#312e81",
        glowColor: "rgba(168, 85, 247, 0.25)",
      };
    }
  }

  return { bottleType, theme };
}

function generateSvgHtml(sku) {
  const { bottleType, theme } = getStyleForProduct(sku);
  const brand = sku.groupName.includes("Rica") ? "RICA" : sku.groupName.includes("Lunex") ? "LUNEX" : "MOCHEQI MUSK";
  const name = sku.productName;
  const size = sku.variant;

  let silhouetteHtml = "";

  if (bottleType === "jar") {
    silhouetteHtml = `
      <div style="width: 220px; height: 160px; margin: 100px auto 0; position: relative;">
        <!-- Lid -->
        <div style="width: 200px; height: 35px; background: ${theme.capColor}; margin: 0 auto; border-radius: 6px 6px 0 0; box-shadow: 0 4px 6px rgba(0,0,0,0.15); border-bottom: 2px solid ${theme.accentColor};"></div>
        <!-- Jar Body -->
        <div style="width: 220px; height: 130px; background: ${theme.bottleBg}; border-radius: 0 0 16px 16px; box-shadow: 0 15px 30px rgba(0,0,0,0.25); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 12px; border: 1px solid rgba(255,255,255,0.1);">
          <div style="font-size: 11px; letter-spacing: 2px; font-weight: 800; color: ${theme.accentColor};">${brand}</div>
          <div style="font-size: 13px; font-weight: 700; color: ${theme.textColor}; text-align: center; margin: 6px 0 4px; line-height: 1.2;">${name}</div>
          <div style="font-size: 11px; color: ${theme.subtextColor}; font-weight: 600;">${size} · Professional</div>
        </div>
      </div>
    `;
  } else if (bottleType === "box") {
    silhouetteHtml = `
      <div style="width: 210px; height: 260px; margin: 50px auto 0; position: relative; background: ${theme.bottleBg}; border-radius: 8px; box-shadow: 0 20px 40px rgba(0,0,0,0.3); border: 2px solid ${theme.accentColor}; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 24px 16px;">
        <div style="width: 100%; border-bottom: 1px solid ${theme.accentColor}; padding-bottom: 8px; text-align: center;">
          <div style="font-size: 14px; letter-spacing: 3px; font-weight: 900; color: ${theme.accentColor};">${brand}</div>
          <div style="font-size: 9px; letter-spacing: 1px; color: ${theme.subtextColor};">TREATMENT SYSTEM</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 17px; font-weight: 800; color: ${theme.textColor}; line-height: 1.25; margin-bottom: 8px;">${name}</div>
          <div style="font-size: 11px; color: ${theme.subtextColor}; background: rgba(255,255,255,0.08); padding: 4px 12px; border-radius: 12px; display: inline-block;">SALON EXCLUSIVE</div>
        </div>
        <div style="width: 100%; border-top: 1px solid rgba(255,255,255,0.15); padding-top: 8px; display: flex; justify-content: space-between; font-size: 11px; color: ${theme.accentColor}; font-weight: 700;">
          <span>PRO KIT</span>
          <span>${size}</span>
        </div>
      </div>
    `;
  } else if (bottleType === "dropper" || bottleType === "tube") {
    silhouetteHtml = `
      <div style="width: 130px; height: 260px; margin: 50px auto 0; position: relative;">
        <!-- Dropper / Cap -->
        <div style="width: 36px; height: 40px; background: ${theme.capColor}; margin: 0 auto; border-radius: 8px 8px 0 0; border: 1px solid ${theme.accentColor};"></div>
        <div style="width: 70px; height: 16px; background: ${theme.capColor}; margin: 0 auto; border-radius: 4px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);"></div>
        <!-- Bottle Body -->
        <div style="width: 130px; height: 200px; background: ${theme.bottleBg}; border-radius: 12px 12px 18px 18px; box-shadow: 0 15px 30px rgba(0,0,0,0.25); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 14px 10px; border: 1px solid rgba(255,255,255,0.1);">
          <div style="font-size: 10px; letter-spacing: 2px; font-weight: 800; color: ${theme.accentColor}; text-align: center;">${brand}</div>
          <div style="font-size: 12px; font-weight: 700; color: ${theme.textColor}; text-align: center; margin: 8px 0; line-height: 1.2;">${name}</div>
          <div style="font-size: 10px; color: ${theme.subtextColor}; font-weight: 600; margin-top: auto;">${size}</div>
        </div>
      </div>
    `;
  } else {
    // Tall bottle with pump / cap (1000ml / 318ml)
    silhouetteHtml = `
      <div style="width: 150px; height: 280px; margin: 40px auto 0; position: relative;">
        <!-- Pump / Cap -->
        <div style="width: 28px; height: 24px; background: ${theme.capColor}; margin: 0 auto 0 45px; border-radius: 4px 12px 0 0; box-shadow: 0 2px 4px rgba(0,0,0,0.15);"></div>
        <div style="width: 44px; height: 18px; background: ${theme.capColor}; margin: 0 auto; border-radius: 4px; border-bottom: 2px solid ${theme.accentColor};"></div>
        <!-- Bottle Body -->
        <div style="width: 150px; height: 236px; background: ${theme.bottleBg}; border-radius: 16px 16px 20px 20px; box-shadow: 0 18px 35px rgba(0,0,0,0.25); display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 20px 12px; border: 1px solid rgba(255,255,255,0.15);">
          <div style="text-align: center;">
            <div style="font-size: 11px; letter-spacing: 2.5px; font-weight: 900; color: ${theme.accentColor};">${brand}</div>
            <div style="font-size: 8px; letter-spacing: 1px; color: ${theme.subtextColor}; margin-top: 2px;">PROFESSIONAL</div>
          </div>
          <div style="text-align: center;">
            <div style="font-size: 13px; font-weight: 800; color: ${theme.textColor}; line-height: 1.25; margin-bottom: 4px;">${name}</div>
            <div style="font-size: 10px; color: ${theme.subtextColor}; font-weight: 600;">SALON CARE</div>
          </div>
          <div style="width: 100%; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 8px; text-align: center; font-size: 11px; color: ${theme.accentColor}; font-weight: 700;">
            ${size}
          </div>
        </div>
      </div>
    `;
  }

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
          body {
            width: 400px;
            height: 400px;
            overflow: hidden;
            background: radial-gradient(circle at 50% 35%, ${theme.bgFrom} 0%, ${theme.bgTo} 85%);
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
          }
          .stage {
            width: 400px;
            height: 400px;
            position: relative;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .shadow {
            position: absolute;
            bottom: 30px;
            left: 50%;
            transform: translateX(-50%);
            width: 220px;
            height: 24px;
            background: radial-gradient(ellipse at center, rgba(15,23,42,0.35) 0%, rgba(15,23,42,0) 70%);
            border-radius: 50%;
            z-index: 1;
          }
          .render {
            position: relative;
            z-index: 2;
          }
        </style>
      </head>
      <body>
        <div class="stage">
          <div class="shadow"></div>
          <div class="render">
            ${silhouetteHtml}
          </div>
        </div>
      </body>
    </html>
  `;
}

async function main() {
  console.log("Starting product image generation for 7 items...");
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });

  const publicDir = path.resolve("apps/web/public/products");
  fs.mkdirSync(publicDir, { recursive: true });

  let count = 0;
  for (const prod of KH_PRODUCTS) {
    const sku = KH_SKUS.find((s) => s.productName === prod.name);
    if (!sku) throw new Error(`No SKU found for product ${prod.name}`);
    const groupId = toUuid(`kh-group:${prod.groupName}`);
    const prodId = toUuid(`kh-prod:${groupId}:${prod.name}`);
    const imgUuid = toUuid(`kh-img-31:${prod.name}`);
    const targetDir = path.join(publicDir, prodId);
    fs.mkdirSync(targetDir, { recursive: true });

    const targetFile = path.join(targetDir, `${imgUuid}.png`);
    const html = generateSvgHtml(sku);

    await page.setContent(html);
    // Wait for layout
    await page.waitForTimeout(50);
    await page.screenshot({ path: targetFile, type: "png" });

    count++;
    console.log(`[${count}/${KH_PRODUCTS.length}] Generated ${prod.name} -> ${targetFile}`);
  }

  await browser.close();
  console.log("All 7 product images generated successfully!");
}

main().catch((err) => {
  console.error("Error generating product images:", err);
  process.exit(1);
});
