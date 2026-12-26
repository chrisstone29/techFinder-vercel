const KEY = process.env.SERPAPI_KEY;
const hits = new Map(); // limite « au mieux » par personne

module.exports = async (req, res) => {
  // Accepte seulement les appels venant de l'application elle-même.
  let venantDe = "";
  try { venantDe = new URL(req.headers.referer).host; } catch {}
  if (venantDe !== req.headers.host) return res.status(403).json({ error: "accès refusé" });

  const q = String(req.query.q || "").trim().slice(0, 120);
  if (!q) return res.status(400).json({ error: "recherche vide" });
  if (!KEY) return res.status(500).json({ error: "SERPAPI_KEY manquante" });

  const now = Date.now();
  const ip = String(req.headers["x-forwarded-for"] || "?").split(",")[0].trim();
  const recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
  if (recent.length >= 20) return res.status(429).json({ error: "trop de demandes" });
  hits.set(ip, [...recent, now]);

  try {
    const url = "https://serpapi.com/search.json?" +
      new URLSearchParams({ engine: "google_images", q, safe: "active", api_key: KEY });
    const r = await fetch(url);
    const data = await r.json();
    if (!r.ok || data.error) {
      console.error(data.error);
      return res.status(r.status === 429 ? 429 : 500).json({ error: "échec" });
    }
    const images = (data.images_results || [])
      .filter(x => /^https:\/\//.test(x.thumbnail) && /^https?:\/\//.test(x.link))
      .slice(0, 3)
      .map(x => ({ src: x.thumbnail, page: x.link, source: x.source || "" }));
    res.setHeader("Cache-Control", "s-maxage=86400");
    res.status(200).json({ images });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "échec" });
  }
};
