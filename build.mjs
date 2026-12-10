import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const OUT_DIR = path.join(ROOT, "_site");
const OUT_RECIPES = path.join(OUT_DIR, "rezepte");

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_RECIPES, { recursive: true });

// index.html ins Zielverzeichnis kopieren
if (fs.existsSync(path.join(ROOT, "index.html"))) {
  fs.copyFileSync(path.join(ROOT, "index.html"), path.join(OUT_DIR, "index.html"));
}

// Optionalen Bilder-/Assets-Ordner mitkopieren, falls später gewünscht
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

const recipes = [];

if (fs.existsSync(RECIPES_DIR)) {
  const files = fs
    .readdirSync(RECIPES_DIR)
    .filter((f) => f.toLowerCase().endsWith(".html"))
    .sort((a, b) => a.localeCompare(b, "de"));

  for (const file of files) {
    const fullPath = path.join(RECIPES_DIR, file);
    let html = fs.readFileSync(fullPath, "utf8");
    const stat = fs.statSync(fullPath);

    // 1. Strukturierte Metadaten lesen (falls neues Standard-Template)
    let meta = {};
    const metaBlock = html.match(/<script[^>]*id=["']recipe-meta["'][^>]*>([\s\S]*?)<\/script>/i);
    if (metaBlock) {
      try {
        meta = JSON.parse(metaBlock[1]);
      } catch (_) {}
    }

    // 2. Fallbacks für ältere Rezept-HTMLs
    const title =
      meta.title ||
      matchFirst(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
      matchFirst(html, /<title[^>]*>([\s\S]*?)<\/title>/i) ||
      file.replace(/\.html$/i, "");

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

    // 3. Fallback-Zurück-Button injizieren, falls ein altes Rezept noch keine Topbar hat
    if (!html.includes("cookbook-back-link")) {
      const fallbackNav = `
      <style>
        .auto-back-bar{max-width:1040px;margin:0 auto 18px;font-family:-apple-system,BlinkMacSystemFont,"Inter",sans-serif;font-size:13px;}
        .auto-back-bar a{color:inherit;opacity:.75;text-decoration:none;border:1px solid rgba(128,128,128,.3);padding:5px 11px;border-radius:6px;display:inline-block;}
        .auto-back-bar a:hover{opacity:1;}
        @media print{.auto-back-bar{display:none!important;}}
      </style>
      <nav class="auto-back-bar cookbook-back-link"><a href="../index.html">← Alle Rezepte</a></nav>`;
      html = html.replace(/<body([^>]*)>/i, `<body$1>${fallbackNav}`);
    }

    fs.writeFileSync(path.join(OUT_RECIPES, file), html, "utf8");

    recipes.push({
      slug: file.replace(/\.html$/i, ""),
      url: `rezepte/${encodeURIComponent(file)}`,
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
