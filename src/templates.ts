import { createResume, parseResume, type Resume } from './model';

export type Design = Resume['design'];
export type SavedTemplate = { id: string; name: string; description: string; design: Design };
export const TEMPLATE_KEY = 'resume-studio:templates:v1';
export const BUILTIN_TEMPLATES: SavedTemplate[] = [
  { id: 'builtin-modern', name: '清序', description: '技术实习 · 清晰层级与克制留白', design: { template: 'modern', color: '#526783', fontSize: 12, lineHeight: 1.65, margin: 17 } },
  { id: 'builtin-classic', name: '墨简', description: '简洁通用 · 经典中轴与细线分隔', design: { template: 'classic', color: '#526783', fontSize: 12, lineHeight: 1.65, margin: 17 } },
];
export function sameDesign(a: Design, b: Design): boolean {
  return a.template === b.template && a.color.toLowerCase() === b.color.toLowerCase() && a.fontSize === b.fontSize && a.lineHeight === b.lineHeight && a.margin === b.margin;
}
export function parseTemplates(input: unknown): SavedTemplate[] {
  if (!Array.isArray(input) || input.length > 40) throw new Error('模板库格式不正确。');
  const ids = new Set<string>();
  const seed = createResume(false);
  return input.map(value => {
    if (!value || typeof value !== 'object') throw new Error('模板库格式不正确。');
    const t = value as Record<string, unknown>;
    if (typeof t.id !== 'string' || !t.id.startsWith('custom-') || t.id.length > 100 || ids.has(t.id) || typeof t.name !== 'string' || !t.name.trim() || t.name.length > 40 || typeof t.description !== 'string' || t.description.length > 120) throw new Error('模板库格式不正确。');
    ids.add(t.id);
    return { id: t.id, name: t.name.trim(), description: t.description, design: parseResume({ ...seed, design: t.design }).design };
  });
}
