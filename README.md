# Neural Maps Native

Angular Native · MIT · development preview

## Español

Primer componente de coropletas poligonales para Angular Native 0.34.1, Expo 58.1.2 y React Native 0.88.2. Usa la proyección, cámara y selección geométrica de @neural-maps/core 1.0.1. NgIcon dibuja trazados SVG nativos. No hay WebView.

1. Con Node 22.22.3 ejecuta `npm ci`, `npm test` y `npm pack`. Instala el tarball en una aplicación Angular Native con las dependencias pares indicadas en package.json.
2. En la aplicación configura Metro con withAngularNative y envuelve el contenido en GestureRoot. Importa NativeMap en el componente anfitrión.
3. Prepara los polígonos GeoJSON o TopoJSON con prepareMap de Core y metadatos de procedencia. Comprueba el estado antes de usar el resultado. Proporciona un objeto NativeMapData estable. Al sustituirlo se reinicia la navegación.

`<neu-native-map #map [data]="atlas" locale="es" (selected)="inspect($event)" />`

Cada entrada de data vincula featureId con un valor numérico o nulo. names permite traducir etiquetas. children relaciona identificadores con mapas de detalle. La selección emite id, name, value y path, o undefined al tocar el fondo. El gesto de pinza amplía entre 1 y 12 veces. Con zoom se activa el arrastre. El giro aplica rotación geográfica. La leyenda permite seleccionar sin gestos y la animación de zoom respeta la reducción de movimiento.

exportSvg() devuelve el SVG de las geometrías visibles, sin controles ni leyenda, o una cadena vacía antes de recibir las medidas. Conserva la atribución y comprueba la licencia de tus datos al compartirlos.

## English

This first polygon choropleth targets Angular Native 0.34.1, Expo 58.1.2 and React Native 0.88.2. Core 1.0.1 supplies projection, camera and hit testing. NgIcon renders native SVG paths without a WebView.

Run `npm ci`, `npm test` and `npm pack` on Node 22.22.3. Install the tarball and its peer dependencies in an Angular Native app. Configure withAngularNative in Metro, wrap the screen in GestureRoot and import NativeMap. Use Core's prepareMap with licensed polygon data and source metadata. Check the result before passing its value to the component.

`<neu-native-map #map [data]="atlas" locale="en" (selected)="inspect($event)" />`

Supply a stable NativeMapData object with title, map and data. Each datum pairs featureId with a number or null. Use names for localized labels, scale for a Core color scale and children for nested maps keyed by region ID. Replacing the input resets navigation. Selection emits id, name, value and path or undefined on background taps. Pinch to zoom from 1× to 12×, pan when enlarged, rotate geographic maps, or select via legend buttons. Zoom animation respects reduced motion.

exportSvg() returns visible geometry without controls or legend, or an empty string before layout. Preserve attribution when sharing.

## Scope · Alcance

Small polygon datasets only. Each region has a legend button. Large datasets, additional layers and device validation are pending. No datasets are bundled.

Solo polígonos pequeños en número de regiones. Hay un botón de leyenda por región. Quedan pendientes grandes volúmenes, otras capas y validación en dispositivos. El paquete no incorpora cartografía.
