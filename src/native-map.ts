import {
  Component, DestroyRef, computed, inject, input, linkedSignal, output, signal,
} from '@angular/core';
import {Pressable, Text, View, type LayoutEvent} from '@ng-native/components';
import {NativeGesture} from '@ng-native/components/gestures';
import {Accessibility} from '@ng-native/device';
import {NgIcon} from '@ng-native/icons';
import {Gesture} from 'react-native-gesture-handler';
import {getMapFeature, type MapCamera, type MapFrame} from '@neural-maps/core';
import {
  describe, home, layout, regionAt, renderMapSvg, viewport, zoom,
  type NativeMapData, type NativeMapSelection, type ViewState,
} from './scene.js';

interface Level {
  data: NativeMapData;
  path: readonly string[];
  view: ViewState;
}

@Component({
  selector: 'neu-native-map',
  imports: [View, Text, Pressable, NativeGesture, NgIcon],
  template: `
    <text class="title" accessibilityRole="header">{{level().data.title}}</text>
    <view class="plot" testID="map-plot" (layout)="measure($event)"
          [gesture]="gestures()" [collapsable]="false">
      @if (frame()) {
        <view class="drawing" pointerEvents="none" [accessible]="false"
              [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants">
          <ng-icon class="drawing" [svg]="drawing()"/>
        </view>
      } @else if (size()) {
        <text accessibilityRole="alert">{{en() ? 'Map unavailable' : 'Mapa no disponible'}}</text>
      }
    </view>
    @if (frame(); as scene) {
      <view class="row">
        <pressable class="control" accessibilityRole="button" testID="map-out"
          [accessibilityLabel]="en() ? 'Zoom out' : 'Alejar'" (press)="magnify(0.5)"><text>−</text></pressable>
        <pressable class="control" accessibilityRole="button" testID="map-in"
          [accessibilityLabel]="en() ? 'Zoom in' : 'Ampliar'" (press)="magnify(2)"><text>+</text></pressable>
        @if (scene.coordinateSpace === 'geographic') {
          <pressable class="control" accessibilityRole="button" testID="map-rotate"
            (press)="rotate(30)"><text>{{en() ? 'Rotate' : 'Girar'}}</text></pressable>
        }
        <pressable class="control" accessibilityRole="button" testID="map-reset"
          (press)="reset()"><text>{{en() ? 'Reset' : 'Restablecer'}}</text></pressable>
      </view>
      @if (selection(); as item) {
        <text class="tooltip" testID="map-tooltip" accessibilityLiveRegion="polite">{{item.name}} · {{item.value ?? '—'}}</text>
        @if (level().data.children?.has(item.id)) {
          <pressable class="control" testID="map-enter" accessibilityRole="button"
            (press)="enter()"><text>{{en() ? 'Explore' : 'Explorar'}} {{item.name}}</text></pressable>
        }
      }
      @if (level().path.length) {
        <pressable class="control" testID="map-back" accessibilityRole="button"
          (press)="back()"><text>{{en() ? 'Back' : 'Volver'}}</text></pressable>
      }
      <view class="row">
        @for (region of scene.baseFeatures; track region.id) {
          <pressable class="key" accessibilityRole="button" [testID]="'map-key-'+region.id"
            [accessibilityState]="{selected: region.id === level().view.selected}"
            [accessibilityLabel]="region.name+' '+(region.value ?? (en() ? 'No data' : 'Sin datos'))"
            (press)="select(region.id)">
            <view class="swatch" [style.backgroundColor]="region.color"/>
            <text>{{region.name}} · {{region.value ?? '—'}}</text>
          </pressable>
        }
      </view>
      <text class="source">{{level().data.map.source.attribution}}</text>
    }
  `,
  styles: `
    :host { width: 100%; gap: 12px; }
    text { font-size: 15px; color: #16344a; }
    .title { font-size: 23px; font-weight: 700; }
    .plot { height: 276px; width: 100%; overflow: hidden; background-color: #e6f4f7; border-radius: 16px; }
    .drawing { width: 100%; height: 100%; }
    .row { flex-direction: row; flex-wrap: wrap; gap: 8px; }
    .key, .control { flex-direction: row; gap: 8px; align-items: center; justify-content: center;
      min-height: 48px; min-width: 48px; padding: 10px; border-radius: 12px; background-color: #e9eef4; }
    .key { background-color: #f2f6f7; }
    .swatch { width: 14px; height: 14px; border-radius: 4px; }
    .tooltip { padding: 12px; background-color: #123249; color: #ffffff; border-radius: 8px; }
    .source { font-size: 13px; color: #506374; }
  `,
})
export class NativeMap {
  readonly data = input.required<NativeMapData>();
  readonly locale = input<'es' | 'en'>('es');
  readonly selected = output<NativeMapSelection | undefined>();
  protected readonly en = computed(() => this.locale() === 'en');
  protected readonly size = signal<{width: number; height: number} | undefined>(undefined);
  private readonly levels = linkedSignal<Level[]>(() => [{data: this.data(), path: [], view: home()}]);
  protected readonly level = computed(() => this.levels().at(-1)!);
  private readonly source = computed(() => this.level().data);
  private readonly roll = computed(() => this.level().view.roll);
  private readonly base = computed(() => {
    const size = this.size();
    return size && layout(this.source(), size.width, size.height, this.roll());
  });
  private readonly camera = computed(() => this.level().view.camera);
  protected readonly frame = computed(() => {
    const base = this.base();
    const result = base && viewport(base, this.camera());
    return result?.status === 'ok' ? result.value : undefined;
  });
  protected readonly selection = computed(() => {
    const {view, path} = this.level(), frame = this.frame();
    const region = frame && view.selected !== undefined && getMapFeature(frame, view.selected);
    return region ? describe(region, path) : undefined;
  });
  protected readonly drawing = computed(() => {
    const frame = this.frame();
    return frame ? renderMapSvg(frame, this.level().view.selected) : '';
  });

  private readonly accessibility = inject(Accessibility);
  private animation?: number;
  private pan?: MapCamera;
  private pinch?: MapFrame;
  private angle = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  exportSvg(): string { return this.drawing(); }

  protected measure(event: LayoutEvent) {
    const {width, height} = event.nativeEvent.layout;
    if (width > 0 && height > 0) this.size.set({width, height});
  }

  private update(patch: Partial<ViewState>) {
    this.levels.update(stack => {
      const current = stack.at(-1)!;
      return [...stack.slice(0, -1), {...current, view: {...current.view, ...patch}}];
    });
  }

  select(id?: string) {
    this.update({selected: id});
    this.selected.emit(this.selection());
  }

  enter() {
    const current = this.level(), id = this.selection()?.id;
    const data = id !== undefined && current.data.children?.get(id);
    if (!data || id === undefined) return;
    this.stop();
    this.levels.update(stack => [...stack, {data, path: [...current.path, id], view: home()}]);
    this.selected.emit(undefined);
  }

  back() {
    if (this.levels().length === 1) return;
    this.stop();
    this.levels.update(stack => stack.slice(0, -1));
    this.selected.emit(this.selection());
  }

  reset() {
    this.stop();
    this.update({...home(), selected: undefined});
    this.selected.emit(undefined);
  }

  rotate(delta: number) {
    if (Number.isFinite(delta) && this.source().map.coordinateSpace === 'geographic') {
      this.update({roll: (this.roll() + delta) % 360});
    }
  }

  private stop() {
    if (this.animation !== undefined) cancelAnimationFrame(this.animation);
    this.animation = undefined;
  }

  magnify(factor: number) {
    const frame = this.frame();
    if (!frame || !Number.isFinite(factor) || factor <= 0) return;
    this.stop();
    const to = zoom(frame, factor), from = frame.camera;
    if (this.accessibility.reduceMotion()) return this.update({camera: to});
    const start = performance.now(), source = this.source();
    const tick = () => {
      if (source !== this.source()) return;
      const t = Math.min(1, (performance.now() - start) / 180);
      const mix = (a: number, b: number) => a + (b - a) * t;
      this.update({camera: {zoom: mix(from.zoom, to.zoom), panX: mix(from.panX, to.panX), panY: mix(from.panY, to.panY)}});
      this.animation = t < 1 ? requestAnimationFrame(tick) : undefined;
    };
    this.animation = requestAnimationFrame(tick);
  }

  // Keep the recognizers stable throughout a pan. At normal zoom the page owns vertical drag.
  private readonly pinchZoom = signal<number | undefined>(undefined);
  private readonly canPan = computed(() => (this.pinchZoom() ?? this.camera().zoom) > 1);
  protected readonly gestures = computed(() => Gesture.Simultaneous(
    Gesture.Tap().maxDistance(8).runOnJS(true).onEnd((event, success) => {
      const frame = this.frame();
      if (frame && success) this.select(regionAt(frame, event));
    }),
    Gesture.Pan().enabled(this.canPan()).maxPointers(1).minDistance(8).runOnJS(true)
      .onStart(() => { this.stop(); this.pan = this.frame()?.camera; })
      .onUpdate(event => {
        if (this.pan && event.numberOfPointers === 1 && Number.isFinite(event.translationX)
            && Number.isFinite(event.translationY)) this.update({camera: {
          zoom: this.pan.zoom, panX: this.pan.panX + event.translationX, panY: this.pan.panY + event.translationY,
        }});
      }).onFinalize(() => { this.pan = undefined; }),
    Gesture.Pinch().runOnJS(true)
      .onStart(() => { this.stop(); this.pan = undefined; this.pinch = this.frame(); this.pinchZoom.set(this.pinch?.camera.zoom); })
      .onUpdate(event => {
        if (this.pinch && event.scale > 0 && [event.scale, event.focalX, event.focalY].every(Number.isFinite)) {
          this.update({camera: zoom(this.pinch, event.scale, {x: event.focalX, y: event.focalY})});
        }
      }).onFinalize(() => { this.pinch = undefined; this.pinchZoom.set(undefined); }),
    Gesture.Rotation().runOnJS(true)
      .onStart(() => { this.angle = this.roll(); })
      .onUpdate(event => this.rotate(this.angle + event.rotation * 180 / Math.PI - this.roll())),
  ));
}
