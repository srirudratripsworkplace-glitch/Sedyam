import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

type ManagedImageProps = {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  fallbackLabel?: string;
};

export default function ManagedImage({ src, alt, className, fallbackClassName = 'managed-image-fallback', fallbackLabel = 'Image unavailable' }: ManagedImageProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <span className={fallbackClassName} role="img" aria-label={`${alt}: ${fallbackLabel}`}><ImageOff aria-hidden="true"/><small>{fallbackLabel}</small></span>;
  return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)}/>;
}
