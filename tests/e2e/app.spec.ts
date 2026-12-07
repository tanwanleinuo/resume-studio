import { expect, test } from '@playwright/test';
import { createResume, STORAGE_KEY } from '../../src/model';

test('editing, persistence, hiding modules, templates, history and PDF export', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '从认识你开始.' })).toBeVisible();
  await page.getByLabel('姓名', { exact: true }).fill('陈同学');
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '陈同学' })).toBeVisible();
  await expect(page.getByText('已自动保存')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('陈同学');
  await page.getByRole('button', { name: '隐藏项目经历', exact: true }).click();
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '项目经历', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '项目经历', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: /模板中心/ }).click();
  await page.getByRole('button', { name: /墨简/ }).click();
  await expect(page.locator('.resume-document')).toHaveClass(/template-classic/);
  await page.getByRole('button', { name: '排版设置', exact: true }).click();
  await page.getByRole('button', { name: '主题色 #387b70' }).click();
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#387b70');
  await page.getByRole('button', { name: '导出简历', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.evaluate(() => { (window as any).__printed = false; window.print = () => { (window as any).__printed = true; }; });
  await page.getByRole('button', { name: /导出 PDF/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__printed)).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('JSON backup, validated import, new document and undo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '更多操作' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON 备份' }).click();
  const download = await downloadPromise; expect(download.suggestedFilename()).toMatch(/\.json$/);
  const r = createResume(); r.profile.name = '导入测试';
  await page.getByLabel('导入简历备份').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(r)) });
  await page.getByRole('button', { name: '确认导入' }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('导入测试');
  await page.getByLabel('导入简历备份').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":2}') });
  await expect(page.getByRole('alert')).toContainText('备份格式不正确');
  await page.getByRole('button', { name: '关闭对话框' }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('导入测试');
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '新建空白简历', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '新建空白简历', exact: true }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('导入测试');
});

test('section order, entry creation, duplication and removal', async ({ page }) => {
  await page.goto('/');
  await page.locator('.section-nav-item').filter({ hasText: '项目经历' }).hover();
  await page.getByRole('button', { name: '上移项目经历', exact: true }).click();
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { level: 2 }).first()).toHaveText('项目经历');
  await page.locator('.section-select').filter({ hasText: '项目经历' }).click();
  await page.getByRole('button', { name: '添加一段经历', exact: true }).click();
  await page.getByLabel('项目名称', { exact: true }).last().fill('新增测试项目');
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '新增测试项目' })).toHaveCount(1);
  await page.getByRole('button', { name: '复制第3条经历' }).click();
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '新增测试项目' })).toHaveCount(2);
  await page.getByRole('button', { name: '删除第4条经历' }).click();
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '新增测试项目' })).toHaveCount(1);
});

test('long resumes paginate without content loss or print overflow', async ({ page }) => {
  const r = createResume();
  const projects = r.sections.find(s => s.kind === 'projects')!;
  projects.entries[0].description = Array.from({ length: 55 }, (_, i) => `要点${i + 1}：实现实时编辑与自动分页，验证复杂内容在不同纸张设置下的展示效果。`).join('\n');
  r.design.fontSize = 15; r.design.lineHeight = 2; r.design.margin = 25;
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, data), { key: STORAGE_KEY, data: JSON.stringify(r) });
  await page.goto('/');
  await expect.poll(() => page.getByTestId('resume-sheet').count()).toBeGreaterThan(1);
  await expect(page.locator('.sheet-stack').getByText('要点55：', { exact: false })).toHaveCount(1);
  const overflows = await page.locator('.sheet-stack .resume-sheet').evaluateAll(sheets => sheets.map(sheet => {
    const body = sheet.querySelector('.resume-body')!.getBoundingClientRect();
    const footer = sheet.querySelector('.resume-page-footer')!.getBoundingClientRect();
    return body.bottom > footer.top + 1;
  }));
  expect(overflows.some(Boolean)).toBe(false);
  await page.emulateMedia({ media: 'print' });
  await expect.poll(() => page.locator('.sheet-frame').evaluateAll(els => els.every(el => {
    const f = el.getBoundingClientRect(); return Math.abs(f.width - 793.7) < 1 && Math.abs(f.height - 1122.5) < 1;
  }))).toBe(true);
});

test('mobile has accessible editing modules and no horizontal viewport overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByLabel('选择编辑模块')).toBeVisible();
  const value = await page.getByLabel('选择编辑模块').locator('option').filter({ hasText: '项目经历' }).getAttribute('value');
  await page.getByLabel('选择编辑模块').selectOption(value!);
  await expect(page.getByLabel('项目名称', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '展开预览', exact: true }).click();
  await expect(page.getByRole('button', { name: '返回编辑', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await expect(page.getByLabel('选择编辑模块')).toBeVisible();
});

test('keyboard drag reorders modules and storage corruption is recoverable', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, '{bad-json'), STORAGE_KEY);
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('原有本地数据无法读取');
  const handle = page.getByRole('button', { name: '拖动项目经历排序', exact: true });
  await handle.focus(); await page.keyboard.press('Space');
  await expect(handle).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => { const project = await handle.boundingBox(); const education = await page.getByRole('button', { name: '拖动教育背景排序', exact: true }).boundingBox(); return !!project && !!education && project.y < education.y; }).toBe(true);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { level: 2 }).first()).toHaveText('项目经历');
  await expect(page.getByText('已自动保存')).toBeVisible();
});

test('folder setting persists and JSON save/open use the selected directory', async ({ page }) => {
  const document = createResume(); document.profile.name = '仓库导入';
  await page.addInitScript(data => {
    const w = window as any;
    w.__vaultCalls = [];
    w.showDirectoryPicker = async (options: unknown) => { w.__vaultCalls.push({ type: 'directory', options }); return { kind: 'directory', name: '简历仓库' }; };
    w.showSaveFilePicker = async (options: unknown) => {
      w.__vaultCalls.push({ type: 'save', options });
      return { createWritable: async () => ({ write: async (blob: Blob) => { w.__savedBackup = await blob.text(); }, close: async () => { w.__closedBackup = true; } }) };
    };
    w.showOpenFilePicker = async (options: unknown) => { w.__vaultCalls.push({ type: 'open', options }); return [{ getFile: async () => new File([data], 'resume.json', { type: 'application/json' }) }]; };
  }, JSON.stringify(document));
  await page.goto('/');
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '设置简历仓库', exact: true }).click();
  await page.getByRole('button', { name: '选择简历仓库', exact: true }).click();

  await expect(page.getByRole('dialog')).toContainText('简历仓库');
  await expect(page.getByText('已记住“简历仓库”', { exact: false })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '导出 JSON 备份' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__closedBackup)).toBe(true);
  expect(await page.evaluate(() => JSON.parse((window as any).__savedBackup).version)).toBe(1);
  expect(await page.evaluate(() => (window as any).__vaultCalls.find((c: any) => c.type === 'save').options.startIn.name)).toBe('简历仓库');
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '导入 JSON 备份' }).click();
  expect(await page.evaluate(() => (window as any).__vaultCalls.find((c: any) => c.type === 'open').options.startIn.name)).toBe('简历仓库');
  await page.getByRole('button', { name: '确认导入' }).click();
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('仓库导入');
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '设置简历仓库', exact: true }).click();
  await page.getByRole('button', { name: '恢复默认位置' }).click();
  await expect(page.getByRole('dialog')).toContainText('尚未设置文件夹');
  await page.getByRole('button', { name: '关闭对话框' }).click();
  await page.getByRole('button', { name: '更多操作' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON 备份' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

test('folder picker cancellation preserves settings and save errors do not fall back to downloads', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    w.showDirectoryPicker = async () => { if (w.__cancel) throw new DOMException('cancelled', 'AbortError'); return { kind: 'directory', name: '简历仓库' }; };
    w.showSaveFilePicker = async () => { throw new DOMException('denied', 'NotAllowedError'); };
    w.showOpenFilePicker = async () => [];
  });
  await page.goto('/');
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '设置简历仓库', exact: true }).click();
  await page.getByRole('button', { name: '选择简历仓库', exact: true }).click();
  await expect(page.getByRole('button', { name: '更换文件夹' })).toBeVisible();
  await page.evaluate(() => { (window as any).__cancel = true; });
  await page.getByRole('button', { name: '更换文件夹' }).click();
  await expect(page.getByRole('dialog')).toContainText('简历仓库');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: '关闭对话框' }).click();
  let downloaded = false; page.on('download', () => { downloaded = true; });
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '导出 JSON 备份' }).click();
  await expect(page.getByRole('alert')).toContainText('保存未完成');
  expect(downloaded).toBe(false);
});

test('unsupported browsers keep ordinary import and download available', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'showDirectoryPicker', { value: undefined }); });
  await page.goto('/');
  await page.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('button', { name: '设置简历仓库', exact: true }).click();
  await expect(page.getByRole('button', { name: '选择简历仓库' })).toBeDisabled();
  await expect(page.getByRole('dialog')).toContainText('当前窗口不支持');
  await page.getByRole('button', { name: '关闭对话框' }).click();
  await page.getByRole('button', { name: '更多操作' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 JSON 备份' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});


test('custom templates save independently, survive reload, apply and delete safely', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /模板中心/ }).click();
  await page.getByRole('button', { name: /添加模板/ }).click();
  await page.getByLabel('模板名称', { exact: true }).fill('我的绿色模板');
  await page.getByLabel('模板主题色', { exact: true }).fill('#387b70');
  await page.getByLabel('模板基础版式').selectOption('classic');
  await page.getByRole('button', { name: '仅保存模板', exact: true }).click();
  await expect(page.locator('.resume-document')).toHaveClass(/template-modern/);
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#526783');
  await page.reload();
  await page.getByRole('button', { name: /模板中心/ }).click();
  await page.getByRole('button', { name: '应用模板 我的绿色模板', exact: true }).click();
  await expect(page.locator('.resume-document')).toHaveClass(/template-classic/);
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#387b70');
  await page.getByRole('button', { name: '排版设置', exact: true }).click();
  await page.getByRole('button', { name: '主题色 #ae754a', exact: true }).click();
  await page.getByRole('button', { name: /模板中心/ }).click();
  await page.getByRole('button', { name: '应用模板 我的绿色模板', exact: true }).click();
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#387b70');
  await page.getByRole('button', { name: '调整模板', exact: true }).click();
  await page.getByLabel('模板名称', { exact: true }).fill('更新后的模板');
  await page.getByLabel('模板主题色', { exact: true }).fill('#805a79');
  await page.getByRole('button', { name: '仅保存模板', exact: true }).click();
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#387b70');
  await page.getByRole('button', { name: '应用模板 更新后的模板', exact: true }).click();
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#805a79');
  await page.getByRole('button', { name: '删除模板 更新后的模板' }).click();
  await page.getByRole('button', { name: '确认删除模板', exact: true }).click();
  await expect(page.getByRole('button', { name: '应用模板 更新后的模板', exact: true })).toHaveCount(0);
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#805a79');
  await page.getByRole('button', { name: '应用模板 清序', exact: true }).click();
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#526783');
});

test('save current styling as template, validate names and template-library imports', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '排版设置', exact: true }).click();
  await page.getByRole('button', { name: '另存为新模板', exact: true }).click();
  await page.getByRole('button', { name: '保存并应用', exact: true }).click();
  await expect(page.getByText('请填写模板名称。', { exact: true })).toBeVisible();
  await page.getByLabel('模板名称', { exact: true }).fill('紧凑版');
  await page.getByRole('button', { name: '保存并应用', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '备份我的模板' }).click();
  expect((await download).suggestedFilename()).toBe('简历工坊-自建模板库.json');
  await page.getByLabel('导入模板库').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('[{"id":"builtin-modern"}]') });
  await expect(page.getByText('模板文件无效', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '应用模板 紧凑版', exact: true })).toBeVisible();
  const template = { id: 'custom-imported', name: '导入的模板', description: '', design: { template: 'classic', color: '#202e46', fontSize: 11, lineHeight: 1.5, margin: 15 } };
  await page.getByLabel('导入模板库').setInputFiles({ name: 'templates.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([template])) });
  await page.getByRole('button', { name: '确认导入模板库', exact: true }).click();
  await expect(page.getByRole('button', { name: '应用模板 导入的模板', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '应用模板 紧凑版', exact: true })).toHaveCount(0);
});


 test('identical templates select only the explicitly applied identity and persist it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /模板中心/ }).click();
  await page.getByRole('button', { name: /添加模板/ }).click();
  await page.getByLabel('模板名称', { exact: true }).fill('同款自建模板');
  await page.getByRole('button', { name: '仅保存模板', exact: true }).click();
  await expect(page.locator('.template-card.chosen')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '应用模板 清序', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '应用模板 同款自建模板', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '应用模板 同款自建模板', exact: true }).click();
  await expect(page.locator('.template-card.chosen')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '应用模板 清序', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.preview-top-note')).toContainText('同款自建模板');
  await page.getByRole('button', { name: '排版设置', exact: true }).click();
  await page.getByRole('button', { name: '主题色 #387b70', exact: true }).click();
  await expect(page.getByText('使用“同款自建模板” · 已调整当前简历', { exact: true })).toBeVisible();
  await expect(page.getByText('已自动保存', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /模板中心/ }).click();
  await expect(page.locator('.template-card.chosen')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '应用模板 同款自建模板', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '应用模板 清序', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.getByRole('button', { name: '应用模板 同款自建模板', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '删除模板 同款自建模板' }).click();
  await page.getByRole('button', { name: '确认删除模板', exact: true }).click();
  await expect(page.locator('.template-card.chosen')).toHaveCount(0);
  await expect(page.locator('.resume-document')).toHaveCSS('--resume-color', '#387b70');
});

test('multiple custom modules support blank entries, visibility, order, persistence and removal', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.section-select').filter({ hasText: '荣誉奖项' })).toHaveCount(0);
  await page.getByRole('button', { name: '添加自定义模块', exact: true }).click();
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await page.getByLabel('模块名称', { exact: true }).fill('竞赛经历');
  await page.getByLabel('条目名称', { exact: true }).fill('程序设计竞赛');
  await page.getByLabel('角色 / 级别 / 补充信息', { exact: true }).fill('队长 · 省级一等奖');
  await page.getByLabel('起止时间', { exact: true }).fill('2026.05');
  await page.getByLabel('内容描述', { exact: false }).fill('负责算法设计和团队协作');
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '竞赛经历', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: '添加空白条目', exact: true }).click();
  await expect(page.getByLabel('条目名称', { exact: true }).last()).toHaveValue('');
  await expect(page.getByLabel('内容描述', { exact: false }).last()).toHaveValue('');
  await page.getByLabel('条目名称', { exact: true }).last().fill('数学建模竞赛');
  await page.getByRole('button', { name: '复制第2条经历' }).click();
  await expect(page.getByLabel('条目名称', { exact: true }).last()).toHaveValue('数学建模竞赛');
  await page.getByRole('button', { name: '删除第3条经历' }).click();
  await page.getByRole('button', { name: '添加自定义模块', exact: true }).click();
  await page.getByLabel('模块名称', { exact: true }).fill('科研经历');
  await page.getByLabel('条目名称', { exact: true }).fill('校园知识图谱课题');
  await expect(page.locator('.entry-card')).toHaveCount(1);
  await page.locator('.section-nav-item').filter({ hasText: '科研经历' }).hover();
  await page.getByRole('button', { name: '上移科研经历', exact: true }).click();
  await page.getByRole('button', { name: '隐藏科研经历', exact: true }).click();
  await expect(page.getByTestId('resume-sheet').getByRole('heading', { name: '科研经历', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '显示科研经历', exact: true }).click();
  await expect(page.getByText('已自动保存', { exact: true })).toBeVisible();
  await page.reload();
  await page.locator('.section-select').filter({ hasText: '科研经历' }).click();
  await expect(page.getByLabel('条目名称', { exact: true })).toHaveValue('校园知识图谱课题');
  await page.getByRole('button', { name: '删除此自定义模块', exact: true }).click();
  await page.getByRole('button', { name: '确认删除模块', exact: true }).click();
  await expect(page.locator('.section-select').filter({ hasText: '科研经历' })).toHaveCount(0);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.locator('.section-select').filter({ hasText: '科研经历' })).toHaveCount(1);
});

test('custom modules can be created and edited on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '添加自定义模块', exact: true }).click();
  await page.getByLabel('模块名称', { exact: true }).fill('荣誉奖项');
  await page.getByLabel('条目名称', { exact: true }).fill('优秀学生奖学金');
  await page.getByRole('button', { name: '添加空白条目', exact: true }).click();
  await expect(page.getByLabel('条目名称', { exact: true })).toHaveCount(2);
  await expect(page.getByLabel('选择编辑模块')).toHaveValue(await page.getByLabel('选择编辑模块').locator('option').filter({ hasText: '荣誉奖项' }).getAttribute('value') ?? '');
});

test('invalid stored template library is reported and preserved until explicit replacement', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('resume-studio:templates:v1', '{invalid'));
  await page.goto('/');
  await page.getByRole('button', { name: /模板中心/ }).click();
  await expect(page.getByRole('alert')).toContainText('原有模板库无法读取');
  expect(await page.evaluate(() => localStorage.getItem('resume-studio:templates:v1'))).toBe('{invalid');
  await page.getByRole('button', { name: /添加模板/ }).click();
  await page.getByLabel('模板名称', { exact: true }).fill('恢复后的模板');
  await page.getByRole('button', { name: '仅保存模板', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '应用模板 恢复后的模板', exact: true })).toBeVisible();
});
