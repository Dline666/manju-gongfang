import { useMemo, useState } from 'react';
import { ArrowUpRight, Mic } from 'lucide-react';
import AssetImagePreview from '../../components/AssetImagePreview';
import { Button, Empty, Field, Modal } from '../../components/Ui';
import type { Series } from '../../domain/series';
import { collectSeriesAssets, groupSeriesAssets, type GalleryAsset } from './seriesAssets';

const kinds = { all: '全部', character: '角色', scene: '场景', prop: '道具', voice: '音色' } as const;
type Kind = keyof typeof kinds;

function shotLabel(numbers: number[]) {
  return numbers.length ? `第 ${numbers.join('、')} 镜` : '未被引用';
}

export default function SeriesAssetGallery({ series, navigate }: { series: Series; navigate: (route: string) => void }) {
  const [kind, setKind] = useState<Kind>('all');
  const [selectedKey, setSelectedKey] = useState<string>();
  const assets = useMemo(() => groupSeriesAssets(collectSeriesAssets(series)), [series]);
  const visible = kind === 'all' ? assets : assets.filter(asset => asset.kind === kind);
  const selected = visible.find(asset => asset.key === selectedKey);

  return <div className="series-asset-gallery">
    <div className="series-asset-toolbar">
      <div className="row wrap tight" role="group" aria-label="资产分类">
        {(Object.keys(kinds) as Kind[]).map(value => <button type="button" key={value} aria-pressed={kind === value}
          className={`chip${kind === value ? ' is-active' : ''}`}
          onClick={() => { setKind(value); setSelectedKey(undefined); }}>{kinds[value]}</button>)}
      </div>
      <p className="small muted" aria-live="polite">{visible.length} 项资产</p>
    </div>
    {!visible.length ? <Empty title={assets.length ? `没有${kinds[kind]}资产` : '还没有资产'}
      text={assets.length ? '可以切换分类查看其他资产。' : '在任意一集导入分镜后，已登记的资产会出现在这里。'} />
      : <div className="asset-grid">{visible.map(asset => <AssetCard key={asset.key} asset={asset} onOpen={() => setSelectedKey(asset.key)} />)}</div>}
    {selected && <AssetDetail key={selected.key} asset={selected} onClose={() => setSelectedKey(undefined)}
      onOpenEpisode={episodeId => navigate(`library/${series.id}/${episodeId}`)} />}
  </div>;
}

function coverForm(group: GalleryAsset) {
  return group.forms.find(form => form.cover.asset.imageId) ?? group.forms[0];
}

function AssetCard({ asset, onOpen }: { asset: GalleryAsset; onOpen: () => void }) {
  const { cover, versions, imageVersionCount, label } = coverForm(asset);
  const { kind } = asset;
  const voice = kind === 'voice';
  const hasForms = asset.forms.length > 1;
  const episodeNumbers = [...new Set(versions.map(version => version.episodeNumber))];
  return <article className={`asset-card${voice ? ' is-voice' : ''}`}>
    <button type="button" className="asset-card-button" onClick={onOpen} aria-label={`查看「${asset.name}」资产`}>
      {!voice && <div className="asset-card-frame">
        <AssetImagePreview key={cover.asset.imageId} name={asset.name} imageId={cover.asset.imageId} />
        <span className="asset-card-slate">{(hasForms || label !== asset.name) ? `${label} · ` : versions.length > 1 ? '封面 · ' : ''}第{cover.episodeNumber}集</span>
      </div>}
      <span className="asset-card-info">
        <span className="asset-card-head"><strong>{voice && <Mic size={14} aria-hidden="true" />}{asset.name}</strong><span className="tag subtle">{kinds[kind]}</span></span>
        <span className="small muted">{hasForms ? `${asset.forms.length} 个形态` : versions.length === 1
          ? `${voice ? `第${cover.episodeNumber}集 · ` : ''}${shotLabel(cover.shotNumbers)}`
          : <>第 {episodeNumbers.join('、')} 集{imageVersionCount > 1 ? ' · 多个图片版本' : ''}</>}</span>
      </span>
    </button>
  </article>;
}

function AssetDetail({ asset, onClose, onOpenEpisode }: { asset: GalleryAsset; onClose: () => void; onOpenEpisode: (id: string) => void }) {
  const [formKey, setFormKey] = useState(() => coverForm(asset).key);
  const form = asset.forms.find(item => item.key === formKey) ?? coverForm(asset);
  const [versionKey, setVersionKey] = useState<string>();
  const options = form.versions.map((item, index, versions) => {
    const repeated = versions.filter(other => other.episodeId === item.episodeId).length > 1;
    const order = repeated ? versions.slice(0, index).filter(other => other.episodeId === item.episodeId).length + 1 : 0;
    return { item, key: repeated ? JSON.stringify([item.episodeId, item.asset.id]) : item.episodeId,
      label: `第${item.episodeNumber}集${item.episodeTitle ? ` · ${item.episodeTitle}` : ''}${order ? ` · 版本 ${order}` : ''}` };
  });
  const selected = options.find(option => option.key === versionKey) ?? options.find(option => option.item === form.cover)!;
  const version = selected.item;
  const voice = asset.kind === 'voice';
  return <Modal open wide onClose={onClose} title={asset.name} description="查看设定和关联镜头。需要修改时，打开对应的分镜页。">
    <div className={`series-asset-detail${voice ? ' is-voice' : ''}`}>
      {!voice && <AssetImagePreview key={JSON.stringify([version.episodeId, version.asset.id, version.asset.imageId])} name={version.asset.name} imageId={version.asset.imageId} large />}
      <div className="series-asset-detail-info">
        {asset.forms.length > 1 ? <Field label="形态">
          <select aria-label="形态" value={form.key} onChange={event => { setFormKey(event.target.value); setVersionKey(undefined); }}>
            {asset.forms.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        </Field> : form.label !== asset.name && <p className="small muted">形态：{form.label}</p>}
        {options.length > 1 ? <Field label="来源集">
          <select value={selected.key} onChange={event => setVersionKey(event.target.value)}>
            {options.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
        </Field> : <strong>{selected.label}</strong>}
        <div><h3>关联镜头</h3><p className="small muted">{shotLabel(version.shotNumbers)}</p></div>
        <div><h3>设定描述</h3><p className="media-detail-text">{version.asset.lock.trim() || version.asset.description.trim() || '未填写设定描述'}</p></div>
        <div className="row wrap">
          <Button size="sm" variant="secondary" onClick={() => { onClose(); onOpenEpisode(version.episodeId); }}>打开该集 <ArrowUpRight size={14} /></Button>
          <Button size="sm" variant="ghost" onClick={onClose}>关闭</Button>
        </div>
      </div>
    </div>
  </Modal>;
}
