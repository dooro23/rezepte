import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const OUT_DIR = path.join(ROOT, "_site");
const OUT_RECIPES = path.join(OUT_DIR, "rezepte");

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_RECIPES, { recursive: true });

if (fs.existsSync(path.join(ROOT, "index.html"))) {
  fs.copyFileSync(path.join(ROOT, "index.html"), path.join(OUT_DIR, "index.html"));
}

if (fs.existsSync(path.join(ROOT, "assets"))) {
  fs.cpSync(path.join(ROOT, "assets"), path.join(OUT_DIR, "assets"), { recursive: true });
}

function stripTags(str = "") {
  return str
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function escAttr(str = "") {
  return String(str).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function matchFirst(html, regex) {
  const m = html.match(regex);
  return m ? stripTags(m[1]) : "";
}

function extractIngredients(html) {
  const names = new Set();
  const regex = /\bn\s*:\s*["']([^"']+)["']/g;
  let m;
  while ((m = regex.exec(html)) !== null) {
    names.add(m[1].trim());
  }
  return Array.from(names);
}

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);
const recipes = [];

if (fs.existsSync(RECIPES_DIR)) {
  const allEntries = fs.readdirSync(RECIPES_DIR);

  // 1. Alle optionalen Rezeptfotos erfassen & mitkopieren
  const imageMap = new Map();
  for (const entry of allEntries) {
    const ext = path.extname(entry).toLowerCase();
    if (IMAGE_EXTS.has(ext)) {
      const baseSlug = entry.slice(0, -ext.length).toLowerCase();
      imageMap.set(baseSlug, entry);
      fs.copyFileSync(path.join(RECIPES_DIR, entry), path.join(OUT_RECIPES, entry));
    }
  }

  // 2. Alle Rezept-HTMLs verarbeiten
  const htmlFiles = allEntries
    .filter((f) => f.toLowerCase().endsWith(".html"))
    .sort((a, b) => a.localeCompare(b, "de"));

  for (const file of htmlFiles) {
    const fullPath = path.join(RECIPES_DIR, file);
    let html = fs.readFileSync(fullPath, "utf8");
    const stat = fs.statSync(fullPath);
    const slug = file.replace(/\.html$/i, "");

    let meta = {};
    const metaBlock = html.match(/<script[^>]*id=["']recipe-meta["'][^>]*>([\s\S]*?)<\/script>/i);
    if (metaBlock) {
      try {
        meta = JSON.parse(metaBlock[1]);
      } catch (_) {}
    }

    const title =
      meta.title ||
      matchFirst(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
      matchFirst(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ||
      slug;

    const summary =
      meta.summary ||
      matchFirst(html, /<p[^>]*class=["'][^"']*(?:lead|subtitle)[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) ||
      "";

    let categories = Array.isArray(meta.categories) ? meta.categories : [];
    if (!categories.length) {
      const kicker = matchFirst(html, /<div[^>]*class=["'][^"']*kicker[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      if (kicker) {
        categories = kicker.split(/[·•,/|]/).map((s) => s.trim()).filter(Boolean);
      }
    }

    const kcalMatch = html.match(/kcal\s*:\s*(\d+)/i) || html.match(/(\d+)\s*kcal/i);
    const protMatch = html.match(/protein\s*:\s*(\d+)/i) || html.match(/Eiweiß[^>]*>(\d+)\s*g/i);

    const prepMin = Number(meta.prepMin ?? 0);
    const cookMin = Number(meta.cookMin ?? 0);
    const totalMin = Number(meta.totalMin || (prepMin + cookMin) || 0);
    const ingredients = extractIngredients(html);

    // Optionales Foto zuordnen & automatisch in den Rezept-Kopf einbetten
    const matchedImgFile = imageMap.get(slug.toLowerCase());
    const cardImageUrl = matchedImgFile ? `rezepte/${encodeURIComponent(matchedImgFile)}` : (meta.image || "");
    const localRecipeImgSrc = matchedImgFile ? `./${encodeURIComponent(matchedImgFile)}` : (meta.image || "");

    if (localRecipeImgSrc && !html.includes("hero-photo")) {
      const photoCss = `<style>
        .header-split{display:grid;grid-template-columns:1.28fr 0.92fr;gap:28px;align-items:center;}
        .hero-photo{margin:0;border-radius:10px;overflow:hidden;border:1px solid var(--line);background:var(--surface-subtle);aspect-ratio:4/3;}
        .hero-photo img{width:100%;height:100%;object-fit:cover;display:block;}
        @media(max-width:760px){.header-split{grid-template-columns:1fr;gap:18px;}.hero-photo{aspect-ratio:16/10;}}
        @media print{.hero-photo{display:none!important;}.header-split{display:block!important;}}
      </style>`;
      html = html.replace(/<\/head>/i, `${photoCss}\n</head>`);
      html = html.replace(
        /<header class="header">([\s\S]*?)<div class="specs-bar">/i,
        `<header class="header"><div class="header-split"><div class="header-copy">$1</div><figure class="hero-photo"><img src="${localRecipeImgSrc}" alt="${escAttr(title)}" loading="eager" /></figure></div><div class="specs-bar">`
      );
    }

    if (!html.includes("cookbook-back-link")) {
      const fallbackNav = `
      <style>
        .auto-back-bar{max-width:1040px;margin:0 auto 18px;font-family:-apple-system,BlinkMacSystemFont,"Inter",sans-serif;font-size:13px;}
        .auto-back-bar a{color:inherit;opacity:.75;text-decoration:none;border:1px solid rgba(128,128,128,.3);padding:5px 11px;border-radius:6px;display:inline-block;}
        .auto-back-bar a:hover{opacity:1;}
        @media print{.auto-back-bar{display:none!important;}}
      </style>
      <nav class="auto-back-bar cookbook-back-link"><a href="../index.html">← Comfort Kitchen Club</a></nav>`;
      html = html.replace(/<body([^>]*)>/i, `<body$1>${fallbackNav}`);
    }

    fs.writeFileSync(path.join(OUT_RECIPES, file), html, "utf8");

    recipes.push({
      slug,
      url: `rezepte/${encodeURIComponent(file)}`,
      image: cardImageUrl,
      title,
      summary,
      categories,
      prepMin,
      cookMin,
      totalMin,
      equipment: meta.equipment || "",
      servings: Number(meta.servings || 0),
      kcal: Number(meta.kcal ?? (kcalMatch ? kcalMatch[1] : 0)),
      protein: Number(meta.protein ?? (protMatch ? protMatch[1] : 0)),
      carbs: Number(meta.carbs || 0),
      fat: Number(meta.fat || 0),
      ingredients,
      date: meta.date || stat.mtime.toISOString().slice(0, 10)
    });
  }
}

fs.writeFileSync(
  path.join(OUT_DIR, "recipes.json"),
  JSON.stringify({ updatedAt: new Date().toISOString(), count: recipes.length, recipes }, null, 2),
  "utf8"
);

console.log(`Fertig: ${recipes.length} Rezept(e) indexiert.`);
