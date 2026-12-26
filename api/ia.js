const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const SEARCH = process.env.GEMINI_SEARCH === "1"; // seulement avec la facturation

// Limites « au mieux » : Vercel peut relancer la fonction et remettre les compteurs à zéro.
const hits = new Map();
let day = "", total = 0;
function tropDeDemandes(req) {
  const now = Date.now(), today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; total = 0; hits.clear(); }
  const ip = String(req.headers["x-forwarded-for"] || "?").split(",")[0].trim();
  const recent = (hits.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 10 || total >= (+process.env.MAX_PER_DAY || 150)) return true;
  hits.set(ip, [...recent, now]);
  total++;
  return false;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST uniquement" });
  let origine = "";
  try { origine = new URL(req.headers.origin).host; } catch {}
  if (origine !== req.headers.host) return res.status(403).json({ error: "accès refusé" });
  const { prompt, json } = req.body || {};
  if (typeof prompt !== "string" || prompt.length > 20000)
    return res.status(400).json({ error: "demande invalide" });

  if (tropDeDemandes(req)) return res.status(429).json({ error: "trop de demandes" });

  // Le tri d'une demande dans les catégories n'a pas besoin du web (économie).
  const web = SEARCH && !prompt.startsWith("Catégories et filtres");
  const note = web ? "" :
    "Tu n'as PAS accès au web. Ignore les demandes de recherche. N'invente ni lien ni prix actuel : mets url à null et précise que les informations sont à vérifier.\n\n";
  const body = { contents: [{ parts: [{ text: note + prompt }] }] };
  if (web) body.tools = [{ google_search: {} }];
  else if (json) body.generationConfig = { responseMimeType: "application/json" };

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) {
      console.error(data.error?.message);
      return res.status(r.status === 429 ? 429 : 500).json({ error: "échec" });
    }
    const c = data.candidates?.[0];
    res.status(200).json({
      suggestions: c?.groundingMetadata?.searchEntryPoint?.renderedContent || "",
      text: (c?.content?.parts || []).map(p => p.text || "").join(""),
      sources: (c?.groundingMetadata?.groundingChunks || []).filter(x => x.web).map(x => ({ url: x.web.uri, title: x.web.title })),
    });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "échec" });
  }
};
