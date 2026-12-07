import { useRef, useState, type CSSProperties } from 'react';
import { openBackup, pickerCancelled, saveBackup, vaultSupported, type VaultDirectory } from './resumeVault';
import { ArrowLeft, Check, Copy, Download, Edit3, Plus, Save, Trash2, Upload } from 'lucide-react';
import { BUILTIN_TEMPLATES, parseTemplates, type Design, type SavedTemplate } from './templates';
import { uid } from './model';

type Draft = SavedTemplate & { existing: boolean };
type Props = { vault: VaultDirectory | null; vaultReady: boolean; design: Design; appliedTemplateId?: string; templates: SavedTemplate[]; error: string; onSave: (templates: SavedTemplate[]) => boolean; onApply: (design: Design, templateId: string) => void; startNew: boolean; onStartHandled: () => void };
export default function TemplateCenter({ vault, vaultReady, design, appliedTemplateId, templates, error, onSave, onApply, startNew, onStartHandled }: Props) {
  const createDraft = (): Draft => ({ id: 'custom-' + uid(), name: '', description: '', design: { ...design }, existing: false });
  const [draft, setDraft] = useState<Draft | null>(() => startNew ? createDraft() : null);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<SavedTemplate[] | null>(null);
  const all = [...BUILTIN_TEMPLATES, ...templates];
  const edit = (t: SavedTemplate, existing: boolean) => { setDraft({ ...t, design: { ...t.design }, id: existing ? t.id : 'custom-' + uid(), name: existing ? t.name : t.name + ' · 我的版本', existing }); setMessage(''); };
  const add = () => { setDraft(createDraft()); setMessage(''); onStartHandled(); };
  const save = (apply: boolean) => {
    if (!draft) return;
    if (!draft.name.trim()) { setMessage('请填写模板名称。'); return; }
    if (!draft.existing && templates.length >= 40) { setMessage('最多保存 40 个自建模板，请先删除不需要的模板。'); return; }
    const { existing, ...value } = draft;
    const template = { ...value, name: value.name.trim(), design: { ...value.design } };
    const next = existing ? templates.map(t => t.id === template.id ? template : t) : [...templates, template];
    if (onSave(next)) {
      if (apply) onApply(template.design, template.id);
      setDraft(null); setMessage(apply ? '模板已保存，并应用到当前简历。' : '模板已保存。当前简历没有改变。'); onStartHandled();
    }
  };
  const importLibrary = async (file: File) => {
    try { if (file.size > 256 * 1024) throw new Error(); setImported(parseTemplates(JSON.parse(await file.text()))); setMessage(''); }
    catch { setMessage('模板文件无效，请选择“备份我的模板”生成的 JSON 文件。'); }
  };
  const startLibraryImport = async () => {
    if (!vault) { fileInput.current?.click(); return; }
    if (!vaultSupported()) { setMessage('当前窗口不支持简历仓库，请在 Edge / Chrome 中导入模板库。'); return; }
    setBusy(true);
    try { const file = await openBackup(vault); if (file) await importLibrary(file); }
    catch (error) { if (!pickerCancelled(error)) setMessage('无法打开模板文件，请检查简历仓库设置后重试。'); }
    finally { setBusy(false); }
  };
  const exportLibrary = async () => {
    const blob = new Blob([JSON.stringify(templates, null, 2)], { type: 'application/json' });
    if (vault) {
      if (!vaultSupported()) { setMessage('当前窗口不支持简历仓库，请在 Edge / Chrome 中备份模板库。'); return; }
      setBusy(true);
      try { await saveBackup(vault, '简历工坊-自建模板库.json', blob); setMessage('模板库已保存。'); }
      catch (error) { if (!pickerCancelled(error)) setMessage('模板库保存未完成，请检查简历仓库设置后重试。'); }
      finally { setBusy(false); }
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = '简历工坊-自建模板库.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <>
    <div className="editor-heading"><span className="eyebrow">A STYLE THAT FITS YOU</span><h1>{draft ? draft.existing ? '调整自建模板' : '添加我的模板' : '好内容，好呈现'}<span className="heading-dot">.</span></h1><p>{draft ? '保存的是样式，不包含姓名、经历等个人内容。' : '选择模板会应用它保存的样式，简历文字保持不变。'}</p></div>
    {error && <div className="warning-banner" role="alert">{error}</div>}
    {message && <div className="info-banner" role="status">{message}</div>}
    {draft ? <div className="template-builder">
      <button className="template-back" onClick={() => { setDraft(null); setMessage(''); onStartHandled(); }}><ArrowLeft size={15} />返回模板中心</button>
      <label className="field"><span>模板名称</span><input aria-label="模板名称" maxLength={40} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="例如：我的绿色技术简历" /></label>
      <label className="field"><span>模板说明（选填）</span><input aria-label="模板说明" maxLength={120} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} placeholder="适合什么岗位或风格" /></label>
      <label className="field"><span>基础版式</span><select aria-label="模板基础版式" value={draft.design.template} onChange={e => setDraft({ ...draft, design: { ...draft.design, template: e.target.value as Design['template'] } })}><option value="modern">清序 · 左对齐</option><option value="classic">墨简 · 居中标题</option></select></label>
      <label className="template-color-field">模板主题色<input aria-label="模板主题色" type="color" value={draft.design.color} onChange={e => setDraft({ ...draft, design: { ...draft.design, color: e.target.value } })} /><code>{draft.design.color}</code></label>
      {([{ key: 'fontSize', label: '模板字号', min: 10, max: 15, step: .5, unit: 'px' }, { key: 'lineHeight', label: '模板行距', min: 1.3, max: 2, step: .05, unit: '倍' }, { key: 'margin', label: '模板边距', min: 10, max: 25, step: 1, unit: 'mm' }] as const).map(c => <label className="slider-field" key={c.key}><span>{c.label}<output>{Number(draft.design[c.key].toFixed(2))} <small>{c.unit}</small></output></span><input aria-label={c.label} type="range" min={c.min} max={c.max} step={c.step} value={draft.design[c.key]} onChange={e => setDraft({ ...draft, design: { ...draft.design, [c.key]: Number(e.target.value) } })} /></label>)}
      <div className="template-draft-preview" style={{ borderColor: draft.design.color, color: draft.design.color, textAlign: draft.design.template === 'classic' ? 'center' : 'left' }}><strong>你的姓名</strong><p>求职意向 · 联系方式</p><h3 style={{ borderColor: draft.design.color }}>项目经历</h3><p style={{ fontSize: draft.design.fontSize, lineHeight: draft.design.lineHeight }}>这里展示样式示意。保存并应用后，可在右侧查看完整的 A4 简历。</p></div>
      <div className="template-explanation">调整此处只修改待保存的模板。点击“保存并应用”才会同时改变当前简历的样式。内置模板始终保留原样。</div>
      <div className="template-save-actions"><button className="plain-button" onClick={() => save(false)}><Save size={15} />仅保存模板</button><button className="primary-button" onClick={() => save(true)}><Check size={15} />保存并应用</button></div>
    </div> : <>
      <button className="add-template-button" onClick={add} disabled={templates.length >= 40}><Plus size={19} /><span>添加模板<small>以当前简历样式为起点，保存我的设计</small></span></button>
      <div className="template-rule">“排版设置”只改当前简历。要修改已存模板，请点卡片下方的“调整模板”。</div>
      <div className="template-list">{all.map(t => {
        const builtin = t.id.startsWith('builtin-');
        const chosen = appliedTemplateId === t.id;
        return <div className={`template-card ${chosen ? 'chosen' : ''}`} key={t.id} data-template-id={t.id}>
          <button className="template-apply" aria-label={`应用模板 ${t.name}`} aria-pressed={chosen} onClick={() => { onApply({ ...t.design }, t.id); setMessage('已应用“' + t.name + '”的样式，简历文字保持不变。'); }}>
            <div className="template-art"><div className={`mini-page ${t.design.template === 'classic' ? 'classic' : ''}`} style={{ '--mini-color': t.design.color } as CSSProperties}><div className="mini-name" /><div className="mini-contact" />{[0,1,2].map(i => <div className="mini-section" key={i}><div className="mini-heading" /><div className="mini-line" /><div className="mini-line" /><div className="mini-line short" /></div>)}</div><span className="template-tag">{builtin ? '内置模板' : '我的模板'}</span>{chosen && <span className="template-check"><Check size={15} /></span>}</div>
            <div className="template-description"><h2>{t.name}</h2><p>{t.description || '我的专属简历样式'}</p><small>{t.design.fontSize} px · 行距 {t.design.lineHeight} · 边距 {t.design.margin} mm</small><span className="template-apply-label">{chosen ? '当前使用 · 点击重新应用' : '应用模板'}</span></div>
          </button>
          <div className="template-card-actions"><button onClick={() => edit(t, !builtin)}><Edit3 size={13} />{builtin ? '复制并调整' : '调整模板'}</button>{!builtin && <><button aria-label={`复制模板 ${t.name}`} onClick={() => edit(t, false)}><Copy size={13} /></button><button aria-label={`删除模板 ${t.name}`} onClick={() => setDeleting(t.id)}><Trash2 size={13} /></button></>}</div>
          {deleting === t.id && <div className="template-delete-confirm"><p>删除“{t.name}”？当前简历保持原样。</p><button onClick={() => setDeleting(null)}>取消</button><button onClick={() => { if (onSave(templates.filter(v => v.id !== t.id))) { setDeleting(null); setMessage('模板已删除，当前简历保持原样。'); } }}>确认删除模板</button></div>}
        </div>;
      })}</div>
      <div className="template-library-actions"><button disabled={!templates.length || !vaultReady || busy} onClick={() => void exportLibrary()}><Download size={14} />备份我的模板</button><button disabled={!vaultReady || busy} onClick={() => void startLibraryImport()}><Upload size={14} />导入模板库</button><input ref={fileInput} type="file" accept=".json,application/json" aria-label="导入模板库" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void importLibrary(file); }} /></div>
      {imported && <div className="info-banner template-import-confirm"><p>导入将替换现有自建模板库，共 {imported.length} 个模板。当前简历不变，建议先备份现有模板。</p><button onClick={() => setImported(null)}>取消</button><button onClick={() => { if (onSave(imported)) { setImported(null); setMessage('模板库已导入，当前简历保持原样。'); } }}>确认导入模板库</button></div>}
      <div className="template-explanation">自建模板保存在当前浏览器，可备份到电脑。支持在清序、墨简两种基础版式上调整样式，暂不支持自由拖动页面元素。</div>
    </>}
  </>;
}
