import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_STYLES, STYLE_ERAS, STYLE_FORMS, STYLE_GENRES, matchesQuery, styleSpecOf } from '../src/lib/builtinStyles';
import { allStyles, exportLibrary, importPlan, normalizeStyle, parseImport, styleSummary } from '../src/lib/styleLibrary';

const valid = {
  id: 'x-1', name: '测试风格', subtitle: '副标题', form: '真人',
  style: { medium: '胶片', line: '不描边', palette: '青橙', face: '保留毛孔', light: '单侧硬光', forbidden: ['水印'] },
};

test('内置种子：id 唯一、五字段都写实、分类都在枚举内', () => {
  assert.ok(BUILTIN_STYLES.length >= 12, '种子至少 12 条');
  const ids = new Set(BUILTIN_STYLES.map(style => style.id));
  assert.equal(ids.size, BUILTIN_STYLES.length, 'id 不能重复');
  for (const style of BUILTIN_STYLES) {
    assert.ok((STYLE_FORMS as readonly string[]).includes(style.form), `${style.id} 的形式在枚举内`);
    if (style.genre) assert.ok((STYLE_GENRES as readonly string[]).includes(style.genre), `${style.id} 的题材在枚举内`);
    if (style.era) assert.ok((STYLE_ERAS as readonly string[]).includes(style.era), `${style.id} 的历史背景在枚举内`);
    for (const field of ['medium', 'line', 'palette', 'face', 'light'] as const) {
      assert.ok(style.style[field].trim().length >= 4, `${style.id} 的 ${field} 不能是空话`);
    }
    assert.ok(style.style.forbidden.length > 0, `${style.id} 应该带禁写清单`);
  }
});

test('筛选的每个选项在种子里都至少有一条，不会点进去是空的', () => {
  for (const form of STYLE_FORMS) {
    assert.ok(BUILTIN_STYLES.some(style => style.form === form), `形式「${form}」没有样本`);
  }
  for (const genre of STYLE_GENRES) {
    assert.ok(BUILTIN_STYLES.some(style => style.genre === genre), `题材「${genre}」没有样本`);
  }
  for (const era of STYLE_ERAS) {
    assert.ok(BUILTIN_STYLES.some(style => style.era === era), `历史背景「${era}」没有样本`);
  }
});

test('搜索按名字、副标题和素材正文都能命中', () => {
  const style = BUILTIN_STYLES[0];
  assert.ok(matchesQuery(style, style.name.slice(0, 2)));
  assert.ok(matchesQuery(style, style.style.medium.slice(0, 2)), '素材正文也算搜索范围');
  assert.ok(matchesQuery(style, '  '), '空搜索等于不过滤');
  assert.ok(!matchesQuery(style, '这个词一定没有'));
});

test('点卡灌表单：拿到的是拷贝，改表单不会写回出厂数据', () => {
  const source = BUILTIN_STYLES[0];
  const spec = styleSpecOf(source);
  spec.forbidden!.push('新加的一条');
  assert.notEqual(spec.forbidden!.length, source.style.forbidden.length, 'forbidden 必须是拷贝');
});

test('导出再导入能原样回来', () => {
  const text = exportLibrary(BUILTIN_STYLES, ['eastern-ink']);
  const result = parseImport(text);
  assert.ok(result.ok, result.ok ? '' : result.message);
  if (!result.ok) return;
  assert.equal(result.styles.length, BUILTIN_STYLES.length);
  assert.deepEqual(result.styles[0].style, { ...BUILTIN_STYLES[0].style, forbidden: [...BUILTIN_STYLES[0].style.forbidden] });
});

test('导入校验严格：坏在哪一条、哪个字段都要说出来', () => {
  const cases: [unknown, RegExp][] = [
    [{ styles: [valid, { ...valid, id: 'x-2', name: '  ' }] }, /第 2 条（x-2）缺少名字 name/],
    [{ styles: [{ ...valid, id: '' }] }, /第 1 条缺少 id/],
    [{ styles: [{ ...valid, form: '武侠' }] }, /形式「武侠」不在枚举内/],
    [{ styles: [{ ...valid, style: { ...valid.style, medium: 123 } }] }, /style\.medium 缺失或不是非空字符串/],
    [{ styles: [{ ...valid, style: { ...valid.style, face: '   ' } }] }, /style\.face/],
    [{ styles: [{ ...valid, genre: '古装宫斗' }] }, /genre「古装宫斗」不在枚举内/],
    [{ styles: [{ ...valid, style: { ...valid.style, forbidden: ['ok', 2] } }] }, /forbidden 必须是字符串数组/],
    [{ styles: [] }, /没有任何风格/],
    [{ wrong: 1 }, /顶层需要一个 styles 数组/],
  ];
  for (const [input, pattern] of cases) {
    const result = parseImport(JSON.stringify(input));
    assert.equal(result.ok, false, `${JSON.stringify(input)} 应当被拒绝`);
    if (!result.ok) assert.match(result.message, pattern);
  }
  assert.equal(parseImport('{ 不是 json').ok, false);
});

test('一句话概述由名字与副标题拼成，没副标题就不带逗号', () => {
  assert.equal(styleSummary({ name: '电影写实风', subtitle: '克制配色与戏剧光影' }), '电影写实风，克制配色与戏剧光影');
  assert.equal(styleSummary({ name: '电影写实风', subtitle: '   ' }), '电影写实风');
  assert.equal(styleSummary({ name: '  孤名  ' }), '孤名');
});

test('存之前摘掉空字段：空字符串不该被当成「写过了」', () => {
  const cleaned = normalizeStyle({ medium: ' 胶片 ', line: '   ', palette: '青橙', forbidden: ['', ' 水印 ', ''] });
  assert.deepEqual(cleaned, { medium: '胶片', palette: '青橙', forbidden: ['水印'] });
  assert.deepEqual(normalizeStyle({ forbidden: [''] }), {}, '禁写清单空了就整个键都不留');
});

test('导入时 id 已存在的跳过，不覆盖本地版本', () => {
  const existing = allStyles({ favorites: [], custom: [{ ...valid } as never] });
  const incoming = parseImport(JSON.stringify({ styles: [{ ...valid, name: '被改过的名字' }, { ...valid, id: 'x-2' }] }));
  assert.ok(incoming.ok);
  if (!incoming.ok) return;
  const plan = importPlan(existing, incoming.styles);
  assert.deepEqual(plan.duplicates, ['x-1']);
  assert.deepEqual(plan.fresh.map(style => style.id), ['x-2']);
});

test('自建风格排在内置之后，且同 id 不重复出现', () => {
  const merged = allStyles({ favorites: [], custom: [{ ...valid, id: 'eastern-ink' } as never, { ...valid, id: 'mine-1' } as never] });
  assert.equal(merged.filter(style => style.id === 'eastern-ink').length, 1, '同 id 只留内置那条');
  assert.equal(merged.at(-1)!.id, 'mine-1');
});