import { HelpPopover } from '../../components/Ui';
import { PageHeader } from '../../components/PageHeader';
import { useStudio } from '../../store/studio';
import TemplateEditorPage, { templateTab } from './TemplateEditorPage';

export default function TemplatesPage() {
  const state = useStudio();
  const [, query] = location.hash.split('?');
  const params = new URLSearchParams(query);
  const seriesId = params.get('series') ?? state.activeSeriesId;
  const series = state.series.find(item => item.id === seriesId);
  return <div className="stack compact-page">
    <PageHeader title="提示词模板" help={<HelpPopover label="模板说明" title="提示词模板">
      <p>在这里修改聊天室三条规则，以及设定图和视频的生成正文。分镜 JSON 的固定输出契约只读，创作正文可以调整。</p>
      <p className="mt-2">全局模板是默认。本系列可单独覆盖某条规则，其余继续跟随全局。</p>
    </HelpPopover>} />
    <TemplateEditorPage key={`${location.hash}:${series?.id ?? ''}`} project={series} episodeId={params.get('episode') ?? state.activeEpisodeId ?? undefined} initialScope={series && params.get('scope') === 'project' ? 'project' : 'global'} initialKind={templateTab(params.get('kind'))} initialSub={params.get('sub') ?? undefined} />
  </div>;
}
