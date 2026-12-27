import {
  describeColorScale, getMapFeature, getMapPoint, hitTestMap, hitTestPoint, planMap, pointSymbolPath,
  type PreparedPointLayer, type PlannedPoint, visibleMapFeatures, withMapCamera, zoomCamera,
  type ColorScale, type MapCamera, type MapDatum, type MapFrame,
  type MapResult, type PreparedMap, type XY,
} from '@neural-maps/core';

export type NativeProjection = 'equalEarth' | 'equirectangular' | 'mercator' | 'miller';
export type NativeMapTarget = {kind: 'region'; id: string} | {kind: 'point'; layerId: string; id: string};

export interface NativeMapData {
  projection?: NativeProjection;
  pointLayers?: readonly PreparedPointLayer[];
  title: string;
  map: PreparedMap;
  data: readonly MapDatum[];
  names?: Readonly<Record<string, string>>;
  scale?: ColorScale;
  children?: ReadonlyMap<string, NativeMapData>;
}

export type NativeMapSelection = NativeMapTarget & {
  colorValue?: number | null;
  name: string;
  value: number | null;
  path: readonly string[];
}

export interface ViewState {
  camera: MapCamera;
  roll: number;
  selected?: NativeMapTarget;
  hidden: readonly number[];
}

export function home(): ViewState {
  return {hidden: [], camera: {zoom: 1, panX: 0, panY: 0}, roll: 0};
}

export function layout(data: NativeMapData, width: number, height: number, roll: number, hidden: readonly number[] = []) {
  const result = planMap(data.map, {
    pointLayers: data.pointLayers, hiddenColorClasses: {regions: hidden},
    width, height, padding: 14, zoomLimits: [1, 12],
    projection: data.map.coordinateSpace === 'planar' ? 'planar'
      : {name: data.projection ?? 'equirectangular', rotation: [0, 0, roll]},
    regionNames: data.names, data: [...data.data],
    colorScale: data.scale ?? (data.data.length ? undefined : {missingColor:'#94b6c4'}),
  });
  // Image footprints require a native image renderer. Avoid invisible hit targets.
  if (result.status === 'ok' && result.value.pointLayers.some(layer => layer.hasImageSymbols)) {
    return {status: 'invalid' as const, diagnostic: {
      code: 'UNSUPPORTED_IMAGE', path: 'pointLayers', message: 'Image symbols require native image support.',
    }};
  }
  return result;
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

export function targetAt(frame: MapFrame, point: XY): NativeMapTarget | undefined {
  const marker = hitTestPoint(frame, point.x, point.y, 0);
  if (marker) return {kind: 'point', id: marker.id, layerId: marker.layerId};
  const id = regionAt(frame, point);
  return id === undefined ? undefined : {kind: 'region', id};
}

export function describe(frame: MapFrame, target: NativeMapTarget, path: readonly string[]): NativeMapSelection | undefined {
  if (target.kind === 'point') {
    const p = getMapPoint(frame, target.layerId, target.id);
    return p && {...target, name: p.name, value: p.value, colorValue: p.colorValue, path};
  }
  const r = getMapFeature(frame, target.id);
  if (!r || r.classHidden) return undefined;
  return {...target, name: r.name, value: r.value, path};
}

export function legend(data: NativeMapData) {
  const values = data.data.flatMap(d => d.value === null ? [] : [d.value]);
  if (!data.scale && !values.length) return undefined;
  const result = describeColorScale(data.scale, values, {tickCount: 4});
  return result.status === 'ok' ? result.value : undefined;
}

function svg(frame: MapFrame, content: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${frame.width} ${frame.height}">${content}</svg>`;
}

function markerPath(point: PlannedPoint, active: boolean) {
  const d = pointSymbolPath(point.symbol, point.radius, point.rotation);
  const stroke = active ? '#f59e0b' : point.stroke;
  const width = active ? 3 : point.strokeWidth;
  return `<path transform="translate(${point.x},${point.y})" d="${d}" fill="${point.color}" fill-opacity="${point.opacity}" stroke="${stroke}" stroke-width="${width}" fill-rule="evenodd"/>`;
}

function foreground(frame: MapFrame, target?: NativeMapTarget) {
  const parts: string[] = [];
  if (target?.kind === 'region') {
    const region = getMapFeature(frame, target.id);
    const edge = region?.boundaryPath ?? region?.path;
    if (edge) parts.push(`<path d="${edge}" fill="none" stroke="#f59e0b" stroke-width="3"/>`);
  }
  for (const layer of frame.pointLayers) {
    for (const point of layer.points) {
      parts.push(markerPath(point, target?.kind === 'point' && target.layerId === layer.id && target.id === point.id));
    }
  }
  return parts.join('');
}

export function renderOverlay(frame: MapFrame, target?: NativeMapTarget) {
  const content = foreground(frame, target);
  return content ? svg(frame, content) : '';
}

// Only Core-generated geometry and hex paints enter SVG. Labels stay in native Text.
function polygons(frame: MapFrame, baseOnly = false) {
  const paths: string[] = [];
  for (const base of visibleMapFeatures(frame)) {
    const region = baseOnly ? base : getMapFeature(frame, base.id);
    if (!region || !region.path || region.classHidden) continue;
    const fill = /^#[0-9a-f]{6}$/i.test(region.color) ? region.color : '#b4c5d2';

    const outline = region.boundaryPath ?? region.path;
    paths.push(`<path fill-rule="evenodd" d="${region.path}" fill="${fill}"/>`);
    if (outline) paths.push(`<path d="${outline}" fill="none" stroke="#ffffff" stroke-width="${frame.baseFeatures.length > 40 ? 0.4 : 1.5}"/>`);
  }
  return paths.join('');
}

// Draw the base once. The native host applies Core's viewTransform without reparsing every polygon.
export function renderBase(frame: MapFrame) {
  return svg(frame, polygons(frame, true));
}

export function renderMapSvg(frame: MapFrame, selected?: string | NativeMapTarget): string {
  const target = typeof selected === 'string' ? {kind: 'region' as const, id: selected} : selected;
  return svg(frame, polygons(frame) + foreground(frame, target));
}
