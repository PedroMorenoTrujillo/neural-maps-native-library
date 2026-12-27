// Metro can resolve a transformed Angular component with the require condition.
// Keep the dependency on import-only Core in ESM, without copying its factories.
export {
  createDistanceBands, importSvgMap, planMap, prepareAreaLayer, prepareContourLayers,
  prepareFlowLayer, prepareGeoHeatmapLayer, prepareMap, preparePointImage, preparePointLayer,
  prepareRasterLayer, prepareRegionBubbleLayer, prepareRouteLayer, prepareTileLayer,
  type MapResult, type PreparedMap, type Position,
} from '@neural-maps/core';
