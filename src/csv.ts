import {
  getPreparedPointAvailability, getPreparedRouteAvailability,
  type MapFrame, type MapPlanOptions,
} from '@neural-maps/core';

type Cell = string | number | null | undefined;
type Layers = Pick<MapPlanOptions, 'areaLayers' | 'pointLayers' | 'tileLayers' | 'routeLayers'>;
export type NativeCsvSource = 'regions' | 'points' | 'areas' | 'tiles' | 'routes';

function quote(value: Cell) {
  let text = String(value ?? '');
  // Keep negative numbers numeric. Guard text even after leading whitespace.
  if (typeof value === 'string' && /^(?:[\t\r\n]|\s*[=@+\-])/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function csv(rows: Iterable<readonly Cell[]>) {
  const lines: string[] = [];
  for (const row of rows) lines.push(row.map(quote).join(','));
  return lines.join('\r\n');
}

function availability(value: Cell) {
  return value === undefined ? 'absent' : value === null ? 'null' : 'value';
}

export function exportMapCsv(frame: MapFrame) {
  return csv([['id','name','value','availability'],
    ...frame.baseFeatures.map(f => [f.id,f.name,f.value,f.availability])]);
}

export function exportAreasCsv({areaLayers = []}: Layers) {
  return csv([['layer','id','name','value','availability'], ...areaLayers.flatMap(layer => {
    const byId = new Map(layer.values.map(row => [row.featureId,row.value]));
    return layer.map.features.map(feature => {
      const value = byId.get(feature.id);
      return [layer.id,feature.id,feature.name,value,availability(value)];
    });
  })]);
}

export function exportTilesCsv({tileLayers = []}: Layers) {
  return csv([['layer','id','name','x','y','value','availability'],
    ...tileLayers.flatMap(layer => layer.data.map(tile =>
      [layer.id,tile.id,tile.name,tile.x,tile.y,tile.value,availability(tile.value)]))]);
}

export function exportRoutesCsv({routeLayers = []}: Layers) {
  const planar = routeLayers.some(layer => layer.coordinateSpace === 'planar');
  return csv([['layer','id','name','value','coordinates','availability','color_value','color_availability',
    ...(planar ? ['coordinateSpace'] : [])], ...routeLayers.flatMap(layer => layer.routes.map(route => {
      const state = getPreparedRouteAvailability(layer,route.id);
      return [layer.id,route.id,route.name,state === 'absent' ? undefined : route.value,
        JSON.stringify(route.coordinates),state,route.colorValue,availability(route.colorValue),
        ...(planar ? [layer.coordinateSpace] : [])];
    }))]);
}

// Clusters are presentation only. Include every original, even a region
// without an anchor. Stream the rows to avoid spreading large point arrays.
function* pointRows({pointLayers = []}: Layers): Generator<readonly Cell[]> {
  const planar = pointLayers.some(layer => layer.coordinateSpace === 'planar');
  yield ['layer','id','name',...(planar ? ['x','y'] : ['longitude','latitude']),
    'value','availability','source_feature_id','color_value','color_availability',
    ...(planar ? ['coordinateSpace'] : [])];
  for (const layer of pointLayers) {
    const space = planar ? [layer.coordinateSpace] : [];
    const anchors = layer.regionData && new Map(layer.points.map(point => [point.id,point]));
    for (const row of layer.regionData ?? layer.points) {
      const feature = 'featureId' in row ? row.featureId : '';
      const id = row.id ?? feature;
      const point = 'coordinate' in row ? row : anchors?.get(id);
      yield [layer.id,id,point?.name ?? id,point?.coordinate[0],point?.coordinate[1],
        row.value,getPreparedPointAvailability(layer,id),feature,row.colorValue,
        availability(row.colorValue),...space];
    }
  }
}

export function exportPointsCsv(layers: Layers) {
  return csv(pointRows(layers));
}
