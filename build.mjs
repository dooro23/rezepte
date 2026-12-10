import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const OUT_DIR = path.join(ROOT, "_site");
const OUT_RECIPES = path.join(OUT_DIR, "rezepte");
const FONTS_DIR = path.join(OUT_DIR, "fonts");
const BUILD_VER = Date.now();

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_RECIPES, { recursive: true });
fs.mkdirSync(FONTS_DIR, { recursive: true });

// 1. Lokale DSGVO-Schriften (nur Instrument Serif & Inter)
const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600&display=swap";

let fontsReady = false;
try {
  const cssRes = await fetch(GOOGLE_FONTS_URL, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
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
  }
} catch (err) {
  console.warn("Lokale Schriften übersprungen:", err.message);
}

function finalizeHtmlAssets(html, fontsHref) {
  let out = html
    .replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/gi, "")
    .replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/gi, "")
    .replace(/style\.css(?:\?v=\d+)?/g, `style.css?v=${BUILD_VER}`);
  if (fontsReady) out = out.replace(/<\/head>/i, `  <link rel="stylesheet" href="${fontsHref}?v=${BUILD_VER}" />\n</head>`);
  return out;
}

if (fs.existsSync(path.join(ROOT, "style.css"))) {
  fs.copyFileSync(path.join(ROOT, "style.css"), path.join(OUT_DIR, "style.css"));
}

for (const rootPage of ["index.html", "impressum.html"]) {
  const src = path.join(ROOT, rootPage);
  if (fs.existsSync(src)) {
    fs.writeFileSync(path.join(OUT_DIR, rootPage), finalizeHtmlAssets(fs.readFileSync(src, "utf8"), "./fonts/fonts.css"), "utf8");
  }
}

if (fs.existsSync(path.join(ROOT, "assets"))) {
  fs.cpSync(path.join(ROOT, "assets"), path.join(OUT_DIR, "assets"), { recursive: true });
}

function escHtml(str = "") {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const TEMPLATE_PATH = path.join(ROOT, "recipe-template.html");
const recipeTemplate = fs.existsSync(TEMPLATE_PATH) ? fs.readFileSync(TEMPLATE_PATH, "utf8") : "";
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

  const jsonFiles = allEntries.filter((f) => f.toLowerCase().endsWith(".json")).sort((a, b) => a.localeCompare(b, "de"));

  for (const file of jsonFiles) {
    const fullPath = path.join(RECIPES_DIR, file);
    const stat = fs.statSync(fullPath);
    const slug = file.replace(/\.json$/i, "");

    const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    const matchedImg = imageMap.get(slug.toLowerCase());
    const cardImageUrl = matchedImg ? `rezepte/${encodeURIComponent(matchedImg)}` : (data.image || "");
    const localImgSrc = matchedImg ? `./${encodeURIComponent(matchedImg)}` : (data.image || "");

    const tagsHtml = (data.categories || []).map((t) => `<span class="tag">${escHtml(t)}</span>`).join("");
    const titleHtml = data.titleDisplay || escHtml(data.title);
    const copyHtml = `<div class="tag-row">${tagsHtml}</div><h1 class="title">${titleHtml}</h1><p class="lead">${escHtml(data.summary || "")}</p>`;

    const headerInner = localImgSrc
      ? `<div class="header-split"><div class="header-copy">${copyHtml}</div><figure class="hero-photo"><img src="${localImgSrc}" alt="${escHtml(data.title)}" loading="eager" /></figure></div>`
      : copyHtml;

    const specsHtml = (data.specs || [])
      .map((sp) => `<div class="spec"><span class="spec-label">${escHtml(sp.label)}</span><span class="spec-val">${escHtml(sp.value || "")}</span></div>`)
      .join("");

    let pageHtml = recipeTemplate
      .replace("{{PAGE_TITLE}}", escHtml(`${data.title} · Comfort Kitchen Club`))
      .replace("{{META_DESC}}", escHtml(data.summary || ""))
      .replace("{{HEADER_INNER_HTML}}", headerInner)
      .replace("{{SPECS_HTML}}", specsHtml)
      .replace("{{RECIPE_JSON}}", JSON.stringify(data));

    pageHtml = finalizeHtmlAssets(pageHtml, "../fonts/fonts.css");
    fs.writeFileSync(path.join(OUT_RECIPES, `${slug}.html`), pageHtml, "utf8");

    const prepMin = Number(data.prepMin || 0);
    const cookMin = Number(data.cookMin || 0);
    const totalMin = Number(data.totalMin || prepMin + cookMin || 0);
    const macros = data.macros || {};

    recipes.push({
      slug,
      url: `rezepte/${encodeURIComponent(slug + ".html")}`,
      image: cardImageUrl,
      title: data.title,
      titleDisplay: titleHtml,
      summary: data.summary || "",
      categories: data.categories || [],
      prepMin,
      cookMin,
      totalMin,
      equipment: data.equipment || "",
      servings: Number(data.servings || 4),
      unitShort: data.unitShort || "Port.",
      kcal: Number(macros.kcal || 0),
      protein: Number(macros.protein || 0),
      carbs: Number(macros.carbs || 0),
      fat: Number(macros.fat || 0),
      ingredients: (data.ingredients || []).map((i) => i.n),
      date: data.date || stat.mtime.toISOString().slice(0, 10)
    });
  }
}

fs.writeFileSync(path.join(OUT_DIR, "recipes.json"), JSON.stringify({ updatedAt: new Date().toISOString(), count: recipes.length, recipes }, null, 2), "utf8");
console.log(`Fertig: ${recipes.length} Rezept(e) gebaut.`);import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const OUT_DIR = path.join(ROOT, "_site");
const OUT_RECIPES = path.join(OUT_DIR, "rezepte");
const FONTS_DIR = path.join(OUT_DIR, "fonts");

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_RECIPES, { recursive: true });
fs.mkdirSync(FONTS_DIR, { recursive: true });

// 1. Lokale DSGVO-Schriften herunterladen
const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap";

let fontsReady = false;
try {
  const cssRes = await fetch(GOOGLE_FONTS_URL, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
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
  }
} catch (err) {
  console.warn("Lokale Schriften übersprungen:", err.message);
}

function applyLocalFonts(html, cssHref) {
  let out = html.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/gi, "").replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/gi, "");
  if (fontsReady) out = out.replace(/<\/head>/i, `  <link rel="stylesheet" href="${cssHref}" />\n</head>`);
  return out;
}

if (fs.existsSync(path.join(ROOT, "style.css"))) {
  fs.copyFileSync(path.join(ROOT, "style.css"), path.join(OUT_DIR, "style.css"));
}

for (const rootPage of ["index.html", "impressum.html"]) {
  const src = path.join(ROOT, rootPage);
  if (fs.existsSync(src)) {
    fs.writeFileSync(path.join(OUT_DIR, rootPage), applyLocalFonts(fs.readFileSync(src, "utf8"), "./fonts/fonts.css"), "utf8");
  }
}

if (fs.existsSync(path.join(ROOT, "assets"))) {
  fs.cpSync(path.join(ROOT, "assets"), path.join(OUT_DIR, "assets"), { recursive: true });
}

function escHtml(str = "") {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function stripTags(str = "") {
  return str.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function tagColorClass(tag = "") {
  const t = tag.toLowerCase();
  if (t.includes("protein") || t.includes("frisch") || t.includes("vegetarisch") || t.includes("gemüse") || t.includes("glutenfrei")) return "t-sage";
  if (t.includes("ofen") || t.includes("airfryer") || t.includes("pfanne") || t.includes("kruste") || t.includes("back")) return "t-amber";
  if (t.includes("one-pot") || t.includes("schmor") || t.includes("schnell")) return "t-warm";
  return "";
}

const TEMPLATE_PATH = path.join(ROOT, "recipe-template.html");
const recipeTemplate = fs.existsSync(TEMPLATE_PATH) ? fs.readFileSync(TEMPLATE_PATH, "utf8") : "";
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

  // A) Neue JSON-Rezepte kompilieren
  const jsonFiles = allEntries.filter((f) => f.toLowerCase().endsWith(".json")).sort((a, b) => a.localeCompare(b, "de"));
  const compiledSlugs = new Set();

  for (const file of jsonFiles) {
    const fullPath = path.join(RECIPES_DIR, file);
    const stat = fs.statSync(fullPath);
    const slug = file.replace(/\.json$/i, "");
    compiledSlugs.add(slug.toLowerCase());

    const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    const matchedImg = imageMap.get(slug.toLowerCase());
    const cardImageUrl = matchedImg ? `rezepte/${encodeURIComponent(matchedImg)}` : (data.image || "");
    const localImgSrc = matchedImg ? `./${encodeURIComponent(matchedImg)}` : (data.image || "");

    const tagsHtml = (data.categories || []).map((t) => `<span class="tag ${tagColorClass(t)}">${escHtml(t)}</span>`).join("");
    const titleHtml = data.titleDisplay || escHtml(data.title);
    const copyHtml = `<div class="tag-row">${tagsHtml}</div><h1 class="title">${titleHtml}</h1><p class="lead">${escHtml(data.summary || "")}</p>`;

    const headerInner = localImgSrc
      ? `<div class="header-split"><div class="header-copy">${copyHtml}</div><figure class="hero-photo"><img src="${localImgSrc}" alt="${escHtml(data.title)}" loading="eager" /></figure></div>`
      : copyHtml;

    const specsHtml = (data.specs || [])
      .map((sp) => `<div class="spec"><span class="spec-label">${escHtml(sp.label)}</span><span class="spec-val">${escHtml(sp.value || "")}</span></div>`)
      .join("");

    let pageHtml = recipeTemplate
      .replace("{{PAGE_TITLE}}", escHtml(`${data.title} · Comfort Kitchen Club`))
      .replace("{{META_DESC}}", escHtml(data.summary || ""))
      .replace("{{HEADER_INNER_HTML}}", headerInner)
      .replace("{{SPECS_HTML}}", specsHtml)
      .replace("{{RECIPE_JSON}}", JSON.stringify(data));

    pageHtml = applyLocalFonts(pageHtml, "../fonts/fonts.css");
    fs.writeFileSync(path.join(OUT_RECIPES, `${slug}.html`), pageHtml, "utf8");

    const prepMin = Number(data.prepMin || 0);
    const cookMin = Number(data.cookMin || 0);
    const totalMin = Number(data.totalMin || prepMin + cookMin || 0);
    const macros = data.macros || {};

    recipes.push({
      slug,
      url: `rezepte/${encodeURIComponent(slug + ".html")}`,
      image: cardImageUrl,
      title: data.title,
      titleDisplay: titleHtml,
      summary: data.summary || "",
      categories: data.categories || [],
      prepMin,
      cookMin,
      totalMin,
      equipment: data.equipment || "",
      servings: Number(data.servings || 4),
      unitShort: data.unitShort || "Port.",
      kcal: Number(macros.kcal || 0),
      protein: Number(macros.protein || 0),
      carbs: Number(macros.carbs || 0),
      fat: Number(macros.fat || 0),
      ingredients: (data.ingredients || []).map((i) => i.n),
      date: data.date || stat.mtime.toISOString().slice(0, 10)
    });
  }

  // B) Übergangs-Fallback für noch vorhandene alte .html-Rezepte (bis sie ersetzt sind)
  const leftoverHtml = allEntries.filter((f) => f.toLowerCase().endsWith(".html") && !compiledSlugs.has(f.replace(/\.html$/i, "").toLowerCase()));
  for (const file of leftoverHtml) {
    const fullPath = path.join(RECIPES_DIR, file);
    const stat = fs.statSync(fullPath);
    const slug = file.replace(/\.html$/i, "");
    let html = applyLocalFonts(fs.readFileSync(fullPath, "utf8"), "../fonts/fonts.css");
    fs.writeFileSync(path.join(OUT_RECIPES, file), html, "utf8");

    let meta = {};
    const m = html.match(/<script[^>]*id=["']recipe-meta["'][^>]*>([\s\S]*?)<\/script>/i);
    if (m) { try { meta = JSON.parse(m[1]); } catch (_) {} }
    const title = meta.title || stripTags((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || slug);
    const matchedImg = imageMap.get(slug.toLowerCase());
    recipes.push({
      slug,
      url: `rezepte/${encodeURIComponent(file)}`,
      image: matchedImg ? `rezepte/${encodeURIComponent(matchedImg)}` : "",
      title,
      titleDisplay: escHtml(title),
      summary: meta.summary || "",
      categories: meta.categories || [],
      prepMin: Number(meta.prepMin || 0),
      cookMin: Number(meta.cookMin || 0),
      totalMin: Number(meta.prepMin || 0) + Number(meta.cookMin || 0),
      servings: Number(meta.servings || 4),
      unitShort: "Port.",
      kcal: Number(meta.kcal || 0),
      protein: Number(meta.protein || 0),
      ingredients: [],
      date: meta.date || stat.mtime.toISOString().slice(0, 10)
    });
  }
}

fs.writeFileSync(path.join(OUT_DIR, "recipes.json"), JSON.stringify({ updatedAt: new Date().toISOString(), count: recipes.length, recipes }, null, 2), "utf8");
console.log(`Fertig: ${recipes.length} Rezept(e) gebaut.`);
