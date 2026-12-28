// Metro can resolve a transformed Angular component with the require condition.
// Keep the dependency on import-only Core in ESM, without copying its factories.
export {
  createDistanceBands, importSvgMap, parseCsv, readMapCsv, readMapTextTable, planMap, prepareAreaLayer, prepareContourLayers,
  prepareFlowLayer, prepareGeoHeatmapLayer, prepareMap, preparePointImage, preparePointLayer,
  prepareRasterLayer, prepareRegionBubbleLayer, prepareRouteLayer, prepareTileLayer,
  type MapResult, type PreparedMap, type Position,
  type CsvOptions, type MapCsvOptions, type MapTextTableOptions, type DataTable, type CsvMapData,
} from '@neural-maps/core';
