// Explicit opt-in. Up to 6 Gemini, 6 Gnani TTS and 6 Gnani STT requests.
import { prepare, voice } from "./providers.js";
import { reply } from "./genie.js";
import { registry } from "./commerce.js";
if (
  !process.argv.includes("--paid") ||
  !process.env.GNANI_API_KEY ||
  !process.env.GEMINI_API_KEY
)
  throw Error("Both keys and --paid are required");
const cases = {
  en: "Please suggest a vegetarian dosa under 400 rupees.",
  hi: "चार सौ रुपये के अंदर शाकाहारी डोसा सुझाइए।",
  te: "నాలుగు వందల రూపాయల లోపు వెజ్ దోసె సూచించండి.",
  ta: "நானூறு ரூபாய்க்குள் சைவ தோசை பரிந்துரைக்கவும்.",
  kn: "ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿಗಳ ಒಳಗೆ ಸಸ್ಯಾಹಾರಿ ದೋಸೆ ಸೂಚಿಸಿ.",
  mr: "चारशे रुपयांच्या आत शाकाहारी डोसा सुचवा.",
};
const real = fetch;
let tokens = 0;
globalThis.fetch = async (...args) => {
  const response = await real(...args);
  if (String(args[0]).includes("generativelanguage") && response.ok)
    tokens +=
      (await response.clone().json()).usageMetadata?.totalTokenCount ?? 0;
  return response;
};
for (const [lang, text] of Object.entries(cases)) {
  const user = {
      profile: {
        city: "Bengaluru",
        address: "Centre",
        diet: "nonveg",
        budget: 1000,
        allergens: [],
      },
      cart: {},
      orders: [],
    },
    ctx = {};
  const row = { lang };
  const start = Date.now();
  try {
    const audio = await voice("tts", lang, text);
    row.bytes = audio.length;
    row.transcript = await voice("stt", lang, audio);
  } catch (e) {
    row.voiceError = e.message.slice(0, 80);
  }
  row.speechMs = Date.now() - start;
  const request = row.transcript || text;
  const ai = await prepare(request, user.profile, true);
  row.modelMs = Date.now() - start - row.speechMs;
  row.plan = ai.translated || ai.hint || ai.engine;
  try {
    row.answer = reply(
      request,
      user,
      ctx,
      (name, args = {}) => {
        const t = registry[name];
        return t.run(user, t.inputSchema.parse(args));
      },
      ai,
    ).slice(0, 82);
    row.filters = ctx.filters;
  } catch {
    row.answer = "No result";
  }
  console.log(JSON.stringify(row));
}
console.log({ tokens });
