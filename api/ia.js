const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const SEARCH = process.env.GEMINI_SEARCH === "1"; // seulement avec la facturation

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST uniquement" });
  const { prompt, json } = req.body || {};
  if (typeof prompt !== "string" || prompt.length > 60000)
    return res.status(400).json({ error: "demande invalide" });

  const note = SEARCH ? "" :
    "Tu n'as PAS accès au web. Ignore les demandes de recherche. N'invente ni lien ni prix actuel : mets url à null et précise que les informations sont à vérifier.\n\n";
  const body = { contents: [{ parts: [{ text: note + prompt }] }] };
  if (SEARCH) body.tools = [{ google_search: {} }];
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
      text: (c?.content?.parts || []).map(p => p.text || "").join(""),
      sources: (c?.groundingMetadata?.groundingChunks || []).filter(x => x.web).map(x => ({ url: x.web.uri, title: x.web.title })),
    });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "échec" });
  }
};
