import { useState } from 'react';
import { ArrowLeft, ArrowRight, Clapperboard, Plus, Shapes, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ASPECTS, EPISODE_STATUS_LABEL, RESOLUTIONS, episodeDuration, episodeLabel, episodeStatus, sortedEpisodes, type Aspect, type Resolution, type Series } from '../../domain/series';
import { addEpisode, deleteEpisode, setSeriesAspect, setSeriesResolution, updateSeries, useStudio } from '../../store/studio';
import { releaseVideos } from '../../store/media';
import { Button, Empty, Field, Modal, StatusChip } from '../../components/Ui';
import StyleSetupDialog from '../episode/StyleSetupDialog';
import SeriesAssetGallery from './SeriesAssetGallery';
export default function SeriesPage({ series, navigate }: { series: Series; navigate: (route: string) => void }) {
  const [renaming, setRenaming] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [name, setName] = useState(series.name);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [removing, setRemoving] = useState<{ id: string; label: string }>();
  const [tab, setTab] = useState<'episodes' | 'assets'>('episodes');
  const episodes = sortedEpisodes(series);

  const totalShots = episodes.reduce((total, episode) => total + episode.shots.length, 0);
  const totalSeconds = episodes.reduce((total, episode) => total + episodeDuration(episode), 0);

  return <div className="stack series-page">
    <div className="row between wrap series-head">
      <div className="row tight">
        <Button variant="ghost" size="sm" onClick={() => navigate('library')}><ArrowLeft size={15} /> 作品集</Button>
        <h1 className="series-title">{series.name}</h1>
        <Button variant="ghost" size="sm" onClick={() => { setName(series.name); setRenaming(true); }}>重命名</Button>
      </div>
      <div className="row tight">
        <span className="tag">{episodes.length} 集</span>
        <span className="tag">{totalShots} 镜</span>
        <span className="tag">{Math.round(totalSeconds)} 秒</span>
      </div>
    </div>

    <section className="panel stack series-settings">
      <div className="section-title"><h2>系列设定</h2><span className="small muted">本系列所有集共用画幅与分辨率</span></div>
      <div className="row wrap series-settings-row">
        <Field label="画幅" hint="竖屏 9:16 适合手机端漫剧；横屏 16:9 适合投屏与长视频。">
          <select value={series.aspect} onChange={event => {
            const next = event.target.value as Aspect;
            setSeriesAspect(series.id, next);
            toast.success(`画幅已改为 ${next}，已生成的视频需要重新生成才能套用。`);
          }}>
            {ASPECTS.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field label="分辨率" hint="720p 够用且快；1080p 更清晰但更慢更贵。">
          <select value={series.resolution} onChange={event => setSeriesResolution(series.id, event.target.value as Resolution)}>
            {RESOLUTIONS.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field label="生成规则" hint="本系列的设定图与视频使用同一份画风。">
          <div className="row wrap">
            <Button variant="secondary" size="sm" onClick={() => setStyleOpen(true)}>风格设置</Button>
            <Button variant="ghost" size="sm" onClick={() => navigate(`settings/templates?scope=project&series=${encodeURIComponent(series.id)}`)}>系列提示词规则</Button>
          </div>
        </Field>
      </div>
    </section>

    <StyleSetupDialog open={styleOpen} series={series} onClose={() => setStyleOpen(false)} />

    <div className="row tight series-tabs" role="tablist" aria-label="系列内容">
      <button role="tab" aria-selected={tab === 'episodes'} className={`series-tab ${tab === 'episodes' ? 'is-active' : ''}`} onClick={() => setTab('episodes')}><Clapperboard size={15} /> 集数</button>
      <button role="tab" aria-selected={tab === 'assets'} className={`series-tab ${tab === 'assets' ? 'is-active' : ''}`} onClick={() => setTab('assets')}><Shapes size={15} /> 剧集资产</button>
    </div>

    {tab === 'episodes' && <section className="panel stack">
      <div className="section-title"><h2>集数</h2><Button variant="ghost" onClick={() => { setTitle(''); setAdding(true); }}><Plus size={15} /> 新增集数</Button></div>
      {episodes.length === 0
        ? <Empty title="还没有集数" text="新增一集，再去聊天室写这一集的小说。"><Button onClick={() => setAdding(true)}><Plus size={15} /> 新增集数</Button></Empty>
        : <div className="table-scroll">
          <table className="episode-table">
          <caption className="sr-only">集数列表</caption>
          <thead><tr><th scope="col">集</th><th scope="col">标题</th><th scope="col">分镜</th><th scope="col">总时长</th><th scope="col">状态</th><th scope="col"><span className="sr-only">操作</span></th></tr></thead>
          <tbody>{episodes.map(episode => <tr key={episode.id}>
            <td className="episode-number">第{episode.number}集</td>
            <td><button className="text-button" onClick={() => navigate(`library/${series.id}/${episode.id}`)}>{episode.title || '未命名'}</button></td>
            <td>{episode.shots.length} 个镜头</td>
            <td>{episodeDuration(episode) > 0 ? `${episodeDuration(episode).toFixed(1)} 秒` : '—'}</td>
            <td><StatusChip tone={episodeStatus(episode) === 'generated' ? 'success' : episodeStatus(episode) === 'imported' ? 'running' : 'neutral'}>{EPISODE_STATUS_LABEL[episodeStatus(episode)]}</StatusChip></td>
            <td><div className="row end tight">
              <Button variant="ghost" size="sm" onClick={() => navigate(`library/${series.id}/${episode.id}`)}>进入分镜表 <ArrowRight size={14} /></Button>
              <button className="icon-button" aria-label={`删除 ${episodeLabel(episode)}`} onClick={() => setRemoving({ id: episode.id, label: episodeLabel(episode) })}><Trash2 size={15} /></button>
            </div></td>
          </tr>)}</tbody>
          </table>
        </div>}
    </section>}

    {tab === 'assets' && <section className="panel stack">
      <h2>剧集资产</h2>
      <SeriesAssetGallery key={series.id} series={series} navigate={navigate} />
    </section>}

    <Modal open={renaming} onClose={() => setRenaming(false)} title="重命名系列" description="只改显示名称，集数与分镜不受影响。">
      <form className="stack" onSubmit={event => { event.preventDefault(); if (!name.trim()) return; updateSeries(series.id, { name: name.trim() }); setRenaming(false); toast.success('已重命名'); }}>
        <Field label="系列名称"><input autoFocus value={name} maxLength={60} onChange={event => setName(event.target.value)} required /></Field>
        <div className="row end"><Button type="button" variant="secondary" onClick={() => setRenaming(false)}>取消</Button><Button type="submit">保存</Button></div>
      </form>
    </Modal>

    <Modal open={adding} onClose={() => setAdding(false)} title="新增集数" description="集号顺延取最大值 +1，不复用已删掉的号。">
      <form className="stack" onSubmit={event => {
        event.preventDefault();
        const episode = addEpisode(series.id, title.trim());
        setAdding(false); setTitle('');
        if (episode) { toast.success(`已新增第${episode.number}集`); navigate(`library/${series.id}/${episode.id}`); }
      }}>
        <Field label="集标题" hint="可留空，之后在分镜表顶栏改。"><input autoFocus value={title} maxLength={60} onChange={event => setTitle(event.target.value)} placeholder="例如：雪夜归人" /></Field>
        <div className="row end"><Button type="button" variant="secondary" onClick={() => setAdding(false)}>取消</Button><Button type="submit">新增集数</Button></div>
      </form>
    </Modal>

    <Modal open={!!removing} onClose={() => setRemoving(undefined)} title="删除这一集" description="这一集的剧本、分镜与资产都会一起删除。此操作无法撤销。">
      <p>确定删除「{removing?.label}」？同一系列的其它集不受影响。</p>
      <div className="row end">
        <Button variant="secondary" onClick={() => setRemoving(undefined)}>保留</Button>
        <Button variant="destructive" onClick={() => { if (!removing) return; releaseVideos(removing.id); deleteEpisode(series.id, removing.id); setRemoving(undefined); toast.success('已删除'); }}>确认删除</Button>
      </div>
    </Modal>
  </div>;
}
