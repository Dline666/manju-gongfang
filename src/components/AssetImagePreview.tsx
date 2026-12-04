import { Image as ImageIcon } from 'lucide-react';
import { useMediaUrl } from '../store/media';

export default function AssetImagePreview({ name, imageId, large = false }: { name: string; imageId?: string; large?: boolean }) {
  const { url, missing } = useMediaUrl(imageId);
  return <div className={`asset-image-preview${large ? ' is-large' : ''}`}>
    {url ? <img src={url} alt={`${name} 设定图`} loading={large ? undefined : 'lazy'} /> : <div className={`asset-image-placeholder${missing ? ' is-missing' : ''}`}>
      <ImageIcon size={22} aria-hidden="true" />
      <span>{missing ? '本机图片已丢失' : imageId ? '正在读取设定图…' : '未设置设定图'}</span>
    </div>}
  </div>;
}
