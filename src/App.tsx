import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactNode } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowRight, ArrowUp, BriefcaseBusiness, Check, CheckCheck, ChevronDown, ChevronRight, CircleHelp, Code2, Copy, Download, Ellipsis, Eye, EyeOff, FileDown, FileJson, FilePlus2, FileText, GraduationCap, GripVertical, LayoutTemplate, Maximize2, Minus, PanelLeftClose, PanelLeftOpen, Plus, Redo2, RotateCcw, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Undo2, Upload, UserRound, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { completion, createCustomSection, MAX_SECTIONS, createEntry, createResume, parseResume, STORAGE_KEY, uid, type Entry, type Resume, type Section, type SectionKind } from './model';
import { Preview } from './Preview';
import TemplateCenter from './TemplateCenter';
import { BUILTIN_TEMPLATES, parseTemplates, sameDesign, TEMPLATE_KEY, type SavedTemplate } from './templates';
import { chooseVault, loadVault, openBackup, pickerCancelled, saveBackup, storeVault, vaultSupported, type VaultDirectory } from './resumeVault';

const icons: Record<SectionKind, LucideIcon> = { education: GraduationCap, experience: BriefcaseBusiness, projects: Code2, skills: Sparkles, custom: FileText };
const palette = ['#526783', '#202e46', '#387b70', '#805a79', '#ae754a', '#343434'];
type Mode = 'content' | 'templates' | 'design';
type DialogState = 'export' | 'new' | 'sample' | 'help' | 'import' | 'vault' | 'delete-section' | null;
type History = { past: Resume[]; present: Resume; future: Resume[] };

function initialData(): { resume: Resume; error: string } {
  try { const raw = localStorage.getItem(STORAGE_KEY); return { resume: raw ? parseResume(JSON.parse(raw)) : createResume(), error: '' }; }
  catch { return { resume: createResume(), error: '原有本地数据无法读取，已显示示例。原始数据暂时保留；编辑后会保存新内容，建议先导入有效备份。' }; }
}
function Field({ label, value, onChange, placeholder, rows, hint, type = 'text', maxLength = 12000 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; hint?: string; type?: string; maxLength?: number }) {
  return <label className="field"><span>{label}</span>{rows ? <textarea value={value} rows={rows} maxLength={maxLength} onChange={e => onChange(e.target.value)} placeholder={placeholder} /> : <input value={value} type={type} maxLength={maxLength} onChange={e => onChange(e.target.value)} placeholder={placeholder} />}{hint && <small>{hint}</small>}</label>;
}
function IconButton({ label, children, onClick, disabled, className = '' }: { label: string; children: ReactNode; onClick: () => void; disabled?: boolean; className?: string }) {
  return <button type="button" className={`icon-button ${className}`} title={label} aria-label={label} onClick={onClick} disabled={disabled}>{children}</button>;
}
function SortableSection({ section, active, index, total, select, toggle, move }: { section: Section; active: boolean; index: number; total: number; select: () => void; toggle: () => void; move: (offset: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: section.id });
  const Icon = icons[section.kind];
  return <div ref={setNodeRef} className={`section-nav-item ${active ? 'selected' : ''} ${!section.visible ? 'is-hidden' : ''} ${isDragging ? 'dragging' : ''}`} style={{ transform: CSS.Transform.toString(transform), transition }}>
    <button className="drag-handle" {...attributes} {...listeners} aria-label={`拖动${section.title}排序`} title="拖拽排序，也可按空格后使用方向键"><GripVertical size={14} /></button>
    <button className="section-select" onClick={select}><Icon size={17} /><span>{section.title || '未命名模块'}</span></button>
    <div className="section-order"><IconButton label={`上移${section.title}`} disabled={index === 0} onClick={() => move(-1)}><ArrowUp size={12} /></IconButton><IconButton label={`下移${section.title}`} disabled={index === total - 1} onClick={() => move(1)}><ArrowDown size={12} /></IconButton></div>
    <IconButton label={`${section.visible ? '隐藏' : '显示'}${section.title}`} onClick={toggle}>{section.visible ? <Eye size={14} /> : <EyeOff size={14} />}</IconButton>
  </div>;
}
function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="modal" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === ref.current) close(); }}><div className="modal-heading"><h2>{title}</h2><IconButton label="关闭对话框" onClick={close}><X size={19} /></IconButton></div>{children}</dialog>;
}

export default function App() {
  const [initial] = useState(initialData);
  const [history, setHistory] = useState<History>({ past: [], present: initial.resume, future: [] });
  const resume = history.present;
  const [mode, setMode] = useState<Mode>('content');
  const [initialTemplates] = useState(() => { try { const raw = localStorage.getItem(TEMPLATE_KEY); return { templates: raw ? parseTemplates(JSON.parse(raw)) : [], error: '' }; } catch { return { templates: [] as SavedTemplate[], error: '原有模板库无法读取，原始数据暂时保留。可导入有效模板库恢复，保存或导入新模板库会替换原始数据。' }; } });
  const [templateError, setTemplateError] = useState(initialTemplates.error);
  const [templates, setTemplates] = useState<SavedTemplate[]>(initialTemplates.templates);
  const [startNewTemplate, setStartNewTemplate] = useState(false);
  const saveTemplates = (next: SavedTemplate[]) => { try { const validated = parseTemplates(next); localStorage.setItem(TEMPLATE_KEY, JSON.stringify(validated)); setTemplates(validated); setTemplateError(''); return true; } catch { setTemplateError('模板保存失败，请备份现有模板，检查浏览器存储空间后重试。'); return false; } };
  const currentTemplate = resume.appliedTemplateId ? [...BUILTIN_TEMPLATES, ...templates].find(t => t.id === resume.appliedTemplateId) : BUILTIN_TEMPLATES.find(t => sameDesign(t.design, resume.design));
  const [activeSection, setActiveSection] = useState('profile');
  const [saveStatus, setSaveStatus] = useState(initial.error ? 'error' : 'saved');
  const [storageError, setStorageError] = useState(initial.error);
  const [toast, setToast] = useState('');
  const [deleteSectionId, setDeleteSectionId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [menu, setMenu] = useState(false);
  const [previewOnly, setPreviewOnly] = useState(false);
  const [pages, setPages] = useState(1);
  const [layoutReady, setLayoutReady] = useState(false);
  const [fit, setFit] = useState(true);
  const [zoom, setZoom] = useState(.74);
  const [fitZoom, setFitZoom] = useState(.74);
  const [pendingImport, setPendingImport] = useState<Resume | null>(null);
  const [importError, setImportError] = useState('');
  const [vault, setVault] = useState<VaultDirectory | null>(null);
  const [vaultReady, setVaultReady] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  useEffect(() => { let active = true; loadVault().then(value => { if (active) setVault(value); }).catch(() => { if (active) setVaultError('无法读取目录设置，请重新选择文件夹。'); }).finally(() => { if (active) setVaultReady(true); }); return () => { active = false; }; }, []);
  const previewArea = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const editGroup = useRef({ key: '', time: 0 });
  const changed = useRef(false);
  const latest = useRef(resume); latest.current = resume;
  const menuRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 7 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const update = useCallback((fn: (r: Resume) => Resume, key = '') => {
    const now = Date.now();
    const group = key && editGroup.current.key === key && now - editGroup.current.time < 800;
    editGroup.current = { key, time: now }; changed.current = true;
    setHistory(h => ({ past: group ? h.past : [...h.past, h.present].slice(-80), present: { ...fn(h.present), updatedAt: new Date().toISOString() }, future: [] }));
  }, []);
  const undo = useCallback(() => { changed.current = true; editGroup.current.key = ''; setHistory(h => h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h); }, []);
  const redo = useCallback(() => { changed.current = true; editGroup.current.key = ''; setHistory(h => h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h); }, []);
  const notify = (text: string) => setToast(text);

  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 3600); return () => clearTimeout(id); }, [toast]);
  useEffect(() => {
    if (initial.error && !changed.current) return;
    setSaveStatus('saving');
    const id = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(resume)); setSaveStatus('saved'); setStorageError(''); }
      catch { setSaveStatus('error'); setStorageError('浏览器未能保存，请立即导出 JSON 备份，避免刷新后丢失。'); }
    }, 500);
    return () => clearTimeout(id);
  }, [resume, initial.error]);
  useEffect(() => {
    const save = () => { if (!changed.current && initial.error) return; try { localStorage.setItem(STORAGE_KEY, JSON.stringify(latest.current)); } catch { /* The visible save status reports quota failures. */ } };
    window.addEventListener('pagehide', save); return () => window.removeEventListener('pagehide', save);
  }, [initial.error]);
  useEffect(() => {
    const area = previewArea.current; if (!area) return;
    const observer = new ResizeObserver(() => setFitZoom(Math.max(.2, Math.min(.95, (area.clientWidth - 64) / (210 * 96 / 25.4)))));
    observer.observe(area); return () => observer.disconnect();
  }, [previewOnly]);
  useEffect(() => {
    if (!menu) return;
    const click = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('click', click); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', key); };
  }, [menu]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest('input, textarea, [contenteditable="true"], dialog')) return;
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [undo, redo]);

  const changeProfile = (key: keyof Resume['profile'], value: string) => update(r => ({ ...r, profile: { ...r.profile, [key]: value } }), `profile-${key}`);
  const changeDesign = (patch: Partial<Resume['design']>) => update(r => ({ ...r, design: { ...r.design, ...patch } }), `design-${Object.keys(patch)[0]}`);
  const changeSection = (id: string, fn: (s: Section) => Section, key = '') => update(r => ({ ...r, sections: r.sections.map(s => s.id === id ? fn(s) : s) }), key);
  const changeEntry = (sid: string, eid: string, key: keyof Entry, value: string) => changeSection(sid, s => ({ ...s, entries: s.entries.map(e => e.id === eid ? { ...e, [key]: value } : e) }), `${eid}-${key}`);
  const moveSection = (id: string, offset: number) => update(r => { const i = r.sections.findIndex(s => s.id === id); return { ...r, sections: arrayMove(r.sections, i, Math.max(0, Math.min(r.sections.length - 1, i + offset))) }; });
  const onDragEnd = ({ active, over }: DragEndEvent) => { if (over && active.id !== over.id) update(r => ({ ...r, sections: arrayMove(r.sections, r.sections.findIndex(s => s.id === active.id), r.sections.findIndex(s => s.id === over.id)) })); };
  const addCustomSection = () => {
    if (resume.sections.length >= MAX_SECTIONS) { notify('最多添加 20 个内容模块，请先删除不需要的自定义模块'); return; }
    const section = createCustomSection(resume.sections);
    update(r => ({ ...r, sections: [...r.sections, section] }));
    setActiveSection(section.id); setMode('content'); setPreviewOnly(false);
    notify('已创建自定义模块，可以改名为竞赛、科研、奖项等');
  };
  const configureVault = async () => {
    try {
      const selected = await chooseVault(vault);
      setVault(selected); setVaultError('');
      try { await storeVault(selected); notify('已记住“' + selected.name + '”，以后导入导出优先打开此文件夹'); }
      catch { setVaultError('本次已选择，但浏览器未能记住此目录。下次打开网站请重新选择。'); }
    } catch (error) { if (!pickerCancelled(error)) setVaultError('未能选择目录。请在 Edge 或 Chrome 的独立窗口中打开本机网站后重试。'); }
  };
  const clearVault = async () => {
    try { await storeVault(null); setVault(null); setVaultError(''); notify('已恢复浏览器默认导入导出位置'); }
    catch { setVaultError('未能清除目录设置，请重试。'); }
  };
  const backup = async () => {
    if (fileBusy || !vaultReady) return;
    const blob = new Blob([JSON.stringify(resume, null, 2)], { type: 'application/json;charset=utf-8' });
    const filename = (resume.title.replace(/[\\/:*?"<>|]/g, '_') || '我的简历') + '.json';
    if (vault) {
      if (!vaultSupported()) { setVaultError('当前窗口不支持已设置的目录，请使用 Edge / Chrome 独立窗口，或清除目录设置后使用普通下载。'); setDialog('vault'); return; }
      setFileBusy(true);
      try { await saveBackup(vault, filename, blob); notify('备份已保存至你在保存窗口确认的位置'); }
      catch (error) { if (!pickerCancelled(error)) { setVaultError('保存未完成。目录可能已移动或权限已失效，请重新选择文件夹后重试。'); setDialog('vault'); } }
      finally { setFileBusy(false); }
      return;
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify('备份已下载，可在更多菜单中重新导入');
  };
  const readImport = async (file: File) => {
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('文件过大，请选择 2 MB 以内的简历工坊 JSON 备份。');
      const parsed = parseResume(JSON.parse(await file.text())); setPendingImport(parsed); setImportError(''); setDialog('import');
    } catch (error) { setImportError(error instanceof SyntaxError ? '文件不是有效的 JSON，请选择简历工坊导出的备份。' : (error as Error).message); setPendingImport(null); setDialog('import'); }
  };
  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (file) await readImport(file);
  };
  const startImport = async () => {
    if (fileBusy || !vaultReady) return;
    if (!vault) { fileInput.current?.click(); return; }
    if (!vaultSupported()) { setVaultError('当前窗口不支持目录选择，请使用 Edge / Chrome 独立窗口，或清除目录设置后使用普通导入。'); setDialog('vault'); return; }
    setFileBusy(true);
    try { const file = await openBackup(vault); if (file) await readImport(file); }
    catch (error) { if (!pickerCancelled(error)) { setVaultError('打开未完成。请检查文件夹位置，重新选择简历仓库后重试。'); setDialog('vault'); } }
    finally { setFileBusy(false); }
  };
  const replace = (next: Resume) => { update(() => next); setActiveSection('profile'); setMode('content'); setDialog(null); notify('已载入，仍可通过撤销恢复之前的内容'); };
  const currentSection = resume.sections.find(s => s.id === activeSection);
  const completeness = completion(resume);
  const liveZoom = fit ? fitZoom : zoom;
  const selectSection = (id: string) => { setActiveSection(id); setMode('content'); setPreviewOnly(false); };
  const print = () => { setDialog(null); document.title = `${resume.profile.name || '我的简历'}-${resume.profile.role || '个人简历'}`; requestAnimationFrame(() => { window.print(); document.title = '简历工坊 · 为下一站做好准备'; }); };

  return <div className={`app ${previewOnly ? 'preview-only' : ''}`}>
    <header className="app-header">
      <a className="brand" href="#" aria-label="简历工坊首页" onClick={e => { e.preventDefault(); setPreviewOnly(false); setMode('content'); }}><span className="brand-mark"><FileText size={23} strokeWidth={1.6} /></span><span>简历工坊<small>RESUME STUDIO</small></span></a>
      <div className="header-document"><span className="header-divider" /><FileText size={15} /><input aria-label="简历名称" value={resume.title} maxLength={160} onChange={e => update(r => ({ ...r, title: e.target.value }), 'title')} /><span className="document-badge">个人工作区</span></div>
      <div className="header-actions"><span className={`save-status ${saveStatus}`} role="status">{saveStatus === 'saved' ? <CheckCheck size={15} /> : saveStatus === 'error' ? <EyeOff size={15} /> : <RotateCcw size={14} />}{saveStatus === 'saved' ? '已自动保存' : saveStatus === 'error' ? '保存异常' : '保存中…'}</span><IconButton label="使用帮助" onClick={() => setDialog('help')}><CircleHelp size={19} /></IconButton><button className="export-button" onClick={() => setDialog('export')}><Download size={16} /><span>导出简历</span><ChevronDown size={14} /></button></div>
    </header>
    <div className="workspace">
      <aside className="sidebar">
        <div className="workspace-label"><span className="workspace-dot" />我的创作空间</div>
        <nav className="main-nav" aria-label="编辑工具">
          <button className={mode === 'content' ? 'active' : ''} onClick={() => { setMode('content'); setPreviewOnly(false); }}><FileText size={18} />简历内容<ChevronRight size={14} /></button>
          <button className={mode === 'templates' ? 'active' : ''} onClick={() => { setMode('templates'); setPreviewOnly(false); }}><LayoutTemplate size={18} />模板中心<span className="count">{String(2 + templates.length).padStart(2, '0')}</span></button>
          <button className={mode === 'design' ? 'active' : ''} onClick={() => { setMode('design'); setPreviewOnly(false); }}><SlidersHorizontal size={18} />排版设置</button>
        </nav>
        <div className="module-label"><span>内容模块</span><span title="拖拽调整模块顺序"><GripVertical size={14} /></span></div>
        <div className={`profile-nav ${activeSection === 'profile' && mode === 'content' ? 'selected' : ''}`}><button onClick={() => selectSection('profile')}><UserRound size={17} />基本信息</button><span className="tiny-check"><Check size={11} /></span></div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}><SortableContext items={resume.sections.map(s => s.id)} strategy={verticalListSortingStrategy}><div className="section-list">{resume.sections.map((s, i) => <SortableSection key={s.id} section={s} active={activeSection === s.id && mode === 'content'} index={i} total={resume.sections.length} select={() => selectSection(s.id)} toggle={() => changeSection(s.id, s => ({ ...s, visible: !s.visible }))} move={offset => moveSection(s.id, offset)} />)}</div></SortableContext></DndContext>
        <button className="add-custom-section sidebar-add-custom" disabled={resume.sections.length >= MAX_SECTIONS} onClick={addCustomSection}><Plus size={15} />添加自定义模块</button><p className="drag-tip">拖动左侧手柄，调整模块顺序</p>
        <div className="sidebar-bottom"><div className="local-note"><ShieldCheck size={18} /><div><strong>只属于你的简历</strong><p>内容保存在本机浏览器</p></div></div><button className="help-link" onClick={() => setDialog('help')}><CircleHelp size={15} />使用指南<ArrowRight size={14} /></button><div className="sidebar-footer">为你的下一站，做好准备。<span>CRAFT YOUR NEXT CHAPTER.</span></div></div>
      </aside>

      <section className="editor-panel" aria-label="简历编辑区域">
        <div className="editor-toolbar"><span><span className="step-dot">{mode === 'content' ? '01' : mode === 'templates' ? '02' : '03'}</span>{mode === 'content' ? '编辑简历' : mode === 'templates' ? '选择模板' : '调整排版'}</span><div className="editor-toolbar-actions"><IconButton label="撤销" onClick={undo} disabled={!history.past.length}><Undo2 size={16} /></IconButton><IconButton label="重做" onClick={redo} disabled={!history.future.length}><Redo2 size={16} /></IconButton><div className="more-menu" ref={menuRef}><button className="icon-button" aria-label="更多操作" aria-expanded={menu} onClick={() => setMenu(v => !v)}><Ellipsis size={20} /></button>{menu && <div className="dropdown"><button onClick={() => { setDialog('new'); setMenu(false); }}><FilePlus2 size={16} />新建空白简历</button><button disabled={!vaultReady || fileBusy} onClick={() => { void startImport(); setMenu(false); }}><Upload size={16} />导入 JSON 备份</button><button disabled={!vaultReady || fileBusy} onClick={() => { void backup(); setMenu(false); }}><FileJson size={16} />导出 JSON 备份</button><button onClick={() => { setDialog('vault'); setMenu(false); }}><SlidersHorizontal size={16} />设置简历仓库</button><button disabled={resume.sections.length >= MAX_SECTIONS} onClick={() => { addCustomSection(); setMenu(false); }}><Plus size={16} />添加自定义模块</button><hr /><button onClick={() => { setDialog('sample'); setMenu(false); }}><RotateCcw size={16} />载入示例简历</button></div>}</div></div></div>
        <div className="editor-scroll">
          {mode === 'content' && <div className="mobile-module-controls"><label className="mobile-section-picker">编辑模块<select aria-label="选择编辑模块" value={activeSection} onChange={e => setActiveSection(e.target.value)}><option value="profile">基本信息</option>{resume.sections.map(s => <option key={s.id} value={s.id}>{s.title || '未命名模块'}{s.visible ? '' : '（已隐藏）'}</option>)}</select></label><button className="add-custom-section" disabled={resume.sections.length >= MAX_SECTIONS} onClick={addCustomSection}><Plus size={15} />添加自定义模块</button></div>}
          {storageError && <div className="warning-banner" role="alert">{storageError}</div>}
          {mode === 'content' && <><div className="editor-heading"><span className="eyebrow">MAKE IT YOURS</span><h1>{activeSection === 'profile' ? '从认识你开始' : currentSection?.title || '编辑内容'}<span className="heading-dot">.</span></h1><p>{activeSection === 'profile' ? '让每一段经历，都成为你的独特优势。' : '用具体的行动与成果，讲好你的经历。'}</p></div>
            {activeSection === 'profile' ? <>
              <div className="profile-intro"><div className="avatar-placeholder">{resume.profile.name.slice(0, 1) || <UserRound size={26} />}</div><div><strong>{resume.profile.name || '你的姓名'}</strong><span>{resume.profile.role || '填写你的求职方向'}</span></div><span className="outline-tag">个人名片</span></div>
              <div className="form-section"><div className="form-section-title"><UserRound size={16} /><h2>基本资料</h2><span>必备信息</span></div><div className="field-grid"><Field label="姓名" value={resume.profile.name} maxLength={100} onChange={v => changeProfile('name', v)} placeholder="你的姓名" /><Field label="求职意向" value={resume.profile.role} maxLength={200} onChange={v => changeProfile('role', v)} placeholder="如：前端开发实习生" /></div><div className="field-grid"><Field label="联系电话" value={resume.profile.phone} type="tel" maxLength={100} onChange={v => changeProfile('phone', v)} placeholder="方便联系的手机号" /><Field label="所在城市" value={resume.profile.city} maxLength={100} onChange={v => changeProfile('city', v)} placeholder="如：武汉" /></div><Field label="电子邮箱" value={resume.profile.email} type="email" maxLength={200} onChange={v => changeProfile('email', v)} placeholder="name@example.com" /><Field label="个人链接" value={resume.profile.website} maxLength={500} onChange={v => changeProfile('website', v)} placeholder="GitHub / 个人网站 / 作品集" /></div>
              <div className="form-section"><div className="form-section-title"><FileText size={16} /><h2>个人简介</h2><span>选填</span></div><Field label="一句话之外的你" rows={5} value={resume.profile.summary} onChange={v => changeProfile('summary', v)} placeholder="用 2—3 句话介绍你的专业背景、能力与求职目标。" hint="建议 80—150 字，突出与目标岗位相关的优势。" /></div>
              <div className="writing-tip"><Sparkles size={19} /><div><strong>给大三的你，一点小建议</strong><p>暂时没有实习也没关系。课程项目、竞赛和开源贡献，同样能展示你的能力。</p></div></div>
              <button className="next-step" onClick={() => selectSection(resume.sections.find(s => s.kind === 'education')?.id || resume.sections[0]?.id || 'profile')}>接下来，完善教育背景<ArrowRight size={16} /></button>
            </> : currentSection && <>
              <div className="section-settings"><Field label="模块名称" maxLength={100} value={currentSection.title} onChange={v => changeSection(currentSection.id, s => ({ ...s, title: v }), `section-title-${currentSection.id}`)} /><button className={`visibility-toggle ${currentSection.visible ? 'on' : ''}`} role="switch" aria-checked={currentSection.visible} aria-label="在简历中显示此模块" onClick={() => changeSection(currentSection.id, s => ({ ...s, visible: !s.visible }))}><span />{currentSection.visible ? '已显示' : '已隐藏'}</button></div>
              {currentSection.kind === 'custom' && <div className="custom-section-tools"><p>可命名为“竞赛经历”“科研经历”“荣誉奖项”等。每条内容可独立填写名称、角色、时间和描述，未填字段不显示。</p><button onClick={() => { setDeleteSectionId(currentSection.id); setDialog('delete-section'); }}><Trash2 size={13} />删除此自定义模块</button></div>}
              {!currentSection.visible && <div className="info-banner"><EyeOff size={16} />此模块已隐藏，开启后会出现在简历中。</div>}
              {currentSection.entries.length === 0 && <div className="empty-state"><FilePlus2 size={30} /><h3>写下你的第一段经历</h3><p>从一件具体做过的事情开始。</p></div>}
              {currentSection.entries.map((entry, index) => <div className="entry-card" key={entry.id}><div className="entry-card-heading"><span className="entry-index">{String(index + 1).padStart(2, '0')}</span><strong>{entry.title || (currentSection.kind === 'skills' ? '技能描述' : currentSection.kind === 'custom' ? '新条目' : '新经历')}</strong><div><IconButton label={`上移第${index + 1}条经历`} disabled={index === 0} onClick={() => changeSection(currentSection.id, s => ({ ...s, entries: arrayMove(s.entries, index, index - 1) }))}><ArrowUp size={14} /></IconButton><IconButton label={`复制第${index + 1}条经历`} disabled={currentSection.entries.length >= 50} onClick={() => changeSection(currentSection.id, s => ({ ...s, entries: [...s.entries.slice(0, index + 1), { ...entry, id: uid() }, ...s.entries.slice(index + 1)] }))}><Copy size={14} /></IconButton><IconButton label={`删除第${index + 1}条经历`} onClick={() => { changeSection(currentSection.id, s => ({ ...s, entries: s.entries.filter(e => e.id !== entry.id) })); notify('已删除，可点击顶部撤销恢复'); }}><Trash2 size={14} /></IconButton></div></div>
                {currentSection.kind !== 'skills' && <><Field label={currentSection.kind === 'education' ? '学校名称' : currentSection.kind === 'experience' ? '公司 / 组织' : currentSection.kind === 'custom' ? '条目名称' : '项目名称'} maxLength={500} value={entry.title} onChange={v => changeEntry(currentSection.id, entry.id, 'title', v)} placeholder={currentSection.kind === 'education' ? '如：华中师范大学' : currentSection.kind === 'custom' ? '例如：竞赛名称、研究课题或奖项名称' : '输入名称'} /><Field label={currentSection.kind === 'education' ? '专业 / 学历' : currentSection.kind === 'experience' ? '职位 / 部门' : currentSection.kind === 'custom' ? '角色 / 级别 / 补充信息' : '担任角色 / 技术栈'} maxLength={500} value={entry.subtitle} onChange={v => changeEntry(currentSection.id, entry.id, 'subtitle', v)} placeholder="补充说明" /><Field label="起止时间" maxLength={200} value={entry.period} onChange={v => changeEntry(currentSection.id, entry.id, 'period', v)} placeholder="2026.06 — 2026.09" /></>}
                <Field label={currentSection.kind === 'skills' ? '技能内容' : currentSection.kind === 'custom' ? '内容描述' : '经历描述'} rows={7} value={entry.description} onChange={v => changeEntry(currentSection.id, entry.id, 'description', v)} placeholder="每行写一个要点，优先描述你的行动与成果。" hint="每行自动生成一个要点；空行不会显示。" />
              </div>)}
              <button className="add-entry" disabled={currentSection.entries.length >= 50} onClick={() => changeSection(currentSection.id, s => ({ ...s, visible: true, entries: [...s.entries, createEntry()] }))}><Plus size={17} />添加{currentSection.kind === 'skills' ? '技能分组' : currentSection.kind === 'custom' ? '空白条目' : '一段经历'}</button><div className="writing-tip"><Sparkles size={18} /><div><strong>{currentSection.kind === 'projects' ? '把“做过”变成“做好”' : '让表达更具体'}</strong><p>{currentSection.kind === 'projects' ? '试试“解决了什么问题 → 使用什么技术 → 取得什么结果”的表达方式。只填写真实经历。' : '使用清晰、简洁的要点，优先保留与目标岗位相关的内容。'}</p></div></div>
            </>}
          </>}
          {mode === 'templates' && <TemplateCenter vault={vault} vaultReady={vaultReady} design={resume.design} appliedTemplateId={currentTemplate?.id} templates={templates} error={templateError} onSave={saveTemplates} onApply={(design, appliedTemplateId) => update(r => ({ ...r, design: { ...design }, appliedTemplateId }))} startNew={startNewTemplate} onStartHandled={() => setStartNewTemplate(false)} />}
          {mode === 'design' && <><div className="editor-heading"><span className="eyebrow">THE FINISHING TOUCHES</span><h1>细节，让你出彩<span className="heading-dot">.</span></h1><p>这里仅调整当前简历，不会修改已保存的模板。</p></div><div className="current-design-note"><strong>当前简历样式</strong><span>{currentTemplate ? '使用“' + currentTemplate.name + '”' + (sameDesign(currentTemplate.design, resume.design) ? '' : ' · 已调整当前简历') : '自定义样式'}</span><p>喜欢现在的效果？可以保存成模板，下次重复使用。</p><button onClick={() => { setStartNewTemplate(true); setMode('templates'); }}><Plus size={15} />另存为新模板</button></div><div className="form-section"><div className="form-section-title"><span className="color-dot" style={{ background: resume.design.color }} /><h2>主题颜色</h2></div><div className="palette">{palette.map(color => <button key={color} className={resume.design.color === color ? 'chosen' : ''} style={{ background: color }} aria-label={`主题色 ${color}`} aria-pressed={resume.design.color === color} onClick={() => changeDesign({ color })}>{resume.design.color === color && <Check size={17} />}</button>)}<label className="custom-color" title="自定义颜色"><Plus size={18} /><input aria-label="自定义主题色" type="color" value={resume.design.color} onChange={e => changeDesign({ color: e.target.value })} /></label></div><p className="small-note">推荐使用沉稳的颜色，让内容成为主角。</p></div><div className="form-section"><div className="form-section-title"><SlidersHorizontal size={16} /><h2>文字与留白</h2><button className="text-button" onClick={() => changeDesign({ fontSize: 12, lineHeight: 1.65, margin: 17 })}>恢复默认</button></div>{[{ key: 'fontSize', label: '正文字号', min: 10, max: 15, step: .5, unit: 'px' }, { key: 'lineHeight', label: '行间距', min: 1.3, max: 2, step: .05, unit: '倍' }, { key: 'margin', label: '页面边距', min: 10, max: 25, step: 1, unit: 'mm' }].map(control => <label className="slider-field" key={control.key}><span>{control.label}<output>{Number(resume.design[control.key as 'fontSize']).toFixed(control.key === 'lineHeight' ? 2 : control.key === 'fontSize' ? 1 : 0)} <small>{control.unit}</small></output></span><input type="range" aria-label={control.label} min={control.min} max={control.max} step={control.step} value={resume.design[control.key as 'fontSize']} onChange={e => changeDesign({ [control.key]: Number(e.target.value) })} /><div><span>紧凑</span><span>宽松</span></div></label>)}</div><div className="paper-info"><FileText size={25} /><div><strong>A4 标准纸张</strong><span>210 × 297 mm · 自动分页</span></div><span className="outline-tag">固定</span></div><div className="writing-tip"><Sparkles size={18} /><div><strong>一页，也可以很有分量</strong><p>在校生通常可优先考虑一页简历。超页时先精简重复内容，再适当调整字号与留白。</p></div></div></>}
        </div>
        <div className="editor-bottom"><span>内容完善度<strong>{completeness}%</strong></span><div className="progress-track"><span style={{ width: `${completeness}%` }} /></div><small>根据基本信息与核心模块填写情况计算</small></div>
      </section>

      <main className="preview-panel" aria-label="简历预览区域"><div className="preview-toolbar"><div><IconButton label={previewOnly ? '返回编辑' : '展开预览'} onClick={() => setPreviewOnly(v => !v)}>{previewOnly ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</IconButton><span>实时预览</span><span className="live-dot" /></div><div className="preview-tools"><span className="a4-tag">A4</span><span className="toolbar-line" /><IconButton label="缩小预览" disabled={liveZoom <= .25} onClick={() => { setFit(false); setZoom(Math.max(.25, liveZoom - .1)); }}><Minus size={15} /></IconButton><span className="zoom-value">{Math.round(liveZoom * 100)}%</span><IconButton label="放大预览" disabled={liveZoom >= 1.25} onClick={() => { setFit(false); setZoom(Math.min(1.25, liveZoom + .1)); }}><Plus size={15} /></IconButton><IconButton label="适应宽度" onClick={() => setFit(true)}><Maximize2 size={15} /></IconButton></div></div>
        <div className="preview-scroll" ref={previewArea}><div className="preview-top-note"><span className="paper-label">YOUR NEXT CHAPTER STARTS HERE</span><span>{currentTemplate ? currentTemplate.name + (sameDesign(currentTemplate.design, resume.design) ? '' : ' · 已调整') : (resume.design.template === 'modern' ? '清序' : '墨简') + ' · 自定义样式'} <span> / </span> {pages} 页</span></div><Preview resume={resume} zoom={liveZoom} onPages={setPages} onReady={setLayoutReady} /><div className="preview-footnote"><ShieldCheck size={13} />预览内容仅保存在你的设备上</div></div>
        <div className="preview-status"><span><span className="status-dot" />{layoutReady ? '预览已同步' : '正在排版…'}</span><span>{pages > 1 ? `当前共 ${pages} 页，可在排版设置中调整篇幅` : '排版就绪，让每一份努力被看见'}<Check size={13} /></span></div>
      </main>
    </div>
    <input className="file-input" type="file" accept=".json,application/json" ref={fileInput} onChange={importFile} aria-label="导入简历备份" />
    {toast && <div className="toast" role="status"><Check size={17} />{toast}</div>}
    {dialog && <Modal title={dialog === 'delete-section' ? '删除自定义模块' : dialog === 'vault' ? '设置简历仓库' : dialog === 'export' ? '准备好，投向下一站' : dialog === 'help' ? '欢迎来到简历工坊' : dialog === 'import' ? '导入简历备份' : dialog === 'new' ? '开始一份新简历' : '载入示例简历'} close={() => setDialog(null)}>
      {dialog === 'delete-section' && <><p className="modal-subtitle">确定删除“{resume.sections.find(s => s.id === deleteSectionId)?.title || '自定义模块'}”及其所有条目？删除后可点击顶部“撤销”恢复。</p><div className="modal-actions"><button className="plain-button" onClick={() => setDialog(null)}>取消</button><button className="primary-button" onClick={() => { update(r => ({ ...r, sections: r.sections.filter(s => s.id !== deleteSectionId) })); setActiveSection('profile'); setDeleteSectionId(null); setDialog(null); notify('自定义模块已删除，可撤销恢复'); }}>确认删除模块</button></div></>}
      {dialog === 'vault' && <>
        <p className="modal-subtitle">为本站的 JSON 备份选择默认导入导出文件夹。首次请选中你创建的“简历仓库”。</p>
        <div className="import-summary"><FileJson size={26} /><div><strong>{vault ? vault.name : '尚未设置文件夹'}</strong><p>{vault ? '导入与另存为优先从此目录打开' : '当前使用浏览器默认位置'}</p></div></div>
        {vaultError && <div className="warning-banner" role="alert">{vaultError}</div>}
        {!vaultSupported() && <div className="info-banner">当前窗口不支持选择并记住文件夹。请在 Edge / Chrome 独立窗口中打开本机网站，普通导入下载仍可使用。</div>}
        <div className="print-hint"><p>仅对此浏览器中的本站生效，不影响其他网站。每次保存仍会显示确认窗口；PDF 打印的保存位置需要在打印窗口单独选择。</p><span>文件夹移动、网站地址改变或清理网站数据后，可能需要重新选择。</span></div>
        <div className="modal-actions">{vault && <button className="plain-button" disabled={fileBusy} onClick={() => void clearVault()}>恢复默认位置</button>}<button className="primary-button" disabled={!vaultReady || !vaultSupported() || fileBusy} onClick={() => void configureVault()}>{vault ? '更换文件夹' : '选择简历仓库'}</button></div>
      </>}
      {dialog === 'export' && <><p className="modal-subtitle">选择适合你的方式，保存这一份用心。</p><button className="export-option" disabled={!layoutReady} onClick={print}><span className="export-option-icon"><FileDown size={25} /></span><span><strong>导出 PDF</strong><small>打开打印窗口，选择“另存为 PDF”</small></span><ArrowRight size={19} /></button><div className="print-hint"><strong>推荐打印设置</strong><p>A4 纸张 · 缩放 100% · 边距“无”<br />关闭页眉和页脚，开启背景图形。</p><span>当前 {pages} 页，PDF 文字可选择和复制。</span></div><button className="export-option secondary" disabled={!vaultReady || fileBusy} onClick={() => void backup()}><span className="export-option-icon"><FileJson size={23} /></span><span><strong>下载可编辑备份</strong><small>JSON 格式，用于恢复内容和排版设置</small></span><Download size={18} /></button><button className="vault-shortcut" onClick={() => setDialog('vault')}><FileJson size={15} /><span>{vault ? '备份文件夹：' + vault.name : '设置简历仓库，让备份更好找'}</span><ChevronRight size={14} /></button><p className="modal-note"><ShieldCheck size={14} />导出在本机完成，简历不会上传至服务器。</p></>}
      {dialog === 'help' && <><p className="modal-subtitle">一份好简历，从清楚表达自己开始。</p><ol className="help-steps"><li><span>01</span><div><strong>写下经历</strong><p>在“简历内容”填写信息，点击模块进入编辑。示例数据仅供参考，请替换为真实经历。</p></div></li><li><span>02</span><div><strong>安排重点</strong><p>拖动模块手柄或使用上下移按钮调整顺序，点击眼睛图标隐藏模块。删除与替换后可撤销。</p></div></li><li><span>03</span><div><strong>打磨呈现</strong><p>选择清序或墨简模板，调整颜色、字号、行距和边距。右侧预览会自动分页。</p></div></li><li><span>04</span><div><strong>导出与备份</strong><p>通过打印窗口另存为 PDF，投递前检查页面。定期下载 JSON 备份；清理浏览器数据会移除本地记录。</p></div></li></ol><button className="primary-button full" onClick={() => setDialog(null)}>开始创作<ArrowRight size={16} /></button></>}
      {(dialog === 'new' || dialog === 'sample') && <><p className="modal-subtitle">{dialog === 'new' ? '将当前内容替换为空白简历，模板和排版恢复默认。' : '将当前内容替换为大三学生求职示例，方便体验和演示。'}</p><div className="info-banner">建议先下载备份。替换后也可以通过“撤销”恢复。</div><button className="backup-link" disabled={!vaultReady || fileBusy} onClick={() => void backup()}><Download size={16} />先下载当前备份</button><div className="modal-actions"><button className="plain-button" onClick={() => setDialog(null)}>继续编辑</button><button className="primary-button" onClick={() => replace(createResume(dialog === 'sample'))}>{dialog === 'new' ? '新建空白简历' : '载入示例'}</button></div></>}
      {dialog === 'import' && (importError ? <><div className="warning-banner" role="alert">{importError}</div><p className="modal-subtitle">当前简历未被修改。</p><button className="primary-button full" onClick={() => void startImport()}>重新选择文件<Upload size={16} /></button></> : pendingImport && <><p className="modal-subtitle">已验证备份文件，导入会替换当前简历。</p><div className="import-summary"><FileJson size={26} /><div><strong>{pendingImport.title || '未命名简历'}</strong><p>{pendingImport.profile.name || '未填写姓名'} · {pendingImport.sections.length} 个模块</p></div></div><button className="backup-link" disabled={!vaultReady || fileBusy} onClick={() => void backup()}><Download size={16} />先备份当前内容</button><div className="modal-actions"><button className="plain-button" onClick={() => setDialog(null)}>取消</button><button className="primary-button" onClick={() => replace(pendingImport)}>确认导入</button></div></>)}
    </Modal>}
  </div>;
}
