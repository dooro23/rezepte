import fs from "node:fs";
import path from "node:path";

const SITE_URL = "https://comfortkitchenclub.de";
const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const IMAGES_DIR = path.join(RECIPES_DIR, "bilder");
const OUT_DIR = path.join(ROOT, "_site");
const OUT_RECIPES = path.join(OUT_DIR, "rezepte");
const FONTS_DIR = path.join(OUT_DIR, "fonts");
const BUILD_VER = Date.now();

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_RECIPES, { recursive: true });
fs.mkdirSync(FONTS_DIR, { recursive: true });

let centralNotes = {};
const NOTES_PATH = path.join(ROOT, "notizen.json");
if (fs.existsSync(NOTES_PATH)) {
  try {
    centralNotes = JSON.parse(fs.readFileSync(NOTES_PATH, "utf8")) || {};
  } catch (err) {
    console.warn("Hinweis: notizen.json hat einen Syntaxfehler und wurde übersprungen:", err.message);
  }
}

const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Arsenal:ital,wght@0,400;0,700;1,400;1,700&family=Cormorant+Infant:ital,wght@0,700;1,700&display=swap";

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
      const localFile = `font-${BUILD_VER}-${idx}${ext}`;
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

function escHtml(str = "") {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function escRegex(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanTokens(str = "") {
  return String(str).replace(/\{([\d.]+):([^}]*)\}/g, (_, q, u) => {
    const n = Number(q);
    const unit = u.includes("|") ? u.split("|")[n <= 1 ? 0 : 1] : (u === "Stück" ? "" : u);
    return `${String(q).replace(".", ",")}${unit ? " " + unit : ""}`;
  });
}

const FAVICON_TAG = `  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23B84A24'/%3E%3Ctext x='16' y='23' text-anchor='middle' font-family='Georgia,serif' font-style='italic' font-size='21' fill='%23FAF7F2'%3EC%3C/text%3E%3C/svg%3E" />`;

function finalizeHtmlAssets(html, fontsHref, extraHead = "") {
  const out = html
    .replace(/style\.css(?:\?v=\d+)?/g, `style.css?v=${BUILD_VER}`)
    .replace(/"\.\/recipes\.json"/g, `"./recipes.json?v=${BUILD_VER}"`);
  const parts = [FAVICON_TAG, fontsReady ? `  <link rel="stylesheet" href="${fontsHref}?v=${BUILD_VER}" />` : "", extraHead].filter(Boolean);
  return out.replace(/<\/head>/i, `${parts.join("\n")}\n</head>`);
}

if (fs.existsSync(path.join(ROOT, "style.css"))) {
  fs.copyFileSync(path.join(ROOT, "style.css"), path.join(OUT_DIR, "style.css"));
}

if (fs.existsSync(NOTES_PATH)) {
  fs.copyFileSync(NOTES_PATH, path.join(OUT_DIR, "notizen.json"));
}

const HOME_META = [
  `  <link rel="canonical" href="${SITE_URL}/" />`,
  `  <meta name="description" content="Comfort Kitchen Club – Offene Küche: erprobte Alltagsrezepte zum Nachkochen, Umrechnen und Teilen." />`,
  `  <meta property="og:site_name" content="Comfort Kitchen Club" />`,
  `  <meta property="og:type" content="website" />`,
  `  <meta property="og:title" content="Comfort Kitchen Club" />`,
  `  <meta property="og:description" content="Offene Küche – nimm dir mit, worauf du Hunger hast." />`,
  `  <meta property="og:url" content="${SITE_URL}/" />`
].join("\n");

for (const rootPage of ["index.html", "impressum.html", "notizen.html"]) {
  const src = path.join(ROOT, rootPage);
  if (fs.existsSync(src)) {
    const extra = rootPage === "index.html" ? HOME_META : "";
    fs.writeFileSync(path.join(OUT_DIR, rootPage), finalizeHtmlAssets(fs.readFileSync(src, "utf8"), "./fonts/fonts.css", extra), "utf8");
  }
}

if (fs.existsSync(path.join(ROOT, "assets"))) {
  fs.cpSync(path.join(ROOT, "assets"), path.join(OUT_DIR, "assets"), { recursive: true });
}

const TEMPLATE_PATH = path.join(ROOT, "recipe-template.html");
const recipeTemplate = fs.existsSync(TEMPLATE_PATH) ? fs.readFileSync(TEMPLATE_PATH, "utf8") : "";
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);
const recipes = [];
let totalImages = 0;

if (fs.existsSync(RECIPES_DIR)) {
  const allEntries = fs.readdirSync(RECIPES_DIR).sort((a, b) => a.localeCompare(b, "de"));
  const imageEntries = [];
  const seenImageBases = new Set();

  const collectImagesFromDir = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, "de"))) {
      const srcPath = path.join(dir, entry);
      if (!fs.statSync(srcPath).isFile()) continue;
      const ext = path.extname(entry).toLowerCase();
      if (!IMAGE_EXTS.has(ext)) continue;
      const base = entry.slice(0, -ext.length).toLowerCase();
      if (seenImageBases.has(base)) continue;
      seenImageBases.add(base);
      imageEntries.push({ file: entry, base });
      fs.copyFileSync(srcPath, path.join(OUT_RECIPES, entry));
    }
  };

  collectImagesFromDir(IMAGES_DIR);
  collectImagesFromDir(RECIPES_DIR);
  totalImages = imageEntries.length;

  const jsonFiles = allEntries.filter((f) => f.toLowerCase().endsWith(".json"));

  for (const file of jsonFiles) {
    const fullPath = path.join(RECIPES_DIR, file);
    if (!fs.statSync(fullPath).isFile()) continue;
    const slug = file.replace(/\.json$/i, "");
    const slugLower = slug.toLowerCase();

    let data;
    try {
      data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
      if (!data || !data.title) throw new Error("Feld 'title' fehlt");
    } catch (err) {
      console.error(`Übersprungen wegen Fehler in ${file}:`, err.message);
      continue;
    }

    const stat = fs.statSync(fullPath);
    const galleryRe = new RegExp(`^${escRegex(slugLower)}-(\\d+)$`);
    const stepRe = new RegExp(`^${escRegex(slugLower)}-schritt-(\\d+)$`);

    let primaryFile = "";
    const extraGalleryMap = new Map();
    const stepImages = {};

    for (const img of imageEntries) {
      if (img.base === slugLower && !primaryFile) { primaryFile = img.file; continue; }
      const gMatch = img.base.match(galleryRe);
      if (gMatch) {
        const idx = Number(gMatch[1]);
        if (idx >= 2 && !extraGalleryMap.has(idx)) extraGalleryMap.set(idx, img.file);
        continue;
      }
      const sMatch = img.base.match(stepRe);
      if (sMatch) {
        const stepNum = String(Number(sMatch[1]));
        if (!stepImages[stepNum]) stepImages[stepNum] = `./${encodeURIComponent(img.file)}`;
      }
    }

    const extraFiles = [...extraGalleryMap.entries()].sort((a, b) => a[0] - b[0]).map(([, f]) => f);
    const heroFiles = [primaryFile, ...extraFiles].filter(Boolean);
    const heroLocalSrcs = heroFiles.map((f) => `./${encodeURIComponent(f)}`);
    if (!heroLocalSrcs.length && data.image) heroLocalSrcs.push(data.image);

    const cardImageUrl = primaryFile ? `rezepte/${encodeURIComponent(primaryFile)}` : (data.image || "");
    const absImgUrls = heroFiles.map((f) => `${SITE_URL}/rezepte/${encodeURIComponent(f)}`);
    const primaryAbsImg = absImgUrls[0] || "";
    const pageUrl = `${SITE_URL}/rezepte/${encodeURIComponent(slug)}`;

    const titleHtml = data.titleDisplay || escHtml(data.title);
    const noteText = (typeof centralNotes[slug] === "string" && centralNotes[slug].trim()) || data.note || "";
    const noteHtml = noteText ? `<p class="kitchen-note">${escHtml(noteText)}</p>` : "";
    const copyHtml = `<h1 class="title">${titleHtml}</h1><p class="lead">${escHtml(data.summary || "")}</p>${noteHtml}`;

    let heroFigureHtml = "";
    if (heroLocalSrcs.length === 1) {
      heroFigureHtml = `<figure class="hero-photo" id="heroGallery"><img id="heroGalleryImg" src="${heroLocalSrcs[0]}" alt="${escHtml(data.title)}" loading="eager" /></figure>`;
    } else if (heroLocalSrcs.length > 1) {
      heroFigureHtml = `<figure class="hero-photo has-gallery" id="heroGallery"><img id="heroGalleryImg" src="${heroLocalSrcs[0]}" alt="${escHtml(data.title)}" loading="eager" /><button type="button" class="gallery-nav gallery-prev" id="galleryPrev" aria-label="Vorheriges Foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg></button><button type="button" class="gallery-nav gallery-next" id="galleryNext" aria-label="Nächstes Foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg></button><span class="gallery-count" id="galleryCount">1 / ${heroLocalSrcs.length}</span></figure>`;
    }

    const headerInner = heroFigureHtml
      ? `<div class="header-split"><div class="header-copy">${copyHtml}</div>${heroFigureHtml}</div>`
      : copyHtml;

    const macros = data.macros || {};
    const baseServings = Number(data.servings || 4);
    const unitSing = data.unitSingular || "Portion";
    const unitPlur = data.unitPlural || "Portionen";

    const specItems = (data.specs || []).map((sp) => {
      const lbl = sp.label === "Zubereitung" ? "Setup" : sp.label;
      const val = sp.scaleWithPortions
        ? `${baseServings} ${baseServings === 1 ? unitSing : unitPlur}`
        : cleanTokens(sp.value || "");
      return `<div class="spec"><span class="spec-label">${escHtml(lbl)}</span><span class="spec-val">${escHtml(val)}</span></div>`;
    });
    if (macros.kcal) {
      specItems.push(`<div class="spec"><span class="spec-label">Pro ${escHtml(unitSing)}</span><span class="spec-val">${macros.kcal} kcal</span></div>`);
    }
    const specsHtml = specItems.join("");

    const prepMin = Number(data.prepMin || 0);
    const cookMin = Number(data.cookMin || 0);
    const totalMin = Number(data.totalMin || prepMin + cookMin || 0);
    const pubDate = data.date || stat.mtime.toISOString().slice(0, 10);

    const schemaObj = {
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: data.title,
      description: data.summary || "",
      author: { "@type": "Organization", name: "Comfort Kitchen Club" },
      datePublished: pubDate,
      recipeYield: `${baseServings} ${unitPlur}`,
      recipeIngredient: (data.ingredients || []).map((i) => {
        const q = i.qty;
        const isSing = q != null && Number(q) <= 1;
        const nm = (i.n || "").includes("|") ? i.n.split("|")[isSing ? 0 : 1] : (i.n || "");
        const u = (i.unit || "").includes("|") ? i.unit.split("|")[isSing ? 0 : 1] : (i.unit === "Stück" ? "" : (i.unit || ""));
        const pfx = i.prefix || "";
        return q != null ? `${pfx}${q} ${u} ${nm}`.replace(/\s+/g, " ").trim() : nm;
      }),
      recipeInstructions: (data.steps || []).map((s) => ({
        "@type": "HowToStep",
        name: s.title,
        text: cleanTokens(s.text || "")
      }))
    };
    if (prepMin > 0) schemaObj.prepTime = `PT${prepMin}M`;
    if (cookMin > 0) schemaObj.cookTime = `PT${cookMin}M`;
    if (totalMin > 0) schemaObj.totalTime = `PT${totalMin}M`;
    if (absImgUrls.length) schemaObj.image = absImgUrls;
    if (macros.kcal) {
      schemaObj.nutrition = {
        "@type": "NutritionInformation",
        calories: `${macros.kcal} kcal`,
        proteinContent: `${macros.protein || 0} g`,
        carbohydrateContent: `${macros.carbs || 0} g`,
        fatContent: `${macros.fat || 0} g`
      };
    }

    const socialAndSeo = [
      `  <link rel="canonical" href="${pageUrl}" />`,
      `  <meta property="og:site_name" content="Comfort Kitchen Club" />`,
      `  <meta property="og:type" content="article" />`,
      `  <meta property="og:title" content="${escHtml(data.title)}" />`,
      `  <meta property="og:description" content="${escHtml(data.summary || "")}" />`,
      `  <meta property="og:url" content="${pageUrl}" />`,
      primaryAbsImg ? `  <meta property="og:image" content="${primaryAbsImg}" />` : "",
      `  <meta name="twitter:card" content="${primaryAbsImg ? "summary_large_image" : "summary"}" />`,
      `  <script type="application/ld+json">${JSON.stringify(schemaObj).replace(/<\/script>/gi, "<\\/script>")}</script>`
    ].filter(Boolean).join("\n");

    const pageData = { ...data, _slug: slug };
    if (heroLocalSrcs.length) pageData._gallery = heroLocalSrcs;
    if (Object.keys(stepImages).length) pageData._stepImages = stepImages;

    let pageHtml = recipeTemplate
      .replace("{{PAGE_TITLE}}", escHtml(`${data.title} · Comfort Kitchen Club`))
      .replace("{{META_DESC}}", escHtml(data.summary || ""))
      .replace("{{HEADER_INNER_HTML}}", headerInner)
      .replace("{{SPECS_HTML}}", specsHtml)
      .replace("{{RECIPE_JSON}}", JSON.stringify(pageData).replace(/<\/script>/gi, "<\\/script>"));

    pageHtml = finalizeHtmlAssets(pageHtml, "../fonts/fonts.css", socialAndSeo);
    fs.writeFileSync(path.join(OUT_RECIPES, `${slug}.html`), pageHtml, "utf8");

    recipes.push({
      slug,
      url: `rezepte/${encodeURIComponent(slug)}.html`,
      image: cardImageUrl,
      photoCount: heroLocalSrcs.length,
      title: data.title,
      titleDisplay: titleHtml,
      summary: data.summary || "",
      categories: data.categories || [],
      prepMin,
      cookMin,
      totalMin,
      equipment: data.equipment || "",
      servings: baseServings,
      unitSingular: data.unitSingular || "",
      unitPlural: data.unitPlural || "",
      unitShort: data.unitShort || "Port.",
      kcal: Number(macros.kcal || 0),
      protein: Number(macros.protein || 0),
      carbs: Number(macros.carbs || 0),
      fat: Number(macros.fat || 0),
      ingredients: (data.ingredients || []).map((i) => (i.n || "").replace("|", "/")),
      ingItems: (data.ingredients || []).map((i) => ({
        n: i.n || "",
        bn: i.bringName || "",
        q: i.qty ?? null,
        u: i.unit || ""
      })),
      date: pubDate
    });
  }
}

fs.writeFileSync(path.join(OUT_DIR, "recipes.json"), JSON.stringify({ updatedAt: new Date().toISOString(), count: recipes.length, recipes }, null, 2), "utf8");

const sitemapUrls = [
  `  <url><loc>${SITE_URL}/</loc></url>`,
  ...recipes.map((r) => `  <url><loc>${SITE_URL}/rezepte/${encodeURIComponent(r.slug)}</loc><lastmod>${r.date}</lastmod></url>`)
].join("\n");
fs.writeFileSync(
  path.join(OUT_DIR, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls}\n</urlset>\n`,
  "utf8"
);
fs.writeFileSync(path.join(OUT_DIR, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`, "utf8");

console.log(`Fertig: ${recipes.length} Rezept(e) und ${totalImages} Foto(s) gebaut.`);
