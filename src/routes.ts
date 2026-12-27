import type {PlannedRoute} from '@neural-maps/core';

// Core owns antimeridian splits, projected curves, cap geometry and arrow contours.
export function routeSvg(route: PlannedRoute, active: boolean): string {
  if (route.opacity <= 0 || route.width <= 0) return '';
  const color = active ? '#d97706' : route.color;
  const paths: string[] = [];
  if (route.body) {
    const body = route.body;
    const fill = body.inheritFill || active ? color : body.fill;
    for (const part of body.parts) {
      paths.push(`<path d="${part.fillPath}" fill="${fill}" fill-rule="evenodd" fill-opacity="${route.opacity*body.fillOpacity}"/>`);
      if (body.stroke !== 'none' && body.strokeWidth > 0 && part.strokePath) {
        paths.push(`<path d="${part.strokePath}" fill="none" stroke="${body.stroke}" stroke-width="${body.strokeWidth}" stroke-opacity="${route.opacity}"/>`);
      }
    }
  } else if (route.path) {
    const dash = route.dash.length
      ? ` stroke-dasharray="${route.dash.join(' ')}" stroke-dashoffset="${route.dashOffset}"` : '';
    paths.push(`<path d="${route.path}" fill="none" stroke="${color}" stroke-width="${route.width}" stroke-opacity="${route.opacity}" stroke-linecap="${route.lineCap}" stroke-linejoin="${route.lineJoin}" stroke-miterlimit="${route.miterLimit}"${dash}/>`);
  }
  for (const end of [route.startMarker, route.endMarker]) {
    if (!end?.path) continue;
    const fill = active || end.inheritFill ? color : end.fill;
    const opacity = route.opacity * end.opacity;
    paths.push(`<path d="${end.path}" fill="${fill}" stroke="${end.stroke}" stroke-width="${end.strokeWidth}" fill-opacity="${opacity}" stroke-opacity="${opacity}"/>`);
  }
  return paths.join('');
}
