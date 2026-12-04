import { useMemo, useState } from 'react';
import { ArrowUpRight, Mic } from 'lucide-react';
import AssetImagePreview from '../../components/AssetImagePreview';
import { Button, Empty, Field, Modal } from '../../components/Ui';
import type { Series } from '../../domain/series';
import { collectSeriesAssets, type SeriesAsset } from './seriesAssets';

const kinds = { all: '全部', character: '角色', scene: '场景', prop: '道具', voice: '音色' } as const;
type Kind = keyof typeof kinds;

function shotLabel(numbers: number[]) {
  return numbers.length ? `第 ${numbers.join('、')} 镜` : '未被引用';
}

export default function SeriesAssetGallery({ series, navigate }: { series: Series; navigate: (route: string) => void }) {
  const [kind, setKind] = useState<Kind>('all');
  const [selectedKey, setSelectedKey] = useState<string>();
  const assets = useMemo(() => collectSeriesAssets(series), [series]);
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

function AssetCard({ asset, onOpen }: { asset: SeriesAsset; onOpen: () => void }) {
  const { cover, versions, kind } = asset;
  const voice = kind === 'voice';
  return <article className={`asset-card${voice ? ' is-voice' : ''}`}>
    <button type="button" className="asset-card-button" onClick={onOpen} aria-label={`查看「${asset.name}」资产`}>
      {!voice && <div className="asset-card-frame">
        <AssetImagePreview key={cover.asset.imageId} name={asset.name} imageId={cover.asset.imageId} />
        <span className="asset-card-slate">{versions.length > 1 ? '封面 · ' : ''}第{cover.episodeNumber}集</span>
      </div>}
      <span className="asset-card-info">
        <span className="asset-card-head"><strong>{voice && <Mic size={14} aria-hidden="true" />}{asset.name}</strong><span className="tag subtle">{kinds[kind]}</span></span>
        <span className="small muted">{versions.length === 1
          ? `${voice ? `第${cover.episodeNumber}集 · ` : ''}${shotLabel(cover.shotNumbers)}`
          : <>第 {versions.map(version => version.episodeNumber).join('、')} 集{asset.imageVersionCount > 1 ? ' · 多个图片版本' : ''}</>}</span>
      </span>
    </button>
  </article>;
}

function AssetDetail({ asset, onClose, onOpenEpisode }: { asset: SeriesAsset; onClose: () => void; onOpenEpisode: (id: string) => void }) {
  const [episodeId, setEpisodeId] = useState(asset.cover.episodeId);
  const version = asset.versions.find(item => item.episodeId === episodeId) ?? asset.cover;
  const voice = asset.kind === 'voice';
  return <Modal open wide onClose={onClose} title={asset.name} description="按集查看设定和关联镜头。需要修改时，打开对应的分镜页。">
    <div className={`series-asset-detail${voice ? ' is-voice' : ''}`}>
      {!voice && <AssetImagePreview key={JSON.stringify([version.episodeId, version.asset.imageId])} name={version.asset.name} imageId={version.asset.imageId} large />}
      <div className="series-asset-detail-info">
        {asset.versions.length > 1 ? <Field label="来源集">
          <select value={version.episodeId} onChange={event => setEpisodeId(event.target.value)}>
            {asset.versions.map(item => <option key={item.episodeId} value={item.episodeId}>第{item.episodeNumber}集{item.episodeTitle ? ` · ${item.episodeTitle}` : ''}</option>)}
          </select>
        </Field> : <strong>第{version.episodeNumber}集{version.episodeTitle ? ` · ${version.episodeTitle}` : ''}</strong>}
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
