export type SectionKind = 'education' | 'experience' | 'projects' | 'skills' | 'custom';
export type Entry = { id: string; title: string; subtitle: string; period: string; description: string };
export type Section = { id: string; kind: SectionKind; title: string; visible: boolean; entries: Entry[] };
export type Resume = {
  version: 1; title: string; updatedAt: string; appliedTemplateId?: string;
  profile: { name: string; role: string; phone: string; email: string; city: string; website: string; summary: string };
  sections: Section[];
  design: { template: 'modern' | 'classic'; color: string; fontSize: number; lineHeight: number; margin: number };
};
export const STORAGE_KEY = 'resume-studio:v1';
export const uid = () => crypto.randomUUID();
export const sectionNames: Record<SectionKind, string> = { education: '教育背景', experience: '实习经历', projects: '项目经历', skills: '专业技能', custom: '自定义模块' };
export function createEntry(): Entry { return { id: uid(), title: '', subtitle: '', period: '', description: '' }; }
export const MAX_SECTIONS = 20;
export function createCustomSection(sections: Section[]): Section {
  if (sections.length >= MAX_SECTIONS) throw new Error('最多添加 20 个内容模块。');
  let index = 1;
  while (sections.some(s => s.title === '自定义模块 ' + index)) index++;
  return { id: uid(), kind: 'custom', title: '自定义模块 ' + index, visible: true, entries: [createEntry()] };
}
export function createResume(sample = true): Resume {
  return {
    version: 1, appliedTemplateId: 'builtin-modern', title: sample ? '前端开发实习 · 示例简历' : '我的新简历', updatedAt: new Date().toISOString(),
    profile: sample ? {
      name: '林予安', role: '前端开发实习生', phone: '138 0000 0000', email: 'y u a n@example.com'.replaceAll(' ', ''), city: '武汉', website: 'github.com/your-name',
      summary: '计算机科学与技术专业大三在读，热爱将想法转化为清晰、易用的 Web 产品。关注用户体验与工程质量，期待在真实项目中持续成长。'
    } : { name: '', role: '', phone: '', email: '', city: '', website: '', summary: '' },
    sections: [
      { id: uid(), kind: 'education', title: '教育背景', visible: true, entries: [sample ? { id: uid(), title: '华中师范大学', subtitle: '计算机科学与技术 · 本科', period: '2024.09 — 2028.06', description: '主修课程：Web 程序设计、数据结构、计算机网络、数据库系统、操作系统\n学业表现：GPA 3.7 / 4.0（示例，请替换为真实信息）' } : createEntry()] },
      { id: uid(), kind: 'projects', title: '项目经历', visible: true, entries: sample ? [
        { id: uid(), title: '简历工坊 · 实时排版与导出工具', subtitle: '独立开发 / React · TypeScript · CSS', period: '2026.10 — 2026.12', description: '基于 React 构建可视化简历编辑器，实现内容编辑、模板切换及样式配置，编辑结果实时同步至 A4 预览。\n设计统一的简历数据结构，实现内容与模板分离，支持模块拖拽排序、自动保存与 JSON 备份恢复。\n通过测量内容高度完成分页，结合打印样式输出文字可选择的 PDF，兼顾预览与打印体验。' },
        { id: uid(), title: '校园活动发现页', subtitle: '课程练习 / JavaScript · HTML · CSS', period: '2026.04 — 2026.06', description: '完成活动列表、分类筛选、关键词搜索和收藏功能，使用浏览器存储保留个人收藏。\n采用响应式布局适配桌面和移动端，完善空状态、表单校验与键盘操作体验。' }
      ] : [createEntry()] },
      { id: uid(), kind: 'experience', title: '实习经历', visible: false, entries: [createEntry()] },
      { id: uid(), kind: 'skills', title: '专业技能', visible: true, entries: [sample ? { id: uid(), title: '', subtitle: '', period: '', description: '前端基础：熟悉 HTML5、CSS3、JavaScript，能够实现响应式页面与常见交互。\n框架与工具：掌握 React 基础，了解组件化、Hooks 与状态管理；使用 Git 进行版本管理。\n工程实践：了解 TypeScript、Vite、接口请求及浏览器调试，重视可读性与用户体验。' } : createEntry()] },
    ], design: { template: 'modern', color: '#526783', fontSize: 12, lineHeight: 1.65, margin: 17 }
  };
}

// Only accept our versioned, bounded document schema. Never merge arbitrary imported properties.
export function parseResume(input: unknown): Resume {
  const fail = (): never => { throw new Error('备份格式不正确，请选择由简历工坊导出的 JSON 文件。'); };
  const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : fail();
  const str = (v: unknown, max = 12000): string => typeof v === 'string' && v.length <= max ? v : fail();
  const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail();
  const r = obj(input), p = obj(r.profile), d = obj(r.design);
  if (r.version !== 1 || !Array.isArray(r.sections) || r.sections.length > MAX_SECTIONS) fail();
  if (d.template !== 'modern' && d.template !== 'classic') fail();
  if (typeof d.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(d.color)) fail();
  if (r.appliedTemplateId !== undefined && (typeof r.appliedTemplateId !== 'string' || r.appliedTemplateId.length > 100 || !/^(builtin-(modern|classic)|custom-.+)$/.test(r.appliedTemplateId))) fail();
  const used = new Set<string>();
  const id = (v: unknown) => { const value = str(v, 100); if (!value || used.has(value)) fail(); used.add(value); return value; };
  return {
    version: 1, ...(r.appliedTemplateId !== undefined ? { appliedTemplateId: r.appliedTemplateId as string } : {}), title: str(r.title, 160), updatedAt: str(r.updatedAt, 100),
    profile: { name: str(p.name, 100), role: str(p.role, 200), phone: str(p.phone, 100), email: str(p.email, 200), city: str(p.city, 100), website: str(p.website, 500), summary: str(p.summary) },
    design: { template: d.template as 'modern' | 'classic', color: d.color as string, fontSize: num(d.fontSize, 10, 15), lineHeight: num(d.lineHeight, 1.3, 2), margin: num(d.margin, 10, 25) },
    sections: (r.sections as unknown[]).map(raw => {
      const s = obj(raw);
      if (typeof s.kind !== 'string' || (!Object.hasOwn(sectionNames, s.kind) && s.kind !== 'awards') || typeof s.visible !== 'boolean' || !Array.isArray(s.entries) || s.entries.length > 50) fail();
      return { id: id(s.id), kind: (s.kind === 'awards' ? 'custom' : s.kind) as SectionKind, title: str(s.title, 100), visible: s.visible as boolean,
        entries: (s.entries as unknown[]).map(rawEntry => { const e = obj(rawEntry); return { id: id(e.id), title: str(e.title, 500), subtitle: str(e.subtitle, 500), period: str(e.period, 200), description: str(e.description) }; }) };
    }).filter((section, index) => {
      const original = (r.sections as Record<string, unknown>[])[index];
      if (original.kind !== 'awards') return true;
      // Remove only the untouched, shipped demo. Personal awards remain as custom content.
      return !(section.title === '荣誉奖项' && section.entries.length === 1 && section.entries[0].title === '' && section.entries[0].subtitle === '' && section.entries[0].period === '' && section.entries[0].description === '校级优秀学生奖学金（示例） · 2025\n大学英语六级 CET-6（示例）');
    })
  };
}

export type MeasuredBlock = { height: number; keepNext?: boolean };
export function paginate(blocks: MeasuredBlock[], maxHeight: number): number[][] {
  const pages: number[][] = []; let page: number[] = [], used = 0;
  blocks.forEach((block, i) => {
    let group = block.height, j = i;
    while (blocks[j]?.keepNext && j + 1 < blocks.length) { j++; group += blocks[j].height; }
    if (page.length && used + (group <= maxHeight ? group : block.height) > maxHeight + .5) { pages.push(page); page = []; used = 0; }
    page.push(i); used += block.height;
  });
  if (page.length) pages.push(page);
  return pages.length ? pages : [[]];
}
export function completion(r: Resume) {
  const checks = [!!r.profile.name.trim(), !!r.profile.role.trim(), !!(r.profile.phone.trim() || r.profile.email.trim()),
    r.sections.some(s => s.visible && s.kind === 'education' && s.entries.some(e => e.title.trim())),
    r.sections.some(s => s.visible && s.kind === 'projects' && s.entries.some(e => e.title.trim() && e.description.trim())),
    r.sections.some(s => s.visible && s.kind === 'skills' && s.entries.some(e => e.description.trim()))];
  return Math.round(checks.filter(Boolean).length / checks.length * 100);
}
