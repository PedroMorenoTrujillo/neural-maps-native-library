import {
  getMapFeature, hitTestMap, planMap, visibleMapFeatures, withMapCamera, zoomCamera,
  type ColorScale, type MapCamera, type MapDatum, type MapFrame, type MapRegion,
  type MapResult, type PreparedMap, type XY,
} from '@neural-maps/core';

export interface NativeMapData {
  title: string;
  map: PreparedMap;
  data: readonly MapDatum[];
  names?: Readonly<Record<string, string>>;
  scale?: ColorScale;
  children?: ReadonlyMap<string, NativeMapData>;
}

export interface NativeMapSelection {
  id: string;
  name: string;
  value: number | null;
  path: readonly string[];
}

export interface ViewState {
  camera: MapCamera;
  roll: number;
  selected?: string;
}

export function home(): ViewState {
  return {camera: {zoom: 1, panX: 0, panY: 0}, roll: 0};
}

export function layout(data: NativeMapData, width: number, height: number, roll: number) {
  return planMap(data.map, {
    width, height, padding: 14, zoomLimits: [1, 12],
    projection: data.map.coordinateSpace === 'planar' ? 'planar'
      : {name: 'equirectangular', rotation: [0, 0, roll]},
    regionNames: data.names, data: [...data.data], colorScale: data.scale,
  });
}

export function viewport(base: MapResult<MapFrame>, camera: MapCamera) {
  return base.status === 'ok' ? withMapCamera(base.value, camera) : base;
}

export function zoom(frame: MapFrame, factor: number, anchor?: XY) {
  return zoomCamera(frame, factor, anchor);
}

export function regionAt(frame: MapFrame, point: XY) {
  return hitTestMap(frame, point.x, point.y)?.id;
}

export function describe(region: MapRegion, path: readonly string[]): NativeMapSelection {
  return {id: region.id, name: region.name, value: region.value, path};
}

// Only Core-generated geometry and hex paints enter SVG. Labels stay in native Text.
export function renderMapSvg(frame: MapFrame, selected?: string): string {
  const paths: string[] = [];
  for (const base of visibleMapFeatures(frame)) {
    const region = getMapFeature(frame, base.id);
    if (!region || !region.path || region.classHidden) continue;
    const fill = /^#[0-9a-f]{6}$/i.test(region.color) ? region.color : '#b4c5d2';
    const active = selected === region.id;
    const edge = active ? '#f59e0b' : '#ffffff';
    const outline = region.boundaryPath ?? region.path;
    paths.push(`<path fill-rule="evenodd" d="${region.path}" fill="${fill}"/>`);
    if (outline) paths.push(`<path d="${outline}" fill="none" stroke="${edge}" stroke-width="${active ? 4 : 1.5}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frame.width} ${frame.height}">${paths.join('')}</svg>`;
}
