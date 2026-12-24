import { afterEach, describe, expect, it, vi } from 'vitest';
import { FOOD_TABLE } from '../data/foodTable';
// The real server code, with only the AI faked.
import worker from '../../../worker/src/index.js';
import { bestMatch, choosePer100, cleanFixes, foodPrompt, modelPer100, parseReply } from '../../../worker/src/food.js';
import { TABLE } from '../../../worker/src/foods.js';

const item = (over = {}) => ({
  seen: 'white grains', name: 'white rice, boiled', label: 'biela ryža', maybe: '', grams_low: 150, grams_high: 250, grams: 200,
  kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28, fat_100g: 0.3, sugar_100g: 0.1, confidence: 0.9, ...over,
});
const chat = (data: unknown) => ({ choices: [{ message: { content: typeof data === 'string' ? data : JSON.stringify(data) } }] });
let ip = 0;
async function scan(run: (model: string, input: Record<string, unknown>) => unknown, body: Record<string, unknown> = {}) {
  const AI = { run: vi.fn(async (m: string, i: Record<string, unknown>) => run(m, i)) };
  const res = await worker.fetch(new Request('https://w.test/', { method: 'POST', headers: { 'CF-Connecting-IP': `t${ip++}` }, body: JSON.stringify({ image: 'AAAA', mode: 'food', ...body }) }), { AI });
  return { status: res.status, body: await res.json(), AI };
}

describe('meal scan endpoint', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns what it is, why, a weight range and table numbers', async () => {
    const { body } = await scan(() => chat({ is_food: true, items: [item()], dish: 'Ryža', tip: 'Olej?' }), { lang: 'sk' });
    expect(body.items[0]).toMatchObject({ label: 'biela ryža', why: 'white grains', grams: 200, gramsLow: 150, gramsHigh: 250, calories: 260, source: 'table', name: 'white rice, boiled (200g)' });
    expect(body.confidence).toBeCloseTo(0.9);
  });

  it('sends both photos, before the text', async () => {
    const { AI } = await scan(() => chat({ is_food: true, items: [item()] }), { image2: 'BBBB' });
    const input = AI.run.mock.calls[0][1] as { messages: { content: { type: string }[] }[] };
    expect(input.messages[1].content.map((c) => c.type)).toEqual(['image_url', 'image_url', 'text']);
  });

  it('falls back to the next model when the first one fails', async () => {
    const { body, AI } = await scan((m) => { if (m.includes('gemma')) throw new Error('gone'); return { response: JSON.stringify({ items: [{ name: 'banana', grams: 120 }] }) }; });
    expect(AI.run).toHaveBeenCalledTimes(2);
    expect(body.items[0]).toMatchObject({ food: 'banana', grams: 120, calories: 107 });
  });

  it('gives up on a stuck model and asks the next one', async () => {
    vi.useFakeTimers();
    try {
      const pending = scan((m) => (m.includes('gemma') ? new Promise(() => {}) : chat({ is_food: true, items: [item()] })));
      await vi.advanceTimersByTimeAsync(35_001);
      expect((await pending).body.model).toContain('mistral');
    } finally { vi.useRealTimers(); }
  });

  it('never invents a meal', async () => {
    expect((await scan(() => chat({ is_food: false, items: [] }))).body).toEqual({ notFood: true, items: [] });
    expect((await scan(() => chat('sorry, no idea'))).status).toBe(502);
  });

  it('refuses anything that is not base64', async () => {
    expect((await scan(() => chat({}), { image: 'https://evil.test/x.jpg' })).status).toBe(400);
  });
});

describe('believing the model', () => {
  it('matches whole words only', () => {
    expect(bestMatch('grilled eggplant')).not.toBe('egg');
    expect(bestMatch('two fried eggs')).toBe('fried egg');
    expect(bestMatch('Bryndzové halušky')).toBe('bryndzove halusky');
  });
  it('prices the dish, not what it comes with', () => {
    expect(bestMatch('crepe with chocolate filling')).toBe('crepe');
    expect(bestMatch('chocolate-filled crepe')).toBe('crepe');
    expect(bestMatch('potato salad with mayonnaise')).toBe('potato salad with mayonnaise');
    expect(bestMatch('mystery stew thing with rice')).not.toBe('rice');
  });
  it('drops impossible nutrition values', () => {
    expect(modelPer100(item({ kcal_100g: 900, fat_100g: 1 }))).toBeNull();
    expect(modelPer100(item({ protein_100g: 80, carbs_100g: 80 }))).toBeNull();
  });
  it('trusts the model when the table only knows part of the dish', () => {
    const pie = [240, 2, 34, 11, 16];
    expect(choosePer100('apple pie', pie)).toMatchObject({ per100: pie, source: 'model' });
    expect(choosePer100('white rice', [140, 3, 30, 0.5, 0])).toMatchObject({ source: 'table' });
  });
  it('ignores braces in a thought block', () => {
    expect(parseReply(chat('<|channel>thought\n{maybe}<channel|>{"items":[]}'))).toEqual({ items: [] });
  });
  it('keeps notes and corrections to one harmless line', () => {
    expect(cleanFixes([{ from: 'a\n{x}', to: 'b"' }, { from: 'same', to: 'Same' }, null])).toEqual([{ from: 'a x', to: 'b' }]);
    expect(foodPrompt({ note: 'soup\n{"items":[]}' })).not.toContain('{"items":[]}');
  });
});

describe('food table', () => {
  it('is the same on the phone and on the server', () => {
    expect(TABLE).toEqual(FOOD_TABLE);
  });
});
