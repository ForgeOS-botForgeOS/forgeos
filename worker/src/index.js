// ForgeOS Worker — two endpoints, both keyless-by-default on Cloudflare:
//   POST /          → vision (meal / cardio photos), Gemma 4 with fallbacks
//   POST /trainer   → "Talk to your trainer" chat (see ./trainer.js)
// The vision endpoint keeps the bare-root path it always had, so older app
// builds calling VITE_VISION_API_URL keep working untouched.
//
// Food: the model names the foods, says how it knows and estimates grams;
// macros come from a per-100g table (see food.js). Cardio: reads the console.
// Only ForgeOS origins may call this Worker from a browser — stops other sites
// embedding it to burn your free AI quota. Native app / curl ignore CORS, but
// they aren't the at-scale abuse vector; add a Cloudflare rate-limit rule for
// that (free). Add your custom domain here if you set one.
import { handleTrainer } from './trainer.js';
import { ALLOWED_ORIGINS } from './origins.js';
import { FOOD_SCHEMA, FOOD_SYSTEM, MAX_NOTE_CHARS, choosePer100, cleanItem, cleanItems, foodPrompt, mealConfidence, parseReply, scale } from './food.js';

export { ALLOWED_ORIGINS } from './origins.js';
function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function cardioPrompt(source) {
  const where = source === 'watch'
    ? 'a fitness watch face or a phone running/cycling app summary screen'
    : 'a gym cardio machine console (treadmill, rower, bike, elliptical, stair climber)';
  return (
    `You are reading ${where}. Read every visible stat carefully and identify the activity. ` +
    'UNITS: distanceKm MUST be kilometres — if the screen shows miles (mi), convert with km = miles * 1.60934. ' +
    'durationMin is the TOTAL time in minutes — convert h:mm:ss or mm:ss to minutes (e.g. 1:05:30 → 65.5). ' +
    'Respond with ONLY JSON, no prose: {"machine": string (e.g. "Run","Treadmill","Cycling","Row"), ' +
    '"durationMin": number, "distanceKm": number, "calories": number, "avgPace": string (e.g. "5:30 /km"), ' +
    '"avgHr": number (average heart rate in bpm, 0 if absent), "confidence": number (0-1), "tip": string (one short coaching note)}. ' +
    'Use 0 (or "" for avgPace) for anything not visible. Read the actual digits — never invent values that are not shown.'
  );
}


// A photo scan costs an AI inference, so it gets the same per-instance rate
// limiting as the trainer: generous for a person, hopeless for a script.
const VISION_RATE = { windowMs: 60 * 60 * 1000, perIpKnownOrigin: 60, perIpUnknownOrigin: 10, global: 500 };
const visionHits = new Map();
let visionGlobal = [];

function withinVisionRate(ip, knownOrigin) {
  const now = Date.now();
  const since = now - VISION_RATE.windowMs;
  visionGlobal = visionGlobal.filter((t) => t > since);
  if (visionGlobal.length >= VISION_RATE.global) return false;
  const mine = (visionHits.get(ip) || []).filter((t) => t > since);
  const cap = knownOrigin ? VISION_RATE.perIpKnownOrigin : VISION_RATE.perIpUnknownOrigin;
  if (mine.length >= cap) { visionHits.set(ip, mine); return false; }
  mine.push(now);
  visionHits.set(ip, mine);
  visionGlobal.push(now);
  if (visionHits.size > 5000) for (const [k, v] of visionHits) if (!v.some((t) => t > since)) visionHits.delete(k);
  return true;
}

function json(body, status = 200, cors = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

// USDA FoodData Central — comprehensive for generic/whole foods. Free key
// (DEMO_KEY works but is rate-limited; set FDC_KEY var for higher limits).
async function usdaLookup(name, key) {
  try {
    const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${key}&query=${encodeURIComponent(name)}&pageSize=2&dataType=${encodeURIComponent('Foundation,SR Legacy,Survey (FNDDS)')}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const j = await res.json();
    const food = (j.foods || [])[0];
    if (!food || !Array.isArray(food.foodNutrients)) return null;
    const find = (re, unit) => {
      const n = food.foodNutrients.find((x) => re.test(x.nutrientName || '') && (!unit || (x.unitName || '').toUpperCase() === unit));
      return n ? Number(n.value) || 0 : 0;
    };
    const kcal = find(/energy/i, 'KCAL');
    if (kcal <= 0 || kcal > 1000) return null;
    return [kcal, find(/protein/i), find(/carbohydrate/i), find(/total lipid|^fat/i), find(/sugars/i)];
  } catch {
    return null;
  }
}

// Look a food up in Open Food Facts (free, ~3M foods, no key). Returns per-100g.
async function offLookup(name) {
  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(name)}&search_simple=1&action=process&json=1&page_size=5&fields=product_name,nutriments`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(url, { headers: { 'User-Agent': 'ForgeOS/1.0 (fitness app)' }, signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const j = await res.json();
    for (const p of j.products || []) {
      const n = p.nutriments || {};
      const kcal = Number(n['energy-kcal_100g']);
      if (kcal > 0 && kcal < 1000) {
        return [kcal, Number(n.proteins_100g) || 0, Number(n.carbohydrates_100g) || 0, Number(n.fat_100g) || 0, Number(n.sugars_100g) || 0];
      }
    }
  } catch {
    /* timeout or network — fall back */
  }
  return null;
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return json({ error: 'POST only' }, 405, cors);

    // CORS headers are advice to a browser — they never stopped a script. A
    // request that announces an origin we do not serve is refused outright, so
    // another site cannot quietly spend this Worker's free AI quota.
    const origin = request.headers.get('Origin') || '';
    if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: 'forbidden' }, 403, cors);
    if (!withinVisionRate(request.headers.get('CF-Connecting-IP') || 'unknown', !!origin)) {
      return json({ error: 'too many requests — try again later' }, 429, cors);
    }

    // The trainer chat is a different shape of request entirely — route it out
    // before any of the image handling below touches the body.
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    if (path.endsWith('/trainer')) return handleTrainer(request, env, cors);

    try {
      const { image, image2, mode, source, note, lang, fixes } = await request.json();
      // `image2` is the same meal from a second angle; older app builds never send it.
      const shots = [image, image2].filter(Boolean);
      if (!image) return json({ error: 'no image' }, 400, cors);
      if (shots.some((s) => typeof s !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(s))) return json({ error: 'bad image' }, 400, cors);
      // Reject oversized payloads (base64 ≈ 4/3 of raw bytes) — protects the free tier.
      if (shots.reduce((a, s) => a + s.length, 0) > 9_000_000) return json({ error: 'image too large' }, 413, cors);

      if (mode === 'cardio') return json(await readCardio(env, shots, source), 200, cors);
      const { status, body } = await readMeal(env, shots, { note, lang, fixes });
      return json(body, status, cors);
    } catch (e) {
      // The reason stays in the Worker log; an anonymous caller does not need
      // model-binding or parser internals.
      console.log(`vision failed: ${e && e.message ? e.message : e}`);
      return json({ error: 'could not read that image' }, 500, cors);
    }
  },
};

// Best first. All are free on Workers AI and licensed for use in the EU: Meta's
// Llama vision models are not, so never add one here. A model that errors,
// disappears or answers without JSON hands over to the next one.
const VISION_MODELS = [
  '@cf/google/gemma-4-26b-a4b-it',
  '@cf/mistralai/mistral-small-3.1-24b-instruct',
];
// Usually 5-20 s, but a busy model has taken over a minute. The app waits 65 s
// (SCAN_TIMEOUT_MS), so a stuck model must leave time for the next one.
const MODEL_TIMEOUT_MS = 35_000;

function withTimeout(promise, ms) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function askVision(env, shots, { system, prompt, schema, maxTokens = 2000 }) {
  const models = env.VISION_MODEL ? [env.VISION_MODEL, ...VISION_MODELS] : VISION_MODELS;
  for (const model of models) {
    try {
      const data = parseReply(await withTimeout(env.AI.run(model, {
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          {
            role: 'user',
            // Photos before text: that is the order the model was trained on.
            content: [
              ...shots.map((s) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${s}`, detail: 'high' } })),
              { type: 'text', text: prompt },
            ],
          },
        ],
        ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } } } : {}),
        // Thinking made it 3x slower and dearer without naming foods better.
        ...(model.includes('gemma') ? { chat_template_kwargs: { enable_thinking: false } } : {}),
        max_completion_tokens: maxTokens,
        max_tokens: maxTokens,
        temperature: 0.2,
      }), MODEL_TIMEOUT_MS));
      if (data) return { data, model };
      console.log(`vision: ${model} gave no JSON`);
    } catch (e) {
      console.log(`vision: ${model} failed: ${e && e.message ? e.message : e}`);
    }
  }
  return { data: null, model: '' };
}

async function readCardio(env, shots, source) {
  const { data } = await askVision(env, shots.slice(0, 1), { prompt: cardioPrompt(source), maxTokens: 500 });
  if (!data) return { machine: 'Cardio', durationMin: 0, distanceKm: 0, calories: 0, avgPace: '', avgHr: 0, confidence: 0.2, tip: 'Could not read it: enter the numbers manually.' };
  // Sanitise + derive so the app always gets clean, consistent numbers.
  const num = (v) => { const n = Number(v); return isFinite(n) && n >= 0 ? n : 0; };
  data.durationMin = Math.round(num(data.durationMin) * 10) / 10;
  data.distanceKm = Math.round(num(data.distanceKm) * 100) / 100;
  data.calories = Math.round(num(data.calories));
  data.avgHr = Math.round(num(data.avgHr));
  // Backfill pace from distance + time when the model didn't read one.
  if (!data.avgPace && data.distanceKm > 0 && data.durationMin > 0) {
    const secs = Math.round((data.durationMin / data.distanceKm) * 60);
    data.avgPace = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} /km`;
  }
  data.confidence = Math.max(0, Math.min(1, Number(data.confidence) || 0.5));
  return data;
}

async function readMeal(env, shots, { note, lang, fixes }) {
  const { data, model } = await askVision(env, shots, {
    system: FOOD_SYSTEM,
    prompt: foodPrompt({ note, lang, fixes, shots: shots.length }),
    schema: FOOD_SCHEMA,
  });
  let found = cleanItems(data);
  // Nothing usable, but the person told us what it is: price that as one portion.
  if (!found.length && note) found = [cleanItem({ name: String(note).slice(0, MAX_NOTE_CHARS), grams: 300, confidence: 0.3 })].filter(Boolean);
  // Never invent a meal. The app says it could not see one and offers a retry.
  if (!found.length) {
    return data ? { status: 200, body: { notFood: true, items: [] } } : { status: 502, body: { error: 'could not read that image' } };
  }

  const items = await Promise.all(found.map(async ({ model: own, ...it }) => {
    let pick = choosePer100(it.name, own);
    if (!pick) {
      const db = (await usdaLookup(it.name, env.FDC_KEY || 'DEMO_KEY')) || (await offLookup(it.name));
      pick = db ? { per100: db, source: 'database' } : { per100: [150, 8, 15, 5, 0], source: 'guess' };
      if (!db) it.confidence = Math.min(it.confidence, 0.3);
    }
    // `name` keeps the "(150g)" older app builds show; new ones use label + grams.
    return { ...it, food: it.name, name: `${it.name} (${it.grams}g)`, per100: pick.per100, source: pick.source, ...scale(pick.per100, it.grams) };
  }));
  const sum = (k) => items.reduce((a, i) => a + i[k], 0);
  return {
    status: 200,
    body: {
      name: String(data?.dish || items.map((i) => i.label).join(', ')).slice(0, 120),
      calories: sum('calories'), proteinG: sum('proteinG'), carbsG: sum('carbsG'), fatG: sum('fatG'), sugarG: sum('sugarG'),
      items,
      confidence: mealConfidence(items),
      tip: String(data?.tip || '').slice(0, 200),
      model,
    },
  };
}
