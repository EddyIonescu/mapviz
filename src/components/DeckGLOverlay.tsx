import { useControl } from 'react-map-gl';
import { MapboxOverlay } from '@deck.gl/mapbox/typed';
import type { Layer } from '@deck.gl/core/typed';

interface DeckGLOverlayProps {
  layers: Layer[];
}

export function DeckGLOverlay({ layers }: DeckGLOverlayProps) {
  const overlay = useControl<MapboxOverlay>(
    () => new MapboxOverlay({ layers: [] }),
  );
  overlay.setProps({ layers });
  return null;
}
