// #V4-2 B3: Focus step text emphasises durations / quantities and never lets raw HTML through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emphasiseStep, dishPhoto } from '../js/views/variant1_view.js';
import { esc } from '../js/ui_helpers.js';
import { RECIPES } from '../js/recipes.js';

const ems = (html) => [...html.matchAll(/<b class="v1-em">(.*?)<\/b>/g)].map((m) => m[1]);

test('emphasiseStep marks durations and quantities in English and Chinese', () => {
  assert.deepEqual(ems(emphasiseStep('Add the rice and stir for 5 minutes.', esc)), ['5 minutes']);
  assert.deepEqual(ems(emphasiseStep('Heat the pan on high with 1 tbsp oil.', esc)), ['1 tbsp']);
  assert.deepEqual(ems(emphasiseStep('Let the eggs set for 30 seconds, then scramble.', esc)), ['30 seconds']);
  assert.deepEqual(ems(emphasiseStep('Scoop 12 balls onto the tray, 5 cm apart.', esc)), ['12 balls', '5 cm']);
  assert.deepEqual(ems(emphasiseStep('Simmer on low for 5 more minutes.', esc)), ['5 more minutes']);
  assert.deepEqual(ems(emphasiseStep('加入米飯，翻炒 5 分鐘。', esc)), ['5 分鐘']);
  assert.deepEqual(ems(emphasiseStep('熟飯 2 碗，200 克牛肉', esc)), ['2 碗', '200 克']);
  assert.deepEqual(ems(emphasiseStep('Season to taste and serve.', esc)), []);
});

test('emphasiseStep escapes everything (no raw HTML injection) and keeps the text', () => {
  const html = emphasiseStep('<img src=x onerror=alert(1)> 5 minutes & "2 bowls"', esc);
  assert.ok(!/<img/i.test(html));
  assert.equal(html.replace(/<\/?b[^>]*>/g, ''), esc('<img src=x onerror=alert(1)> 5 minutes & "2 bowls"'));
  for (const r of RECIPES) for (const s of r.steps) for (const t of [s.text, s.textZh]) {
    assert.equal(emphasiseStep(t, esc).replace(/<\/?b[^>]*>/g, ''), esc(t), t);
  }
});

test('#V6 dishPhoto renders an escaped eager <img> with the localised alt and no inline handler', () => {
  for (const r of RECIPES) {
    const html = dishPhoto({ ...r, name: r.nameZh }, esc);
    assert.match(html, /^<img class="v1-dish-photo" /);
    assert.ok(html.includes(`src="${r.photo}"`) && html.includes(`alt="${r.nameZh}"`), r.id);
    assert.match(html, /loading="eager" decoding="async"/);
    assert.ok(html.includes(`data-dish="${r.id}"`));
  }
  const evil = dishPhoto({ id: 'x"y', photo: 'a.jpg" onerror="alert(1)', name: '<b>"&' }, esc);
  const attrNames = evil.replace(/"[^"]*"/g, '""'); // quoted values removed: only real attribute names remain
  assert.doesNotMatch(attrNames, /onerror/i);
  assert.deepEqual(attrNames.match(/\s[a-z-]+(?==)/g), [' class', ' src', ' alt', ' loading', ' decoding', ' data-dish']);
  assert.ok(evil.includes('alt="&lt;b&gt;&quot;&amp;"'), evil);
  assert.equal((evil.match(/"/g) || []).length % 2, 0);
});

test('every timed step emphasises its duration in both languages', () => {
  for (const r of RECIPES) for (const s of r.steps) {
    if (!s.timerSec) continue;
    assert.ok(ems(emphasiseStep(s.text, esc)).length >= 1, s.text);
    assert.ok(ems(emphasiseStep(s.textZh, esc)).length >= 1, s.textZh);
  }
});
