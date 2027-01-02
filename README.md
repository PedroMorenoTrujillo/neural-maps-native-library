# Neural Maps Native

Angular Native · MIT

## Instalación · Installation

```bash
npm install @neural-maps/native
```

**ES**. En una aplicación Angular Native, npm instala Core automáticamente con Native. Importa `NativeMap` de `@neural-maps/native` y `prepareMap` de `@neural-maps/native/core`. Solo declara `@neural-maps/core` como dependencia directa si tu aplicación importa su API independiente.

**EN**. In an Angular Native app, npm installs Core automatically with Native. Import `NativeMap` from `@neural-maps/native` and `prepareMap` from `@neural-maps/native/core`. Only declare `@neural-maps/core` as a direct dependency if your app imports its standalone API.

## Importaciones en componentes · Component imports

**ES**. En un archivo con `@Component`, importa las funciones de preparación de `@neural-maps/native/core`. Metro puede resolver los componentes transformados con la condición `require`. Esta entrada expone las mismas funciones ESM de Core 1.0.1 mediante una condición `default`.

**EN**. In a file containing `@Component`, import preparation functions from `@neural-maps/native/core`. Metro may resolve transformed components under the `require` condition. This entry exposes the same Core 1.0.1 ESM functions through a `default` condition.

## Español

Mapas de polígonos, puntos y burbujas para Angular Native 0.34.1, Expo 58.1.2 y React Native 0.88.2. Usa la proyección, cámara y selección geométrica de @neural-maps/core 1.0.1. NgIcon dibuja trazados SVG nativos. No hay WebView.

1. Para probar una compilación local con Node 22.22.3, ejecuta `npm ci`, `npm test` y `npm pack`. Instala el tarball en una aplicación Angular Native con las dependencias pares indicadas en package.json.
2. En la aplicación configura Metro con withAngularNative y envuelve el contenido en GestureRoot. Importa NativeMap en el componente anfitrión.
3. Prepara los polígonos GeoJSON o TopoJSON con prepareMap de Core y metadatos de procedencia. Comprueba el estado antes de usar el resultado. Proporciona un objeto NativeMapData estable. Al sustituirlo se reinicia la navegación.

`<neu-native-map #map [data]="atlas" locale="es" (selected)="inspect($event)" />`

Cada entrada de data vincula featureId con un valor numérico o nulo. names permite traducir etiquetas. children relaciona identificadores con mapas de detalle. La selección emite id, name, value y path, o undefined al tocar el fondo. El gesto de pinza amplía entre 1 y 12 veces. Con zoom se activa el arrastre. El giro aplica rotación geográfica. La leyenda permite seleccionar sin gestos y la animación de zoom respeta la reducción de movimiento.

exportSvg() devuelve el SVG de las geometrías visibles, sin controles ni leyenda, o una cadena vacía antes de recibir las medidas. Conserva la atribución y comprueba la licencia de tus datos al compartirlos.

## English

Polygon, marker and bubble maps target Angular Native 0.34.1, Expo 58.1.2 and React Native 0.88.2. Core 1.0.1 supplies projection, camera and hit testing. NgIcon renders native SVG paths without a WebView.

To test a local build, run `npm ci`, `npm test` and `npm pack` on Node 22.22.3. Install the tarball and its peer dependencies in an Angular Native app. Configure withAngularNative in Metro, wrap the screen in GestureRoot and import NativeMap. Use Core's prepareMap with licensed polygon data and source metadata. Check the result before passing its value to the component.

`<neu-native-map #map [data]="atlas" locale="en" (selected)="inspect($event)" />`

Supply a stable NativeMapData object with title, map and data. Each datum pairs featureId with a number or null. Use names for localized labels, scale for a Core color scale and children for nested maps keyed by region ID. Replacing the input resets navigation. Selection emits id, name, value and path or undefined on background taps. Pinch to zoom from 1× to 12×, pan when enlarged, rotate geographic maps, or select via legend buttons. Zoom animation respects reduced motion.

exportSvg() returns visible geometry without controls or legend, or an empty string before layout. Preserve attribution when sharing.

## Capas 2D · 2D layers

En NativeMapData, projection admite equalEarth, mercator, miller y equirectangular (predeterminada). Para añadir puntos, prepara cada capa con preparePointLayer o prepareRegionBubbleLayer de Core. Comprueba status y pasa los resultados en pointLayers. Las burbujas regionales se obtienen mediante result.value.layer. Usa clases de color en scale.classes para permitir ocultar y restaurar intervalos. La leyenda y el filtrado usan el compilador de Core. El listado de regiones se pagina de ocho en ocho.

NativeMapData.projection accepts equalEarth, mercator, miller and equirectangular (default). Use Core's preparePointLayer or prepareRegionBubbleLayer and check status before supplying pointLayers. For regional bubbles use result.value.layer. Configure scale.classes to toggle ranges in the legend. Core drives both legend computation and class visibility. Region buttons are paged in groups of eight.

```ts
import {preparePointLayer, type PreparedMap} from '@neural-maps/native/core';
import type {NativeMapData} from '@neural-maps/native';

function cities(map: PreparedMap): NativeMapData {
  const result = preparePointLayer([
    {id: 'madrid', name: 'Madrid', coordinate: [-3.7, 40.4], symbol: 'diamond'},
  ], {id: 'cities', radius: 7});
  if (result.status === 'invalid') throw Error(result.diagnostic.message);
  return {map, title: 'Madrid', projection: 'equalEarth', data: [], pointLayers: [result.value]};
}
```

targetAt(frame, {x,y}) devuelve un elemento de región, área, ruta o punto identificado por layerId e id. La selección da prioridad a la huella exacta del símbolo, sin tolerancia adicional. El puntero previsualiza donde el sistema lo permite. Solo una selección explícita emite selected. La cámara aplica viewTransform de Core a la base, con una capa independiente para símbolos y resaltado. Con más de 5000 vértices el giro muestra el ángulo y reproyecta al terminar el gesto.

targetAt(frame, {x,y}) returns a region, area, route or point keyed by layerId and id. Exact symbol hits take precedence over polygons with zero additional tolerance. Hover previews on supporting platforms. Explicit selection emits selected. Camera changes apply Core's viewTransform to the base while symbols and highlights use a separate overlay. Above 5000 vertices, rotation previews the angle and reprojects on release.

## Rutas, áreas y agrupaciones · Routes, areas and clusters

- **ES**. Entrega capas validadas por Core en routeLayers y areaLayers. prepareRouteLayer conserva tramos separados al cruzar el antimeridiano. prepareFlowLayer proporciona curvas, puntas y cintas. Para celdas, usa prepareGeoHeatmapLayer. sharedScale unifica el dominio de regiones y áreas mediante el eje de Core. El orden de selección es punto, ruta, área y región. El evento incluye kind e id y, para capas, layerId.
- **EN**. Pass validated Core layers via routeLayers and areaLayers. prepareRouteLayer preserves antimeridian splits. prepareFlowLayer provides curves, arrows and ribbons. Use prepareGeoHeatmapLayer for cells. sharedScale binds regions and areas to one Core color axis. Picking checks points, routes, areas, then regions. Selection includes kind, id and layerId for layered items.

```ts
import {prepareRouteLayer, type PreparedMap} from '@neural-maps/native/core';
import type {NativeMapData} from '@neural-maps/native';

function crossings(map: PreparedMap): NativeMapData {
  const result = prepareRouteLayer([
    {id: 'pacific', coordinates: [[165, 37], [-165, 40]]},
  ], {id: 'routes', width: 3, color: '#14579a'});
  if (result.status === 'invalid') throw Error(result.diagnostic.message);
  return {map, title: 'Pacific', data: [], routeLayers: [result.value]};
}
```

Las capas de puntos con cluster.enabled exponen memberIds, registros originales y ajuste al grupo. Usa allowOverlap: false para que Core desplace los símbolos solapados. Al cambiar la cámara se invalida la selección de grupo porque los identificadores de celda pueden reutilizarse. El zoom máximo predeterminado es 12. Configura maxZoom en los datos y height en el componente si necesitas otra altura. La altura automática se adapta al ancho entre 232 y 420 puntos.

Point layers with cluster.enabled expose memberIds, source records and a zoom-to-group control. Use allowOverlap: false for Core collision placement. Camera changes clear the selected group because grid identifiers may be reused. maxZoom defaults to 12. The component height input overrides automatic sizing between 232 and 420 points.

## Imágenes, líneas y localizador · Images, lines and locator

Pasa a `images` un `Map` cuya clave sea el mismo objeto de `preparePointImage` usado en el punto. El valor es un PNG local en formato `data:image/png;base64,…`. La vista Image utiliza el ancla y el giro de Core. El área de selección es rectangular, incluida la zona transparente. Si falta el recurso se mantiene la huella vectorial. Activa `lineLabels` para colocar texto nativo sobre el tramo visible más largo, con detección de colisiones. `overview` muestra la ventana actual sobre la misma proyección. Con `overviewInteraction: true` puedes centrar y arrastrar la vista principal sin cambiar el aumento, y moverla con acciones accesibles. Por defecto sigue siendo informativa. Al ampliar un grupo, los miembros se separan durante 240 ms o inmediatamente con movimiento reducido.

Set `images` to a Map keyed by the exact `preparePointImage` resource used in the layer. Values are local PNG data URLs. Native Image follows Core's anchor and rotation. Picking uses the rectangle including transparent pixels. A missing resource leaves the vector footprint visible. Enable `lineLabels` for collision-aware native text aligned to the longest visible part of a line. Set `overview` for a linked viewport in the same projection. Set `overviewInteraction: true` to navigate the main camera at its current zoom by tapping or dragging the overview, with keyboard/assistive actions. The default remains informational. Expanding a group animates members for 240 ms unless reduced motion is enabled.

```ts
const model: NativeMapData = {
  title: 'Transit', map, data: [], pointLayers: [stations], routeLayers: [lines],
  images: new Map([[pin, pngDataUrl]]), lineLabels: true, overview: true,
};
```

`exportSvg()` includes configured PNGs and line captions. With the standalone API use `renderMapSvg(frame, selection, model)`. Use modest foreground layers. Each visible item has an accessible control. Device tests remain pending. No geography is bundled.

`exportSvg()` incluye imágenes y etiquetas de línea configuradas. En la API independiente usa `renderMapSvg(frame, selection, model)`. Utiliza capas pequeñas, cada elemento visible tiene su propio control accesible. Quedan pendientes las pruebas físicas. El SDK no incorpora cartografía.

## Detalle, presentación y valores · Detail, presentation and values

Usa `viewGeometry` para ajustar la vista a otra geometría preparada en el mismo espacio de coordenadas. Al ocultar una capa, mantén ese encuadre para comparar. `formatRegion(id, name, value)` devuelve el texto de la lista y de accesibilidad. `formatTooltip(item)` personaliza el texto del detalle sin insertar HTML en el SVG.

Set `viewGeometry` to a prepared extent in the same coordinate space. Keep that extent when hiding an overlay for a stable comparison. `formatRegion(id, name, value)` labels region controls and accessibility entries. `formatTooltip(item)` returns plain text without adding markup to the SVG export.

```html
<neu-native-map [data]="building" [regionData]="occupancy()" (selected)="inspect($event)" />
```

Mantén estable el objeto raíz. Actualiza `regionData` con otro array de `MapDatum` para cambiar los valores sin perder el zoom. Cada hijo usa sus propios datos. `animateDrilldown: true` acerca la cámara a la región durante 240 ms antes de entrar y conserva la cámara anterior al volver. Con movimiento reducido el cambio es inmediato. Las áreas se presentan en páginas de 12.

Keep the root model stable and replace `regionData` with a fresh array of `MapDatum` to repaint without losing zoom. Each child owns its own data. With `animateDrilldown: true`, the camera focuses on a region for 240 ms before entering. Back restores the previous view. Reduced motion skips the transition. Area controls display 12 entries per page.

## Superficies y cartogramas · Surfaces and tilemaps

ES — Con una primera capa de `prepareGeoHeatmapLayer`, asigna `surface: {layerId: layer.id, method: 'bilinear'}`. También admite `nearest` y `wrapLongitude`. Para curvas usa las bandas y líneas de `prepareContourLayers` con `prepareField: true` y pasa `surface: {layerId: bands.id, field}`. Al tocar, `value` conserva el dato original y `surfaceValue` recoge la muestra disponible. Los controles accesibles eligen el original. Para cartogramas usa `tileLayers` de Core y `tileLabels: true` para códigos cortos.

EN — Set `surface: {layerId: layer.id, method: 'bilinear'}` for a first area layer prepared with `prepareGeoHeatmapLayer`. Nearest sampling and longitude wrapping are optional. For contours supply bands and lines from `prepareContourLayers` with `prepareField: true`, then set `surface: {layerId: bands.id, field}`. On tap, area selections keep the source `value` alongside an optional sampled `surfaceValue`. Accessible keys select the source. For cartograms supply Core `tileLayers` and enable `tileLabels` for short IDs.

La imagen PNG local usa hasta 224 píxeles por lado. La cámara reutiliza esa textura al ampliar. El SVG vuelve a muestrear la vista actual. Con escala compartida o rejilla incompatible se mantienen los vectores.
The local PNG uses up to 224 pixels per side. Zoom reuses this texture. SVG export resamples the current viewport. Shared scales or incompatible grids retain vector fills. Device performance and visual sharpness at high zoom still require hardware checks.

Con `wrapLongitude: true` el giro cambia el meridiano central para evitar inclinar las celdas polares. With `wrapLongitude: true`, rotation changes the central meridian to keep polar cells valid.

## Proyección regional y series temporales · Regional projection and time series

Para Lambert usa projection = 'lambertConformalConic' con centralMeridian, parallels y latitudeLimit. viewGeometry fija el encuadre regional. El giro mantiene el meridiano. Los controles de regiones parten de la extensión visible. Cambia las entradas pointLayers y routeLayers del componente con arrays inmutables de Core para actualizar un periodo sin perder cámara ni selección. Conserva los ID de capa y elemento. Un array vacío oculta la capa y undefined recupera la serie del modelo. Solo se aplican al nivel raíz.

Use projection = 'lambertConformalConic' with centralMeridian, parallels and latitudeLimit. viewGeometry fits the regional extent. Roll preserves the central meridian. Region controls start with the visible extent. Bind new immutable Core arrays to the component's pointLayers and routeLayers inputs to update a period while retaining camera and selection. Keep layer and item IDs stable. An empty array hides the layer and undefined restores the model series. Overrides apply at the root only.

### Orthographic view and camera
Use `projection: 'orthographic'` and `globeCenter: [longitude, latitude]` in degrees. Drag horizontally to turn the globe or use the rotation button. Core clips the far hemisphere. Optional `sectors` take a region id, positive angular weight, six-digit hex color and radius in globe radii (above 1 through 2.1). Bind `activeSector` for emphasis. Sector taps return the corresponding region. Provide equivalent labelled controls for hidden regions. For a point-only map set `trackRegions: false`. The component's `focus` accepts a new `{center, zoom}` to navigate, null to return home or undefined for manual navigation. Reduced motion skips the transition.

### Vista ortográfica y cámara
Usa `projection: 'orthographic'` y `globeCenter: [longitud, latitud]` en grados. Arrastra en horizontal o usa el botón de giro. Core recorta el hemisferio oculto. Cada elemento de `sectors` indica el id de región, peso angular positivo, color hexadecimal de seis cifras y radio relativo al globo (mayor que 1 y hasta 2,1). Resalta uno con `activeSector`. El toque devuelve su región. Ofrece controles con etiquetas para las regiones ocultas. Para interactuar solo con puntos usa `trackRegions: false`. Cambia `focus` a `{center, zoom}` para navegar, null para volver al inicio o undefined para dejar la navegación manual. La preferencia de movimiento reducido omite la transición.

### Controlled overlays and edits

Bind `highlights` to an array of region, point or route targets. An empty array keeps the selection controlled. Keep layer IDs for points and routes. Use `selectTarget` to inspect an entity from a separate accessible table. Bind `captions` to region or point targets for Core collision placement, and `charts` to region IDs for proportional pie or ring sectors. Chart offsets are viewport fractions and radii are logical pixels. `chartSelected` emits region, slice ID and value. Provide equivalent labelled controls outside the plot.

Setting `editLayer` reserves long-press drags for points of that layer. Handle `pointDrag` with a temporary preview on move, save only on commit and discard on cancel. Core converts positions back to longitude and latitude. Supply updated `pointLayers` and `routeLayers` without replacing the base data or resetting the camera. Disable editing for normal panning.

### Superposiciones y edición controlada

Vincula `highlights` a una lista de regiones, puntos o rutas. La lista vacía mantiene el control externo. Conserva el identificador de capa para puntos y rutas. Usa `selectTarget` desde una tabla accesible. Vincula `captions` a regiones o puntos para distribuir los textos mediante Core. `charts` asocia sectores y anillos a regiones. Los desplazamientos son fracciones de la vista y los radios se expresan en píxeles lógicos. `chartSelected` comunica región, sector y valor. Añade controles equivalentes con etiquetas fuera del gráfico.

Con `editLayer` se arrastran los puntos de esa capa tras una pulsación larga. En `pointDrag`, muestra una vista previa durante move, guarda solo en commit y descarta en cancel. Core recupera longitud y latitud. Actualiza `pointLayers` y `routeLayers` conservando los datos base y la cámara. Desactiva la edición para desplazar el mapa.

### Offline XYZ, insets and vector order

Use a Core Mercator raster layer and a synchronous PNG resolver in `raster`. The native image layer receives PNG data URIs. Remote sources use the adapter below. Cache by tile key. `worldTile` samples an unpadded square global Mercator frame at 64 pixels per tile, suitable for previews. The grid displays XYZ coordinates. Rotation is disabled for this projection-bound background. Rectangular, elliptical and polygonal `insets` accept an independent `insetZoom` input with id and zoom. Use `layerOrder` for source, area, route and point layers. Native drawing and hit testing use the Core stack. Order text via the Core labels or markers slot (set marker on a caption) and images via the ID of their point layer. Set six-digit hex colors in `paint` and choose dots or hatch for a visual texture.

### XYZ local, recuadros y orden vectorial

Usa una capa ráster Mercator de Core con una función síncrona en `raster` que devuelva imágenes PNG en URI de datos. Las fuentes remotas usan el adaptador descrito abajo. Guarda cada tesela por clave. `worldTile` muestrea una vista mundial Mercator cuadrada sin márgenes a 64 píxeles por tesela para previsualización. La rejilla indica las coordenadas XYZ. El fondo mantiene fija la orientación. Los recuadros rectangulares, elípticos y poligonales de `insets` admiten una entrada independiente `insetZoom` con id y zoom. `layerOrder` controla la fuente, áreas, rutas y puntos mediante el orden de Core, también al pulsar. Ordena el texto mediante labels o markers (activa marker en el rótulo) y las imágenes mediante el ID de la capa de puntos. `paint` admite colores hexadecimales de seis cifras y texturas de puntos o trazos.

### Inset interaction and nested sectors

Pinch inside a rectangular, elliptical or polygonal inset to zoom about the local focus. One-finger panning is enabled above 1×. Tapping picks in the original map coordinate system. Cancelled gestures restore their initial camera. Bind `insetCameraChange` back to `insetZoom` to synchronize an external controller with id, zoom, panX and panY. The main camera is independent.

A chart part can supply children with id, value and six-digit hex color. Positive children whose values sum to the parent subdivide its angular span in the outer ring. Invalid subtotals fall back to a single parent sector. Sector events identify the actual part. Supply area edits through `areaLayers` to retain the camera during geometry changes.

### Gestos del recuadro y sectores anidados

Pellizca dentro del recuadro rectangular, elíptico o poligonal para ampliar alrededor del foco local. A partir de un zoom superior a 1× puedes desplazarlo con un dedo. El toque selecciona en el sistema de coordenadas original. Cancelar recupera la cámara inicial. Vincula `insetCameraChange` a `insetZoom` para sincronizar id, zoom, panX y panY con los controles externos. La cámara principal es independiente.

Cada sector admite hijos con id, valor y color hexadecimal de seis cifras. Si sus valores positivos suman el total del padre, se distribuyen en su arco exterior. Con subtotales inválidos solo se muestra el padre. El evento identifica el sector tocado. Usa `areaLayers` para conservar la cámara al editar geometrías.

### Remote XYZ, image fills and rich captions

Pass a Core `PreparedRasterLayer` to `remoteRaster(layer, {origins: ['https://tiles.example.org']})` and assign the result to `data.raster`. The app owner must approve each origin and the provider terms, attribution and cache policy. Use an anonymous HTTPS path template with z/x/y and optional subdomains. Queries, embedded credentials and unlisted origins are rejected. The default transport requests no credentials or redirects and rejects a different final URL. Where the platform cannot enforce redirect policy before the request, provide a transport that enforces it. The adapter is intended for trusted configuration, never arbitrary user URLs.

Only visible tiles are requested, four at once. The per-map memory cache holds up to 64 PNGs and 16 MiB of encoded characters. It evicts off-screen entries first. No-store tiles are discarded when they leave the view. Requests time out after 15 seconds by default. PNGs must be square, at most 1024 px and 1 MiB. On runtimes without streaming the byte limit is checked after buffering. Failed tiles can be retried. Export returns an empty string until every visible tile loads and the provider explicitly permits embedding via `allowExport: true`. SVG metadata retains attribution.

Pass decoded RGBA and dimensions up to 128×128 in `paint.texture`, optionally with `regionIds` and `opacity`. The clipped image is sampled at up to 256 px per side. `MapCaption.richText` uses Core lines and styled runs. Keep a plain text fallback and accessible controls.

### XYZ remoto, rellenos de imagen y rótulos enriquecidos

Usa `remoteRaster(layer, {origins: ['https://tiles.example.org']})` con una capa de Core en `data.raster`. Verifica las condiciones, atribución y caché del proveedor. Configura únicamente orígenes HTTPS de confianza y rutas XYZ anónimas. Se rechazan consultas, credenciales incrustadas y orígenes ajenos. El transporte pide omitir credenciales y redirecciones y rechaza una URL final distinta. Si la plataforma no puede impedir la redirección antes de la petición, aporta un transporte que sí pueda.

Se solicitan solo las teselas visibles, cuatro simultáneas. Caché en memoria de 64 PNG y 16 MiB de caracteres codificados por mapa. Las teselas no-store se retiran al salir de vista. Plazo predeterminado de 15 segundos, PNG cuadrados de hasta 1024 px y 1 MiB. Sin lectura progresiva el límite se verifica después de leer la respuesta. Hay reintento manual. Exportar requiere todas las teselas y permiso de inclusión mediante `allowExport: true`. Si falta alguno se devuelve una cadena vacía. La atribución se incluye en el SVG.

Admite una imagen RGBA decodificada de hasta 128×128 en `paint.texture`, con `regionIds` y `opacity` opcionales. Se recorta a un máximo de 256 px por lado. Usa líneas y fragmentos con estilo de Core en `MapCaption.richText`, con alternativa de texto sencillo y controles accesibles.

### Interpolación y etiquetas · Interpolation and captions

**ES** En `surface`, ajusta `blur` de 0 a 8 y `edgeFeather` de 0 a 36 píxeles lógicos. Se redondean a la resolución de la textura de hasta 224 px. El suavizado conserva la cobertura y el difuminado reduce el alfa hacia los huecos sin modificar valores ni selección. `showSourceBorders` aplica el trazo de las celdas también con orden de capas explícito. En `MapCaption`, `positions: ['center','above','below']` y `distance: 16` permiten a Core buscar sitios alternativos. Por defecto se usa solo el centro.

**EN** Use `surface.blur` from 0 to 8 and `surface.edgeFeather` from 0 to 36 logical pixels, rounded at the texture resolution of up to 224 px. Smoothing preserves coverage and feathering attenuates alpha near gaps. Both leave values and picking unchanged. `showSourceBorders` uses the source cell stroke even with explicit layer order. Set `MapCaption.positions` to `['center','above','below']` and `distance` to 16 to let Core resolve collisions at alternative positions. Center only is the default.

### Cámara, interacción y CSV

El componente acepta en `NativeMapData` los campos de Core `viewBounds`, `regionVisibility`, `hiddenLayers`, `hiddenColorClasses`, `colors`, `padding` y `zoomLimits`. El par mínimo y máximo prevalece sobre `maxZoom`. Los índices de clase de las regiones son el filtro inicial y se recuperan al restablecer. Ocultar una capa afecta a la presentación y conserva los registros originales para exportación.

Con `touchInteraction: 'page'` la página conserva el desplazamiento incluso con zoom. Los toques y los botones siguen activos. Con `'map'` se admite el arrastre desde el nivel inicial y con `'auto'` se conserva el comportamiento normal. El globo y la edición tienen gestos propios. `interaction` admite `tracking`, `selection`, `hover` y `tooltip` a nivel general, por `regions` y por `layers[id]`. Un valor global falso prevalece. Una capa excluida del toque deja pasar la selección a la siguiente. `description`, `showControls` y `clusterZoom` controlan el texto descriptivo, la barra de cámara y la ampliación de grupos. La activación de un grupo amplía por defecto; `clusterZoom: false` lo desactiva. `pointZoom: true` centra y amplía un paso al activar un punto individual (por defecto no amplía). `selectTarget` solo selecciona; `activateTarget` aplica la política de activación.

Tras medir, usa `getFrame()`, `getData()`, `setCamera(camera)`, `setView(center, zoom, animate)` o `fitBounds(bounds, options)`. Las tres operaciones de escritura devuelven un resultado de Core y antes de medir devuelven `NO_FRAME`. Escucha `cameraChange` y `hovered`. Durante la ampliación el dibujo vectorial conserva su tamaño de origen y se transforma. Al terminar el gesto se vuelve a dibujar con una ventana limitada a dos veces el ancho y alto del mapa. La selección usa la cámara de Core.

`exportCsv()` exporta regiones del nivel actual. Pasa `'areas'`, `'points'`, `'routes'` o `'tiles'` para exportar esas series. Los CSV conservan ceros, nulos, ausencias y miembros originales de clústeres. Se protegen las celdas de texto con prefijos de fórmula. El consumidor controla los permisos de datos y el destino del texto.

### Camera, interaction and CSV

Pass Core's `viewBounds`, `regionVisibility`, `hiddenLayers`, `hiddenColorClasses`, `colors`, `padding` and `zoomLimits` through `NativeMapData`. The limit pair takes precedence over `maxZoom`. Reset restores the initial region class mask. Hidden layers retain their original records for export.

Use `touchInteraction: 'page'` to scroll across a zoomed map while keeping taps and buttons. Choose `'map'` for initial panning or `'auto'` for the default handoff. Globe and editing use dedicated gestures. Restrict `tracking`, `selection`, `hover` and `tooltip` globally under `interaction` or locally under `regions` and `layers[id]`. A global false wins. Ineligible hits pass through to the next geometry. Use `description`, `showControls` and `clusterZoom` for descriptive text, camera controls and group expansion. Activating a group zooms in by default; `clusterZoom: false` disables it. `pointZoom: true` centers and zooms one step when activating an individual point (disabled by default). `selectTarget` only selects; `activateTarget` applies the activation policy.

After layout, use `getFrame()`, `getData()`, `setCamera(camera)`, `setView(center, zoom, animate)` or `fitBounds(bounds, options)`. The three setters return Core results, including `NO_FRAME` before measurement. Subscribe to `cameraChange` and `hovered`. During zoom the vector drawing scales from its initial size. At rest it redraws within twice the viewport width and height. Picking follows the Core camera.

`exportCsv()` returns current-level regions. Pass `'areas'`, `'points'`, `'routes'` or `'tiles'` for layer records. Exports distinguish zero, null and missing measurements, retain individual cluster members and guard spreadsheet formula prefixes in text. The consumer controls data permissions and where to send the text.

## Estado y exportación · State and export

```html
<neu-native-map #map [data]="atlas()" [camera]="camera()" [selectedTarget]="target()"
  (cameraChange)="camera.set($event)" (selected)="target.set($event ?? null)" />
```

**ES**. En la raíz, `[camera]` y `[selectedTarget]` delegan los cambios al consumidor. La propuesta solo aparece en el mapa cuando actualizas la entrada. Usa `undefined` para gestión local y `null` para selección controlada vacía. En los datos de cada nivel también puedes definir `camera`, `selectedId` o `selectedArea: {layerId, featureId}`. El resultado de un setter de cámara describe la propuesta. Consulta `getFrame()` para leer la vista aplicada. Para reemplazar datos activa `preserveViewOnUpdate`. Conserva la vista raíz si Core puede reproyectar el centro en el mismo espacio y ajustar el zoom. Puedes actualizar solo los valores con `[regionData]`.

**EN**. The parent owns root camera and selection when the inputs are set. Commit proposals by updating the inputs. Pass `undefined` for local control or `null` to control an empty selection. Level data can also specify `camera`, `selectedId` or `selectedArea: {layerId, featureId}`. Camera setters return proposals. Read the actual view with `getFrame()`. Opt in to `preserveViewOnUpdate` to retain the root center and constrained zoom across compatible data changes. The view resets when the transformed center is unavailable. Use `[regionData]` for value changes that should preserve a drill path.

```ts
const off = map.subscribe(event => console.log(event.type, event.sequence), {
  types: ['camera', 'selection', 'visibility', 'colorClass', 'restore']
})
const saved = map.captureState()
map.hideTooltip()
const restored = map.restoreState(saved)
off()
```

**ES**. Usa una instantánea del mismo componente, con el mapa raíz y el recorrido originales, en modo local. Comprueba `restored.status`. La instantánea es para la sesión y no se serializa. Ocultar el tooltip conserva la selección. Los errores de suscriptores salen por `eventError`. Cambia capas con `setLayerVisibility(id, visible)` y clases con `setColorClassVisibility('regions', index, visible)`. Observa `layerVisibilityChange` y `colorClassVisibilityChange`. Activa `showLegend` para la lista de capas, con `layerLabels` y `legendPosition` (`top-right` o `bottom-left`). El valor falso oculta también las escalas. `showLabels` permite nombres regionales automáticos en ausencia de etiquetas explícitas. El valor falso oculta también recuentos, rótulos de líneas y teselas.

**EN**. Restore a session snapshot on the same uncontrolled component, root map and drill path. Check `restored.status`. Snapshots are opaque and cannot be serialized. Hiding a tooltip keeps the selection. Subscriber failures reach `eventError`. Observe `layerVisibilityChange` and `colorClassVisibilityChange` when calling `setLayerVisibility(id, visible)` and `setColorClassVisibility('regions', index, visible)`. Enable `showLegend` for the layer key with `layerLabels` and `legendPosition` (`top-right` or `bottom-left`). False hides scales too. Enable `showLabels` for automatic region names when captions are absent. False hides captions, cluster counts, line and tile labels.

**ES**. `exportColorLegendSvg()` y `exportBubbleLegendSvg()` devuelven SVG o texto vacío si falta la leyenda. `exportAnnotationsJson()` incluye las capas preparadas y los identificadores elegidos en `annotationSources` para etiquetas, conectores y polígonos de un anillo. La exportación PNG requiere que la aplicación aporte una función nativa de confianza que capture solo la vista medida y devuelva base64. Espera al fin de las animaciones y comprueba la licencia del ráster. Sin autorización de exportación, la captura remota se rechaza.

**EN**. `exportColorLegendSvg()` and `exportBubbleLegendSvg()` return SVG or an empty string when unavailable. `exportAnnotationsJson()` includes prepared annotation layers plus the caption IDs, connector layers and single-ring polygon layers named in `annotationSources`. Supply a trusted native plot capture adapter for `exportPng`. Wait for rendering to settle. Remote rasters require explicit export permission. The optional example below uses the app's own native module and returns a PNG data URI in memory.

```ts
import {captureRef} from 'react-native-view-shot'
const uri = await map.exportPng(tag => captureRef(tag, {format: 'png', result: 'base64'}))
```

## Leyendas paginadas · Paged legends

```ts
import type {ColorLegendOptions, NativeMap} from '@neural-maps/native'

const rules: ColorLegendOptions = {
  regions: {title: 'Coverage', pageSize: 4, classToggle: 'automatic'},
  layers: {ports: {orientation: 'vertical', tickValues: [0, 10, 20]}},
  axes: {combined: {pageSize: 2, classToggle: 'controlled'}}
}

function nextPage(map: NativeMap) {
  const panel = map.getColorLegendPages().find(item => item.pageCount > 1)
  if (panel) return map.setColorLegendPage(panel.id, (panel.page + 1) % panel.pageCount)
}
```

**ES**. Pasa las reglas en `data.colorLegend` o usa `[colorLegend]="rules"` para cambiar la presentación raíz sin reiniciar la cámara, la página ni los filtros. Los índices empiezan en cero. `page` da la página inicial y `pageSize` acepta de 1 a 100 clases. Las clases conservan su índice global. Las escalas continuas usan marcas, sin paginación. Configura `tickCount` o `tickValues`, `formatValue`, `showMissing` y `missingLabel`. Usa `false` para ocultar una leyenda. El componente emite `eventError` si la configuración de una familia de leyendas es inválida y omite esa familia. El mapa sigue disponible.

Consulta `getColorLegendPages()` para obtener los identificadores de Web o usa `regions` para la escala regional independiente. Los ejes de Core en `data.colorAxes` agrupan regiones y capas. Tienen prioridad sobre el atajo `sharedScale`. Una petición de página inexistente devuelve un resultado inválido. El evento `colorLegendPageChange` y la suscripción `legendPage` se emiten solo cuando cambia la página. Las instantáneas incluyen páginas y máscaras. `exportColorLegendSvg()` contiene la página activa de cada escala.

La interacción de clases puede desactivarse, ejecutarse automáticamente o delegarse. Las clases regionales mantienen la interacción automática por defecto y el resto requiere activación explícita. En modo `controlled`, acepta una propuesta de `colorClassVisibilityChange` con `setColorClassVisibility(change.legendId, change.classIndex, change.visible)` únicamente si `change.applied` es falso. `hiddenClasses` incluye la propuesta para todos los miembros del eje.

**EN**. Set `data.colorLegend` or bind `[colorLegend]="rules"` to change presentation without resetting the root view. Pages are zero-based. `page` specifies the initial page and `pageSize` accepts 1–100 classes. Class indices stay absolute. Continuous scales use ticks. Use `tickCount` or `tickValues`, `formatValue`, `showMissing` and `missingLabel`. Pass `false` to hide a key. Invalid rules report through `eventError` and omit the affected legend family while retaining the map.

Read Web-compatible IDs from `getColorLegendPages()`. The `regions` alias addresses the independent regional key. Core axes in `data.colorAxes` take precedence over `sharedScale`. Invalid pages return an invalid result. `colorLegendPageChange` and `legendPage` fire only for changes. Session snapshots retain pages and class masks. The standalone SVG includes each current page. Regional classes default to automatic interaction. Other classes opt in. In controlled mode inspect `change.applied` before accepting a `colorClassVisibilityChange` proposal with `setColorClassVisibility(change.legendId, change.classIndex, change.visible)`. The proposed masks in `hiddenClasses` cover all axis members.

**ES / EN**. `data.bubbleLegend` admite orientación, títulos, marcas, formato y reglas por capa. Core calcula los radios a partir de las dimensiones medidas. / Bubble legends support orientation, titles, ticks, formatting and per-layer rules. Core calculates radii from the measured view. `data.formatValue` personaliza los valores de datos y conserva el formato de la cámara. / This formatter applies to data values independently of camera readouts.

## Capas SVG · SVG extensions

```ts
const remove = map.registerExportLayer('scale-note', (frame, ns) => ({
  status: 'ok',
  value: `<text id="${ns}-zoom" x="8" y="18">Zoom ${frame.camera.zoom}</text>`
}), {position: 'foreground', viewId: 'main'})
try {
  const document = map.exportSvg()
  // Pass the document to the host application.
} finally {
  remove()
}
```

**ES**. Registra únicamente funciones de confianza. Devuelven fragmentos SVG pasivos y autocontenidos con identificadores que empiezan por el espacio de nombres recibido seguido de un guion. Escapa los textos externos. Las fases de vista `geometry`, `screen` y `foreground` usan píxeles locales de la vista. Para un recuadro, consulta `frame.insets` por su identificador. `overlay` se coloca al final del documento. Para intercalar geometría usa `target` de Core y `placement` (`before` o `after`). `replaceAreaLayer` solo sustituye un área si se produjo contenido. La función de baja es idempotente. Una extensión fallida, recursiva o que cambia el mapa cancela el SVG. Los fragmentos no se montan en la interfaz ni se incluyen en capturas PNG.

**EN**. Register trusted callbacks only. Supply self-contained passive SVG primitives. Prefix IDs with the assigned namespace and a hyphen. Escape external text. View phases `geometry`, `screen` and `foreground` use local pixel coordinates. Read the inset frame from `frame.insets` by ID. The default `overlay` follows all views. Use a Core `target` with `placement` (`before` or `after`) for geometry slots. `replaceAreaLayer` replaces its area only for nonempty output. Removal is idempotent. Missing targets are skipped. Failed callbacks, recursive export or changes during export abort the document. These fragments are SVG-only and do not enter the native tree or PNG. Limits are 128 registrations, 256 characters per registration ID, 64 levels of nesting and 32 million characters across fragments. Scripts, linked resources, stylesheets and arbitrary HTML are unsupported.

## Navegación táctil y destinos · Touch navigation and targets

```ts
const data: NativeMapData = {
  ...model,
  preserveViewOnUpdate: true,
  navigation: {
    doubleClick: 'feature', panBounds: 'map', zoomFactor: 1.75,
    maxClusterZoomFactor: 3, transitionDuration: 180,
    labels: {zoomIn: 'Acercar', zoomOut: 'Alejar', reset: 'Restablecer'},
  },
  labels: {enabled: true, fontSize: 13, lineHeight: 18, fontWeight: 'bold', color: '#143858'},
  tooltip: {
    maxWidth: 280,
    kinds: {region: {formatter: item => ({title: item.name, lines: [String(item.value ?? '—')]})}},
  },
};
// Once measured / después de medir
map.focusRegion('east', 'main', true);
map.zoomBy(1.5, 'main');
map.activateItem({kind: 'point', layerId: 'stops', id: 'terminal'});
map.setInsetView('islands', [-15.4, 28], 2);
map.resetView('islands');
```

**ES**. El doble toque usa `navigation.doubleClick`. Con `'feature'` encuadra una región seleccionable si gana zoom y en otro caso amplía alrededor del toque. `'zoom'` siempre amplía y `false` libera el toque simple de la espera de 250 ms. El modo de página y la edición desactivan el doble toque. Los botones accesibles y las listas siguen disponibles. El factor predeterminado es 2, entre 1,01 y 8. El desplazamiento plano respeta la geometría proyectada con margen salvo en ráster o con `panBounds: 'none'`. El globo gira por defecto y admite `drag: 'pan'`. Una transición de 0 ms o movimiento reducido aplica la cámara inmediatamente.

`zoomBy`, `focusRegion` y `resetView` reciben un identificador de vista y un indicador de animación opcionales. Las cámaras principal y de recuadro permiten animación. El cuarto argumento de `setInsetView` también activa la transición. El atributo Angular `[focus]` sigue aceptando un centro y zoom. `setView` resuelve el recuadro propietario de la coordenada. `setInsetCamera` y `setInsetView` devuelven un resultado de Core y emiten `insetCameraChange` al aceptar la cámara. `resetView()` conserva la selección y restablece también los recuadros en mapas locales. `reset()` también borra la selección local y cancela las animaciones anteriores. Sigue siendo inmediato; `reset(true)` usa las transiciones de cámara, como el botón Restablecer, salvo con movimiento reducido o duración cero. Las entradas controladas conservan la última propuesta aceptada.

`activateItem` busca primero en la vista principal y después en los recuadros salvo si especificas `viewId`. Acepta `region`, `area`, `tile`, `route`, `point`, `bubble` y `cluster`. Burbujas y grupos emiten el tipo nativo `point`. Usa `activateTile` o `selectArea` para dirigirte a una capa. Un destino ausente o desactivado devuelve un diagnóstico. `preserveViewOnUpdate` conserva la rama disponible por ID, cámara y selección válidas. Exige los mismos miembros para un grupo y las mismas referencias de mapa, proyección y recuadros para conservar las cámaras locales de recuadros.

La opción `labels` configura los rótulos de región y punto con posición, alineación, giro, tipografía y color hexadecimal. El trazado y la exportación comparten la medición de Core. `tooltip` resuelve primero la capa, luego el tipo y por último el mapa. Admite `nullFormatter`, título y líneas de texto, `touch: false`, `enabled: false`, ancho máximo y colores. Devolver `false` o `null` lo oculta. La lectura de una entrada accesible sigue disponible al desactivar el tooltip táctil.

**EN**. The default `doubleClick: 'feature'` fits a selectable region when that increases zoom. Otherwise it zooms around the tap. Use `'zoom'` for anchored zoom only or `false` for immediate single taps without the 250 ms wait. Page and edit modes disable double taps. Accessible buttons and lists remain available. Zoom defaults to 2, with a supported factor of 1.01 to 8. Flat panning stays within a gutter around projected geometry except on rasters or with `panBounds: 'none'`. Orthographic dragging rotates by default. Choose `drag: 'pan'` to pan instead. Set `transitionDuration` to 0 for immediate changes. Reduced motion also bypasses animation.

`zoomBy`, `focusRegion` and `resetView` accept an optional view ID and animation flag. Animation is opt-in on both main and inset views. The fourth argument of `setInsetView` also enables animation. Angular `[focus]` still accepts center and zoom. `setView` resolves the inset owning the coordinate. `setInsetView` and `setInsetCamera` return Core results and emit accepted cameras via `insetCameraChange`. Local `resetView()` preserves selection and also resets inset cameras. `reset()` also clears local selection and cancels previous animations. It remains immediate; `reset(true)` uses the camera transitions like the Reset button, except with reduced motion or zero duration. Controlled inputs retain the last accepted proposal.

`activateItem` checks the main view then insets unless given a `viewId`. Use the original kind and layer ID for areas, tiles, routes, points, bubbles and clusters. Bubbles and clusters emit native point selections. Regions require only their ID. `activateTile` and `selectArea` address a specific layer. Missing or disabled references return diagnostics. `preserveViewOnUpdate` retains surviving drill levels by ID and revalidates cameras and selections. Cluster membership must match. Local inset cameras require unchanged map, projection and inset references.

`labels` styles point and region captions with placement, alignment, rotation, typography and hex colors. Core measures the same runs for drawing and SVG export. Tooltip formatters resolve by layer, kind and map, in that order. Use `nullFormatter` for missing values, return a title and text lines for structured output or return `false` or `null` to hide it. Options include `maxWidth`, colors, `enabled` and `touch`. Disabling touch tooltips leaves accessible list selection available.

## Globo durante el arrastre · Globe motion

**ES**. El componente ya reconoce el giro. Si otra superficie gestiona el puntero, llama una sola vez a `map.beginGlobeDrag()` al empezar. Puede devolver `undefined`, por ejemplo si el globo no se ha medido o la página controla el desplazamiento. Si devuelve un gesto, usa `move(dx, dy)` con el desplazamiento acumulado desde el inicio en píxeles lógicos del mapa principal. Termina con `finish()` o cancela con `finish(true)`. Descarta el gesto después del cierre o de un cambio de mapa.

**EN**. The component already handles globe rotation. If a separate surface owns pointer events, call `map.beginGlobeDrag()` once at the start. It can return `undefined`, for example before layout or when the page owns scrolling. When a gesture is available, pass cumulative offsets from pointer down to `move(dx, dy)` in the main map’s logical pixels. Call `finish()` to commit or `finish(true)` to cancel. Discard the gesture after it ends or the map changes.

```ts
const globeMotion = prepareGlobeMotion(map, topology, {
  objectName: 'countries', idProperty: 'name', maxRadius: 160, tolerance: 0.4,
});
const model: NativeMapData = {map, title, data, projection: 'orthographic', globeMotion};
```

**ES**. Prepara la vista temporal una vez usando el mismo TopoJSON cuantizado y las mismas opciones que en `prepareMap`. Conserva los extremos y comparte los arcos entre polígonos. La tolerancia limita la desviación geométrica de los vértices antes del recorte en el horizonte, en píxeles lógicos para el radio indicado. El máximo admitido es 0,5. No es una garantía de igualdad entre píxeles rasterizados. Si Core rechaza la geometría, los identificadores o anillos difieren o el radio supera el límite, se usa el original. Solo se usa durante el giro a escala inicial, sin selección, etiquetas superpuestas, sectores, textura, recuadros ni otras capas incompatibles. Al soltar se proyectan todos los vértices y al cancelar se recupera el centro anterior. Durante el giro la consulta de estado, los eventos y el SVG siguen describiendo la última vista confirmada. La selección usa la geometría completa. Un cálculo más corto no garantiza mayor frecuencia de cuadros.

**EN**. Prepare once with the same quantized TopoJSON and options as `prepareMap`. The transient geometry keeps endpoints and shared arcs. Tolerance limits vertex deviation before horizon clipping in logical pixels at the given radius, up to 0.5. Rasterized pixels can differ. Invalid geometry, mismatched IDs or rings, larger radii and incompatible overlays fall back to the original. Only an unselected home-scale orthographic drag uses the derivative. Release restores every vertex. Cancellation restores the previous center. State, events and SVG describe the last committed view while dragging. Selection always uses full geometry. Faster layout does not guarantee smoother presentation.

## Información compartida · Shared tooltips

```ts
const tooltip: NativeTooltipOptions = {
  shared: {maxItems: 4, tolerance: 2},
  sharedFormatter: ({items}) => ({
    lines: items.map(item => ({runs: [
      {text: item.name, fontWeight: 'bold'},
      {text: item.value == null ? '' : ' · ' + item.value, color: '#a2e8fc'},
    ]})),
  }),
};
```

**ES**. `sharedTooltip` consulta Core en la vista superior y excluye capas con seguimiento o tooltip desactivado antes de limitar los resultados. El puntero o el toque aportan el píxel. Las listas usan el formato individual. El contenido estructurado admite título y líneas de texto con color hexadecimal, tamaño de 10 a 48, cursiva y negrita. Límites de 64 líneas, 128 fragmentos por línea, 256 en total y 4096 caracteres. Los rótulos de punto y región combinan el estilo de mapa, `labels.kinds` y `labels.layers`, en ese orden. El evento `pointer` incluye acción, vista, píxel y coordenadas de Core cuando existen. `data.changed` detalla los conjuntos sustituidos por referencia. Se puede escuchar con `onEvent` o `subscribe` y recoger errores del suscriptor con `onEventError`. Las transiciones de recuadros son independientes. Un gesto o nuevo destino cancela el anterior. Se respeta el movimiento reducido.

**EN**. `sharedTooltip` queries Core in the topmost view. Disabled layers are excluded before the hit limit. Pointer and touch supply a pixel. Lists use single-item formatting. Titles and lines support text runs with hex colors, sizes from 10 to 48, italic and bold. Limits are 64 lines, 128 runs per line, 256 total and 4096 characters. Point and region captions merge map defaults, `labels.kinds` and `labels.layers` in order. Pointer events include action, view, pixel and available Core coordinates. The `data.changed` list reports replaced series by reference. Use `onEvent` or `subscribe` and handle subscriber errors through `onEventError`. Inset transitions are independent. Gestures and new targets interrupt them. Reduced motion is respected.

### Recuadros, interacción y tooltips / Insets, interaction and tooltips

**ES**. Las cámaras son independientes por defecto. Con `navigation.syncInsetZoom: true`, un cambio de zoom aplicado replica el nivel absoluto alrededor del centro de cada vista mediante Core, con sus propios límites. Un desplazamiento sin zoom no se replica. Se excluyen cámaras controladas y recuadros vinculados a `insetZoom`. Los cambios derivados no vuelven a emitir el evento original. Al iniciar un gesto sobre una esquina transparente, Core identifica la vista que hay debajo. La vista de inicio mantiene el gesto hasta que termina o se cancela.

**EN**. Cameras are independent by default. With `navigation.syncInsetZoom: true`, an applied zoom change mirrors the absolute level around each view’s center through Core, subject to that view’s limits. Panning alone is local. Controlled cameras and insets bound to `insetZoom` are excluded. Derived changes do not echo the original event. Core picks the underlying view when a gesture starts over a transparent corner. The initial view retains ownership until completion or cancellation.

```ts
const options = {
  navigation: { syncInsetZoom: true },
  tooltip: { position: 'point', placement: 'top', offset: 10 },
  interaction: { layers: { cities: { items: { madrid: { selection: false } } } } },
  itemAppearance: { layers: { cities: { items: {
    madrid: { fill: '#125071', states: { hover: { fill: '#bc5524' } } }
  } } } }
} as const;
```

**ES**. Las reglas `interaction.regions.items[id]` e `interaction.layers[layerId].items[id]` separan seguimiento, selección, hover y tooltip. Las reglas de estilo para puntos, burbujas, agrupaciones, rutas y teselas combinan tipo, clase, capa, clase local e identificador. Los estados son `hover`, `selected` e `inactive`. Se admiten colores #RRGGBB, opacidades entre 0 y 1 y grosor de 0 a 64 según la geometría. El tooltip se muestra debajo del mapa por defecto. Para superponerlo se puede elegir `point`, `pointer` o `fixed`. La función opcional `positioner` recibe medidas locales y su resultado se limita al área disponible.

**EN**. Rules under `interaction.regions.items[id]` and `interaction.layers[layerId].items[id]` separate tracking, selection, hover and tooltip eligibility. Point, bubble, cluster, route and tile styles combine kind, class, layer, local class and item ID. States include `hover`, `selected` and `inactive`. Supported values include #RRGGBB colors, opacity from 0 to 1 and stroke width from 0 to 64 where applicable. Tooltips appear below the map by default. Choose `point`, `pointer` or `fixed` for an overlay. The optional `positioner` receives local measurements and its result is clamped to the available area.

### Leyendas de recuadros / Inset keys

**ES**. Con `showInsetLegend: true`, cada recuadro con regiones muestra una lista accesible con nombre, color y valor. Se usa el color planificado por Core. La escala es la misma que en la vista principal. Cada lista pagina de ocho en ocho. Pulsar una fila selecciona la región dentro de su recuadro y entrega su `viewId`. Se respetan las clases ocultas, las reglas de selección y el formato de región. La lista se oculta con `showLegend: false` o `trackRegions: false`. Es un control de la interfaz y no forma parte del SVG exportado.

**EN**. Set `showInsetLegend: true` to show an accessible list of names, colors and values for each inset with regions. Each list uses Core’s planned colors on the map’s scale, with independent pages of eight entries. Pressing a row selects the region in that inset and reports its `viewId`. Hidden classes, selection rules and region formatting apply. Either `showLegend: false` or `trackRegions: false` hides the lists. These controls are outside the exported SVG.

### Eventos XYZ / XYZ tile events

**ES**. `onRasterTileEvent` informa del resultado de cada intento visible. El estado `loaded` llega desde el componente Image nativo después de cargar la imagen. Un fallo de transporte, validación o decodificación emite `error`. Reintentar una tesela inicia otro intento. Un cambio de cámara que cancela una descarga no genera un fallo. La tesela de Core conserva sus coordenadas y URL, sin adjuntar los bytes de imagen. Evita registrar URLs completas.

**EN**. `onRasterTileEvent` reports each visible attempt. The native Image load event confirms `loaded`. Transport, validation or decoding failures report `error`. A retry starts a new attempt. Cancelling an obsolete request during a camera change does not report a failure. The original Core tile contains its coordinates and URL, without image bytes. Avoid logging full URLs.

```ts
import type { RasterTileEvent } from '@neural-maps/native';

function onRasterTileEvent({ layerId, tile, status }: RasterTileEvent) {
  console.info(layerId, tile.z, tile.column, tile.row, status);
}
```

**ES**. Añade la función al objeto de datos del mapa o usa `map.subscribe` con el filtro `{ types: ['rasterTile'] }`. El evento de la suscripción incluye el resultado en `event.event`. La capa local debe resolver una imagen PNG válida para que se monte Image. Si no produce una imagen no hay intento de decodificación.

**EN**. Add the function to the map data object or filter `map.subscribe` with `{ types: ['rasterTile'] }`. The subscription exposes the result as `event.event`. A local resolver must supply a valid PNG for Image to mount. No image means no decode attempt.

## Marcadores, rótulos interactivos y escalas

Un marcador de Core usa `{kind:'marker',id}`. Un punto usa `{kind:'point',layerId,id}`. Pueden compartir identificador. Al superponerlos, Core resuelve el orden de las capas. Para activar un rótulo de forma independiente, asigna un identificador único a `MapCaption` y establece `interactive:true`. Solo se puede activar si Core lo ha colocado. Su destino es `{kind:'annotation',id}`. El evento conserva el texto, el anclaje y la caja girada en `NativeLabelAnnotation`.

Enlaza `[selectedTarget]` para controlar la selección. Con `null` la selección está vacía y con `undefined` el mapa la gestiona. Los callbacks se ejecutan al proponer la selección, también cuando la aplicación aún debe aceptarla. Usa `subscribe` y comprueba `event.applied` en los eventos de tipo `selection`. Si cambian las mediciones, `preserveViewOnUpdate:true` mantiene un marcador por su identificador mientras siga disponible.

## Markers, interactive labels and scales

A Core marker uses `{kind:'marker',id}`. A point uses `{kind:'point',layerId,id}`. They can share an ID. Core layer order determines which one receives a tap. Set `interactive:true` on a uniquely identified `MapCaption` to activate it separately from its anchor. Only placed captions are available. Use `{kind:'annotation',id}` for activation. The callback receives a `NativeLabelAnnotation` with its text, anchor target and rotated bounds.

Bind `[selectedTarget]` to control selection. Pass `null` for an empty selection or `undefined` to let the map manage it. Callbacks also run for proposed selections awaiting approval. Subscribe to `selection` events and check `event.applied`. When measurements change, `preserveViewOnUpdate:true` keeps an available marker selected by ID.

```ts
import type {NativeMapData, NativeLabelAnnotation, PlannedAnnotation} from '@neural-maps/native';

export function withStation(
  atlas: NativeMapData,
  onMarkerSelect: (id: string) => void,
  onAnnotationSelect: (label: NativeLabelAnnotation | PlannedAnnotation) => void,
): NativeMapData {
  return {
    ...atlas, preserveViewOnUpdate: true,
    markers: [{id:'station', name:'Atlantic', coordinate:[-36, 25], value:0}],
    onMarkerSelect, onAnnotationSelect,
    interaction: {markers:{selection:true}, annotations:{hover:true}},
    colorLegend: {indicator:true, fontSize:15, textColor:'#164567', maxLegends:3},
  };
}
```

**ES**. La leyenda muestra el color y valor de la entidad activa, incluido el cero. Se omiten valores ausentes, grupos, marcadores, rótulos y clases ocultas o de otra página. Se pueden ajustar el fondo, el borde y la tipografía de las filas. El indicador está en la lista accesible y no se exporta como parte de la escala estática.

**EN**. The legend shows the active item's color and value, including zero. Missing values, clusters, markers, captions and hidden or off-page classes are excluded. Rows support background, border and text styling. The indicator belongs to the accessible list and is omitted from static legend exports.

## Anotaciones editables · Editable annotations

**ES**. Prepara las capas con `prepareAnnotationLayer` o importa un documento de Web con `readAnnotationsJson`. Pasa el resultado válido en `NativeMapData.annotationLayers`. Cada capa tiene su espacio de identificadores. Activa una figura con `map.activateItem({kind:'annotation',layerId:'notes',id:'station'})`. Un rótulo interactivo de `MapCaption` es independiente y se identifica sin `layerId`. En `onAnnotationSelect`, comprueba si existe `source` para acceder a la forma planificada y sus anclajes.

**EN**. Prepare layers with `prepareAnnotationLayer` or read a Web document with `readAnnotationsJson`. Assign the validated layers to `NativeMapData.annotationLayers`. IDs are scoped to a layer. Activate a shape with `map.activateItem({kind:'annotation',layerId:'notes',id:'station'})`. An interactive `MapCaption` has its own identity without a layer ID. In `onAnnotationSelect`, check for `source` before reading the planned shape and anchors.

```ts
import {
  applyAnnotationEdit, createAnnotationEditor, prepareAnnotationLayer,
  type AnnotationEditProposal, type NativeMap,
} from '@neural-maps/native';

export function editStation(map: NativeMap) {
  const layer = prepareAnnotationLayer([{
    kind: 'circle', id: 'station', name: 'Station', radius: 14,
    anchor: {type: 'coordinate', coordinate: [-36, 25]},
    style: {fill: '#2b90a0', stroke: '#103a60', strokeWidth: 2, opacity: .8},
  }], {id: 'notes'});
  if (layer.status !== 'ok' || map.setAnnotationLayers([layer.value]).status !== 'ok') return;
  let last: AnnotationEditProposal | undefined;
  const result = createAnnotationEditor(map, {
    onCommit(proposal) {
      if (applyAnnotationEdit(map, proposal).status === 'ok') last = proposal;
    },
  });
  if (result.status !== 'ok') return;
  const editor = result.value;
  editor.select({layerId: 'notes', id: 'station'});
  return {
    east: () => editor.nudge({kind: 'annotation'}, {x: 4, y: 0}),
    undo: () => last && applyAnnotationEdit(map, last, 'undo'),
    redo: () => last && applyAnnotationEdit(map, last),
    close: () => editor.destroy(),
  };
}
```

**ES**. Ejecuta el ejemplo con el mapa medido. Sustituye las capas de anotación actuales. Conecta `east`, `undo` y `redo` a botones accesibles. Para un vértice, usa `{kind:'anchor',index:0}` en `nudge`. En el mapa principal o un recuadro, mantén pulsado el control durante 260 ms y arrastra para previsualizar. Al soltar, la aplicación decide si aplica la propuesta. El segundo dedo cancela la edición. Llama a `close` al salir del modo de edición. La edición de puntos tiene prioridad si está activa.

**EN**. Run the example after layout. It replaces existing annotation layers. Connect `east`, `undo` and `redo` to accessible buttons. Use `{kind:'anchor',index:0}` in `nudge` for a vertex. On the main plot or an inset, hold a handle for 260 ms and drag to preview. The application decides whether to apply the proposal on release. A second touch cancels the edit. Call `close` when leaving edit mode. Point editing takes precedence when enabled.

**ES**. `exportAnnotationsJson()` guarda el formato `neural-map-annotations-export/1`. `importAnnotationsJson(text)` valida antes de sustituir las capas. Conserva los estilos de círculos, rectángulos redondeados, líneas, polígonos y rótulos multilínea con conector. Las fuentes múltiples de CSS se conservan en el JSON y el texto nativo usa la fuente del sistema. En los recuadros se puede arrastrar o mover con `nudge`.

**EN**. `exportAnnotationsJson()` writes `neural-map-annotations-export/1`. `importAnnotationsJson(text)` validates before replacing layers. Styling survives round trips for circles, rounded rectangles, polylines, polygons and multiline labels with connectors. CSS font stacks are preserved in JSON and rendered using the system font. Inside insets, drag a handle or use `nudge`.

### Símbolos de escala y orientación / Scale symbols and orientation

```ts
import type {BubbleLegendOptions, ColorLegendOptions} from '@neural-maps/native';

const sizes: BubbleLegendOptions = {
  position: 'top-right', width: 300, fontSize: 15, maxLegends: 2,
  background: '#f3f8fc', textColor: '#164567', borderColor: '#b9cedd',
  layers: {cities: {tickValues: [15, 32, 64, 85], title: 'Volume'}}
};
const colors: ColorLegendOptions = {
  position: 'bottom-left', width: 320, indicator: true,
  regions: {pageSize: 2, classToggle: 'automatic'}
};
```

**ES**. Enlaza `[bubbleLegend]="sizes"` y `[colorLegend]="colors"` para mover las claves sin reiniciar la cámara, la página, la selección ni los filtros de clase. También puedes incluirlas en los datos. Las cuatro esquinas combinan arriba o abajo con alineación izquierda o derecha. El ancho solicitado (80–1400 puntos) se limita al espacio disponible. Las claves quedan fuera de la superficie táctil. Elige marcas distintas dentro del dominio de la capa. Core calcula el radio para cada valor según el tamaño medido, el umbral y la escala por área o radio. El símbolo vectorial de la capa, su giro, trazo y opacidad se conservan en la clave y en `exportBubbleLegendSvg()`. La clave representa la escala de la capa. Las imágenes se representan por su radio y los estilos individuales de cada punto se omiten.

**EN**. Bind `[bubbleLegend]="sizes"` and `[colorLegend]="colors"` to reposition keys without resetting camera, page, selection or class filters. Both options also work in data. The four corners combine above or below with left or right alignment. Requested width (80–1400 layout units) is bounded by the available space. Keys stay outside the touch surface. Choose distinct ticks within the layer domain. Core sizes each value using measured dimensions, threshold and area or radius scaling. The layer’s vector symbol, rotation, stroke and opacity carry through to the key and `exportBubbleLegendSvg()`. The key describes the layer scale. Images use a radius reference and individual point overrides are omitted.

**ES**. Con `projection: 'orthographic'`, usa `globeCenter: [-3.7, 40.4]` y `roll: 30` para centrar Madrid y girar 30° en sentido horario. El arrastre sigue los ejes visibles. `rotate(10)` suma otros 10° y `resetView()` recupera los 30° iniciales. Con `preserveViewOnUpdate`, cambiar el centro explícitamente conserva el zoom dentro de sus límites y elimina el desplazamiento anterior. Los mapas planos y ráster no admiten esta rotación.

**EN**. With `projection: 'orthographic'`, set `globeCenter: [-3.7, 40.4]` and `roll: 30` to center Madrid and turn 30° clockwise. Drag follows the displayed axes. `rotate(10)` adds 10° and `resetView()` returns to the initial 30°. With `preserveViewOnUpdate`, explicitly changing the center keeps zoom within limits and clears the old pan. Planar maps and raster tiles do not support this rotation.

### Coordenadas de gestos y rótulos

Para un host que entregue coordenadas del dibujo, llama a `gestureViewAt(frame, inicio)` una vez al empezar. Conserva su resultado durante el gesto. `anchor(punto)` convierte la posición absoluta dentro del dibujo y `delta(desplazamiento)` convierte distancias al lienzo local. Las esquinas transparentes de un recuadro pertenecen al mapa inferior. Usa `doubleTapView` o `constrainPan` sobre el frame de esa vista y entrega la cámara a `setCamera` o `setInsetCamera`. En el editor de anotaciones selecciona primero la figura, usa `begin(punto)`, `move(punto)` y termina con `move(punto, true)` o `cancel()`. Los controles nativos ya conectan sus propios gestos.

Core reserva espacio para los fondos de los rótulos. Una cifra que quedaría cortada en el borde se omite sin retirar el clúster ni cambiar su selección o sus datos.

### Gesture coordinates and captions

For a host supplying plot coordinates, call `gestureViewAt(frame, start)` once at contact. Keep the result through the gesture. Use `anchor(point)` for absolute positions within the plot and `delta(offset)` for distances on the local canvas. Transparent inset corners belong to the underlying view. Use `doubleTapView` or `constrainPan` with that view's frame and apply the camera via `setCamera` or `setInsetCamera`. To edit a selected shape, call `begin(point)`, preview with `move(point)` and finish with `move(point, true)` or `cancel()`. Native controls already handle these gestures.

Core reserves room for caption backgrounds. If the count would be cropped at a plot edge the label is omitted. The cluster, its data and the hit target remain intact.

### Gradientes y edición en recuadros / Gradients and inset editing

**ES**. Con `colorLegend: {indicator: true, orientation: 'horizontal'}`, una escala continua sitúa el valor activo según el dominio de Core. En vertical el mínimo queda abajo. Sin valor válido desaparece la marca. El SVG estático de la leyenda no guarda ese cursor. Para editar recuadros entrega a `begin` y `move` píxeles absolutos del dibujo medido. El editor convierte al sistema local de la vista. Guarda en el historial solo las propuestas aceptadas de `onCommit`. Descarta la previsualización de `onPreview` al recibir `onCancel`.

**EN**. With `colorLegend: {indicator: true, orientation: 'horizontal'}`, a continuous scale positions the active value using the Core domain. Vertical scales place the minimum at the bottom. The marker disappears for missing values and is omitted from static legend SVG. For inset edits pass absolute measured plot pixels to `begin` and `move`. The editor converts them to local view coordinates. Only record accepted `onCommit` proposals in history. Discard `onPreview` changes on `onCancel`.

### CSV en Angular Native / CSV in Angular Native

**ES**. Desde un componente usa la entrada pública `@neural-maps/native/core`. Reexporta `parseCsv`, `readMapCsv`, `readMapTextTable` y los tipos de Core. En una tabla ya analizada usa `readMapTextTable`. Comprueba los identificadores sin correspondencia antes de aceptar los datos. El delimitador es un carácter y el decimal puede ser punto o coma. Las medidas vacías se conservan como `null` y cero sigue siendo un valor.

**EN**. From a component use `@neural-maps/native/core` for `parseCsv`, `readMapCsv`, `readMapTextTable` and their Core types. Use `readMapTextTable` for an already parsed table. Check unmatched keys before accepting data. The delimiter is one character and the decimal point can be a dot or comma. Blank measurements remain `null` and zero remains a value.

```ts
import {readMapCsv, type MapCsvOptions, type PreparedMap} from '@neural-maps/native/core';

export function coverage(map: PreparedMap, text: string) {
  const options: MapCsvOptions = {
    idColumn: 'country', valueColumn: 'coverage', delimiter: ';', decimalPoint: ',',
    maxChars: 4096, maxRows: 200,
  };
  const result = readMapCsv(map, text, options);
  if (result.status === 'invalid') throw new Error(result.diagnostic.message);
  if (result.value.unmatchedKeys.length) throw new Error('Unknown feature ID');
  return result.value.data;
}
```

**ES**. Comprueba `isDestroyed()` en tareas asíncronas. Después de destruir el componente los cambios de cámara y la restauración de estado devuelven un resultado inválido. Una cámara solicitada desde un evento reemplaza la animación anterior.

**EN**. Check `isDestroyed()` in asynchronous code. After teardown, camera commands and state restoration return an invalid result. A new camera requested from an event replaces the previous animation.

### Giro del mapa / Map rotation

**ES**. En mapas geográficos, `showRotateControl: false` oculta solo el botón Girar. El zoom, el restablecimiento, los gestos y `rotate(delta)` siguen disponibles. En proyecciones planas el botón avanza 30° y, si Core rechaza esa orientación por geometría polar ambigua, prueba el siguiente paso. Un giro exacto del controlador o del gesto nunca se sustituye por otro. Si se rechaza, se conserva la última vista válida.

**EN**. On geographic maps, `showRotateControl: false` hides only the Rotate button. Zoom, reset, gestures and `rotate(delta)` remain available. On flat projections the button advances 30° and tries the next step if Core rejects an ambiguous polar orientation. Controller and gesture angles are never substituted. A rejected request leaves the last valid view intact.

### Dynamic tooltip settings / Ajustes dinámicos del tooltip

Use the independent `tooltipOptions` input/prop to override the active drill level's `data.tooltip` settings without replacing the model, camera, selection or drill path. Unspecified fields, including the active level formatter, retain their original value. `activateTarget(target, pixel, touch)` accepts optional plot-local pointer coordinates and the input modality; accessible or programmatic selection needs neither.

Usa el input/prop independiente `tooltipOptions` para modificar los ajustes de `data.tooltip` del nivel activo sin sustituir el modelo, la cámara, la selección ni la ruta de detalle. Los campos no indicados, incluido el formateador del nivel activo, conservan su valor. `activateTarget(target, pixel, touch)` admite coordenadas locales del gráfico y modalidad de entrada; la selección accesible o programática no necesita ninguna.
