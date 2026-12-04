import type { Series } from '../../domain/series';
import { Button, Empty, Field } from '../../components/Ui';
import SeriesAssetGallery from './SeriesAssetGallery';
import { seriesAssetsRoute } from './seriesAssets';

export default function SeriesAssetsPage({ series, selected, navigate }: { series: Series[]; selected?: Series; navigate: (route: string) => void }) {
  return <div className="stack series-assets-page">
    <header className="page-heading series-assets-heading">
      <div>
        <h1>系列资产<span className="accent">。</span></h1>
        <p className="muted">按系列查看设定图，找到它出现在哪一集、哪一镜。</p>
      </div>
      {series.length > 1 || (series.length === 1 && !selected) ? <Field label="浏览系列">
        <select value={selected?.id ?? ''} onChange={event => navigate(seriesAssetsRoute(event.target.value))}>
          {!selected && <option value="" disabled>选择一个系列</option>}
          {series.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </Field> : selected ? <span className="series-assets-current"><span className="small muted">浏览系列</span><strong>{selected.name}</strong></span> : null}
    </header>
    {selected ? <SeriesAssetGallery key={selected.id} series={selected} navigate={navigate} />
      : series.length ? <Empty title="找不到这个系列" text="它可能已被删除。请从上方选择另一个系列。" />
      : <Empty title="还没有系列" text="先到作品集创建系列，再到分镜页导入资产。"><Button onClick={() => navigate('library')}>去作品集</Button></Empty>}
  </div>;
}
