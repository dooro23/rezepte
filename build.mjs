import fs from "node:fs";
import path from "node:path";

const SITE_URL = "https://comfortkitchenclub.de";
const ROOT = process.cwd();
const RECIPES_DIR = path.join(ROOT, "rezepte");
const IMAGES_DIRS = [
  path.join(RECIPES_DIR, "bilder"),
  path.join(RECIPES_DIR, "Bilder"),
  RECIPES_DIR
];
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

/* Optionale Assets (App-Icons & Social-Fallback aus assets/) */
const hasIcon180 = fs.existsSync(path.join(ROOT, "assets", "icon-180.png"));
const hasIcon192 = fs.existsSync(path.join(ROOT, "assets", "icon-192.png"));
const hasIcon512 = fs.existsSync(path.join(ROOT, "assets", "icon-512.png"));
const DEFAULT_OG_IMG = fs.existsSync(path.join(ROOT, "assets", "og-default.jpg"))
  ? `${SITE_URL}/assets/og-default.jpg`
  : (fs.existsSync(path.join(ROOT, "assets", "og-default.png")) ? `${SITE_URL}/assets/og-default.png` : "");

/* CKC-Monogramm-Favicon (Icon A: Anthrazit, weißes C, Terrakotta-Punkt) für Google-Suche & Browser-Tabs */
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#151413"/><rect x="16" y="16" width="480" height="480" rx="98" fill="none" stroke="#2F2A27" stroke-width="14"/><text x="208" y="354" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-weight="700" font-size="306" fill="#F6F3EC">C</text><circle cx="372" cy="320" r="48" fill="#E87A50"/></svg>\n`;
fs.writeFileSync(path.join(OUT_DIR, "favicon.svg"), FAVICON_SVG, "utf8");

/* Home-Screen-App Manifest (ruhiger Papier-Hintergrund statt knalligem Orange) */
const manifestIcons = [
  ...(hasIcon192 ? [{ src: "/assets/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" }] : []),
  ...(hasIcon512 ? [{ src: "/assets/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] : []),
  { src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }
];
const manifestObj = {
  name: "Comfort Kitchen Club",
  short_name: "CKC",
  description: "Comfort-Food-Rezepte für Ofen, Pfanne und Airfryer – werbefrei, mit Nährwerten, Einkaufsliste und Portionsrechner.",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#F6F3EC",
  theme_color: "#F6F3EC",
  lang: "de",
  icons: manifestIcons
};
fs.writeFileSync(path.join(OUT_DIR, "manifest.json"), JSON.stringify(manifestObj, null, 2) + "\n", "utf8");

/* Nahtlose Statusleiste & Gestenleiste: passt sich sofort & beim Umschalten an Hell (#F6F3EC) / Dunkel (#121213) an */
const PWA_HEAD_TAGS = [
  `  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />`,
  hasIcon180 ? `  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icon-180.png" />` : "",
  `  <link rel="manifest" href="/manifest.json" />`,
  `  <meta name="theme-color" id="metaThemeColor" content="#F6F3EC" />`,
  `  <script>(function(){var m=document.getElementById("metaThemeColor");function s(){if(m)m.setAttribute("content",document.documentElement.getAttribute("data-theme")==="dark"?"#121213":"#F6F3EC");}s();new MutationObserver(s).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});})();</script>`
].filter(Boolean);

const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Arsenal:ital,wght@0,400;0,700;1,400;1,700&family=Cormorant+Infant:ital,wght@0,700;1,700&display=swap";

let fontsReady = false;
const preloadFonts = [];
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

    const latinBlocks = [...cssText.matchAll(/\/\*\s*latin\s*\*\/\s*@font-face\s*\{([^}]+)\}/g)];
    for (const [, block] of latinBlocks) {
      const isArsenal400 =
        /font-family:\s*['"]?Arsenal['"]?/i.test(block) &&
        /font-weight:\s*400\b/.test(block) &&
        /font-style:\s*normal\b/.test(block);
      const isCormorant700 =
        /font-family:\s*['"]?Cormorant Infant['"]?/i.test(block) &&
        /font-weight:\s*700\b/.test(block) &&
        /font-style:\s*normal\b/.test(block);
      if (isArsenal400 || isCormorant700) {
        const fm = block.match(/url\(\.\/([^)]+\.woff2)\)/i);
        if (fm && !preloadFonts.includes(fm[1])) preloadFonts.push(fm[1]);
      }
    }
  }
} catch (err) {
  console.warn("Lokale Schriften übersprungen:", err.message);
}

function escHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escRegex(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function roundTo5(mins) {
  return Math.max(5, Math.round(mins / 5) * 5);
}

/* Identische Formatierungs-Helfer wie in recipe-template.html für 100 % sauberes SSR */
const UNIT_PLURALS = {
  Zehe: "Zehe|Zehen", Zehen: "Zehe|Zehen",
  Stange: "Stange|Stangen", Stangen: "Stange|Stangen",
  Prise: "Prise|Prisen", Prisen: "Prise|Prisen",
  Dose: "Dose|Dosen", Dosen: "Dose|Dosen"
};

function resolveMode(obj, activeMode) {
  if (!activeMode || !obj || !obj.byMode || !obj.byMode[activeMode]) return obj;
  const ov = obj.byMode[activeMode];
  return typeof ov === "object" && !Array.isArray(ov) ? { ...obj, ...ov } : { ...obj, value: ov };
}

function toCookbookFraction(val) {
  const r = Math.round(val * 4) / 4;
  if (Math.abs(val - r) < 0.06) {
    const whole = Math.floor(r);
    const frac = Math.round((r - whole) * 100) / 100;
    const fMap = { 0.25: "¼", 0.5: "½", 0.75: "¾" };
    if (frac === 0) return String(whole);
    if (fMap[frac]) return whole > 0 ? `${whole}${fMap[frac]}` : fMap[frac];
  }
  return String(Math.round(val * 10) / 10).replace(".", ",");
}

function adaptUnitPlural(unit = "", scaled = 2) {
  if (!unit || unit === "Stück") return "";
  const norm = UNIT_PLURALS[unit] || unit;
  if (norm.includes("|")) {
    const [s, p] = norm.split("|");
    return scaled <= 1 ? s : p;
  }
  return norm;
}

function formatHumanQty(qty, unit, minOne = false, prefix = "") {
  if (qty == null) return "";
  const scaled = minOne ? Math.max(1, Math.round(qty)) : Number(qty);
  if (unit === "g" || unit === "ml") {
    const rounded = scaled >= 50 ? Math.round(scaled / 5) * 5 : Math.round(scaled);
    return `${prefix}${rounded} ${unit}`;
  }
  const u = adaptUnitPlural(unit, scaled);
  return `${prefix}${toCookbookFraction(scaled)}${u ? " " + u : ""}`.trim();
}

function pickLabelPlural(label = "", scaled = 2) {
  if (!label.includes("|")) return label;
  const [sing, plur] = label.split("|");
  return scaled <= 1 ? sing : plur;
}

function formatTokens(str = "") {
  return String(str).replace(/\{([\d.]+):([^}]*)\}/g, (_, q, u) => formatHumanQty(Number(q), u));
}

function cleanTokens(str = "") {
  return String(str).replace(/\{([\d.]+):([^}]*)\}/g, (_, q, u) => {
    const n = Number(q);
    const unit = u.includes("|") ? u.split("|")[n <= 1 ? 0 : 1] : (u === "Stück" ? "" : u);
    return `${String(q).replace(".", ",")}${unit ? " " + unit : ""}`;
  });
}

function formatStepParagraphs(rawText = "") {
  const formatted = formatTokens(rawText).trim();
  if (!formatted) return "";
  const explicit = formatted.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (explicit.length > 1) return explicit.map((p) => `<p class="step-para">${escHtml(p)}</p>`).join("");
  const text = explicit[0];
  if (text.length < 260) return `<p class="step-para">${escHtml(text)}</p>`;

  const ABBR = /(?:^|\s)(?:ca|z|B|bzw|Min|Std|Sek|max|mind|evtl|inkl|ggf|Nr|Stk|EL|TL|usw|vgl|Abs|\d+)\.$/i;
  const sentences = [];
  let start = 0;
  let m;
  const re = /[.!?]\s+(?=[A-ZÄÖÜ0-9„"'(])/g;
  while ((m = re.exec(text)) !== null) {
    const candidate = text.slice(start, m.index + 1);
    if (ABBR.test(candidate)) continue;
    sentences.push(candidate.trim());
    start = m.index + m[0].length;
  }
  const tail = text.slice(start).trim();
  if (tail) sentences.push(tail);
  if (sentences.length < 3) return `<p class="step-para">${escHtml(text)}</p>`;

  const target = text.length / 2;
  let bestIdx = -1;
  let bestDiff = Infinity;
  let acc = 0;
  for (let i = 0; i < sentences.length - 1; i++) {
    acc += sentences[i].length + 1;
    const rest = text.length - acc;
    if (acc < 90 || rest < 90) continue;
    const diff = Math.abs(acc - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return `<p class="step-para">${escHtml(text)}</p>`;
  return `<p class="step-para">${escHtml(sentences.slice(0, bestIdx + 1).join(" "))}</p><p class="step-para">${escHtml(sentences.slice(bestIdx + 1).join(" "))}</p>`;
}

function inferRecipeCategory(data) {
  if (data.recipeCategory) return data.recipeCategory;
  const cats = data.categories || [];
  if (cats.includes("Süß")) return "Dessert";
  if (cats.includes("Frühstück")) return "Frühstück";
  if (/sauce|dip|creme|pesto|aufstrich/i.test(`${data.unitSingular || ""} ${data.title || ""}`)) return "Sauce & Dip";
  if (cats.includes("Snack")) return "Snack";
  if (/salat|carpaccio/i.test(data.title || "")) return "Salat";
  return "Hauptgericht";
}

function inferRecipeCuisine(data) {
  if (data.recipeCuisine) return data.recipeCuisine;
  const hay = `${data.title || ""} ${(data.ingredients || []).map((i) => i.n || "").join(" ")}`;
  if (/kässpatzen|maultaschen|nürnberger|rösti|bauernbrot/i.test(hay)) return "Deutsch";
  if (/hongshao|shizitou|pak-choi/i.test(hay)) return "Asiatisch";
  if (/baba ganoush|tahini/i.test(hay)) return "Nahöstlich";
  if (/börek/i.test(hay)) return "Türkisch";
  if (/cevapcici/i.test(hay)) return "Balkan";
  if (/bifteki|moussaka|feta|hirtenkäse|kalamata/i.test(hay)) return "Griechisch";
  if (/gnocchi|tagliatelle|pesto|carpaccio|pizza|spaghetti|ghiotta|parmesan/i.test(hay)) return "Italienisch";
  if (/cheesecake|diner|grilled cheese|smash.*burger/i.test(hay)) return "Amerikanisch";
  if (/spitzkohl/i.test(hay)) return "Deutsch";
  return "International";
}

function finalizeHtmlAssets(html, fontsDirHref, extraHead = "") {
  const out = html
    .replace(/style\.css(?:\?v=\d+)?/g, `style.css?v=${BUILD_VER}`)
    .replace(/"\.\/recipes\.json"/g, `"./recipes.json?v=${BUILD_VER}"`);
  const preloadTags = fontsReady
    ? preloadFonts.map((f) => `  <link rel="preload" as="font" type="font/woff2" href="${fontsDirHref}/${f}" crossorigin />`)
    : [];
  const parts = [
    ...PWA_HEAD_TAGS,
    ...preloadTags,
    fontsReady ? `  <link rel="stylesheet" href="${fontsDirHref}/fonts.css?v=${BUILD_VER}" />` : "",
    extraHead
  ].filter(Boolean);
  return out.replace(/<\/head>/i, () => `${parts.join("\n")}\n</head>`);
}

if (fs.existsSync(path.join(ROOT, "style.css"))) {
  fs.copyFileSync(path.join(ROOT, "style.css"), path.join(OUT_DIR, "style.css"));
}

if (fs.existsSync(NOTES_PATH)) {
  fs.copyFileSync(NOTES_PATH, path.join(OUT_DIR, "notizen.json"));
}

if (fs.existsSync(path.join(ROOT, "_headers"))) {
  fs.copyFileSync(path.join(ROOT, "_headers"), path.join(OUT_DIR, "_headers"));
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
      imageEntries.push({ file: entry, base, srcPath });
    }
  };

  for (const dir of IMAGES_DIRS) collectImagesFromDir(dir);
  totalImages = 0;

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

    const recipeStatus = String(data.status || "live").toLowerCase();
    if (recipeStatus === "draft" || recipeStatus === "archived") {
      console.log(`Ausgeblendet (${recipeStatus}): ${file}`);
      continue;
    }

    const stat = fs.statSync(fullPath);
    const galleryRe = new RegExp(`^${escRegex(slugLower)}-(\\d+)$`);
    const stepRe = new RegExp(`^${escRegex(slugLower)}-schritt-(\\d+)$`);

    let primaryFile = "";
    const extraGalleryMap = new Map();
    const stepImages = {};
    const stepImageFiles = {};

    for (const img of imageEntries) {
      if (img.base === slugLower && !primaryFile) {
        primaryFile = img.file;
        continue;
      }
      const gMatch = img.base.match(galleryRe);
      if (gMatch) {
        const idx = Number(gMatch[1]);
        if (idx >= 2 && !extraGalleryMap.has(idx)) extraGalleryMap.set(idx, img.file);
        continue;
      }
      const sMatch = img.base.match(stepRe);
      if (sMatch) {
        const stepNum = String(Number(sMatch[1]));
        if (!stepImages[stepNum]) {
          stepImages[stepNum] = `./${encodeURIComponent(img.file)}`;
          stepImageFiles[stepNum] = img.file;
        }
      }
    }

    const extraFiles = [...extraGalleryMap.entries()].sort((a, b) => a[0] - b[0]).map(([, f]) => f);
    const heroFiles = [primaryFile, ...extraFiles].filter(Boolean);
    const imageSrcByFile = new Map(imageEntries.map((i) => [i.file, i.srcPath]));
    for (const f of new Set([...heroFiles, ...Object.values(stepImageFiles)])) {
      const src = imageSrcByFile.get(f);
      if (src) {
        fs.copyFileSync(src, path.join(OUT_RECIPES, f));
        totalImages++;
      }
    }
    const heroLocalSrcs = heroFiles.map((f) => `./${encodeURIComponent(f)}`);
    if (!heroLocalSrcs.length && data.image) heroLocalSrcs.push(data.image);

    const cardImageUrl = primaryFile ? `rezepte/${encodeURIComponent(primaryFile)}` : (data.image || "");
    const absImgUrls = heroFiles.map((f) => `${SITE_URL}/rezepte/${encodeURIComponent(f)}`);
    const primaryAbsImg = absImgUrls[0] || "";
    const pageUrl = `${SITE_URL}/rezepte/${encodeURIComponent(slug)}`;

    const titleHtml = data.titleDisplay || escHtml(data.title);
    const heroAlt = data.imageAlt || data.title;
    const noteText = (typeof centralNotes[slug] === "string" && centralNotes[slug].trim()) || data.note || "";
    const noteHtml = noteText ? `<p class="kitchen-note">${escHtml(noteText)}</p>` : "";
    const copyHtml = `<h1 class="title">${titleHtml}</h1><p class="lead">${escHtml(data.summary || "")}</p>${noteHtml}`;

    let heroFigureHtml = "";
    if (heroLocalSrcs.length === 1) {
      heroFigureHtml = `<div class="header-photo-col"><figure class="hero-photo" id="heroGallery"><img id="heroGalleryImg" src="${heroLocalSrcs[0]}" alt="${escHtml(heroAlt)}" width="1200" height="800" loading="eager" fetchpriority="high" decoding="async" /></figure></div>`;
    } else if (heroLocalSrcs.length > 1) {
      const lineBtns = heroLocalSrcs
        .map((_, idx) => `<button type="button" class="bar-line-btn${idx === 0 ? " active" : ""}" data-gal-idx="${idx}" aria-label="Foto ${idx + 1} von ${heroLocalSrcs.length}" aria-current="${idx === 0 ? "true" : "false"}"><span></span></button>`)
        .join("");
      const prevSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg>`;
      const nextSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>`;
      heroFigureHtml = `<div class="header-photo-col"><figure class="hero-photo has-gallery" id="heroGallery"><img id="heroGalleryImg" src="${heroLocalSrcs[0]}" alt="${escHtml(heroAlt)}" width="1200" height="800" loading="eager" fetchpriority="high" decoding="async" /></figure><div class="gal-bar" id="galBar" data-nosnippet><div class="bar-lines" id="galLines">${lineBtns}</div><div class="gal-arrows"><button type="button" class="gal-arrow" id="galleryPrev" aria-label="Vorheriges Foto">${prevSvg}</button><button type="button" class="gal-arrow" id="galleryNext" aria-label="Nächstes Foto">${nextSvg}</button></div></div></div>`;
    }

    const headerInner = heroFigureHtml
      ? `<div class="header-split"><div class="header-copy">${copyHtml}</div>${heroFigureHtml}</div>`
      : copyHtml;

    const macros = data.macros || {};
    const baseServings = Number(data.servings || 4);
    const unitSing = data.unitSingular || "Portion";
    const unitPlur = data.unitPlural || "Portionen";
    const defaultMode = Array.isArray(data.modes) && data.modes[0] ? data.modes[0].id : null;

    const specItems = (data.specs || []).map((rawSp) => {
      const sp = resolveMode(rawSp, defaultMode);
      const lbl = sp.label === "Zubereitung" ? "Setup" : sp.label;
      const val = sp.scaleWithPortions
        ? `${baseServings} ${baseServings === 1 ? unitSing : unitPlur}`
        : formatTokens(sp.value || "");
      return `<div class="spec"><span class="spec-label">${escHtml(lbl)}</span> <span class="spec-val">${escHtml(val)}</span></div>`;
    });
    if (macros.kcal) {
      specItems.push(`<div class="spec"><span class="spec-label">Pro ${escHtml(unitSing)}</span> <span class="spec-val">${macros.kcal} kcal</span></div>`);
    }
    const specsHtml = specItems.join(" ");

    /* SSR: Zutaten, Schritte, Club-Notizen & Nährwerte direkt ins HTML für Google, KI-Suchen & schnellen Start */
    const initialIngHtml = (data.ingredients || []).map((rawItem) => {
      const item = resolveMode(rawItem, defaultMode);
      const scaled = item.qty != null ? (item.minOne ? Math.max(1, Math.round(item.qty)) : Number(item.qty)) : 2;
      const qStr = formatHumanQty(item.qty, item.unit, item.minOne, item.prefix || "");
      const nameStr = pickLabelPlural(item.n || "", scaled);
      const prep = formatTokens(item.prep || "");
      return `<li class="ing-row"><span class="checkbox"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></span><div class="ing-content"><div class="ing-line-main"><span class="ing-name">${escHtml(nameStr)}</span>${qStr ? ` <span class="ing-qty">${escHtml(qStr)}</span>` : ""}</div>${prep ? `<span class="ing-prep">${escHtml(prep)}</span>` : ""}</div></li>`;
    }).join("");

    const initialStepsHtml = (data.steps || []).map((rawStep, idx) => {
      const step = resolveMode(rawStep, defaultMode);
      const num = step.num || idx + 1;
      const chipsMarkup = (step.chips || [])
        .filter((c) => !c.static && c.qty != null)
        .map((c) => {
          const scaled = c.minOne ? Math.max(1, Math.round(c.qty)) : Number(c.qty);
          const qStr = formatHumanQty(c.qty, c.unit, c.minOne, c.prefix || "");
          return `<span class="chip"><strong>${escHtml(qStr)}</strong> ${escHtml(pickLabelPlural(c.label || "", scaled))}</span>`;
        })
        .join(" ");
      const stepImgSrc = stepImages[String(num)] || "";
      const stepPhotoMarkup = stepImgSrc
        ? `<figure class="step-photo"><img src="${escHtml(stepImgSrc)}" alt="Schritt ${num}: ${escHtml(step.title || "")}" width="1200" height="800" loading="lazy" decoding="async" /></figure>`
        : "";
      return `<article id="schritt-${num}" class="step"><div class="step-top" role="button" tabindex="0" aria-pressed="false"><div class="step-heading"><span class="step-index">${num}.</span> <h3 class="step-name">${escHtml(step.title || "")}</h3></div><span class="step-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></span></div>${chipsMarkup ? `<div class="chips">${chipsMarkup}</div>` : ""}<div class="step-body">${formatStepParagraphs(step.text || "")}</div>${stepPhotoMarkup}</article>`;
    }).join("");

    const clubNoteItems = (Array.isArray(data.clubNotes) ? data.clubNotes : [])
      .map((n) => (typeof n === "string" ? n : resolveMode(n, defaultMode).text || ""))
      .map((s) => s.trim())
      .filter(Boolean);
    const clubNotesStyle = clubNoteItems.length ? "display:block;" : "display:none;";
    const initialClubNotesHtml = clubNoteItems.map((txt) => `<li>${escHtml(formatTokens(txt))}</li>`).join("");

    const totalKcal = (macros.kcal || 0) * baseServings;
    const uWord = baseServings === 1 ? unitSing : unitPlur;
    const initialNutriTitle = `Nährwerte pro ${unitSing} (Gesamtansatz für ${baseServings} ${uWord}: ca. ${totalKcal} kcal)`;
    const nutriCells = [];
    if (macros.kcal) nutriCells.push(`<div class="nutri-cell"><span class="nutri-lbl">Energie</span> <span class="nutri-val">${macros.kcal} kcal</span></div>`);
    if (macros.protein !== undefined) nutriCells.push(`<div class="nutri-cell"><span class="nutri-lbl">Eiweiß</span> <span class="nutri-val">${macros.protein} g</span></div>`);
    if (macros.carbs !== undefined) nutriCells.push(`<div class="nutri-cell"><span class="nutri-lbl">Kohlenhydrate</span> <span class="nutri-val">${macros.carbs} g</span></div>`);
    if (macros.fat !== undefined) nutriCells.push(`<div class="nutri-cell"><span class="nutri-lbl">Fett</span> <span class="nutri-val">${macros.fat} g</span></div>`);
    if (macros.fiber !== undefined) nutriCells.push(`<div class="nutri-cell"><span class="nutri-lbl">Ballaststoffe</span> <span class="nutri-val">${macros.fiber} g</span></div>`);
    const initialNutriRow = nutriCells.join(" ");
    const hasMacroNote = Boolean(data.macroNote && String(data.macroNote).trim());
    const nutriNoteStyle = hasMacroNote ? "display:block;" : "display:none;";
    const initialNutriNote = hasMacroNote ? escHtml(formatTokens(data.macroNote)) : "";

    const prepMin = Number(data.prepMin || 0);
    const cookMin = Number(data.cookMin || 0);
    const totalMin = Number(data.totalMin || prepMin + cookMin || 0);
    const pubDate = data.date || stat.mtime.toISOString().slice(0, 10);
    const updatedDate = data.updated ? String(data.updated).trim() : "";
    const lastmod = updatedDate || pubDate;
    const cats = data.categories || [];

    const diets = [];
    if (cats.includes("Vegetarisch")) diets.push("https://schema.org/VegetarianDiet");
    if (cats.includes("Glutenfrei")) diets.push("https://schema.org/GlutenFreeDiet");

    const schemaObj = {
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: data.title,
      description: data.summary || "",
      inLanguage: "de-DE",
      mainEntityOfPage: pageUrl,
      author: { "@type": "Organization", name: "Comfort Kitchen Club", url: SITE_URL },
      publisher: { "@type": "Organization", name: "Comfort Kitchen Club", url: SITE_URL },
      datePublished: pubDate,
      recipeCategory: inferRecipeCategory(data),
      recipeCuisine: inferRecipeCuisine(data),
      keywords: [...new Set([...cats, "Rezept"])].join(", "),
      recipeYield: `${baseServings} ${unitPlur}`,
      recipeIngredient: (data.ingredients || []).map((rawItem) => {
        const i = resolveMode(rawItem, defaultMode);
        const q = i.qty;
        const isSing = q != null && Number(q) <= 1;
        const nm = (i.n || "").includes("|") ? i.n.split("|")[isSing ? 0 : 1] : (i.n || "");
        const u = (i.unit || "").includes("|") ? i.unit.split("|")[isSing ? 0 : 1] : (i.unit === "Stück" ? "" : (i.unit || ""));
        const pfx = i.prefix || "";
        const qFmt = q != null ? String(q).replace(".", ",") : "";
        return q != null ? `${pfx}${qFmt} ${u} ${nm}`.replace(/\s+/g, " ").trim() : nm;
      }),
      recipeInstructions: (data.steps || []).map((rawStep, idx) => {
        const s = resolveMode(rawStep, defaultMode);
        const num = s.num || idx + 1;
        const stepObj = {
          "@type": "HowToStep",
          name: s.title,
          text: cleanTokens(s.text || ""),
          url: `${pageUrl}#schritt-${num}`
        };
        if (stepImageFiles[String(num)]) {
          stepObj.image = `${SITE_URL}/rezepte/${encodeURIComponent(stepImageFiles[String(num)])}`;
        }
        return stepObj;
      })
    };
    if (updatedDate) schemaObj.dateModified = updatedDate;
    if (diets.length === 1) schemaObj.suitableForDiet = diets[0];
    else if (diets.length > 1) schemaObj.suitableForDiet = diets;
    if (prepMin > 0) schemaObj.prepTime = `PT${prepMin}M`;
    if (cookMin > 0) schemaObj.cookTime = `PT${cookMin}M`;
    if (totalMin > 0) schemaObj.totalTime = `PT${totalMin}M`;
    if (absImgUrls.length) schemaObj.image = absImgUrls;
    if (macros.kcal) {
      schemaObj.nutrition = {
        "@type": "NutritionInformation",
        servingSize: `1 ${unitSing}`,
        calories: `${macros.kcal} kcal`,
        proteinContent: `${macros.protein || 0} g`,
        carbohydrateContent: `${macros.carbs || 0} g`,
        fatContent: `${macros.fat || 0} g`
      };
      if (macros.fiber !== undefined) {
        schemaObj.nutrition.fiberContent = `${macros.fiber} g`;
      }
    }

    const breadcrumbObj = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Rezepte", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: data.title, item: pageUrl }
      ]
    };

    const ogImg = primaryAbsImg || DEFAULT_OG_IMG;
    const ogImgAlt = primaryAbsImg ? heroAlt : "Comfort Kitchen Club · Erprobte Rezepte für jeden Tag";

    const socialAndSeo = [
      `  <meta name="robots" content="index, follow, max-image-preview:large" />`,
      `  <link rel="canonical" href="${pageUrl}" />`,
      `  <meta property="og:locale" content="de_DE" />`,
      `  <meta property="og:site_name" content="Comfort Kitchen Club" />`,
      `  <meta property="og:type" content="article" />`,
      `  <meta property="og:title" content="${escHtml(data.title)}" />`,
      `  <meta property="og:description" content="${escHtml(data.summary || "")}" />`,
      `  <meta property="og:url" content="${pageUrl}" />`,
      ogImg ? `  <meta property="og:image" content="${ogImg}" />` : "",
      ogImg ? `  <meta property="og:image:alt" content="${escHtml(ogImgAlt)}" />` : "",
      `  <meta name="twitter:card" content="${ogImg ? "summary_large_image" : "summary"}" />`,
      `  <script type="application/ld+json">${JSON.stringify(schemaObj).replace(/<\/script>/gi, "<\\/script>")}</script>`,
      `  <script type="application/ld+json">${JSON.stringify(breadcrumbObj).replace(/<\/script>/gi, "<\\/script>")}</script>`
    ].filter(Boolean).join("\n");

    const pageData = { ...data, _slug: slug };
    if (heroLocalSrcs.length) pageData._gallery = heroLocalSrcs;
    if (Object.keys(stepImages).length) pageData._stepImages = stepImages;

    let pageHtml = recipeTemplate
      .replace("{{PAGE_TITLE}}", () => escHtml(`${data.title} – Rezept · Comfort Kitchen Club`))
      .replace("{{META_DESC}}", () => escHtml(data.summary || ""))
      .replace("{{HEADER_INNER_HTML}}", () => headerInner)
      .replace("{{SPECS_HTML}}", () => specsHtml)
      .replace("{{INITIAL_ING}}", () => initialIngHtml)
      .replace("{{INITIAL_STEPS}}", () => initialStepsHtml)
      .replace("{{CLUB_NOTES_STYLE}}", () => clubNotesStyle)
      .replace("{{INITIAL_CLUB_NOTES}}", () => initialClubNotesHtml)
      .replace("{{INITIAL_NUTRI_TITLE}}", () => escHtml(initialNutriTitle))
      .replace("{{INITIAL_NUTRI_ROW}}", () => initialNutriRow)
      .replace("{{NUTRI_NOTE_STYLE}}", () => nutriNoteStyle)
      .replace("{{INITIAL_NUTRI_NOTE}}", () => initialNutriNote)
      .replace("{{RECIPE_JSON}}", () => JSON.stringify(pageData).replace(/<\/script>/gi, "<\\/script>"));

    pageHtml = finalizeHtmlAssets(pageHtml, "../fonts", socialAndSeo);
    fs.writeFileSync(path.join(OUT_RECIPES, `${slug}.html`), pageHtml, "utf8");

    recipes.push({
      slug,
      url: `rezepte/${encodeURIComponent(slug)}`,
      image: cardImageUrl,
      absImgUrls,
      photoCount: heroLocalSrcs.length,
      title: data.title,
      titleDisplay: titleHtml,
      summary: data.summary || "",
      categories: cats,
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
      ingItems: (data.ingredients || []).map((i) => {
        const entry = {
          n: i.n || "",
          bn: i.bringName || "",
          q: i.qty ?? null,
          u: i.unit || ""
        };
        if (i.prefix) entry.p = i.prefix;
        return entry;
      }),
      date: pubDate,
      lastmod
    });
  }
}

/* Standardsortierung: erst Rezepte mit Foto (neueste zuerst), dann ohne Foto (neueste zuerst) */
recipes.sort((a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0) || (b.date || "").localeCompare(a.date || "") || a.title.localeCompare(b.title, "de"));

/* Gemeinsamer SSR-Karten-Renderer für Startseite & Sammlungsseiten */
const CARD_ARROW_SVG = '<span class="card-arrow" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg></span>';

function renderCardsSSR(list, urlPrefix = "") {
  let eagerPhotoCount = 0;
  return list.map((r) => {
    const perUnit = r.unitSingular || "Portion";
    const favBtn = `<button type="button" class="fav-btn" data-fav="${escHtml(r.slug)}" aria-label="Rezept merken" title="Rezept merken"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg></button>`;
    const cells = [];
    if (r.totalMin) cells.push(`<div class="stat-cell"><span class="stat-lbl">Zeit</span> <span class="stat-val is-primary">ca. ${roundTo5(r.totalMin)} Min.</span></div>`);
    if (r.kcal) {
      cells.push(`<div class="stat-cell"><span class="stat-lbl">Pro ${escHtml(perUnit)}</span> <span class="stat-val">${r.kcal} kcal</span></div>`);
      cells.push(`<div class="stat-cell"><span class="stat-lbl">Eiweiß</span> <span class="stat-val">${r.protein} g</span></div>`);
      cells.push(`<div class="stat-cell"><span class="stat-lbl">KH</span> <span class="stat-val">${r.carbs} g</span></div>`);
      cells.push(`<div class="stat-cell"><span class="stat-lbl">Fett</span> <span class="stat-val">${r.fat} g</span></div>`);
    }
    let imgAttrs = `width="1200" height="800" loading="lazy" decoding="async"`;
    if (r.image && eagerPhotoCount < 2) {
      eagerPhotoCount++;
      imgAttrs = `width="1200" height="800" loading="eager" fetchpriority="high" decoding="async"`;
    }
    const href = `${urlPrefix}${r.url}`;
    const imgSrc = r.image ? `${urlPrefix}${r.image}` : "";
    return `<a class="card ${r.image ? "has-photo" : ""}" href="${href}"><div>${
      imgSrc
        ? `<div class="card-img-wrap"><img src="${escHtml(imgSrc)}" alt="" ${imgAttrs} />${favBtn}</div><h2 class="card-title">${r.titleDisplay}</h2>`
        : `<div class="card-head-row"><h2 class="card-title">${r.titleDisplay}</h2>${favBtn}</div>`
    }${r.summary ? `<p class="card-desc">${escHtml(r.summary)}</p>` : ""}</div><div class="card-stats"><div class="stat-grid">${cells.join(" ")}</div>${CARD_ARROW_SVG}</div></a>`;
  }).join("");
}

const initialCardsHtml = renderCardsSSR(recipes, "");

const homeDesc = `${recipes.length} Comfort-Food-Rezepte für Ofen, Pfanne und Airfryer – werbefrei, mit Nährwerten, Einkaufsliste und Portionsrechner direkt im Text.`;
const homeWebsiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Comfort Kitchen Club",
  url: `${SITE_URL}/`,
  inLanguage: "de-DE",
  description: homeDesc
};
const homeItemListSchema = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "Alle Rezepte im Comfort Kitchen Club",
  numberOfItems: recipes.length,
  itemListElement: recipes.map((r, i) => ({
    "@type": "ListItem",
    position: i + 1,
    url: `${SITE_URL}/rezepte/${encodeURIComponent(r.slug)}`,
    name: r.title
  }))
};

const HOME_META = [
  `  <meta name="robots" content="index, follow, max-image-preview:large" />`,
  `  <link rel="canonical" href="${SITE_URL}/" />`,
  `  <meta name="description" content="${escHtml(homeDesc)}" />`,
  `  <meta property="og:locale" content="de_DE" />`,
  `  <meta property="og:site_name" content="Comfort Kitchen Club" />`,
  `  <meta property="og:type" content="website" />`,
  `  <meta property="og:title" content="Comfort Kitchen Club · Erprobte Rezepte für jeden Tag" />`,
  `  <meta property="og:description" content="${escHtml(homeDesc)}" />`,
  `  <meta property="og:url" content="${SITE_URL}/" />`,
  DEFAULT_OG_IMG ? `  <meta property="og:image" content="${DEFAULT_OG_IMG}" />` : "",
  DEFAULT_OG_IMG ? `  <meta property="og:image:alt" content="Comfort Kitchen Club · Erprobte Rezepte für jeden Tag" />` : "",
  `  <meta name="twitter:card" content="${DEFAULT_OG_IMG ? "summary_large_image" : "summary"}" />`,
  `  <script type="application/ld+json">${JSON.stringify(homeWebsiteSchema).replace(/<\/script>/gi, "<\\/script>")}</script>`,
  `  <script type="application/ld+json">${JSON.stringify(homeItemListSchema).replace(/<\/script>/gi, "<\\/script>")}</script>`
].filter(Boolean).join("\n");

for (const rootPage of ["index.html", "impressum.html", "404.html"]) {
  const src = path.join(ROOT, rootPage);
  if (!fs.existsSync(src)) continue;
  let html = fs.readFileSync(src, "utf8");
  let extra = "";
  if (rootPage === "index.html") {
    html = html
      .replace("{{INITIAL_CARDS}}", () => initialCardsHtml)
      .replace("{{INITIAL_COUNT}}", () => `${recipes.length} Rezepte`);
    extra = HOME_META;
  } else {
    html = html.replace(/href="\.\/index\.html"/g, 'href="./"');
    if (rootPage === "impressum.html") {
      extra = `  <link rel="canonical" href="${SITE_URL}/impressum" />`;
    }
  }
  const fontsHref = rootPage === "404.html" ? "/fonts" : "./fonts";
  fs.writeFileSync(path.join(OUT_DIR, rootPage), finalizeHtmlAssets(html, fontsHref, extra), "utf8");
}

/* 5 statische SEO-Sammlungsseiten (100 % SSR-HTML, Pretty URLs ohne .html) */
const COLLECTIONS = [
  {
    slug: "high-protein",
    label: "High-Protein",
    title: "High-Protein-Rezepte",
    titleDisplay: "<em>High-Protein</em>-Rezepte",
    metaTitle: "High-Protein-Rezepte · Comfort Kitchen Club",
    metaDesc: "Eiweißreiche Rezepte für Ofen, Pfanne und Airfryer – normale Alltagsküche mit klaren Nährwerten pro Portion und Portionsrechner. Werbefrei.",
    intro: "Gerichte mit viel Eiweiß pro Portion – normale Alltagsküche, die wirklich satt macht. Kalorien, Eiweiß, Kohlenhydrate und Fett stehen bei jedem Rezept dabei.",
    match: (r) => (r.categories || []).includes("High-Protein")
  },
  {
    slug: "airfryer-und-ofen",
    label: "Airfryer & Ofen",
    title: "Airfryer- & Ofen-Rezepte",
    titleDisplay: "<em>Airfryer</em>- &amp; Ofen-Rezepte",
    metaTitle: "Airfryer- & Ofen-Rezepte · Comfort Kitchen Club",
    metaDesc: "Rezepte für Airfryer, Backblech, Auflaufform und Bräter – jedes Airfryer-Gericht mit Alternative für Ofen oder Pfanne. Werbefrei mit Nährwerten.",
    intro: "Rezepte für Heißluftfritteuse, Backblech, Auflaufform und Bräter. Jedes Airfryer-Gericht bietet im Rezept eine abgestimmte Alternative für Backofen oder Pfanne.",
    match: (r) => (r.categories || []).includes("Airfryer") || (r.categories || []).includes("Ofen")
  },
  {
    slug: "unter-30-minuten",
    label: "Unter 30 Min.",
    title: "Rezepte unter 30 Minuten",
    titleDisplay: "Rezepte <em>unter 30 Minuten</em>",
    metaTitle: "Rezepte unter 30 Minuten · Comfort Kitchen Club",
    metaDesc: "Schnelle Rezepte in höchstens 30 Minuten inklusive Vorbereitung – Pfannen, Pasta, Bowls und warme Snacks mit Nährwerten und Portionsrechner.",
    intro: "Alle Rezepte, die inklusive Vorbereitung in höchstens 30 Minuten fertig sind – schnelle Pfannen, Pasta, Bowls und warme Snacks für Tage mit wenig Zeit.",
    match: (r) => (r.totalMin > 0 && r.totalMin <= 30) || (r.categories || []).includes("Schnell")
  },
  {
    slug: "pfanne-und-one-pot",
    label: "Pfanne & One-Pot",
    title: "Pfanne & One-Pot",
    titleDisplay: "<em>Pfanne</em> &amp; One-Pot",
    metaTitle: "Pfanne & One-Pot · Comfort Kitchen Club",
    metaDesc: "Pfannengerichte, Schmortöpfe, Bräter und One-Pot-Aufläufe für jeden Tag – werbefrei, mit Nährwerten, Einkaufsliste und Portionsrechner.",
    intro: "Schnelle Pfannengerichte neben Schmortöpfen, Brätern und One-Pot-Aufläufen. Unkomplizierte Küche, die direkt aus Pfanne, Topf oder Form auf den Tisch kommt.",
    match: (r) => (r.categories || []).includes("Pfanne") || (r.categories || []).includes("One-Pot")
  },
  {
    slug: "vegetarisch",
    label: "Vegetarisch",
    title: "Vegetarische Rezepte",
    titleDisplay: "<em>Vegetarische</em> Rezepte",
    metaTitle: "Vegetarische Rezepte · Comfort Kitchen Club",
    metaDesc: "Vegetarische Rezepte für jeden Tag: warme Hauptgerichte, Aufläufe, Frühstück, Gebäck und Dips – werbefrei, mit Nährwerten und Portionsrechner.",
    intro: "Warme Hauptgerichte, Aufläufe, Frühstück, Gebäck und Dips – die gesamte fleischlose Küche im Club. Eigenständige Rezepte für jeden Tag, mit klaren Nährwerten pro Portion.",
    match: (r) => (r.categories || []).includes("Vegetarisch")
  }
];

const collectionSitemapEntries = [];

for (const col of COLLECTIONS) {
  const colRecipes = recipes.filter(col.match);
  const colUrl = `${SITE_URL}/${col.slug}`;
  const colLastmod = colRecipes.reduce(
    (max, r) => ((r.lastmod || "") > max ? r.lastmod : max),
    ""
  ) || new Date().toISOString().slice(0, 10);
  collectionSitemapEntries.push({ url: colUrl, lastmod: colLastmod });

  const colFirstImg = colRecipes.find((r) => r.absImgUrls && r.absImgUrls.length)?.absImgUrls[0] || DEFAULT_OG_IMG;
  const colCardsHtml = renderCardsSSR(colRecipes, "/");

  const colBreadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Rezepte", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: col.title, item: colUrl }
    ]
  };
  const colItemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: col.title,
    numberOfItems: colRecipes.length,
    itemListElement: colRecipes.map((r, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${SITE_URL}/rezepte/${encodeURIComponent(r.slug)}`,
      name: r.title
    }))
  };

  const colMeta = [
    `  <meta name="robots" content="index, follow, max-image-preview:large" />`,
    `  <link rel="canonical" href="${colUrl}" />`,
    `  <meta name="description" content="${escHtml(col.metaDesc)}" />`,
    `  <meta property="og:locale" content="de_DE" />`,
    `  <meta property="og:site_name" content="Comfort Kitchen Club" />`,
    `  <meta property="og:type" content="website" />`,
    `  <meta property="og:title" content="${escHtml(col.metaTitle)}" />`,
    `  <meta property="og:description" content="${escHtml(col.metaDesc)}" />`,
    `  <meta property="og:url" content="${colUrl}" />`,
    colFirstImg ? `  <meta property="og:image" content="${colFirstImg}" />` : "",
    colFirstImg ? `  <meta property="og:image:alt" content="${escHtml(col.title)}" />` : "",
    `  <meta name="twitter:card" content="${colFirstImg ? "summary_large_image" : "summary"}" />`,
    `  <script type="application/ld+json">${JSON.stringify(colBreadcrumbSchema).replace(/<\/script>/gi, "<\\/script>")}</script>`,
    `  <script type="application/ld+json">${JSON.stringify(colItemListSchema).replace(/<\/script>/gi, "<\\/script>")}</script>`
  ].filter(Boolean).join("\n");

  const colNavTabs = [
    `<a href="/" class="nav-tab">Alle Rezepte</a>`,
    ...COLLECTIONS.map((c) =>
      `<a href="/${c.slug}" class="nav-tab${c.slug === col.slug ? " active" : ""}"${c.slug === col.slug ? ' aria-current="page"' : ""}>${escHtml(c.label)}</a>`
    )
  ].join("");

  const footerColLinks = [
    `<a href="/">Alle Rezepte</a>`,
    ...COLLECTIONS.map((c) =>
      `<a href="/${c.slug}"${c.slug === col.slug ? ' aria-current="page"' : ""}>${escHtml(c.label)}</a>`
    )
  ].join(`<span class="legal-sep" aria-hidden="true">·</span>`);

  const colPayload = colRecipes.map((r) => ({
    slug: r.slug,
    url: `/${r.url}`,
    image: r.image ? `/${r.image}` : "",
    title: r.title,
    titleDisplay: r.titleDisplay,
    summary: r.summary,
    totalMin: r.totalMin,
    unitSingular: r.unitSingular,
    kcal: r.kcal,
    protein: r.protein,
    carbs: r.carbs,
    fat: r.fat
  }));

  const colHtmlRaw = `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="Comfort Kitchen Club" />
  <title>${escHtml(col.metaTitle)}</title>
  <script>
    (function () {
      const m = localStorage.getItem("ckc-theme-manual");
      const d = window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.setAttribute("data-theme", (m ? m === "dark" : d) ? "dark" : "light");
    })();
  </script>
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <header class="site-header" id="siteHeader" data-nosnippet>
    <div class="header-inner">
      <a href="/" class="brand-nav" title="Zurück zu allen Rezepten">
        <span class="back-pill" aria-hidden="true">←</span>
        <span class="brand-name">Comfort Kitchen <em>Club.</em></span>
      </a>
      <div class="top-actions">
        <button type="button" class="nav-btn compact-m" id="shareBtn" title="Link zur Sammlung teilen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
          <span class="btn-text" id="shareLabel">Teilen</span>
        </button>
        <button type="button" class="nav-btn compact-m" id="themeToggle" aria-label="Darstellung wechseln" title="Hell / Dunkel wechseln">
          <span id="themeIcon">☾</span>
          <span class="btn-text" id="themeLabel">Dunkel</span>
        </button>
      </div>
    </div>
  </header>

  <div class="page">
    <header class="col-hero">
      <h1 class="title">${col.titleDisplay}</h1>
      <p class="lead">${escHtml(col.intro)}</p>
      <div class="col-meta-row" data-nosnippet>
        <span class="recipe-count">${colRecipes.length} ${colRecipes.length === 1 ? "Rezept" : "Rezepte"}</span>
      </div>
      <nav class="nav-tabs col-nav-tabs" aria-label="Sammlungen" data-nosnippet>${colNavTabs}</nav>
    </header>

    <main id="recipeContainer" class="recipe-grid">${colCardsHtml}</main>

    <footer class="guest-footer">
      <nav class="footer-collections" aria-label="Rezept-Sammlungen">
        <span class="footer-col-label">Sammlungen:</span>
        <span class="footer-col-links">${footerColLinks}</span>
      </nav>
      <div class="legal-bar" data-nosnippet>
        <span class="legal-left">
          <span class="legal-brand">Comfort Kitchen Club</span>
          <span class="legal-sep" aria-hidden="true">·</span>
          <span class="legal-fb-note">Noch im Aufbau — Fehler entdeckt oder fehlt was? <button type="button" class="legal-feedback-btn" id="openFeedbackBtn">Feedback schicken</button></span>
        </span>
        <span class="legal-links" id="legalLinks">
          <a href="/impressum">Impressum &amp; Datenschutz</a>
        </span>
      </div>
    </footer>
  </div>

  <div class="fb-modal" id="fbModal" role="dialog" aria-modal="true" aria-labelledby="fbModalTitle" data-nosnippet>
    <div class="fb-dialog">
      <div class="fb-head">
        <h2 class="fb-title" id="fbModalTitle">Kurzes <em>Feedback.</em></h2>
        <button type="button" class="fb-close" id="fbCloseBtn" aria-label="Schließen">×</button>
      </div>
      <p class="fb-desc">Was gefällt dir, was hakt oder welches Rezept fehlt? Ganz kurz reicht — ohne Anmeldung und ohne E-Mail-Pflicht.</p>
      <form id="fbForm">
        <input type="text" class="fb-hp" id="fbWebsite" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
        <textarea class="fb-textarea" id="fbMessage" maxlength="2500" placeholder="Schreib einfach frei raus…" required></textarea>
        <div class="fb-actions">
          <span class="fb-note">Komplett anonym · keine Cookies</span>
          <button type="submit" class="fb-send" id="fbSendBtn">Abschicken</button>
        </div>
      </form>
      <div class="fb-status" id="fbStatus" role="status"></div>
    </div>
  </div>

  <script id="col-data" type="application/json">${JSON.stringify(colPayload).replace(/<\/script>/gi, "<\\/script>")}</script>
  <script>
    const SAVED_KEY = "ckc-saved";
    const CARD_ARROW_SVG = '${CARD_ARROW_SVG}';
    const COL_RECIPES = JSON.parse(document.getElementById("col-data").textContent);
    const mqDesktopMasonry = window.matchMedia("(min-width: 761px)");
    const mqDark = window.matchMedia("(prefers-color-scheme: dark)");

    function syncThemeUI() {
      const isDark = document.documentElement.getAttribute("data-theme") === "dark";
      document.getElementById("themeIcon").textContent = isDark ? "☀" : "☾";
      document.getElementById("themeLabel").textContent = isDark ? "Hell" : "Dunkel";
    }
    syncThemeUI();
    mqDark.addEventListener("change", (e) => {
      if (!localStorage.getItem("ckc-theme-manual")) {
        document.documentElement.setAttribute("data-theme", e.matches ? "dark" : "light");
        syncThemeUI();
      }
    });
    document.getElementById("themeToggle").addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      if (next === (mqDark.matches ? "dark" : "light")) localStorage.removeItem("ckc-theme-manual");
      else localStorage.setItem("ckc-theme-manual", next);
      syncThemeUI();
    });

    document.getElementById("shareBtn").addEventListener("click", async () => {
      const url = window.location.href.split("?")[0].split("#")[0];
      const lbl = document.getElementById("shareLabel");
      if (navigator.share) {
        try { await navigator.share({ title: document.title, url }); return; } catch (_) {}
      }
      try {
        await navigator.clipboard.writeText(url);
        lbl.textContent = "Kopiert ✓";
        setTimeout(() => (lbl.textContent = "Teilen"), 2200);
      } catch (_) {}
    });

    function esc(str = "") {
      return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    function roundTo5(mins) { return Math.max(5, Math.round(mins / 5) * 5); }
    function getSavedSlugs() {
      try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); } catch (_) { return []; }
    }
    function setSavedSlugs(arr) { localStorage.setItem(SAVED_KEY, JSON.stringify(arr)); }
    function estimateCardHeight(r) {
      let h = 152;
      if (r.image) h += 315;
      h += Math.ceil((r.title || "").length / 26) * 34;
      h += Math.ceil((r.summary || "").length / 54) * 25;
      return h;
    }

    function renderCardHTML(r, isFav) {
      const perUnit = r.unitSingular || "Portion";
      const favBtn = \`<button type="button" class="fav-btn\${isFav ? " is-fav" : ""}" data-fav="\${esc(r.slug)}" aria-label="\${isFav ? "Aus Merkliste entfernen" : "Rezept merken"}" title="\${isFav ? "Gemerkt" : "Rezept merken"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg></button>\`;
      const cells = [];
      if (r.totalMin) cells.push(\`<div class="stat-cell"><span class="stat-lbl">Zeit</span> <span class="stat-val is-primary">ca. \${roundTo5(r.totalMin)} Min.</span></div>\`);
      if (r.kcal) {
        cells.push(\`<div class="stat-cell"><span class="stat-lbl">Pro \${esc(perUnit)}</span> <span class="stat-val">\${r.kcal} kcal</span></div>\`);
        cells.push(\`<div class="stat-cell"><span class="stat-lbl">Eiweiß</span> <span class="stat-val">\${r.protein} g</span></div>\`);
        cells.push(\`<div class="stat-cell"><span class="stat-lbl">KH</span> <span class="stat-val">\${r.carbs} g</span></div>\`);
        cells.push(\`<div class="stat-cell"><span class="stat-lbl">Fett</span> <span class="stat-val">\${r.fat} g</span></div>\`);
      }
      return \`<a class="card \${r.image ? "has-photo" : ""}" href="\${r.url}"><div>\${
        r.image
          ? \`<div class="card-img-wrap"><img src="\${esc(r.image)}" alt="" width="1200" height="800" loading="lazy" decoding="async" />\${favBtn}</div><h2 class="card-title">\${r.titleDisplay}</h2>\`
          : \`<div class="card-head-row"><h2 class="card-title">\${r.titleDisplay}</h2>\${favBtn}</div>\`
      }\${r.summary ? \`<p class="card-desc">\${esc(r.summary)}</p>\` : ""}</div><div class="card-stats"><div class="stat-grid">\${cells.join(" ")}</div>\${CARD_ARROW_SVG}</div></a>\`;
    }

    function renderGrid() {
      const container = document.getElementById("recipeContainer");
      const savedSet = new Set(getSavedSlugs());
      if (mqDesktopMasonry.matches) {
        const cols = [[], []], colH = [0, 0];
        COL_RECIPES.forEach((r, i) => {
          let target = i % 2;
          if (colH[0] - colH[1] > 120) target = 1;
          else if (colH[1] - colH[0] > 120) target = 0;
          cols[target].push(renderCardHTML(r, savedSet.has(r.slug)));
          colH[target] += estimateCardHeight(r) + 22;
        });
        container.className = "recipe-grid is-masonry";
        container.innerHTML = \`<div class="masonry-col">\${cols[0].join("")}</div><div class="masonry-col">\${cols[1].join("")}</div>\`;
      } else {
        container.className = "recipe-grid";
        container.innerHTML = COL_RECIPES.map((r) => renderCardHTML(r, savedSet.has(r.slug))).join("");
      }
    }

    document.getElementById("recipeContainer").addEventListener("click", (e) => {
      const favBtn = e.target.closest("[data-fav]");
      if (!favBtn) return;
      e.preventDefault();
      e.stopPropagation();
      const slug = favBtn.dataset.fav;
      const list = getSavedSlugs();
      const idx = list.indexOf(slug);
      if (idx >= 0) list.splice(idx, 1); else list.push(slug);
      setSavedSlugs(list);
      renderGrid();
    });

    function syncChefLink() {
      const isChef = localStorage.getItem("ckc-chef") === "1";
      const linksEl = document.getElementById("legalLinks");
      const existing = document.getElementById("werkstattLink");
      if (isChef && linksEl && !existing) {
        const a = document.createElement("a");
        a.href = "https://hq.comfortkitchenclub.de/notizen";
        a.target = "_blank";
        a.rel = "noopener";
        a.className = "legal-secret";
        a.id = "werkstattLink";
        a.textContent = "Werkstatt";
        linksEl.prepend(a);
      } else if (!isChef && existing) {
        existing.remove();
      }
    }

    const fbModal = document.getElementById("fbModal");
    const fbForm = document.getElementById("fbForm");
    const fbMsg = document.getElementById("fbMessage");
    const fbHp = document.getElementById("fbWebsite");
    const fbSend = document.getElementById("fbSendBtn");
    const fbStatus = document.getElementById("fbStatus");
    let fbOpenedAt = 0;

    function openFeedbackModal() {
      fbOpenedAt = Date.now();
      fbForm.style.display = "block";
      fbMsg.value = ""; fbHp.value = "";
      fbSend.disabled = false; fbSend.textContent = "Abschicken";
      fbStatus.className = "fb-status"; fbStatus.textContent = "";
      fbModal.classList.add("open");
      document.body.style.overflow = "hidden";
      setTimeout(() => fbMsg.focus(), 40);
    }
    function closeFeedbackModal() {
      fbModal.classList.remove("open");
      document.body.style.overflow = "";
    }
    document.getElementById("openFeedbackBtn").addEventListener("click", openFeedbackModal);
    document.getElementById("fbCloseBtn").addEventListener("click", closeFeedbackModal);
    fbModal.addEventListener("click", (e) => { if (e.target === fbModal) closeFeedbackModal(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && fbModal.classList.contains("open")) closeFeedbackModal(); });
    fbForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const message = fbMsg.value.trim();
      if (message.length < 4) { fbStatus.textContent = "Bitte schreib kurz ein paar Wörter."; fbStatus.className = "fb-status err"; return; }
      fbSend.disabled = true; fbSend.textContent = "Wird gesendet…"; fbStatus.className = "fb-status";
      try {
        const res = await fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, page: window.location.pathname || "/${col.slug}", openedAt: fbOpenedAt, website: fbHp.value })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) throw new Error(data.error || "Senden fehlgeschlagen");
        fbForm.style.display = "none";
        fbStatus.textContent = "Danke dir! Deine Nachricht ist angekommen.";
        fbStatus.className = "fb-status ok";
      } catch (_) {
        fbSend.disabled = false; fbSend.textContent = "Abschicken";
        fbStatus.innerHTML = 'Senden hat gerade nicht geklappt — schreib gern kurz per Mail an <a href="mailto:kontakt@comfortkitchenclub.de?subject=Feedback%20Comfort%20Kitchen%20Club">kontakt@comfortkitchenclub.de</a>.';
        fbStatus.className = "fb-status err";
      }
    });

    renderGrid();
    syncChefLink();
    mqDesktopMasonry.addEventListener("change", renderGrid);
    window.addEventListener("pageshow", () => { syncChefLink(); renderGrid(); });
  </script>
</body>
</html>`;

  fs.writeFileSync(path.join(OUT_DIR, `${col.slug}.html`), finalizeHtmlAssets(colHtmlRaw, "/fonts", colMeta), "utf8");
}

const publicRecipes = recipes.map(({ absImgUrls, lastmod, ...rest }) => rest);
fs.writeFileSync(
  path.join(OUT_DIR, "recipes.json"),
  JSON.stringify({ updatedAt: new Date().toISOString(), count: publicRecipes.length, recipes: publicRecipes }, null, 2),
  "utf8"
);

/* Sitemap inkl. Sammlungsseiten, Bild-Sitemap & echtem Änderungsdatum (updated || date) */
const latestLastmod = recipes.reduce(
  (max, r) => ((r.lastmod || "") > max ? r.lastmod : max),
  ""
) || new Date().toISOString().slice(0, 10);

const sitemapUrls = [
  `  <url>\n    <loc>${SITE_URL}/</loc>\n    <lastmod>${latestLastmod}</lastmod>\n  </url>`,
  ...collectionSitemapEntries.map((c) =>
    `  <url>\n    <loc>${c.url}</loc>\n    <lastmod>${c.lastmod}</lastmod>\n  </url>`
  ),
  ...recipes.map((r) => {
    const imgs = (r.absImgUrls || [])
      .map((u) => `\n    <image:image>\n      <image:loc>${escHtml(u)}</image:loc>\n      <image:title>${escHtml(r.title)}</image:title>\n    </image:image>`)
      .join("");
    return `  <url>\n    <loc>${SITE_URL}/rezepte/${encodeURIComponent(r.slug)}</loc>\n    <lastmod>${r.lastmod}</lastmod>${imgs}\n  </url>`;
  })
].join("\n");

fs.writeFileSync(
  path.join(OUT_DIR, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${sitemapUrls}\n</urlset>\n`,
  "utf8"
);

/* robots.txt aus Repo übernehmen (mit sauberem Fallback) */
const ROBOTS_SRC = path.join(ROOT, "robots.txt");
if (fs.existsSync(ROBOTS_SRC)) {
  fs.copyFileSync(ROBOTS_SRC, path.join(OUT_DIR, "robots.txt"));
} else {
  fs.writeFileSync(
    path.join(OUT_DIR, "robots.txt"),
    `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
    "utf8"
  );
}

/* 301-Weiterleitungen für umbenannte Rezepte (+ optionale _redirects aus Repo) */
const defaultRedirects = [
  "/rezepte/cashew-petersilien-aufstrich-mit-zitrone /rezepte/cashew-petersilien-creme-mit-zitrone 301",
  "/rezepte/cashew-petersilien-aufstrich-mit-zitrone.html /rezepte/cashew-petersilien-creme-mit-zitrone 301",
  "/rezepte/spitzkohl-auflauf-mit-riesenbohnen-aioli-feta /rezepte/spitzkohl-auflauf-mit-riesenbohnen-knoblauch-feta 301",
  "/rezepte/spitzkohl-auflauf-mit-riesenbohnen-aioli-feta.html /rezepte/spitzkohl-auflauf-mit-riesenbohnen-knoblauch-feta 301",
  "/rezepte/garnelen-spaghetti-mit-kirschtomaten /rezepte/garnelen-tagliatelle-mit-kirschtomaten 301",
  "/rezepte/garnelen-spaghetti-mit-kirschtomaten.html /rezepte/garnelen-tagliatelle-mit-kirschtomaten 301",
  "/rezepte/gruener-ofenspargel-mit-parmesankruste /rezepte/gruener-ofenspargel-mit-feta-parmesan-panko 301",
  "/rezepte/gruener-ofenspargel-mit-parmesankruste.html /rezepte/gruener-ofenspargel-mit-feta-parmesan-panko 301"
];
const REDIRECTS_SRC = path.join(ROOT, "_redirects");
const customRedirects = fs.existsSync(REDIRECTS_SRC)
  ? fs.readFileSync(REDIRECTS_SRC, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  : [];
const mergedRedirects = [...new Set([...customRedirects, ...defaultRedirects])].join("\n") + "\n";
fs.writeFileSync(path.join(OUT_DIR, "_redirects"), mergedRedirects, "utf8");

console.log(`Fertig: ${recipes.length} Rezept(e), ${COLLECTIONS.length} Sammlungen und ${totalImages} Foto(s) gebaut.`);
