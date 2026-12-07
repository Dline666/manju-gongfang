import { useMemo, useState } from 'react';
import { Mic } from 'lucide-react';
import { toast } from 'sonner';
import AssetImagePreview from '../../components/AssetImagePreview';
import { Button, Empty, Field, Modal } from '../../components/Ui';
import { assetKindNames, assetMatchKey, planManualAssetImport, seriesAssetCandidates, type AssetCandidate } from '../../domain/seriesAssetReuse';
import { episodeLabel, sortedEpisodes, type Episode, type Series } from '../../domain/series';
import type { AssetKind } from '../../domain/types';
import { importSeriesAssets } from '../../store/studio';

export function AssetVersionCaption({ candidate, local = false }: { candidate: AssetCandidate; local?: boolean }) {
  const { asset, voice, episode } = candidate;
  return <>
    <span className="row wrap tight"><strong>{asset.name}</strong><span className="tag subtle">{assetKindNames[asset.kind]}</span></span>
    <span className="small muted">{local ? '本集版本' : episodeLabel(episode)}{voice?.voiceId ? ` · 音色 ${voice.name}（${voice.voiceId}，${voice.speed ?? 1}×）` : ''}</span>
    {asset.kind === 'voice' && asset.voiceId && <span className="small muted">音色 {asset.voiceId} · {asset.speed ?? 1}×</span>}
    {(asset.lock.trim() || asset.description.trim()) && <span className="small muted media-detail-text">{asset.lock.trim() || asset.description.trim()}</span>}
  </>;
}

export default function SeriesAssetImportDialog({ series, episode, onClose }: { series: Series; episode: Episode; onClose: () => void }) {
  const [kind, setKind] = useState<AssetKind | 'all'>('all');
  const [sourceId, setSourceId] = useState('');
  const [checked, setChecked] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState<Series>();
  const candidates = useMemo(() => seriesAssetCandidates(series, episode.id), [series, episode.id]);
  const sources = sortedEpisodes(series).filter(item => item.id !== episode.id && item.assets.length);
  const selected = candidates.filter(item => checked.includes(item.key));
  const visible = candidates.filter(item => (!sourceId || item.episode.id === sourceId) && (kind === 'all' || item.asset.kind === kind));
  const plan = planManualAssetImport(series, episode, selected);
  const count = plan.added + plan.replaced.length;
  const confirmReplacement = !!plan.replaced.length && confirmed !== series;

  function toggle(candidate: AssetCandidate) {
    setConfirmed(undefined);
    setChecked(previous => previous.includes(candidate.key) ? previous.filter(key => key !== candidate.key)
      : [...previous.filter(key => !candidates.some(item => item.key === key && assetMatchKey(item.asset) === assetMatchKey(candidate.asset))), candidate.key]);
  }

  function commit() {
    if (confirmReplacement) { setConfirmed(series); return; }
    const result = importSeriesAssets(series, episode.id, selected.map(item => item.key));
    if (!result) { setConfirmed(undefined); toast.info('来源或本集资产已变更，请检查后再导入。'); return; }
    toast.success(`已导入 ${result.added + result.replaced.length} 项系列资产`);
    onClose();
  }

  return <Modal open onClose={onClose} wide fixed title="从系列资产库导入" description="选用同系列其他集的资产。导入后，这一集可以单独编辑。">
    <div className="stack reuse-dialog">
      <div className="series-asset-toolbar">
        <div className="row wrap tight" role="group" aria-label="来源资产分类">
          {(['all', 'character', 'scene', 'prop', 'voice'] as const).map(value => <button key={value} type="button" className={`chip${kind === value ? ' is-active' : ''}`} aria-pressed={kind === value} onClick={() => setKind(value)}>{value === 'all' ? '全部' : assetKindNames[value]}</button>)}
        </div>
        <Field label="来源集"><select value={sourceId} onChange={event => setSourceId(event.target.value)}>
          <option value="">全部剧集</option>
          {sources.map(item => <option key={item.id} value={item.id}>{episodeLabel(item)}</option>)}
        </select></Field>
      </div>
      {visible.length ? <div className="asset-grid">{visible.map(candidate => <label key={candidate.key} className="asset-card reuse-source-card" data-selected={checked.includes(candidate.key)}>
        {candidate.asset.kind === 'voice' ? <div className="reuse-voice"><Mic size={24} aria-hidden="true" /></div>
          : <AssetImagePreview name={candidate.asset.name} imageId={candidate.asset.imageId} />}
        <span className="reuse-source-caption"><AssetVersionCaption candidate={candidate} /></span>
        <input type="checkbox" aria-label={`选择${candidate.asset.name}（第${candidate.episode.number}集）`} checked={checked.includes(candidate.key)} onChange={() => toggle(candidate)} />
      </label>)}</div> : <Empty title={candidates.length ? '没有符合筛选的资产' : '其他剧集还没有资产'} text={candidates.length ? '切换来源集或分类查看。' : '在同系列其他集登记资产后，即可在此选用。'} />}
      {plan.ambiguous.length > 0 && <p className="alert">本集有多个同名版本，先区分名称再导入「{plan.ambiguous.join('、')}」。</p>}
      {plan.missingReferences.length > 0 && <p className="small muted">「{plan.missingReferences.join('、')}」的设定图可复用，图生图参考来源需要在本集重新挂载。</p>}
      {plan.replaced.length > 0 && <p className="alert">{confirmReplacement ? '将更换' : '请确认更换'}本集的「{plan.replaced.join('、')}」版本。已关联的镜头会继续使用这些资产。</p>}
      <div className="row between wrap"><span className="small muted" role="status">已选 {selected.length} 项{selected.length > count + plan.ambiguous.length ? ` · ${selected.length - count - plan.ambiguous.length} 项已在本集` : ''}</span>
        <div className="row wrap"><Button variant="secondary" onClick={onClose}>取消</Button>
          <Button disabled={!count} onClick={commit}>{confirmReplacement ? '检查更换版本' : plan.replaced.length ? '确认更换并导入' : `导入 ${count} 项`}</Button></div>
      </div>
    </div>
  </Modal>;
}
