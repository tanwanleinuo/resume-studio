import { forwardRef, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { paginate, type Resume } from './model';

type Block = { key: string; content: ReactNode; keepNext?: boolean };
// Bound paragraph height, including pasted text with no explicit newlines, so a paragraph
// cannot be taller than one sheet. Using Unicode code points also preserves emoji.
function chunks(text: string, length = 240): string[] {
  const chars = Array.from(text); const result = [];
  for (let i = 0; i < chars.length; i += length) result.push(chars.slice(i, i + length).join(''));
  return result;
}
function buildBlocks(r: Resume): Block[] {
  const p = r.profile;
  const blocks: Block[] = [{ key: 'profile', content: <header className="resume-profile">
    <div className="resume-name-row"><h1>{p.name || '你的姓名'}</h1><span className="resume-role">{p.role || '求职意向'}</span></div>
    <div className="resume-contacts">{[p.phone, p.email, p.city, p.website].filter(Boolean).map((v, i) => <span key={i}>{v}</span>)}</div>
  </header>, keepNext: !!p.summary.trim() }];
  p.summary.split('\n').filter(t => t.trim()).forEach((line, li) => chunks(line).forEach((part, i) => blocks.push({ key: `summary-${li}-${i}`, content: <p className="resume-summary">{part}</p> })));
  r.sections.filter(s => s.visible).forEach(s => {
    const entries = s.entries.filter(e => [e.title, e.subtitle, e.period, e.description].some(t => t.trim()));
    if (!entries.length) return;
    blocks.push({ key: s.id, content: <h2 className="resume-section-title">{s.title || '未命名模块'}</h2>, keepNext: true });
    entries.forEach(e => {
      if (e.title || e.subtitle || e.period) blocks.push({ key: e.id, content: <div className="resume-entry-heading"><div><h3>{e.title}</h3>{e.subtitle && <p>{e.subtitle}</p>}</div>{e.period && <time>{e.period}</time>}</div>, keepNext: !!e.description.trim() });
      e.description.split('\n').filter(t => t.trim()).forEach((line, li) => chunks(line.replace(/^[•·]\s*/, '')).forEach((part, i) => {
        blocks.push({ key: `${e.id}-${li}-${i}`, content: <div className={`resume-bullet ${i ? 'continued' : ''}`}><span aria-hidden="true">{i ? '' : '•'}</span><p>{part}</p></div> });
      }));
    });
  });
  return blocks;
}
type Props = { resume: Resume; zoom: number; onPages: (count: number) => void; onReady: (ready: boolean) => void };
export const Preview = forwardRef<HTMLDivElement, Props>(function Preview({ resume, zoom, onPages, onReady }, ref) {
  const measureRef = useRef<HTMLDivElement>(null);
  const blocks = useMemo(() => buildBlocks(resume), [resume]);
  const [pages, setPages] = useState<number[][]>([blocks.map((_, i) => i)]);
  const style = { '--resume-color': resume.design.color, '--resume-font-size': `${resume.design.fontSize}px`, '--resume-line-height': resume.design.lineHeight, '--resume-margin': `${resume.design.margin}mm` } as CSSProperties;

  useLayoutEffect(() => {
    const measure = measureRef.current;
    if (!measure) return;
    onReady(false);
    let active = true;
    const calculate = () => {
      if (!active) return;
      const children = Array.from(measure.children) as HTMLElement[];
      // CSS millimeters and the actual body width are shared by measurement, preview and print.
      const maxHeight = (297 - resume.design.margin * 2) * 96 / 25.4 - 22;
      const next = paginate(children.map((el, i) => ({ height: el.getBoundingClientRect().height, keepNext: blocks[i]?.keepNext })), maxHeight);
      setPages(next); onPages(next.length); onReady(true);
    };
    calculate();
    void document.fonts.ready.then(calculate);
    const observer = new ResizeObserver(calculate); observer.observe(measure);
    return () => { active = false; observer.disconnect(); };
  }, [blocks, resume.design, onPages, onReady]);

  return <div ref={ref} className={`resume-document template-${resume.design.template}`} style={style}>
    <div className="measure-sheet" aria-hidden="true"><div className="resume-body" ref={measureRef}>{blocks.map(b => <div className="resume-block" key={b.key}>{b.content}</div>)}</div></div>
    <div className="sheet-stack">
      {pages.map((indices, pi) => <div className="sheet-frame" key={pi} style={{ width: `calc(210mm * ${zoom})`, height: `calc(297mm * ${zoom})` }}>
        <article className="resume-sheet" data-testid="resume-sheet" aria-label={`简历第 ${pi + 1} 页`} style={{ transform: `scale(${zoom})` }}>
          <div className="resume-body">{indices.map(i => blocks[i] && <div className="resume-block" key={blocks[i].key}>{blocks[i].content}</div>)}</div>
          <footer className="resume-page-footer"><span>{resume.profile.name || '我的简历'}</span><span>{pi + 1} / {pages.length}</span></footer>
        </article>
        <div className="sheet-caption">第 {pi + 1} 页 <span>·</span> A4 / 210 × 297 mm</div>
      </div>)}
    </div>
  </div>;
});
