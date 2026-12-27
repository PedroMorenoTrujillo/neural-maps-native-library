# Neural Maps Native

Angular Native · MIT · development preview

## Español

Mapas de polígonos, puntos y burbujas para Angular Native 0.34.1, Expo 58.1.2 y React Native 0.88.2. Usa la proyección, cámara y selección geométrica de @neural-maps/core 1.0.1. NgIcon dibuja trazados SVG nativos. No hay WebView.

1. Con Node 22.22.3 ejecuta `npm ci`, `npm test` y `npm pack`. Instala el tarball en una aplicación Angular Native con las dependencias pares indicadas en package.json.
2. En la aplicación configura Metro con withAngularNative y envuelve el contenido en GestureRoot. Importa NativeMap en el componente anfitrión.
3. Prepara los polígonos GeoJSON o TopoJSON con prepareMap de Core y metadatos de procedencia. Comprueba el estado antes de usar el resultado. Proporciona un objeto NativeMapData estable. Al sustituirlo se reinicia la navegación.

`<neu-native-map #map [data]="atlas" locale="es" (selected)="inspect($event)" />`

Cada entrada de data vincula featureId con un valor numérico o nulo. names permite traducir etiquetas. children relaciona identificadores con mapas de detalle. La selección emite id, name, value y path, o undefined al tocar el fondo. El gesto de pinza amplía entre 1 y 12 veces. Con zoom se activa el arrastre. El giro aplica rotación geográfica. La leyenda permite seleccionar sin gestos y la animación de zoom respeta la reducción de movimiento.

exportSvg() devuelve el SVG de las geometrías visibles, sin controles ni leyenda, o una cadena vacía antes de recibir las medidas. Conserva la atribución y comprueba la licencia de tus datos al compartirlos.

## English

Polygon, marker and bubble maps target Angular Native 0.34.1, Expo 58.1.2 and React Native 0.88.2. Core 1.0.1 supplies projection, camera and hit testing. NgIcon renders native SVG paths without a WebView.

Run `npm ci`, `npm test` and `npm pack` on Node 22.22.3. Install the tarball and its peer dependencies in an Angular Native app. Configure withAngularNative in Metro, wrap the screen in GestureRoot and import NativeMap. Use Core's prepareMap with licensed polygon data and source metadata. Check the result before passing its value to the component.

`<neu-native-map #map [data]="atlas" locale="en" (selected)="inspect($event)" />`

Supply a stable NativeMapData object with title, map and data. Each datum pairs featureId with a number or null. Use names for localized labels, scale for a Core color scale and children for nested maps keyed by region ID. Replacing the input resets navigation. Selection emits id, name, value and path or undefined on background taps. Pinch to zoom from 1× to 12×, pan when enlarged, rotate geographic maps, or select via legend buttons. Zoom animation respects reduced motion.

exportSvg() returns visible geometry without controls or legend, or an empty string before layout. Preserve attribution when sharing.

## Capas 2D · 2D layers

En NativeMapData, projection admite equalEarth, mercator, miller y equirectangular (predeterminada). Para añadir puntos, prepara cada capa con preparePointLayer o prepareRegionBubbleLayer de Core. Comprueba status y pasa los resultados en pointLayers. Las burbujas regionales se obtienen mediante result.value.layer. Usa clases de color en scale.classes para permitir ocultar y restaurar intervalos. La leyenda y el filtrado usan el compilador de Core. El listado de regiones se pagina de ocho en ocho.

NativeMapData.projection accepts equalEarth, mercator, miller and equirectangular (default). Use Core's preparePointLayer or prepareRegionBubbleLayer and check status before supplying pointLayers. For regional bubbles use result.value.layer. Configure scale.classes to toggle ranges in the legend. Core drives both legend computation and class visibility. Region buttons are paged in groups of eight.

```ts
import {preparePointLayer, type PreparedMap} from '@neural-maps/core';
import type {NativeMapData} from '@neural-maps/native';

function cities(map: PreparedMap): NativeMapData {
  const result = preparePointLayer([
    {id: 'madrid', name: 'Madrid', coordinate: [-3.7, 40.4], symbol: 'diamond'},
  ], {id: 'cities', radius: 7});
  if (result.status === 'invalid') throw Error(result.diagnostic.message);
  return {map, title: 'Madrid', projection: 'equalEarth', data: [], pointLayers: [result.value]};
}
```

targetAt(frame, {x,y}) devuelve una región o un punto identificado por layerId e id. La selección da prioridad a la huella exacta del símbolo, sin tolerancia adicional. El puntero previsualiza donde el sistema lo permite. Solo una selección explícita emite selected. La cámara aplica viewTransform de Core a la base, con una capa independiente para símbolos y resaltado. Con más de 5000 vértices el giro muestra el ángulo y reproyecta al terminar el gesto.

targetAt(frame, {x,y}) returns a region or a point keyed by layerId and id. Exact symbol hits take precedence over polygons with zero additional tolerance. Hover previews on supporting platforms. Explicit selection emits selected. Camera changes apply Core's viewTransform to the base while symbols and highlights use a separate overlay. Above 5000 vertices, rotation previews the angle and reprojects on release.

## Scope · Alcance

Small point layers only. Every visible marker gets a button. Image symbols, dense layers, clustering UI and device validation are pending. Unsupported image layers produce an invalid layout. No datasets are bundled.

Capas de puntos pequeñas. Cada marcador visible tiene un botón. Quedan pendientes símbolos de imagen, capas densas, interfaz de agrupaciones y validación en dispositivos. Las capas de imágenes devuelven un resultado inválido. El SDK no incorpora cartografía.
