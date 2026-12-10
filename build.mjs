import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const OUT_DIR = path.join(ROOT, "_site");
const OUT_RECIPES = path.join(OUT_DIR, "rezepte");
const FONTS_DIR = path.join(OUT_DIR, "fonts");

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_RECIPES, { recursive: true });
fs.mkdirSync(FONTS_DIR, { recursive: true });

// 1. Google Fonts beim Bauen lokal herunterladen (100 % DSGVO-konform ohne Google-Verbindung beim Besucher)
const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap";

let fontsReady = false;
try {
  const cssRes = await fetch(GOOGLE_FONTS_URL, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    }
  });
  if (cssRes.ok) {
    let cssText = await cssRes.text();
    const urlMatches = [...cssText.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)];
    const uniqueUrls = [...new Set(urlMatches.map((m) => m[1].replace(/['"]/g, "")))];

    let idx = 0;
    for (const remoteUrl of uniqueUrls) {
      idx++;
      const extMatch = remoteUrl.match(/\.(woff2|woff|ttf)(?:$|\?)/i);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : ".woff2";
      const localFile = `font-${idx}${ext}`;
      const fontRes = await fetch(remoteUrl);
      if (!fontRes.ok) throw new Error(`Font-Download fehlgeschlagen: ${remoteUrl}`);
      fs.writeFileSync(path.join(FONTS_DIR, localFile), Buffer.from(await fontRes.arrayBuffer()));
      cssText = cssText.split(remoteUrl).join(`./${localFile}`);
    }
    fs.writeFileSync(path.join(FONTS_DIR, "fonts.css"), cssText, "utf8");
    fontsReady = true;
    console.log(`Lokale Schriften eingebettet: ${uniqueUrls.length} Dateien.`);
  }
} catch (err) {
  console.warn("Lokaler Font-Download übersprungen, nutze System-Schriften:", err.message);
}

function applyLocalFonts(html, cssHref) {
  let out = html
    .replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/gi, "")
    .replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/gi, "");
  if (fontsReady) {
    out = out.replace(/<\/head>/i, `  <link rel="stylesheet" href="${cssHref}" />\n</head>`);
  }
  return out;
}

// Upgrade bestehender & künftiger Rezepte auf System-Hell/Dunkel-Standard
function applySystemThemeLogic(html) {
  let out = html.replace(
    /let\s+saved\s*=\s*localStorage\.getItem\(["']cookbook-theme-v2["']\);[\s\S]*?document\.documentElement\.setAttribute\(["']data-theme["'][^;]+;/,
    `const manual = localStorage.getItem("ckc-theme-manual");
      const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.setAttribute("data-theme", (manual ? manual === "dark" : sysDark) ? "dark" : "light");`
  );

  out = out.replace(
    /localStorage\.setItem\(["']cookbook-theme-v2["'],\s*next\);\s*(?:localStorage\.setItem\(["']cookbook-theme["'],\s*next\);)?/g,
    `const sysNow = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      if (next === sysNow) localStorage.removeItem("ckc-theme-manual");
      else localStorage.setItem("ckc-theme-manual", next);`
  );
  return out;
}

// Hauptseiten kopieren & DSGVO-Fonts anwenden
for (const rootPage of ["index.html", "impressum.html"]) {
  const src = path.join(ROOT, rootPage);
  if (fs.existsSync(src)) {
    const raw = fs.readFileSync(src, "utf8");
    fs.writeFileSync(path.join(OUT_DIR, rootPage), applyLocalFonts(raw, "./fonts/fonts.css"), "utf8");
  }
}

if (fs.existsSync(path.join(ROOT, "assets"))) {
  fs.cpSync(path.join(ROOT, "assets"), path.join(OUT_DIR, "assets"), { recursive: true });
}

function stripTags(str = "") {
  return str.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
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
  while ((m = regex.exec(html)) !== null) names.add(m[1].trim());
  return Array.from(names);
}

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);
const recipes = [];

if (fs.existsSync(RECIPES_DIR)) {
  const allEntries = fs.readdirSync(RECIPES_DIR);

  const imageMap = new Map();
  for (const entry of allEntries) {
    const ext = path.extname(entry).toLowerCase();
    if (IMAGE_EXTS.has(ext)) {
      imageMap.set(entry.slice(0, -ext.length).toLowerCase(), entry);
      fs.copyFileSync(path.join(RECIPES_DIR, entry), path.join(OUT_RECIPES, entry));
    }
  }

  const htmlFiles = allEntries.filter((f) => f.toLowerCase().endsWith(".html")).sort((a, b) => a.localeCompare(b, "de"));

  for (const file of htmlFiles) {
    const fullPath = path.join(RECIPES_DIR, file);
    let html = fs.readFileSync(fullPath, "utf8");
    const stat = fs.statSync(fullPath);
    const slug = file.replace(/\.html$/i, "");

    let meta = {};
    const metaBlock = html.match(/<script[^>]*id=["']recipe-meta["'][^>]*>([\s\S]*?)<\/script>/i);
    if (metaBlock) {
      try { meta = JSON.parse(metaBlock[1]); } catch (_) {}
    }

    const title = meta.title || matchFirst(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) || matchFirst(html, /<title[^>]*>([\s\S]*?)<\/title>/i) || slug;
    const summary = meta.summary || matchFirst(html, /<p[^>]*class=["'][^"']*(?:lead|subtitle)[^"']*["'][^>]*>([\s\S]*?)<\/p>/i) || "";

    let categories = Array.isArray(meta.categories) ? meta.categories : [];
    if (!categories.length) {
      const kicker = matchFirst(html, /<div[^>]*class=["'][^"']*kicker[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      if (kicker) categories = kicker.split(/[·•,/|]/).map((s) => s.trim()).filter(Boolean);
    }

    const kcalMatch = html.match(/kcal\s*:\s*(\d+)/i) || html.match(/(\d+)\s*kcal/i);
    const protMatch = html.match(/protein\s*:\s*(\d+)/i) || html.match(/Eiweiß[^>]*>(\d+)\s*g/i);
    const prepMin = Number(meta.prepMin ?? 0);
    const cookMin = Number(meta.cookMin ?? 0);
    const totalMin = Number(meta.totalMin || (prepMin + cookMin) || 0);
    const ingredients = extractIngredients(html);

    const matchedImgFile = imageMap.get(slug.toLowerCase());
    const cardImageUrl = matchedImgFile ? `rezepte/${encodeURIComponent(matchedImgFile)}` : (meta.image || "");
    const localRecipeImgSrc = matchedImgFile ? `./${encodeURIComponent(matchedImgFile)}` : (meta.image || "");

    // Lokale Fonts + System-Theme anwenden
    html = applyLocalFonts(html, "../fonts/fonts.css");
    html = applySystemThemeLogic(html);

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
      const fallbackNav = `<style>.auto-back-bar{max-width:1040px;margin:0 auto 18px;font-family:-apple-system,BlinkMacSystemFont,"Inter",sans-serif;font-size:13px;}.auto-back-bar a{color:inherit;opacity:.75;text-decoration:none;border:1px solid rgba(128,128,128,.3);padding:5px 11px;border-radius:6px;display:inline-block;}@media print{.auto-back-bar{display:none!important;}}</style><nav class="auto-back-bar cookbook-back-link"><a href="../index.html">← Comfort Kitchen Club</a></nav>`;
      html = html.replace(/<body([^>]*)>/i, `<body$1>${fallbackNav}`);
    }

    // Dezenter Impressum/Datenschutz-Link unten auf jeder Rezeptseite
    if (!html.includes("impressum.html")) {
      const legalBar = `<style>.ckc-legal-foot{max-width:1040px;margin:48px auto 0;padding-top:16px;border-top:1px solid var(--line,rgba(128,128,128,.2));display:flex;justify-content:space-between;font-family:var(--mono,monospace);font-size:11px;color:var(--ink-muted,#888);}.ckc-legal-foot a{color:inherit;text-decoration:none;}.ckc-legal-foot a:hover{text-decoration:underline;}@media print{.ckc-legal-foot{display:none!important;}}</style><div class="ckc-legal-foot"><span>Comfort Kitchen Club</span><a href="../impressum.html">Impressum &amp; Datenschutz</a></div>`;
      html = html.replace(/<script>/i, `${legalBar}\n  <script>`);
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

fs.writeFileSync(path.join(OUT_DIR, "recipes.json"), JSON.stringify({ updatedAt: new Date().toISOString(), count: recipes.length, recipes }, null, 2), "utf8");
console.log(`Fertig: ${recipes.length} Rezept(e) indexiert.`);
