export async function onRequestPost(context) {
  const { request, env } = context;

  const origin = request.headers.get("Origin") || "";
  const allowed = [
    "https://comfortkitchenclub.de",
    "https://www.comfortkitchenclub.de"
  ];
  if (origin && !allowed.includes(origin)) {
    return json({ ok: false, error: "Ungültige Anfrage." }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Ungültiges Format." }, 400);
  }

  // Unsichtbarer Bot-Schutz (Honeypot + zu schnelles Absenden)
  if (body.website && String(body.website).trim() !== "") {
    return json({ ok: true }, 200);
  }
  const openedAt = Number(body.openedAt || 0);
  if (openedAt && Date.now() - openedAt < 700) {
    return json({ ok: true }, 200);
  }

  const message = String(body.message || "").trim();
  const page = String(body.page || "/").slice(0, 200);

  if (message.length < 4) {
    return json({ ok: false, error: "Bitte schreib mindestens ein paar Wörter." }, 400);
  }
  if (message.length > 2500) {
    return json({ ok: false, error: "Nachricht ist zu lang (max. 2.500 Zeichen)." }, 400);
  }

  const isInternalTodo = message.startsWith("[Werkstatt-To-do");
  const snippet = message.replace(/\s+/g, " ").slice(0, 64);
  const title = `Feedback: ${snippet}${message.length > 64 ? "…" : ""}`;
  const now = new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin" });

  const tasks = [];

  // 1. Immer als Issue in dooro23/club-feedback archivieren
  if (env.GH_FEEDBACK_TOKEN) {
    const issueBody = [
      message,
      "",
      "---",
      `**Seite:** \`${page}\``,
      `**Zeitpunkt:** ${now}`
    ].join("\n");

    tasks.push(
      fetch("https://api.github.com/repos/dooro23/club-feedback/issues", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.GH_FEEDBACK_TOKEN}`,
          "Accept": "application/vnd.github+json",
          "User-Agent": "comfortkitchenclub-feedback",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ title, body: issueBody })
      }).then((r) => r.ok)
    );
  }

  // 2. Bei Besucher-Feedback zusätzlich sofort per Cloudflare Email Service mailen
  if (!isInternalTodo && env.CF_ACCOUNT_ID && env.CF_EMAIL_TOKEN && env.FEEDBACK_TO_EMAIL) {
    const mailText = [
      "Neues Feedback auf Comfort Kitchen Club:",
      "",
      message,
      "",
      "---",
      `Seite: https://comfortkitchenclub.de${page}`,
      `Zeitpunkt: ${now}`
    ].join("\n");

    tasks.push(
      fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.CF_EMAIL_TOKEN}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          to: env.FEEDBACK_TO_EMAIL,
          from: {
            address: "feedback@comfortkitchenclub.de",
            name: "Comfort Kitchen Club"
          },
          subject: title,
          text: mailText
        })
      }).then((r) => r.ok)
    );
  }

  if (!tasks.length) {
    return json({ ok: false, error: "Feedback-Postfach ist noch nicht verbunden." }, 503);
  }

  const results = await Promise.allSettled(tasks);
  const anySuccess = results.some((r) => r.status === "fulfilled" && r.value === true);

  if (!anySuccess) {
    return json({ ok: false, error: "Senden hat gerade nicht geklappt. Versuch es später nochmal." }, 502);
  }

  return json({ ok: true }, 200);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
