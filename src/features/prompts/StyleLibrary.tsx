import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, Plus, Search, Star, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, Modal, downloadBlob } from '../../components/Ui';
import { STYLE_ERAS, STYLE_FORMS, STYLE_GENRES, matchesQuery, styleSpecOf, type LibraryStyle } from '../../lib/builtinStyles';
import { allStyles, exportLibrary, importPlan, loadLibrary, parseImport, saveLibrary, type StoredLibrary } from '../../lib/styleLibrary';
import { uid, type StyleSpec } from '../../domain/types';

const STYLE_FIELDS = [
  ['medium', '介质'], ['line', '线条'], ['palette', '配色'], ['face', '面部渲染'], ['light', '光线'],
] as const;

type Row = 'form' | 'genre' | 'era' | 'other';

/**
 * 内置风格库。
 *
 * 三个决定：
 * 1. 卡片只是「填词」，不是「绑定」。点一张卡就把五个字段灌进表单，之后以表单为准——
 *    否则用户改了字段却存回原风格，会以为改坏了出厂数据。
 * 2. 筛选各排取交集，chip 上的数字按「其它排已选条件」实时算，不是写死的总数。
 *    写死总数时，选了「真人」还显示「2D动漫 3」，点进去却是空的。
 * 3. 收藏与自建只写 localStorage，内置风格是常量：出厂那份永远干净。
 */
export default function StyleLibrary({ value, disabled, onPatch, onPick, onSave, onCancel, hint, title = '风格设定', compact = false, saveLabel = '保存风格', saveDisabled = disabled, beforeActions }:{
  value: StyleSpec;
  disabled: boolean;
  onPatch: (patch: StyleSpec) => void;
  onPick: (style: StyleSpec, source: LibraryStyle) => void;
  onSave: () => void;
  onCancel: () => void;
  hint?: string;
  title?: string;
  /** 弹窗里用：卡片墙两列、字段区可折叠，免得把固定尺寸的窗子撑开。 */
  compact?: boolean;
  saveLabel?: string;
  saveDisabled?: boolean;
  beforeActions?: ReactNode;
}) {
  const [stored, setStored] = useState<StoredLibrary>(() => loadLibrary());
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [picks, setPicks] = useState<Record<Row, string>>({ form: '全部', genre: '全部', era: '全部', other: '全部' });
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftSubtitle, setDraftSubtitle] = useState('');
  const [draftForm, setDraftForm] = useState<LibraryStyle['form']>('真人');
  const [draftGenre, setDraftGenre] = useState('');
  const [draftEra, setDraftEra] = useState('');
  const [pending, setPending] = useState<{ fresh: LibraryStyle[]; duplicates: string[] }>();
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => { saveLibrary(stored); }, [stored]);

  const styles = useMemo(() => allStyles(stored), [stored]);
  const favorites = useMemo(() => new Set(stored.favorites), [stored.favorites]);
  const otherOptions = useMemo(() => [...new Set(styles.map(style => style.other).filter((item): item is string => !!item))], [styles]);
  const unlabeled = useMemo(() => styles.filter(style => !style.genre && !style.era).length, [styles]);

  /** 某一排是否命中；'全部' 等于这一排不设限。 */
  const hit = (style: LibraryStyle, row: Row, option: string) => option === '全部'
    || (row === 'form' ? style.form === option
      : row === 'genre' ? style.genre === option
        : row === 'era' ? style.era === option
          : style.other === option);

  /** skip 用来算角标：算某一排的选项数时，这一排自己的选择不能参与过滤。 */
  const passes = (style: LibraryStyle, skip?: Row | 'fav') => {
    if (favoriteOnly && skip !== 'fav' && !favorites.has(style.id)) return false;
    for (const row of ['form', 'genre', 'era', 'other'] as const) {
      if (row === skip) continue;
      if (row === 'other' && !otherOptions.length) continue;
      if (!hit(style, row, picks[row])) return false;
    }
    return matchesQuery(style, query);
  };

  const visible = styles.filter(style => passes(style));
  const countOf = (row: Row, option: string) => styles.filter(style => passes(style, row) && hit(style, row, option)).length;

  const toggleFavorite = (id: string) => setStored(previous => ({
    ...previous,
    favorites: previous.favorites.includes(id) ? previous.favorites.filter(item => item !== id) : [...previous.favorites, id],
  }));

  const pick = (style: LibraryStyle) => {
    if (disabled) return;
    setSelectedId(style.id);
    onPick(styleSpecOf(style), style);
  };

  const createStyle = () => {
    const name = draftName.trim();
    if (!name) { toast.error('新风格要有名字：先填名称再新建。'); return; }
    const style: LibraryStyle = {
      id: uid(), name,
      subtitle: draftSubtitle.trim(),
      form: draftForm,
      ...(draftGenre ? { genre: draftGenre as LibraryStyle['genre'] } : {}),
      ...(draftEra ? { era: draftEra as LibraryStyle['era'] } : {}),
      style: {
        medium: value.medium ?? '', line: value.line ?? '', palette: value.palette ?? '',
        face: value.face ?? '', light: value.light ?? '', forbidden: [...(value.forbidden ?? [])],
      },
    };
    setStored(previous => ({ custom: [...previous.custom, style], favorites: [...previous.favorites, style.id] }));
    setCreating(false);
    setDraftName(''); setDraftSubtitle(''); setDraftGenre(''); setDraftEra('');
    setSelectedId(style.id);
    // 新建就进收藏，否则刚建完在「我的收藏」里找不到它，会以为没建成。
    setFavoriteOnly(true);
    toast.success(`已新建「${name}」并加入收藏。`);
  };

  const exportAll = () => {
    downloadBlob(new Blob([exportLibrary(styles, [...favorites])], { type: 'application/json' }), '风格库.json');
    toast.success(`已导出 ${styles.length} 条风格。`);
  };

  const readImport = async (file: File) => {
    const result = parseImport(await file.text());
    if (!result.ok) { toast.error(result.message); return; }
    const plan = importPlan(styles, result.styles);
    setPending(plan);
  };

  const applyImport = () => {
    if (!pending) return;
    setStored(previous => ({ ...previous, custom: [...previous.custom, ...pending.fresh] }));
    const skipped = pending.duplicates.length;
    toast.success(pending.fresh.length
      ? `已导入 ${pending.fresh.length} 条风格${skipped ? `，${skipped} 条 id 已存在被跳过` : ''}。`
      : `没有导入任何风格：${skipped} 条 id 都已存在。`);
    setPending(undefined);
  };

  const row = (label: string, chips: { key: string; label: string; count: number; active: boolean; onClick: () => void }[]) =>
    <div className="style-filter-row">
      <span className="style-filter-label">{label}</span>
      <div className="row wrap style-filter-chips">{chips.map(chip =>
        <button key={chip.key} type="button" className={`style-chip${chip.active ? ' is-active' : ''}`} aria-pressed={chip.active} onClick={chip.onClick}>
          {chip.label}<span className="style-chip-count">{chip.count}</span>
        </button>)}</div>
    </div>;

  const chipFor = (rowKey: Row, option: string, label = option) => ({
    key: option, label, count: countOf(rowKey, option), active: picks[rowKey] === option,
    onClick: () => setPicks(previous => ({ ...previous, [rowKey]: option })),
  });

  return <div className="style-library">
    <div className="style-library-head">
      {title ? <h3>{title}</h3> : <span />}
      <div className="row">
        <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="导入风格文件"
          onChange={event => { const picked = event.target.files?.[0]; event.target.value = ''; if (picked) void readImport(picked); }} />
        <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}><Upload size={14} />导入风格</Button>
        <Button variant="secondary" size="sm" onClick={exportAll}><Download size={14} />导出风格</Button>
        <Button variant="secondary" size="sm" onClick={() => setCreating(true)}><Plus size={14} />新增风格</Button>
      </div>
    </div>

    <div className="style-filters">
      {row('收藏', [
        { key: 'all', label: '全部', count: styles.filter(style => passes(style, 'fav')).length, active: !favoriteOnly, onClick: () => setFavoriteOnly(false) },
        { key: 'mine', label: '我的收藏', count: styles.filter(style => passes(style, 'fav') && favorites.has(style.id)).length, active: favoriteOnly, onClick: () => setFavoriteOnly(true) },
      ])}
      {row('形式', ['全部', ...STYLE_FORMS].map(option => chipFor('form', option)))}
      <div className="style-filter-row">
        <span className="style-filter-label">未标注</span>
        <span className="small muted">{unlabeled} 项没有题材和历史背景</span>
      </div>
      {row('题材', ['全部', ...STYLE_GENRES].map(option => chipFor('genre', option)))}
      {row('历史背景', ['全部', ...STYLE_ERAS].map(option => chipFor('era', option)))}
      {otherOptions.length > 0 && row('其他', ['全部', ...otherOptions].map(option => chipFor('other', option)))}
    </div>

    <div className="style-search-row">
      <div className="style-search">
        <Search size={15} />
        <input aria-label="搜索风格" placeholder="搜索风格名称或素材" value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      <span className="small muted">显示 {visible.length} / {styles.length} 项</span>
    </div>

    <div className={`style-card-grid${compact ? ' is-compact' : ''}`} role="list" aria-label="风格卡片">
      {visible.map(style => {
        const favorited = favorites.has(style.id);
        return <article key={style.id} role="listitem" aria-selected={selectedId === style.id}
          className={`style-card${selectedId === style.id ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}
          tabIndex={disabled ? -1 : 0}
          onClick={() => pick(style)}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick(style); } }}>
          <button type="button" className={`style-card-star${favorited ? ' is-on' : ''}`} aria-pressed={favorited} aria-label={`${favorited ? '取消收藏' : '收藏'}${style.name}`}
            onClick={event => { event.stopPropagation(); toggleFavorite(style.id); }}>
            <Star size={15} fill={favorited ? 'currentColor' : 'none'} />
          </button>
          <div className="style-card-art" aria-hidden="true"><span>{style.name.slice(0, 1)}</span></div>
          <h4 className="style-card-name">{style.name}</h4>
          <p className="style-card-sub">{style.subtitle || '未写副标题'}</p>
          <Button variant="secondary" size="sm" className={`style-card-fav${favorited ? ' is-on' : ''}`} aria-pressed={favorited}
            onClick={event => { event.stopPropagation(); toggleFavorite(style.id); }}>
            <Star size={13} fill={favorited ? 'currentColor' : 'none'} />{favorited ? '已收藏' : '收藏'}
          </Button>
        </article>;
      })}
      {visible.length === 0 && <p className="muted style-card-empty">没有符合条件的风格。把筛选调回「全部」，或换个搜索词。</p>}
    </div>

    <div className="grid-2">
      {STYLE_FIELDS.map(([key, label]) => <Field key={key} label={label}>
        <textarea rows={2} disabled={disabled} value={value[key] ?? ''} onChange={event => onPatch({ [key]: event.target.value })} />
      </Field>)}
    </div>
    <Field label="禁写清单（每行一条）">
      <textarea rows={3} disabled={disabled} value={(value.forbidden ?? []).join('\n')} onChange={event => onPatch({ forbidden: event.target.value.split('\n') })} />
    </Field>
    {hint && <p className="small muted">{hint}</p>}

    {beforeActions}
    <div className="row end style-actions">
      <Button variant="secondary" onClick={onCancel}>取消</Button>
      <Button className="style-save-primary" onClick={onSave} disabled={saveDisabled}>{saveLabel}</Button>
    </div>

    <Modal open={creating} onClose={() => setCreating(false)} title="新增风格" description="用当前表单里的五个字段建一条自定义风格；名字必填，建好会进「我的收藏」。">
      <div className="stack">
        <Field label="名称（必填）"><input value={draftName} onChange={event => setDraftName(event.target.value)} aria-label="新风格名称" /></Field>
        <Field label="副标题"><input value={draftSubtitle} onChange={event => setDraftSubtitle(event.target.value)} aria-label="新风格副标题" /></Field>
        <div className="grid-2">
          <Field label="形式">
            <select value={draftForm} onChange={event => setDraftForm(event.target.value as LibraryStyle['form'])} aria-label="新风格形式">
              {STYLE_FORMS.map(form => <option key={form} value={form}>{form}</option>)}
            </select>
          </Field>
          <Field label="题材">
            <select value={draftGenre} onChange={event => setDraftGenre(event.target.value)} aria-label="新风格题材">
              <option value="">不标注</option>
              {STYLE_GENRES.map(genre => <option key={genre} value={genre}>{genre}</option>)}
            </select>
          </Field>
        </div>
        <Field label="历史背景">
          <select value={draftEra} onChange={event => setDraftEra(event.target.value)} aria-label="新风格历史背景">
            <option value="">不标注</option>
            {STYLE_ERAS.map(era => <option key={era} value={era}>{era}</option>)}
          </select>
        </Field>
        <p className="small muted">五个风格字段取当前表单里的内容，建好之后仍可继续改。</p>
        <div className="row end"><Button variant="secondary" onClick={() => setCreating(false)}>取消</Button><Button onClick={createStyle}>新建</Button></div>
      </div>
    </Modal>

    <Modal open={!!pending} onClose={() => setPending(undefined)} title="确认导入风格" description="确认后才会写入本地风格库。">
      <div className="stack">
        <p>将导入 <strong>{pending?.fresh.length ?? 0}</strong> 条，<strong>{pending?.duplicates.length ?? 0}</strong> 条 id 已存在。</p>
        {!!pending?.duplicates.length && <p className="small muted">已存在的 id 会被跳过，不会覆盖你当前的版本：{pending.duplicates.join('、')}</p>}
        <div className="row end">
          <Button variant="secondary" onClick={() => setPending(undefined)}>取消</Button>
          <Button onClick={applyImport} disabled={!pending?.fresh.length}>确认导入</Button>
        </div>
      </div>
    </Modal>
  </div>;
}