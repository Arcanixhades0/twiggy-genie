import { centers, check } from "./commerce.js";
import { z } from "zod";
const cache = new Map();
export async function weather(city) {
  const old = cache.get(city);
  if (old && Date.now() - old.at < 900000) return old;
  const [lat, lng] = centers[city];
  const r = await fetch(
    "https://api.open-meteo.com/v1/forecast?latitude=" +
      lat +
      "&longitude=" +
      lng +
      "&current=temperature_2m,precipitation",
    { signal: AbortSignal.timeout(4500) },
  );
  check(r.ok, "Weather unavailable");
  const { temperature_2m, precipitation } = (await r.json()).current;
  const result = {
    at: Date.now(),
    city,
    temperature: temperature_2m,
    rain: precipitation > 0,
  };
  cache.set(city, result);
  return result;
}
export function language(t) {
  return /[\u0C00-\u0C7F]/.test(t)
    ? "te"
    : /[\u0B80-\u0BFF]/.test(t)
      ? "ta"
      : /[\u0C80-\u0CFF]/.test(t)
        ? "kn"
        : /मला|आहे|पाहिजे|सुचवा|चारशे|नको/.test(t)
          ? "mr"
          : /[\u0900-\u097F]|\b(bhai|khana|mujhe|chahiye|bina|teekha|anda[r]|haan)\b/i.test(
                t,
              )
            ? "hi"
            : "en";
}
const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
async function generate(prompt, format) {
  check(process.env.GEMINI_API_KEY, "Gemini unavailable");
  const generationConfig = {
    temperature: 0,
    maxOutputTokens: 1024,
    ...(format
      ? { responseMimeType: "application/json", responseJsonSchema: format }
      : {}),
  };
  const r = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      model +
      ":generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(18000),
    },
  );
  check(r.ok, "Gemini returned " + r.status);
  return (await r.json()).candidates[0].content.parts.at(-1).text.trim();
}
const plan = z.object({
  tool: z.enum(["search_restaurants", "clarify"]),
  english: z.string().max(240),
  mood: z.enum(["comfort", "light", "celebrate", "quick", "none"]),
});
export async function prepare(text, settings = {}, force = false, reserve) {
  const t = text.toLowerCase();
  const lang = language(text);
  const regional = /[\u0900-\u0cff]/.test(text);
  const wantsWeather = /weather|raining|rainy|baarish|mausam/.test(t);
  const result = { lang, engine: "Rules" };
  if (wantsWeather)
    result.weather = await weather(settings.city).catch(() => null);
  if (
    (process.env.NODE_ENV === "test" && !force) ||
    /^(हाँ|हां|అవును|ஆம்|ಹೌದು|हो|नहीं|नही|नको|వద్దు|లేదు|இல்லை|ಬೇಡ|ಇಲ್ಲ)[.!?।]*$/.test(
      t,
    ) ||
    !process.env.GEMINI_API_KEY ||
    /^(yes|haan|no|confirm|preview|track|undo|redo|clear|cancel|add d|show cart)/.test(
      t,
    )
  )
    return result;
  if (
    !force &&
    !regional &&
    !/feeling|craving|rough day|exhausted|bad day|something comforting|celebrat|movie night|workout|study session|i feel|in the mood|suggest|recommend|hungry|could you|long day|mujhe|bhai|chahiye|yaar/.test(
      t,
    ) &&
    t.split(" ").length < 16
  )
    return result;
  try {
    await reserve?.();
    const raw = await generate(
      "Translate the food request to short English preserving all numbers, restrictions and dish names. Pick search_restaurants for a food suggestion or clarify if unclear. Never invent restrictions or dishes. Return JSON with tool, english and mood. User message: " +
        JSON.stringify(text),
      z.toJSONSchema(plan),
    );
    const parsed = plan.parse(JSON.parse(raw));
    result.engine = model;
    if (parsed.tool === "clarify" && regional) result.clarify = true;
    if (parsed.tool === "search_restaurants") {
      result.mood = parsed.mood;
      if (regional) result.translated = parsed.english;
      else result.hint = parsed.english;
    }
  } catch {
    result.engine = "Rules · model offline";
  }
  return result;
}
export async function translate(answer, lang, reserve) {
  if (
    lang === "en" ||
    process.env.NODE_ENV === "test" ||
    !process.env.GEMINI_API_KEY
  )
    return "";
  try {
    await reserve?.();
    return await generate(
      "Translate this restaurant message into " +
        {
          hi: "Hindi",
          te: "Telugu",
          ta: "Tamil",
          mr: "Marathi",
          kn: "Kannada",
        }[lang] +
        ". Preserve prices and dish names. Return only the translation. " +
        JSON.stringify(answer),
    );
  } catch {
    return "";
  }
}
export const gnani = () => !!process.env.GNANI_API_KEY;
export async function voice(kind, lang, value, reserve) {
  check(gnani(), "Gnani key not configured");
  check(
    ["hi", "en", "te", "ta", "kn", "mr"].includes(lang),
    "Choose a supported language",
  );
  const code = lang + "-IN",
    headers = { "X-API-Key-ID": process.env.GNANI_API_KEY };
  let body;
  if (kind === "stt") {
    body = new FormData();
    body.set(
      "audio_file",
      new Blob([value], { type: "audio/wav" }),
      "speech.wav",
    );
    body.set("language_code", code);
    body.set("preferred_language", code);
    body.set("format", "transcribe");
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({
      text: value,
      language: code,
      model: process.env.GNANI_MODEL || "timbre-v2.5",
      voice: process.env.GNANI_VOICE || "Yashvi",
      speed: 1,
      audio_config: { sample_rate: 24000, container: "wav" },
    });
  }
  const url =
    kind === "stt"
      ? "https://api.vachana.ai/stt/v3"
      : process.env.GNANI_TTS_URL ||
        "https://api.vachana.ai/api/v1/tts/inference";
  await reserve?.();
  const res = await fetch(url, {
    method: "POST",
    body,
    headers,
    signal: AbortSignal.timeout(20000),
  });
  check(res.ok, "Gnani returned " + res.status);
  if (kind === "tts" && !res.headers.get("content-type")?.includes("json"))
    return Buffer.from(await res.arrayBuffer());
  const out = await res.json();
  if (kind === "tts")
    return Buffer.from(
      out.data?.audio ?? out.audio ?? out.audio_base64,
      "base64",
    );
  return z
    .string()
    .min(1)
    .parse(
      out.transcript ??
        out.transcription ??
        out.text ??
        out.data?.transcript ??
        out.transcriptions?.[0]?.text,
    );
}
