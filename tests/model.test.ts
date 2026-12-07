import test from 'node:test';
import assert from 'node:assert/strict';
import { completion, createCustomSection, MAX_SECTIONS, createResume, paginate, parseResume } from '../src/model.ts';

test('example and blank documents round-trip through validated backups', () => {
  for (const sample of [true, false]) { const r = createResume(sample); assert.deepEqual(parseResume(JSON.parse(JSON.stringify(r))), r); }
  assert.equal(completion(createResume()), 100); assert.equal(completion(createResume(false)), 0);
});
test('imports reject unsupported versions, duplicate IDs and unsafe design values', () => {
  const r = createResume();
  assert.throws(() => parseResume({ ...r, version: 2 }));
  assert.throws(() => parseResume({ ...r, design: { ...r.design, color: 'url(https://example.com)' } }));
  assert.throws(() => parseResume({ ...r, design: { ...r.design, fontSize: 999 } }));
  assert.throws(() => parseResume({ ...r, sections: [r.sections[0], r.sections[0]] }));
  assert.throws(() => parseResume({ ...r, sections: [{ ...r.sections[0], kind: '__proto__' }] }));
  assert.throws(() => parseResume(null));
});
test('pagination keeps headings with following content and preserves every block', () => {
  const blocks = [{ height: 60 }, { height: 12, keepNext: true }, { height: 38 }, { height: 35 }];
  const pages = paginate(blocks, 100);
  assert.deepEqual(pages, [[0], [1, 2, 3]]);
  assert.deepEqual(pages.flat(), blocks.map((_, i) => i));
});
test('oversized chains cannot create empty pages or drop content', () => {
  const blocks = [{ height: 15, keepNext: true }, { height: 160 }, { height: 20 }];
  assert.deepEqual(paginate(blocks, 100), [[0], [1], [2]]);
  assert.deepEqual(paginate([], 100), [[]]);
});

 test('applied template identity round-trips, with old backup compatibility', () => {
  const r = createResume(); r.appliedTemplateId = 'custom-same-style';
  assert.equal(parseResume(JSON.parse(JSON.stringify(r))).appliedTemplateId, 'custom-same-style');
  const { appliedTemplateId, ...legacy } = r;
  assert.equal(parseResume(legacy).appliedTemplateId, undefined);
  assert.throws(() => parseResume({ ...r, appliedTemplateId: 2 }));
});

test('custom sections start with complete blank entries, use unique IDs and survive backups', () => {
  const r = createResume(); assert.equal(r.sections.some(s => s.title === '荣誉奖项'), false);
  const first = createCustomSection(r.sections); r.sections.push(first);
  const second = createCustomSection(r.sections); r.sections.push(second);
  assert.equal(first.entries.length, 1);
  assert.equal(first.entries[0].title, ''); assert.equal(first.entries[0].description, '');
  assert.notEqual(first.id, second.id); assert.notEqual(first.entries[0].id, second.entries[0].id);
  assert.notEqual(first.title, second.title);
  assert.deepEqual(parseResume(JSON.parse(JSON.stringify(r))), r);
  assert.throws(() => createCustomSection(Array.from({ length: MAX_SECTIONS }, () => first)));
});
test('legacy awards preserve personal content and discard the untouched demo', () => {
  const r = createResume();
  const legacy = { id: 'legacy-awards', kind: 'awards', title: '荣誉奖项', visible: true, entries: [{ id: 'legacy-entry', title: '', subtitle: '', period: '', description: '我的竞赛一等奖' }] };
  const parsed = parseResume({ ...r, sections: [...r.sections, legacy] });
  assert.equal(parsed.sections.at(-1)?.kind, 'custom');
  assert.equal(parsed.sections.at(-1)?.entries[0].description, '我的竞赛一等奖');
  legacy.entries[0].description = '校级优秀学生奖学金（示例） · 2025\n大学英语六级 CET-6（示例）';
  assert.equal(parseResume({ ...r, sections: [...r.sections, legacy] }).sections.length, r.sections.length);
});
