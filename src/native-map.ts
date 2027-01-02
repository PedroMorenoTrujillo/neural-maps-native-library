import {editorFor} from './annotation-editor.js';
import {getMapAnnotations,readAnnotationsJson,type PlannedAnnotation,type PreparedAnnotationLayer} from './annotations.js';
import {shapes,shapeDrawing} from './annotation-drawing.js';
import {tipAnchor,tipPlacement} from './tooltip-placement.js';
import {formatTooltipBlock,sharedTooltip,tooltipStyle,tooltipSelectionKey,type NativeTooltipOptions} from './tooltip.js';
import {draggedCenter} from './globe.js';
import {supportsGlobeMotion} from './globe-motion.js';
import {insetPoint,insetSize,linkedCameras,gestureView} from './insets.js';
import {annotations,insetSvg,resolveReference,type NativeItemReference} from './scene.js';
import {constrainPan,doubleTapView,zoomFactor,limitClusterZoom} from './navigation.js';
import {getMapFeature,getMapView,insetForCoordinate,pixelToProjected,pixelToSourceCoordinate,mapInsetAt,withInsetCamera,type XY} from '@neural-maps/core';
import {ExportRegistry} from './export-layers.js';
import {gradientBar,bubblePanels,colorPanels,panelById,legendMembers,type ColorLegendPage,type ColorLegendPanel,type ColorLegendRow} from './legends.js';
import {annotationsJson,capturePng,legendSvg,type NativePngCapture} from './exports.js';
import {NgTemplateOutlet} from '@angular/common';
import {HostEngine} from '@ng-native/fabric';
import {exportMapCsv, exportAreasCsv, exportTilesCsv, exportRoutesCsv, exportPointsCsv, type NativeCsvSource} from './csv.js';
import {TileSession,type RasterTileEvent} from './remote.js';
import {insetView,textureImage,rasterTiles,paint,type InsetCamera} from './presentation.js';
import {mapCaptions,chartAt,dragCoordinate,type PointDrag,type Highlight,type ChartHit,type MapCaption,type RegionChart} from './studio.js';
import {surfaceImage} from './surface.js';
import {clusterLabels,clusterPositions, overviewBox, overviewCamera, overviewDragOffset, imageBoxes, lineLabels, tileLabels} from './decorations.js';
import {
  Component, DestroyRef, ElementRef, viewChild, computed, effect, untracked, inject, input, linkedSignal, output, signal,
} from '@angular/core';
import {Image, Pressable, Text, View, type LayoutEvent} from '@ng-native/components';
import {NativeGesture} from '@ng-native/components/gestures';
import {Accessibility} from '@ng-native/device';
import {NgIcon} from '@ng-native/icons';
import {Gesture} from 'react-native-gesture-handler';
import {cameraForView, fitMapBounds, type FitBoundsOptions, type Bounds, type MapResult, type Position, fitFeatureCamera, visibleMapFeatures, type PreparedRouteLayer, type PreparedPointLayer, type MapDatum, getPreparedPoint, type MapCamera, type MapFrame} from '@neural-maps/core';
import {
  allows, clusterCamera, pointCamera, describe, home, layout, renderGlobe, renderBase, renderMapSvg, renderOverlay, orderedLayers, targetAt, viewport, zoom,
  type NativeMapData, type NativeMapSelection, type NativeMapTarget, type ViewState,
} from './scene.js';

import {dataChanges,NativeEvents, updateLevels,bindRootModel,type RootBindings, type Level, type NativeMapEventDetail, type NativeMapSnapshot, type ClassVisibility} from './state.js';

let gradientId=0;
const previousArrowSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none"><path d="M13 8H3m0 0 4-4M3 8l4 4" stroke="#16344a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const nextArrowSvg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none"><path d="M3 8h10m0 0-4-4m4 4-4 4" stroke="#16344a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

@Component({
  selector: 'neu-native-map',
  imports: [NgTemplateOutlet, Image, View, Text, Pressable, NativeGesture, NgIcon],
  template: `
    <text class="title" accessibilityRole="header">{{level().data.title}}</text>
    @if (source().description; as description) {
      <text testID="map-description" class="source">{{description}}</text>
    }
    <ng-template #tooltipBody>
        @if (tipText();as block) {
          @if (block.lines.length) {
            <view class="tip-box" testID="map-tooltip" [accessible]="true" [accessibilityLabel]="block.text"
              accessibilityLiveRegion="polite" [style]="{backgroundColor:tipStyle().backgroundColor,maxWidth:tipStyle().maxWidth}">
              @for (line of block.lines;track $index) {
                <view class="tip-line" [accessible]="false">
                  @for (run of line;track $index) {
                    <text testID="map-tip-run" [accessible]="false" [style]="{color:run.color??tipStyle().color,
                      fontSize:run.fontSize,fontWeight:run.fontWeight,fontStyle:run.fontStyle}">{{run.text}}</text>
                  }
                </view>
              }
            </view>
          } @else {
            <text class="tooltip" [style]="tipStyle()" testID="map-tooltip" accessibilityLiveRegion="polite">{{block.text}}</text>
          }
        }
    </ng-template>
    <ng-template #layerKey>
      @if (frame(); as scene) {
        @if (source().showLegend && scene.layers.length) {
          <view class="row" testID="map-layers" [style.justifyContent]="source().legendPosition==='top-right'?'flex-end':'flex-start'">
            @for (layer of scene.layers; track layer.id) {
              <pressable class="key" accessibilityRole="button" [testID]="'map-layer-'+layer.id"
                [accessibilityState]="{selected:layer.visible}" (press)="setLayerVisibility(layer.id,!layer.visible)">
                <view class="swatch" [style.backgroundColor]="layer.visible ? layer.color : '#b5c3cd'"/>
                <text class="label">{{source().layerLabels?.[layer.id] ?? layer.name}}</text>
              </pressable>
            }
          </view>
        }
      }
    </ng-template>
    @if (source().legendPosition==='top-right') { <ng-container [ngTemplateOutlet]="layerKey"/> }
    <ng-template #colors>
      @for(panel of panels();track panel.id;let i=$index) {
        <view [style]="panel.placement">
        @if (panel.title && (panel.pageCount>1 || panel.context.kind!=='map' || panel.title!==source().title)) {
          <text class="subtitle" accessibilityRole="header">{{panel.title}}</text>
        }
        @if (gradientBars()[i]; as bar) {
          <view [testID]="'map-gradient-'+panel.key" [style.width]="bar.width" [style.height]="bar.height"
            [accessible]="false" pointerEvents="none">
            <ng-icon class="drawing" [svg]="bar.svg"/>
          </view>
        }
        <view class="row" [testID]="panel.testId" [style]="panel.boxStyle" [style.flexDirection]="panel.vertical?'column':'row'">
          @if (colorValue(); as current) {
            @if(current.panel===panel.id) {
              <view class="tick" [accessible]="true" [testID]="'map-value-'+panel.key"
                accessibilityLiveRegion="polite" [accessibilityLabel]="panel.title+' · '+current.text">
                <view class="swatch" [style.backgroundColor]="current.color"/>
                <text class="label" [style]="panel.textStyle" [style.fontWeight]="'bold'">{{current.text}}</text>
              </view>
            }
          }
          @for (row of panel.rows;track $index) {
            @if (row.index!==undefined && panel.mode!=='disabled') {
              <pressable class="key" accessibilityRole="button"
                [testID]="'map-class-'+(panel.key==='regions'?'':panel.key+'-')+row.index"
                [accessibilityLabel]="panel.title+', '+row.text" [accessibilityState]="{selected:!row.hidden}"
                [style.opacity]="row.hidden ? 0.55 : 1" (press)="toggleClass(panel,row)">
                <view class="swatch" [style.backgroundColor]="row.color"/>
                <text class="label" [style]="panel.textStyle">{{row.text}}</text>
              </pressable>
            } @else {
              <view class="tick" [accessible]="true" [style.opacity]="row.hidden ? 0.55 : 1"
                [accessibilityLabel]="(en()?'Color scale, ':'Escala de color, ')+row.text">
                <view class="swatch" [style.backgroundColor]="row.color"/>
                <text class="label" [style]="panel.textStyle">{{row.text}}</text>
              </view>
            }
          }
        </view>
        @if (panel.pageCount>1) {
          <view class="row">
            @for (step of steps;track step) {
              @if (step===1) {
                <text class="tick" [testID]="'map-page-'+panel.key"
                  [accessibilityLabel]="pageLabel(panel)" accessibilityLiveRegion="polite">{{pageLabel(panel)}}</text>
              }
              <pressable class="control" accessibilityRole="button"
                [testID]="(step===1?'map-legend-next-':'map-legend-prev-')+panel.key"
                [accessibilityLabel]="pageAction(step)+', '+panel.title"
                [accessibilityState]="{disabled:panel.page+step<0 || panel.page+step>=panel.pageCount}"
                [disabled]="panel.page+step<0 || panel.page+step>=panel.pageCount"
                (press)="setColorLegendPage(panel.id,panel.page+step)">
                @if (step<0) { <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="previousArrow"/></view> } <text>{{pageAction(step)}}</text> @if (step>0) { <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="nextArrow"/></view> }
              </pressable>
            }
          </view>
        }
        </view>
      }
    </ng-template>
    <ng-template #sizes>
      @if (frame(); as scene) {
        @for (layer of scene.pointLayers; track layer.id) {
          @if (references().get(layer.id); as reference) {
            <view [style]="reference.layout.placement">
              <text class="subtitle" accessibilityRole="header">{{reference.title}}</text>
              <view class="row" [testID]="'map-size-'+layer.id" [style]="reference.layout.boxStyle"
                [style.flexDirection]="reference.vertical?'column':'row'">
                @for (tick of reference.sizes; track tick.value) {
                  <view class="tick" [accessible]="true" [testID]="'map-size-'+layer.id+'-'+$index"
                    [accessibilityLabel]="(en()?'Size key, ':'Escala de tamaños, ')+reference.title+', '+tick.text">
                    <view [style.width]="tick.side" [style.height]="tick.side" [accessible]="false">
                      <ng-icon class="drawing" [svg]="tick.svg"/>
                    </view>
                    <text class="label" [style]="reference.layout.textStyle">{{tick.text}}</text>
                  </view>
                }
              </view>
            </view>
          }
        }
      }
    </ng-template>
    @if (panels()[0]?.above) { <ng-container [ngTemplateOutlet]="colors"/> }
    @if (sizesAbove()) { <ng-container [ngTemplateOutlet]="sizes"/> }
    <view #plot class="plot" testID="map-plot" [style.backgroundColor]="background()" [style.height]="plotHeight()" (layout)="measure($event)" [collapsable]="false">
      <view class="drawing" [gesture]="gestures()" [collapsable]="false">
      @if (frame(); as scene) {
        <view class="drawing" pointerEvents="none" [accessible]="false"
              [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants">
          @for (tile of tilesXYZ();track tile.attempt) {
            <image class="layer" [testID]="'xyz-'+tile.key" resizeMode="stretch" [src]="tile.uri"
              (load)="settleTile(tile.attempt,'loaded')" (error)="settleTile(tile.attempt,'error')"
              [style]="{left:tile.x,top:tile.y,width:tile.size+.3,height:tile.size+.3,opacity:tile.opacity}"/>
            @if(tile.grid){
              <text class="line-caption" [style]="{left:tile.x+4,top:tile.y+4}">{{tile.key}}</text>
            }
          }
          <view class="layer" testID="map-base" [style.width]="scene.width * scene.viewTransform.scale"
            [style.height]="scene.height * scene.viewTransform.scale"
            [style.left]="scene.viewTransform.offsetX" [style.top]="scene.viewTransform.offsetY">
            @if (baseDrawing(); as drawing) {
              <view class="layer" testID="map-vector" [style.width]="drawing.width" [style.height]="drawing.height"
                [style.left]="drawing.left" [style.top]="drawing.top" [style.transform]="drawing.transform">
                <ng-icon class="drawing" [svg]="vectorSvg()"/>
              </view>
            }
            @if (texture(); as pattern) {
              <image class="layer" testID="map-pattern" [src]="pattern.uri" resizeMode="stretch"
                [style]="{left:0,top:0,width:scene.width*scene.viewTransform.scale,
                  height:scene.height*scene.viewTransform.scale,opacity:pattern.opacity}"/>
            }
            @if (!layers() && surface(); as texture) {
              <image class="layer" testID="map-surface" [src]="texture.uri" resizeMode="stretch"
                [style]="{left:0,top:0,width:scene.width*scene.viewTransform.scale,
                  height:scene.height*scene.viewTransform.scale,opacity:texture.opacity}"/>
            }
          </view>
          @if (layers(); as planes) {
            @for (plane of planes; track plane.key) {
              <view class="plane" [testID]="'map-plane-'+plane.key" [collapsable]="false">
                @if (plane.surface;as tile){
                  <image class="layer" testID="map-surface" [src]="tile.uri" resizeMode="stretch"
                    [style]="{left:0,top:0,width:scene.width,height:scene.height,opacity:tile.opacity}"/>
                }
                @if (plane.svg) { <ng-icon class="drawing layer" [svg]="plane.svg"/> }
                @if (plane.texture;as pattern){
                  <image class="layer" testID="map-pattern" [src]="pattern.uri" resizeMode="stretch"
                    [style]="{left:0,top:0,width:scene.width,height:scene.height,opacity:pattern.opacity}"/>
                }
                @for (item of plane.images; track item.key) {
                  <image class="layer" [testID]="'map-image-'+item.id" [src]="item.uri" resizeMode="stretch"
                    [style]="{left:item.x-item.width/2,top:item.y-item.height/2,width:item.width,height:item.height,
                      opacity:item.opacity,transform:'rotate('+item.rotation+'deg)'}"/>
                }
                @for (label of plane.labels; track label.id) {
                  @if (rich(label);as block) {
                    <view class="rich" [testID]="'map-rich-'+label.id" [style]="{left:label.x-label.width/2,top:label.y-block.height/2,
                        width:label.width,height:block.height,transform:'rotate('+(label.rotation??0)+'deg)'}">
                      @for (run of block.runs;track $index){
                        <text class="layer" [allowFontScaling]="false" [numberOfLines]="1" [style]="{
                          left:run.x-label.x+label.width/2,top:run.y-label.y+(block.height-run.height)/2,
                          width:run.width,height:run.height,lineHeight:run.height,color:run.color,
                          fontSize:run.fontSize,fontWeight:run.fontWeight,fontStyle:run.fontStyle}">{{run.text}}</text>
                      }
                    </view>
                  } @else {
                  <text class="line-caption" [testID]="'map-caption-'+label.id" [numberOfLines]="1" [allowFontScaling]="false"
                    [style]="{left:label.x-label.width/2,top:label.y-8,width:label.width,transform:'rotate('+label.rotation+'deg)'}">{{label.text}}</text>
                  }
                }
              </view>
            }
          } @else {
          @if (overlay(); as drawing) { <ng-icon class="drawing layer" [svg]="drawing"/> }
          @for (item of images(); track item.key) {
            <image class="layer" [testID]="'map-image-'+item.id" [src]="item.uri" resizeMode="stretch"
              [style]="{left:item.x-item.width/2,top:item.y-item.height/2,width:item.width,height:item.height,
                opacity:item.opacity,transform:'rotate('+item.rotation+'deg)'}"/>
          }
          @for (label of tiles(); track label.id) {
            <text class="line-caption" testID="map-tile-label" [numberOfLines]="1" [allowFontScaling]="false"
              [style]="{left:label.x-label.width/2,top:label.y-8,width:label.width}">{{label.text}}</text>
          }
          @for (label of labels(); track label.id) {
            @if (rich(label);as block) {
              <view class="rich" [testID]="'map-rich-'+label.id" [style]="{left:label.x-label.width/2,top:label.y-block.height/2,
                  width:label.width,height:block.height,transform:'rotate('+(label.rotation??0)+'deg)'}">
                @for (run of block.runs;track $index){
                  <text class="layer" [allowFontScaling]="false" [numberOfLines]="1" [style]="{
                    left:run.x-label.x+label.width/2,top:run.y-label.y+(block.height-run.height)/2,
                    width:run.width,height:run.height,lineHeight:run.height,color:run.color,
                    fontSize:run.fontSize,fontWeight:run.fontWeight,fontStyle:run.fontStyle}">{{run.text}}</text>
                }
              </view>
            } @else {
            <text class="line-caption" testID="map-line-label" [numberOfLines]="1" [allowFontScaling]="false"
              [style]="{left:label.x-label.width/2,top:label.y-8,width:label.width,transform:'rotate('+label.rotation+'deg)'}">{{label.text}}</text>
            }
          }
          }
          @for (row of mainShapes();track row.key) {
            <ng-icon class="drawing layer" [svg]="row.svg"/>
            @for (line of row.texts;track $index) {
              <text class="layer" [style]="line.style" [numberOfLines]="1" [allowFontScaling]="false">{{line.text}}</text>
            }
          }
          @for (group of groups(); track group.key) {
            <text class="count" [testID]="'cluster-count-'+group.layerId+'-'+group.id"
              [style]="{left:group.x-group.width/2,top:group.y-group.height/2,width:group.width,
                height:group.height,fontSize:group.size,lineHeight:group.height,color:group.color}"
              [allowFontScaling]="false">{{group.count}}</text>
          }
        </view>
        @if (overview(); as mini) {
          @if(!overviewInteractive()){
            <view class="mini" pointerEvents="none" [style.width]="mini.width" [style.height]="mini.height"
              [accessible]="true" [accessibilityLabel]="overviewLabel()">
              <ng-icon class="drawing" [svg]="baseSvg()"/>
              <view class="window" testID="map-window" [style]="mini.box"/>
            </view>
          }
        }
        @if (pendingRoll() !== undefined) {
          <text class="angle" testID="map-angle" pointerEvents="none">{{format(pendingRoll() ?? 0)}}°</text>
        }
      } @else if (size()) {
        <text accessibilityRole="alert">{{en() ? 'Map unavailable' : 'Mapa no disponible'}}</text>
      }
      </view>
      @for (inset of insetDrawings();track inset.id){
        <view class="layer" [testID]="'inset-'+inset.id" [collapsable]="false" [gesture]="inset.gesture"
          [accessible]="true" accessibilityRole="image"
          [accessibilityLabel]="(en()?'Inset map, ':'Recuadro, ')+inset.name+(en()?', zoom ':', aumento ')+format(inset.zoom)+'×'"
          [style]="{left:inset.x,top:inset.y,width:inset.width,height:inset.height,overflow:'hidden'}">
          <view class="drawing" pointerEvents="none" [accessible]="false"
            [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants">
            <ng-icon class="drawing" [svg]="inset.svg"/>
            @for(line of inset.texts;track $index){
              <text class="layer" [style]="line.style" [numberOfLines]="1" [allowFontScaling]="false">{{line.text}}</text>
            }
          </view>
        </view>
      }
      @if (overview(); as mini) {
        @if(overviewInteractive()){
          <text class="mini-caption" [style.bottom]="mini.height+8" [style.maxWidth]="mini.width" pointerEvents="none" [accessible]="false">{{en()?'Overview':'Vista general'}}</text>
          <view class="mini mini-interactive" testID="map-overview" [style.width]="mini.width" [style.height]="mini.height"
            [gesture]="overviewGesture()" [collapsable]="false" [accessible]="true" [focusable]="overviewCanMove()" [accessibilityRole]="overviewCanMove()?'button':'image'"
            [accessibilityLabel]="overviewCanMove()?overviewLabel():overviewLabel()+'. '+overviewHint()" [accessibilityHint]="overviewCanMove()?overviewHint():undefined"
            [accessibilityActions]="overviewActions()" (accessibilityAction)="overviewAction($event.nativeEvent.actionName)">
            <view class="drawing" pointerEvents="none" [accessible]="false" accessibilityElementsHidden="true" importantForAccessibility="no-hide-descendants">
              <ng-icon class="drawing" [svg]="baseSvg()"/>
              <view class="window" testID="map-window" [style]="mini.box"/>
            </view>
          </view>
        }
      }
      @if (floatingTip();as box) {
        <view class="layer" testID="map-floating-tip" pointerEvents="none" [collapsable]="false"
            [style]="box" (layout)="measureTip($event)">
          <ng-container [ngTemplateOutlet]="tooltipBody"/>
        </view>
      }
    </view>
    @if (source().legendPosition!=='top-right') { <ng-container [ngTemplateOutlet]="layerKey"/> }
    @if (frame(); as scene) {
      @if (source().showControls !== false) {
      <view class="row" testID="map-navigation">
        <pressable class="control" accessibilityRole="button" testID="map-out" [style.width]="controlLayout().step" [disabled]="scene.camera.zoom <= scene.cameraLimits[0]"
          [accessibilityState]="{disabled:scene.camera.zoom <= scene.cameraLimits[0]}"
          [accessibilityLabel]="source().navigation?.labels?.zoomOut || (en() ? 'Zoom out' : 'Alejar')" (press)="magnify(1/step())"><text>−</text></pressable>
        <pressable class="control" accessibilityRole="button" testID="map-in" [style.width]="controlLayout().step" [disabled]="scene.camera.zoom >= scene.cameraLimits[1]"
          [accessibilityState]="{disabled:scene.camera.zoom >= scene.cameraLimits[1]}"
          [accessibilityLabel]="source().navigation?.labels?.zoomIn || (en() ? 'Zoom in' : 'Ampliar')" (press)="magnify(step())"><text>+</text></pressable>
        @if (controlLayout().rotate) {
          <pressable class="control" accessibilityRole="button" testID="map-rotate" [style.width]="controlLayout().turn"
            (press)="turn()"><text>{{en() ? 'Rotate' : 'Girar'}}</text></pressable>
        }
        <pressable class="control" accessibilityRole="button" testID="map-reset" [style.width]="controlLayout().reset"
          [accessibilityLabel]="source().navigation?.labels?.reset || (en() ? 'Reset' : 'Restablecer')" (press)="reset(true)"><text>{{en() ? 'Reset' : 'Restablecer'}}</text></pressable>
      </view>
      }
      @if (preview(); as item) {
        @if(!floatingTip()){ <ng-container [ngTemplateOutlet]="tooltipBody"/> }
        @if (item.memberIds && !hover()) {
          <view class="row">
            @if (source().clusterZoom !== false) {
            <pressable class="control" accessibilityRole="button" testID="map-expand" (press)="expand()">
              <text>{{en() ? 'Zoom to group' : 'Ampliar grupo'}}</text>
            </pressable>
            }
            <pressable class="control" accessibilityRole="button" testID="map-members"
              [accessibilityState]="{expanded:membersOpen()}" (press)="toggleMembers()">
              <text>{{en() ? 'Records' : 'Registros'}} · {{item.memberIds.length}}</text>
            </pressable>
          </view>
          @if (membersOpen()) {
            @if (item.memberIds.length > 12) {
              <view class="row">
                <pressable class="control" testID="members-prev" accessibilityRole="button"
                  [disabled]="memberPage()===0" (press)="pageMembers(-1)">
                  <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="previousArrow"/></view><text>{{en()?'Previous records':'Registros anteriores'}}</text>
                </pressable>
                <pressable class="control" testID="members-next" accessibilityRole="button"
                  [disabled]="(memberPage()+1)*12>=item.memberIds.length" (press)="pageMembers(1)">
                  <text>{{en()?'Next records':'Más registros'}}</text><view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="nextArrow"/></view>
                </pressable>
              </view>
            }
            @for (member of members(); track member.id) {
              <text [testID]="'map-member-'+member.id">{{member.name ?? member.id}} · {{member.value ?? '—'}}</text>
            }
          }
        }
        @if (!hover() && item.kind === 'region' && level().data.children?.has(item.id)) {
          <pressable class="control" testID="map-enter" accessibilityRole="button"
            (press)="enter()"><text>{{en() ? 'Explore' : 'Explorar'}} {{item.name}}</text></pressable>
        }
      }
      @if (level().path.length) {
        <pressable class="control" testID="map-back" accessibilityRole="button"
          (press)="back()"><text>{{en() ? 'Back' : 'Volver'}}</text></pressable>
      }
      @if (!panels()[0]?.above) { <ng-container [ngTemplateOutlet]="colors"/> }
      @if (!sizesAbove()) { <ng-container [ngTemplateOutlet]="sizes"/> }
      @for (layer of scene.tileLayers; track layer.id) {
        <text class="subtitle" accessibilityRole="header">{{layer.name}}</text>
        <view class="row">
          @for (tile of layer.points; track tile.id) {
            <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-tile-'+layer.id+'-'+tile.id"
              [accessibilityState]="{selected:active('tile',layer.id,tile.id),disabled:!tile.interactive || !selectable('tile',layer.id,tile.id)}"
              [disabled]="!tile.interactive || !selectable('tile',layer.id,tile.id)" (press)="choose({kind:'tile',layerId:layer.id,id:tile.id})">
              <view class="swatch" [style.backgroundColor]="tile.color"/>
              <text class="label">{{tile.name}} · {{tile.value!=null ? formatData(tile.value) : en()?'No data':'Sin datos'}}</text>
            </pressable>
          }
        </view>
      }
      @for (layer of scene.areaLayers; track layer.id) {
        <text class="subtitle" accessibilityRole="header">{{layer.name}}</text>
        @if (layer.features.length > 12) {
          <view class="row">
            <pressable class="control" [style.width]="controlLayout().half" accessibilityRole="button" [testID]="'areas-prev-'+layer.id"
              [disabled]="!areaPages().get(layer.id)" (press)="pageAreas(layer.id,-1,layer.features.length)">
              <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="previousArrow"/></view><text class="label">{{en()?'Previous areas':'Áreas anteriores'}}</text>
            </pressable>
            <pressable class="control" [style.width]="controlLayout().half" accessibilityRole="button" [testID]="'areas-next-'+layer.id"
              [disabled]="((areaPages().get(layer.id)??0)+1)*12>=layer.features.length"
              (press)="pageAreas(layer.id,1,layer.features.length)">
              <text class="label">{{en()?'Next areas':'Más áreas'}}</text><view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="nextArrow"/></view>
            </pressable>
          </view>
        }
        <view class="row">
          @for (area of layer.features.slice((areaPages().get(layer.id)??0)*12,((areaPages().get(layer.id)??0)+1)*12); track area.id) {
            <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-area-'+layer.id+'-'+area.id"
              [accessibilityState]="{selected:active('area',layer.id,area.id),disabled:!selectable('area',layer.id,area.id)}"
              [disabled]="!selectable('area',layer.id,area.id)" (press)="choose({kind:'area',layerId:layer.id,id:area.id})">
              <view class="swatch" [style.backgroundColor]="area.color"/>
              <text class="label">{{area.name}}{{area.value != null ? ' · '+formatData(area.value) : ''}}</text>
            </pressable>
          }
        </view>
      }
      @for (layer of scene.routeLayers; track layer.id) {
        <text class="subtitle" accessibilityRole="header">{{layer.name}}</text>
        <view class="row">
          @for (route of layer.routes; track route.id) {
            <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-route-'+layer.id+'-'+route.id"
              [accessibilityState]="{selected:active('route',layer.id,route.id),disabled:!selectable('route',layer.id,route.id)}"
              [accessibilityLabel]="layer.name+' · '+route.name+(route.value!=null ? ' · '+formatData(route.value) : '')"
              [disabled]="!selectable('route',layer.id,route.id)" (press)="choose({kind:'route',layerId:layer.id,id:route.id})">
              <view class="swatch" [style.backgroundColor]="route.color"/>
              <text class="label">{{route.name}}{{route.value != null ? ' · '+formatData(route.value) : ''}}</text>
            </pressable>
          }
        </view>
      }
      @for (row of shapeRows();track row.key) {
        @if (row.item.source.interactive) {
          <pressable class="key" accessibilityRole="button" [testID]="'map-shape-'+row.item.layerId+'-'+row.item.id"
            [accessibilityState]="{selected:activeShape(row.item),disabled:!annotationSelectable(row.item)}"
            [accessibilityLabel]="(en()?'Annotation':'Anotación')+' · '+row.item.name"
            [disabled]="!annotationSelectable(row.item)" (press)="activateShape(row.item)">
            <text class="label">{{row.item.name}}</text>
          </pressable>
        }
      }
      @for (note of notes();track note.id) {
        <pressable class="key" accessibilityRole="button" [testID]="'map-annotation-'+note.id"
          [accessibilityState]="{selected:selection()?.kind==='annotation' && selection()?.id===note.id,disabled:!selectable('annotation',undefined,note.id)}"
          [accessibilityLabel]="(en()?'Annotation':'Anotación')+' · '+note.text"
          [disabled]="!selectable('annotation',undefined,note.id)" (press)="choose({kind:'annotation',id:note.id})">
          <text class="label">{{note.text}}</text>
        </pressable>
      }
      @for (marker of scene.markers; track marker.id) {
        @if(marker.x>=0 && marker.x<=scene.width && marker.y>=0 && marker.y<=scene.height) {
          <pressable class="key" accessibilityRole="button" [testID]="'map-marker-'+marker.id"
            [accessibilityState]="{selected:selection()?.kind==='marker' && selection()?.id===marker.id,disabled:!selectable('marker',undefined,marker.id)}"
            [accessibilityLabel]="(en()?'Marker':'Marcador')+' · '+marker.name+(marker.value!=null?' · '+formatData(marker.value):'')"
            [disabled]="!selectable('marker',undefined,marker.id)" (press)="choose({kind:'marker',id:marker.id})">
            <view class="swatch" [style.backgroundColor]="'#164567'"/>
            <text class="label">{{marker.name}}{{marker.value==null?'':' · '+formatData(marker.value)}}</text>
          </pressable>
        }
      }
      @for (layer of scene.pointLayers; track layer.id) {
        <text class="subtitle">{{layer.name}} · {{layer.visibleCount}} / {{layer.totalCount}}</text>
        @if (layer.points.length > 24) {
          <view class="row">
            <pressable class="control" [style.width]="controlLayout().half" [testID]="'points-prev-'+layer.id" accessibilityRole="button"
              [disabled]="!pointPages().get(layer.id)" (press)="pagePoints(layer.id,-1,layer.points.length)">
              <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="previousArrow"/></view><text class="label">{{en()?'Previous markers':'Marcadores anteriores'}}</text>
            </pressable>
            <pressable class="control" [style.width]="controlLayout().half" [testID]="'points-next-'+layer.id" accessibilityRole="button"
              [disabled]="((pointPages().get(layer.id)??0)+1)*24>=layer.points.length" (press)="pagePoints(layer.id,1,layer.points.length)">
              <text class="label">{{en()?'Next markers':'Más marcadores'}}</text><view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="nextArrow"/></view>
            </pressable>
          </view>
        }
        <view class="row">
          @for (point of layer.points.slice((pointPages().get(layer.id)??0)*24,((pointPages().get(layer.id)??0)+1)*24); track point.id) {
            <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-point-'+layer.id+'-'+point.id"
              [accessibilityState]="{selected: active('point',layer.id,point.id),disabled:!selectable('point',layer.id,point.id)}"
              [accessibilityLabel]="layer.name+' · '+(point.count>1 ? groupName(point.count) : point.name)
                +(point.value!=null ? ' · '+formatData(point.value) : '')+(point.colorValue!=null ? ' · '+formatData(point.colorValue) : '')"
              [disabled]="!selectable('point',layer.id,point.id)" (press)="activateTarget({kind:'point', layerId:layer.id, id:point.id})">
              <view class="swatch" [style.backgroundColor]="point.color"/>
              <text class="label">{{point.count>1 ? groupName(point.count) : point.name}}{{point.value != null ? ' · '+formatData(point.value) : ''}}{{point.colorValue != null ? ' · '+formatData(point.colorValue) : ''}}</text>
            </pressable>
          }
        </view>
      }
      @for (key of insetKeys();track key.id) {
        <text class="subtitle" accessibilityRole="header" [testID]="'map-inset-title-'+key.id">{{key.title}}</text>
        @if (key.pages>1) {
          <view class="row">
            @for (step of [-1,1];track step) {
              <pressable class="control" accessibilityRole="button"
                [testID]="(step>0?'map-inset-next-':'map-inset-prev-')+key.id"
                [accessibilityLabel]="key.title+' · '+(step>0?(en()?'Next':'Siguiente'):(en()?'Previous':'Anterior'))"
                [disabled]="key.page+step<0 || key.page+step>=key.pages"
                (press)="pageInset(key.id,key.page+step,key.pages)">
                @if (step<0) { <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="previousArrow"/></view> } <text>{{step>0?(en()?'Next':'Siguiente'):(en()?'Previous':'Anterior')}}</text> @if (step>0) { <view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="nextArrow"/></view> }
              </pressable>
            }
            <text class="tick" accessibilityLiveRegion="polite">{{key.page+1}} / {{key.pages}}</text>
          </view>
        }
        <view class="row">
          @for (region of key.rows;track region.id) {
            <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-inset-key-'+key.id+'-'+region.id"
              [disabled]="!selectable('region',undefined,region.id)"
              [accessibilityState]="{selected:activeRegion(region.id,key.id),disabled:!selectable('region',undefined,region.id)}"
              [accessibilityLabel]="(key.name===region.name&&!source().formatRegion?(en()?'Inset map':'Recuadro'):key.title)+' · '+regionText(region.id,region.name,region.value,true)"
              (press)="select(region.id,key.id)">
              <view class="swatch" [style.backgroundColor]="region.color"/>
              <text class="label">{{regionText(region.id,region.name,region.value)}}</text>
            </pressable>
          }
        </view>
      }
      @if (linkedRegions().length) {
        <text class="subtitle" accessibilityRole="header">{{en()?'Available detail':'Detalle disponible'}}</text>
        <view class="row">
          @for (region of linkedRegions(); track region.id) {
            <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-link-'+region.id" [disabled]="!selectable('region',undefined,region.id)"
              [accessibilityState]="{selected:activeRegion(region.id),disabled:!selectable('region',undefined,region.id)}"
              (press)="select(region.id)">
              <text class="label">{{region.name}}</text>
            </pressable>
          }
        </view>
      }
      @if (pageCount() > 1) {
        <view class="row" testID="map-pagination">
          <pressable class="control" accessibilityRole="button" testID="map-prev" [style.width]="controlLayout().page" [disabled]="page() === 0" [accessibilityState]="{disabled:page()===0}"
            (press)="movePage(-1)"><view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="previousArrow"/></view><text>{{en() ? 'Previous' : 'Anterior'}}</text></pressable>
          <view class="page-count" [style.width]="controlLayout().count">
            <text testID="map-page-index" accessibilityLiveRegion="polite">{{page()+1}} / {{pageCount()}}</text>
          </view>
          <pressable class="control" accessibilityRole="button" testID="map-next" [style.width]="controlLayout().page" [disabled]="page()+1 >= pageCount()" [accessibilityState]="{disabled:page()+1>=pageCount()}"
            (press)="movePage(1)"><text>{{en() ? 'Next' : 'Siguiente'}}</text><view class="pager-icon" [accessible]="false" [accessibilityElementsHidden]="true" importantForAccessibility="no-hide-descendants"><ng-icon class="drawing" [svg]="nextArrow"/></view></pressable>
        </view>
      }
      <view class="row" testID="map-regions">
        @for (region of regions(); track region.id) {
          <pressable class="key entry" accessibilityRole="button" [style.width]="controlLayout().cell"
            [testID]="'map-key-'+region.id" [disabled]="!selectable('region',undefined,region.id)"
            [accessibilityState]="{selected: activeRegion(region.id),disabled:!selectable('region',undefined,region.id)}"
            [accessibilityLabel]="regionText(region.id,region.name,region.value,true)"
            (press)="select(region.id)">
            <view class="swatch" [style.backgroundColor]="region.color"/>
            <text class="label">{{regionText(region.id,region.name,region.value)}}</text>
          </pressable>
        }
      </view>
      @if (tileState(); as status) {
        <text testID="map-raster-status" accessibilityLiveRegion="polite">{{en()?'Tiles':'Teselas'}} · {{status.loaded}} {{en()?'loaded':'cargadas'}} · {{status.pending}} {{en()?'pending':'pendientes'}} · {{status.failed}} {{en()?'failed':'fallidas'}}</text>
        @if (status.failed) {
          <pressable class="control" accessibilityRole="button" testID="map-raster-retry" (press)="tileSession()?.retry()">
            <text>{{en()?'Retry missing tiles':'Reintentar teselas pendientes'}}</text>
          </pressable>
        }
      }
      @for (credit of credits(); track $index) {
        <text class="source">{{credit}}</text>
      }
    }
  `,
  styles: `
    :host { width: 100%; gap: 12px; }
    text { font-size: 15px; color: #16344a; }
    .title { font-size: 23px; font-weight: 700; }
    .label { flex-shrink: 1; }
    .mini { position: absolute; right: 8px; bottom: 8px; background-color: #ffffff; overflow: hidden; }
    .mini-caption { position:absolute;right:8px;font-size:10px;font-weight:600;color:#123249;background-color:#ffffff;padding:2px 4px; }
    .mini-interactive { border-radius:3px; }
    .window { position: absolute; border-color: #ae3612; border-width: 2px; }
    .rich { position: absolute; background-color: #ffffff; border-radius: 3px; }
    .line-caption { position: absolute; height: 16px; line-height: 16px; font-size: 11px; text-align: center; background-color: #ffffff; border-radius: 4px; }
    .count { position: absolute; width: 36px; height: 18px; text-align: center; line-height: 18px; font-size: 12px; color: #ffffff; font-weight: 700; }
    .plot { width: 100%; overflow: hidden; background-color: #e6f4f7; border-radius: 16px; }
    .angle { position: absolute; left: 12px; top: 12px; background-color: #ffffff; padding: 8px; border-radius: 8px; }
    .layer { position: absolute; }
    .plane { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }

    .subtitle { font-weight: 600; }
    .tick { max-width: 100%; min-width: 44px; min-height: 44px; flex-direction: row; align-items: center; gap: 5px; align-self: center; }
    .drawing { width: 100%; height: 100%; }
    .row { flex-direction: row; flex-wrap: wrap; gap: 8px; }
    .key, .control { flex-direction: row; gap: 8px; align-items: center; justify-content: center;
      min-height: 48px; min-width: 48px; padding: 10px; border-radius: 12px; background-color: #e9eef4; }
    .key { max-width: 100%; background-color: #f2f6f7; }
    .entry { justify-content: flex-start; }
    .pager-icon { width: 16px; height: 16px; flex-shrink: 0; }
    .page-count { align-items: center; justify-content: center; min-height: 48px; }
    .swatch { width: 14px; height: 14px; border-radius: 4px; }
    .tip-box { padding: 12px; border-radius: 8px; }
    .tip-line { flex-direction: row; flex-wrap: wrap; align-items: baseline; }
    .tooltip { padding: 12px; background-color: #123249; color: #ffffff; border-radius: 8px; }
    .source { font-size: 13px; color: #506374; }
  `,
})
export class NativeMap {
  protected readonly previousArrow=previousArrowSvg;
  protected readonly nextArrow=nextArrowSvg;
  readonly data = input.required<NativeMapData>();
  /** Override presentation on the active drill level without replacing map data. */
  readonly tooltipOptions=input<NativeTooltipOptions>();
  readonly controlledCamera = input<MapCamera>(undefined,{alias:'camera'});
  readonly selectedTarget = input<NativeMapTarget | null>();
  readonly layerVisibilityChange = output<readonly string[]>();
  readonly colorLegendPageChange = output<ColorLegendPage>();
  readonly colorClassVisibilityChange = output<ClassVisibility>();
  readonly eventError = output<unknown>();
  private readonly events = new NativeEvents();
  private disposed=false;
  readonly subscribe = this.events.subscribe.bind(this.events);
  private notify(event:NativeMapEventDetail) {
    this.events.emit(event,()=>this.frame(),error=>{
      this.eventError.emit(error);
      try { untracked(()=>this.source().onEventError?.(error)); } catch { /* An error listener must not block other listeners. */ }
    });
  }
  /** A new focus animates the camera. Null requests the home view; undefined leaves it alone. */
  readonly focus = input<{center: Position; zoom: number} | null>();
  /** Repaint root values without resetting camera, selection or the current drill path. */
  readonly areaLayers=input<NativeMapData['areaLayers']>();
  readonly regionData = input<readonly MapDatum[]>();
  /** Replace the root route series by stable layer and feature IDs, without losing the camera. */
  readonly routeLayers = input<readonly PreparedRouteLayer[]>();
  readonly pointLayers = input<readonly PreparedPointLayer[]>();
  readonly locale = input<'es' | 'en'>('es');
  readonly insetZoom=input<InsetCamera>();
  readonly insetCameraChange=output<InsetCamera>();
  private readonly insetCameras=linkedSignal<
    {data:NativeMapData;controlled:InsetCamera|undefined},Map<string,InsetCamera>
  >({
    source:()=>({data:this.source(),controlled:this.insetZoom()}),
    computation:({data,controlled},previous)=>{
      const cameras=new Map<string,InsetCamera>();
      const old=previous?.source.data;
      if(previous && old && (data===old||data.preserveViewOnUpdate) && data.map===old.map &&
         data.projection===old.projection && data.insets===old.insets){
        for(const [id,camera] of previous.value)
          if(id!==previous.source.controlled?.id)cameras.set(id,camera);
      }
      if(controlled)cameras.set(controlled.id,controlled);
      return cameras;
    },
  });
  readonly highlights=input<readonly Highlight[]>();
  readonly captions=input<readonly MapCaption[]>();
  readonly charts=input<readonly RegionChart[]>();
  readonly editLayer=input<string>();
  readonly pointDrag=output<PointDrag>();
  readonly chartSelected=output<ChartHit>();
  readonly selected = output<NativeMapSelection | undefined>();
  readonly cameraChange = output<MapCamera>();
  readonly hovered = output<NativeMapSelection | undefined>();
  protected readonly en = computed(() => this.locale() === 'en');
  protected readonly size = signal<{width: number; height: number} | undefined>(undefined);
  readonly height = input<number>();
  protected readonly plotHeight = computed(() => {
    const override = this.height();
    if (override !== undefined && Number.isFinite(override)) return Math.max(120, override);
    return Math.max(232, Math.min(420, Math.round((this.size()?.width ?? 368)*0.75)));
  });
  private rootBindingsSnapshot?:RootBindings;
  private rootBindings():RootBindings {
    return {regionData:this.regionData(),routeLayers:this.routeLayers(),pointLayers:this.pointLayers(),areaLayers:this.areaLayers()};
  }
  private readonly levels = linkedSignal<NativeMapData,Level[]>({
    source:this.data,
    computation:(data,previous)=>{
      // Binding updates repaint the root without invalidating the drill stack.
      // Read them only during a raw model refresh; the prior snapshot comes
      // from the last effective root model, before simultaneous prop changes.
      const after=untracked(()=>this.rootBindings()),before=this.rootBindingsSnapshot??after;
      const levels=updateLevels(data,previous?.value,untracked(this.size),{before,after});
      this.rootBindingsSnapshot=after;
      return levels;
    },
  });
  protected readonly level = computed(() => this.levels().at(-1)!);
  protected readonly source = computed(() => this.level().data);
  private readonly center = computed(() => this.level().view.center ?? this.source().globeCenter);
  private readonly globe = computed(() => this.source().projection==='orthographic');
  private readonly roll = computed(() => this.level().view.roll);
  protected readonly hidden = computed(() => this.level().view.hidden);
  private readonly atRoot = computed(() => !this.level().path.length);
  private readonly hiddenLayers = computed(() => this.level().view.hiddenLayers);
  private readonly layerMasks=computed(()=>this.level().view.layerMasks);
  private readonly model = computed(() => {
    const source=this.source(),bindings=this.atRoot()?this.rootBindings():undefined;
    if(bindings)this.rootBindingsSnapshot=bindings;
    const effective=bindRootModel(source,bindings);
    const globeCenter=this.center();
    const hiddenLayers=this.hiddenLayers();
    if (effective===source && !globeCenter && hiddenLayers===source.hiddenLayers && this.layerMasks()===source.hiddenColorClasses?.layers) return source;
    return {...effective,globeCenter,hiddenLayers,hiddenColorClasses:{...source.hiddenColorClasses,layers:this.layerMasks()}};
  });
  protected readonly credits = computed(() => {
    const data=this.model();
    return [...new Set([data.map.source.attribution,...(data.raster?[data.raster.layer.source.attribution]:[]),...(data.tileLayers??[]).map(l=>l.source.attribution),...(data.areaLayers??[]).map(l=>l.map.source.attribution)])];
  });
  protected regionText(id:string,name:string,value:number|null,accessible=false) {
    return this.source().formatRegion?.(id,name,value) ??
      (name+(value!=null ? ' · '+this.formatData(value) : accessible ? (this.en()?' · No data':' · Sin datos') : ''));
  }
  private readonly tooltipHidden=linkedSignal(()=>{this.preview();return false;});
  hideTooltip() { if(!this.disposed)this.tooltipHidden.set(true); }
  private readonly touchSelection=signal<string|undefined>(undefined);
  private readonly effectiveTooltip=computed(()=>{
    const source=this.source().tooltip,override=this.tooltipOptions();
    return override?{...source,...override}:source;
  });
  private readonly measuredTip=signal<{width:number;height:number;text:string}|undefined>(undefined);
  protected measureTip(event:LayoutEvent) {
    const {width,height}=event.nativeEvent.layout;
    const previous=this.measuredTip();
    if(width>0&&height>0&&(width!==previous?.width||height!==previous.height||previous.text!==this.tipText()?.text))
      this.measuredTip.set({width,height,text:this.tipText()?.text??''});
  }
  protected readonly floatingTip=computed(()=>{
    const options=this.effectiveTooltip();
    if(!options?.position)return;
    const frame=this.frame(),item=this.preview();
    if(!frame||!item||!this.tipText()||frame.width<64||frame.height<64)return;
    const anchor=tipAnchor(frame,item,options.position,this.tipPixel());
    if(!anchor)return;
    const maxWidth=Math.min(this.tipStyle().maxWidth??240,frame.width-16);
    const measured=this.measuredTip();
    if(!measured||(measured.height>frame.height-16&&measured.text!==this.tipText()?.text))return {maxWidth,left:8,top:8,opacity:0};
    const size={width:Math.min(maxWidth,measured.width),height:measured.height};
    const point=tipPlacement(frame,anchor,size,options,error=>untracked(()=>this.eventError.emit(error)));
    // A block taller than the viewport must remain readable in the page.
    if(point)return {maxWidth,left:point.x,top:point.y,opacity:1};
    return;
  });
  protected readonly tipStyle=computed(()=>tooltipStyle(this.effectiveTooltip()));
  private readonly tipPixel=linkedSignal<XY|undefined>(()=>{this.frame();return undefined;});
  protected readonly tipText=computed(()=>{
    const item=this.preview(),options=this.effectiveTooltip();
    if(!item||this.tooltipHidden()||options?.enabled===false ||
       (options?.touch===false&&!this.hover()&&this.touchSelection()===tooltipSelectionKey(item)) ||
       !allows(this.source().interaction,item,'tooltip'))return;
    const pixel=this.tipPixel(),frame=this.frame();
    const shared=item.kind!=='annotation'&&options?.shared&&pixel&&frame?sharedTooltip(frame,pixel,
      options.shared===true?{}:options.shared,this.source().interaction,this.source().trackRegions!==false):undefined;
    if(item.kind!=='annotation'&&options?.shared&&pixel&&!shared)return;
    return formatTooltipBlock(item,options,()=>this.tooltip(item),error=>this.eventError.emit(error),shared,this.formatData);
  });
  protected selectable(kind:NativeMapTarget['kind'],layerId?:string,id?:string) {
    return allows(this.source().interaction,{kind,layerId,id},'selection');
  }
  protected tooltip(item:NativeMapSelection) {
    const custom=this.source().formatTooltip?.(item);
    if (custom!==undefined) return custom;
    if (item.kind==='region') return this.regionText(item.id,item.name,item.value);
    return (item.memberIds ? this.groupName(item.memberIds.length) : item.name)
      +(item.value!=null ? ' · '+this.formatData(item.value) : '')
      +(item.colorValue!=null ? ' · '+this.formatData(item.colorValue) : '');
  }
  protected readonly formatData = (n:number) => {
    const format=this.source().formatValue;
    if(format) {
      try {
        const value=format(n);
        if(typeof value==='string' && value.length<=1024)return value;
      } catch { /* A consumer formatter cannot take the map down. */ }
    }
    return this.format(n);
  };
  protected readonly format = (n: number) => Number(n.toFixed(2)).toLocaleString(this.en() ? 'en' : 'es');
  // Validate a prospective roll before updating signals. Reuse its plan for
  // painting, scoped to this exact set of inputs, dimensions and filters.
  private readonly projectionPlan = computed(() => {
    const size=this.size();
    if(!size)return;
    const model=this.model(),hidden=this.hidden();
    let last:{roll:number;plan:MapResult<MapFrame>}|undefined;
    return (roll:number)=>{
      if(last?.roll===roll)return last.plan;
      const plan=layout(model,size.width,size.height,roll,hidden);
      if(plan.status==='ok')last={roll,plan};
      return plan;
    };
  });
  private readonly base = computed(() => this.projectionPlan()?.(this.roll()));
  private readonly externalCamera = computed(() =>
    (this.atRoot() ? this.controlledCamera() : undefined) ?? this.source().camera);
  private readonly camera = computed(() => this.externalCamera() ?? this.level().view.camera);
  private readonly externalSelection = computed<NativeMapTarget | null | undefined>(() => {
    if (this.atRoot() && this.selectedTarget()!==undefined) return this.selectedTarget();
    const {selectedId,selectedArea}=this.source();
    if (selectedArea) return {kind:'area',layerId:selectedArea.layerId,id:selectedArea.featureId};
    if (selectedId!=null) return {kind:'region',id:selectedId};
    return selectedArea===null || selectedId===null ? null : undefined;
  });
  protected readonly frame = computed(() => this.frameFor(this.base()));
  private frameFor(base:MapResult<MapFrame>|undefined) {
    const camera=this.camera();
    const planned=base?.status==='ok'?base.value.camera:undefined;
    let result=base && (planned && planned.zoom===camera.zoom && planned.panX===camera.panX && planned.panY===camera.panY ?
      base : viewport(base,camera));
    if(result)for(const camera of this.insetCameras().values())result=insetView(result,camera);
    return result?.status === 'ok' ? result.value : undefined;
  }
  protected readonly selection = computed(() => {
    const {view, path} = this.level(), frame = this.frame();
    const controlled=this.externalSelection();
    const target=controlled===undefined ? view.selected : controlled;
    return frame && target ? describe(frame, target, path,this.decorations()) : undefined;
  });
  protected readonly hover = linkedSignal<NativeMapTarget | undefined>(() => {
    this.frame();
    return undefined;
  });
  protected readonly preview = computed(() => {
    const target = this.hover(), frame = this.frame();
    return target && frame ? describe(frame, target, this.level().path,this.decorations()) : this.selection();
  });
  protected readonly background=computed(()=>paint(this.source().paint?.background,'#e6f4f7'));
  protected readonly texture=computed(()=>{
    const base=this.base();
    return base?.status==='ok'&&!this.source().layerOrder?textureImage(base.value,this.source().paint):undefined;
  });
  private readonly tileRevision=signal(0);
  protected readonly tileSession=computed(()=>{
    const spec=this.source().raster;
    return spec?.remote?new TileSession(spec,()=>this.tileRevision.update(n=>n+1),url=>{
      if(this.source().raster!==spec)return;
      const layer=this.frame()?.rasterLayers.find(l=>l.id===spec.layer.id);
      for(const tile of layer?.tiles??[])if(tile.url===url)this.reportTile(spec.layer.id,tile,'error');
    }):undefined;
  });
  protected readonly tileState=computed(()=>{this.tileRevision();return this.tileSession()?.status;});
  protected readonly tilesXYZ=linkedSignal<
    {layer:NativeMapData['raster'];tiles:ReturnType<typeof rasterTiles>},
    Array<ReturnType<typeof rasterTiles>[number]&{attempt:object}>
  >({
    source:()=>{
      this.tileRevision();
      const frame=this.frame(),layer=this.tileSession()?.raster??this.source().raster;
      return {layer,tiles:frame?rasterTiles(frame,layer):[]};
    },
    computation:({layer,tiles},previous)=>{
      // Reusing an Image for a different source can deliver a late load to the new tile.
      const prior=previous?.source.layer===layer?previous?.value:undefined;
      const byKey=new Map(prior?.map(t=>[t.key+'@'+t.worldColumn,t]));
      return tiles.map(t=>{
        const old=byKey.get(t.key+'@'+t.worldColumn);
        return {...t,attempt:old&&old.uri===t.uri&&old.url===t.url?old.attempt:{}};
      });
    }
  });
  private readonly settledTiles=new WeakSet<object>();
  protected settleTile(attempt:object,status:RasterTileEvent['status']){
    if(this.settledTiles.has(attempt))return;
    const image=this.tilesXYZ().find(t=>t.attempt===attempt);
    const layerId=this.source().raster?.layer.id;
    if(!image||!layerId)return;
    const tile=this.frame()?.rasterLayers.find(l=>l.id===layerId)?.tiles
      .find(t=>t.key===image.key&&t.worldColumn===image.worldColumn&&t.url===image.url);
    if(!tile)return;
    this.settledTiles.add(attempt);
    if(status==='error')this.tileSession()?.decodingFailed(tile,image.uri);
    this.reportTile(layerId,tile,status);
  }
  private reportTile(layerId:string,tile:RasterTileEvent['tile'],status:RasterTileEvent['status']){
    this.notify({type:'rasterTile',event:Object.freeze({layerId,tile,status})});
  }
  // A sibling recognizer prevents the parent from also consuming an inset drag.
  // Keep the same recognizer until the pinch ends, even as the scale crosses 1.
  // A recognizer can finalize after a new scene, layout or controller command.
  // Keep the token stable across the gesture's own camera and linked-view updates.
  private readonly gestureRevision=signal(0);
  private readonly gestureSpace=computed(()=>{
    this.gestureRevision();
    this.source();
    this.size();
    return {};
  });
  private readonly insetLocks=linkedSignal(()=>{this.gestureSpace();return new Map<string,boolean>();});
  private readonly touchEnabled = computed(() => this.source().touchInteraction !== 'page');
  private readonly insetModes=computed(()=>this.frame()?.insets.map(i=>({
    id:i.id,pan:this.insetLocks().get(i.id)??(this.shapeEditing() || i.frame.camera.zoom>1 || this.source().touchInteraction==='map' ||
      (i.shape!=='rectangle' && this.camera().zoom>1)),
  }))??[],{equal:(a,b)=>a.length===b.length && a.every((v,i)=>v.id===b[i].id&&v.pan===b[i].pan)});
  private readonly insetGestures=computed(()=>new Map(
    this.insetModes().map(({id,pan})=>[id,this.createInsetGesture(id,pan)]),
  ));
  private createInsetGesture(id:string,canPan:boolean){
    // Worklets capture bindings separately. Share a single gesture session by reference.
    type Target=ReturnType<typeof gestureView>;
    const state:{space?:object;pinch?:Target;pan?:Target;down?:XY;multi:boolean;editing?:boolean}={multi:false};
    const owner=(p?:XY)=>{const root=this.frame();return root&&gestureView(root,id,p);};
    const stop=(view:string)=>{
      if(view==='main')this.stop(true);
      else this.cancelInset(view);
      state.space=this.gestureSpace();
    };
    const active=()=>!this.disposed && state.space===this.gestureSpace();
    const apply=(view:string,camera:MapCamera)=>view==='main'?this.update({camera}):this.applyInset(view,camera);
    const inset=()=>this.frame()?.insets.find(i=>i.id===id);
    const map=this;
    const screen=(e:XY)=>{
      const i=inset();
      return i && {x:e.x+i.bounds.left,y:e.y+i.bounds.top};
    };
    const inside=(e:XY)=>{
      const frame=map.frame(),point=screen(e);
      return frame && point && mapInsetAt(frame,point.x,point.y)?.id===id;
    };
    const double=Gesture.Tap().withTestId('inset-double-'+id).numberOfTaps(2).maxDelay(250).maxDistance(8)
      .enabled(this.doubleEnabled()).runOnJS(true)
      .onEnd((e,ok)=>{
        const i=inset(),point=screen(e);
        if(!ok||state.multi||e.numberOfPointers>1||!i||!point)return;
        if(inside(e))map.doubleTap(insetPoint(i,e),id);
        else map.doubleTap(point);
      });
    return Gesture.Simultaneous(
      Gesture.Exclusive(double,Gesture.Tap().withTestId('inset-tap-'+id).maxDistance(8).runOnJS(true)
        .onTouchesDown(e=>{state.multi=e.allTouches.length>1;})
        .onEnd((e,ok)=>{
          if(state.multi||e.numberOfPointers>1)return;
          const frame=map.frame(),point=screen(e);
          if(ok && point && frame)map.choose(targetAt(frame,point,undefined,map.decorations()),true,point);
        })),
      (this.shapeEditing()?Gesture.Pan().activateAfterLongPress(260).minDistance(4):Gesture.Pan().minDistance(8))
        .withTestId('inset-pan-'+id).enabled(canPan && this.touchEnabled()).maxPointers(1).runOnJS(true)
        .onBegin(e=>{
          state.down={x:e.x,y:e.y};
          const start=screen(e);
          if(start&&map.shapeEditing()&&!state.pinch){
            map.editor()?.begin(start);
            state.editing=map.editor()?.isDragging();
          }
        })
        .onStart(e=>{
          const target=owner(state.down??e);
          state.down=undefined;
          state.pan=undefined;
          if(state.editing||!target||state.pinch||!map.touchEnabled())return;
          if(target.frame.camera.zoom<=1&&map.source().touchInteraction!=='map')return;
          stop(target.id);
          state.pan=target;
        })
        .onUpdate(e=>{
          if(state.editing){
            const point=screen(e);
            if(e.numberOfPointers!==1)map.editor()?.cancel('multitouch');
            else if(point)map.editor()?.move(point);
            return;
          }
          const target=state.pan;
          if(!target || !active() || e.numberOfPointers!==1 || ![e.translationX,e.translationY].every(Number.isFinite))return;
          const delta=target.delta({x:e.translationX,y:e.translationY});
          const camera=target.frame.camera;
          apply(target.id,constrainPan(target.frame,{...camera,panX:camera.panX+delta.x,
            panY:camera.panY+delta.y},map.source().navigation));
        }).onFinalize((e,ok)=>{
          if(state.editing){
            state.editing=false;
            const point=ok&&e.numberOfPointers<=1&&screen(e);
            if(point)map.editor()?.move(point,true);
            else map.editor()?.cancel();
          }
          if(!ok && state.pan && active())apply(state.pan.id,state.pan.frame.camera);
          state.pan=undefined;
          state.down=undefined;
        }),
      Gesture.Pinch().withTestId('inset-pinch-'+id).enabled(this.touchEnabled()).runOnJS(true)
        .onStart(e=>{
          if(state.editing)map.editor()?.cancel('multitouch');
          state.editing=false;
          state.pan=undefined;
          state.multi=true;
          const target=owner(e&&{x:e.focalX,y:e.focalY});
          if(!target||!map.touchEnabled())return;
          stop(target.id);
          state.pinch=target;
          map.insetLocks.update(all=>new Map(all).set(id,canPan));
        }).onUpdate(e=>{
          const target=state.pinch;
          if(target && active() && e.scale>0 && [e.scale,e.focalX,e.focalY].every(Number.isFinite)){
            const anchor=target.anchor({x:e.focalX,y:e.focalY});
            apply(target.id,constrainPan(target.frame,zoom(target.frame,e.scale,anchor),map.source().navigation));
          }
        }).onFinalize((_,ok)=>{
          const target=state.pinch;
          if(!ok&&target&&active())map.cancelPinch(target.root,target.id);
          state.pinch=undefined;
          if(!active())return;
          map.insetLocks.update(all=>{const next=new Map(all);next.delete(id);return next;});
        }),
    );
  }
  protected readonly insetDrawings=computed(()=>this.frame()?.insets.map(i=>({
    gesture:this.insetGestures().get(i.id)!,
    id:i.id,name:i.name,zoom:i.frame.camera.zoom,
    x:i.bounds.left,y:i.bounds.top,...insetSize(i),
    texts:this.shapeRows().filter(row=>row.item.viewId===i.id).flatMap(row=>row.texts.map(({text,style})=>{
      const scale=insetSize(i).width/i.frame.width;
      return {text,style:{...style,left:style.left*scale,top:style.top*scale,width:style.width*scale,
        height:style.height*scale,fontSize:style.fontSize*scale,lineHeight:style.lineHeight*scale}};
    })),
    svg:insetSvg(i,this.preview(),this.liveDecorations(),this.shapeRows().filter(row=>row.item.viewId===i.id)
      .map(row=>row.body).join('')),
  }))??[]);
  // Resizing Android's SVG bitmap at every animation tick replays every path.
  // Keep the vector viewport fixed until the gesture settles. The parent still
  // has Core's exact dimensions and offset, including for off-centre pinches.
  private readonly animationScale = signal<number | undefined>(undefined);
  // Android allocates a bitmap as big as the SVG host. At high zoom,
  // keep a bounded window with half a screen of overscan on either side.
  // Align to half-screen steps so small pans can reuse the parsed SVG.
  private readonly vectorWindow = computed(() => {
    const frame = this.frame();
    if (!frame || this.source().layerOrder) return;
    const {scale,offsetX,offsetY} = frame.viewTransform;
    const backing = this.pinchZoom() ?? this.animationScale() ?? scale;
    if (backing <= 2) return;
    const span = Math.min(1, Math.max(2 / backing, 1.5 / scale));
    const start = (offset:number, size:number) =>
      Math.max(0, Math.min(1 - span, Math.floor(-2 * offset / size) / (2 * scale))) * size;
    const left = start(offsetX,frame.width), top = start(offsetY,frame.height);
    return {left,top,width:frame.width * span,height:frame.height * span};
  }, {equal:(a,b) => a?.left===b?.left && a?.top===b?.top && a?.width===b?.width && a?.height===b?.height});
  protected readonly vectorSvg = computed(() => {
    const window = this.vectorWindow(), svg = this.baseSvg();
    if (!window) return svg;
    const {left,top,width,height} = window;
    return svg.replace(/viewBox="[^"]+"/, 'viewBox="'+[left,top,width,height].join(' ')+'"');
  });
  protected readonly baseDrawing = computed(() => {
    const frame = this.frame();
    if (!frame || this.source().layerOrder) return;
    const scale = frame.viewTransform.scale;
    const window = this.vectorWindow();
    const width = window?.width ?? frame.width, height = window?.height ?? frame.height;
    const backing = Math.min(this.pinchZoom() ?? this.animationScale() ?? scale, 2 * frame.width / width);
    return {
      width: width * backing, height: height * backing,
      left: (window?.left ?? 0) * scale + width * (scale - backing) / 2,
      top: (window?.top ?? 0) * scale + height * (scale - backing) / 2,
      transform: 'scale(' + (scale / backing) + ')',
    };
  });
  private readonly singleGlobe=computed(()=>{
    if(!this.globe()||this.source().layerOrder||this.source().surface||this.source().paint?.texture||
       this.pinchZoom()!==undefined||this.animationScale()!==undefined)return false;
    const transform=this.frame()?.viewTransform;
    return transform?.scale===1 && transform.offsetX===0 && transform.offsetY===0;
  });
  // The transient drawing never becomes the source of a hit, callback,
  // export or committed frame. Keep the last exact frame until release.
  private readonly dragCenter=linkedSignal<Position|undefined>(()=>{this.model();return undefined;});
  private drawTurn(center:Position,radius:number) {
    // Undoing roll can overflow even when both input deltas are finite.
    if(!Number.isFinite(center[0]) || !Number.isFinite(center[1]))return;
    const model=this.model();
    if(this.singleGlobe() && supportsGlobeMotion(model.globeMotion,model.map,radius) &&
       !this.selection() && !this.hover() && !this.motion() && !model.insets?.length &&
       !model.overview && !model.raster && !model.sectors?.length && !model.images?.size &&
       !model.areaLayers?.length && !model.tileLayers?.length &&
       !this.decorations().captions?.length && !model.lineLabels && !this.groups().length){
      this.dragCenter.set(center);
    }else this.update({center});
  }
  private settleTurn(cancel=false) {
    const center=this.dragCenter();
    if(!center)return;
    this.dragCenter.set(undefined);
    if(!cancel)this.update({center});
  }
  protected readonly baseSvg = computed(() => {
    if(this.singleGlobe()){
      const center=this.dragCenter(),model=this.model(),frame=this.frame()!;
      if(center && model.globeMotion){
        const plan=(map:NativeMapData['map'])=>layout({...model,map,globeCenter:center},
          frame.width,frame.height,this.roll(),this.hidden());
        let next=plan(model.globeMotion.preview);
        if(next.status!=='ok')next=plan(model.map);
        if(next.status==='ok')return renderGlobe(next.value,this.decorations());
      }
      return renderGlobe(frame,this.liveDecorations(),this.preview(),this.positions());
    }
    const result = this.base();
    return result?.status === 'ok' ? renderBase(result.value,this.source()) : '';
  });
  protected readonly overview = computed(() => {
    const frame=this.frame();
    if (!frame || !this.source().overview) return undefined;
    const width=Math.min(144,frame.width*0.32);
    return {width,height:width*frame.height/frame.width,box:overviewBox(frame,width)};
  });
  protected readonly overviewInteractive=computed(()=>!!this.source().overview&&this.source().overviewInteraction===true);
  protected readonly overviewCanMove=computed(()=>this.overviewInteractive()&&(this.frame()?.camera.zoom??1)>1);
  protected overviewLabel(){
    const zoom=this.frame()?.camera.zoom??1;
    return (this.en()?'Overview, zoom ':'Vista general, aumento ')+this.format(zoom);
  }
  protected overviewHint(){
    return !this.overviewCanMove()?(this.en()?'Zoom the map to move the visible area.':'Amplía el mapa para mover el área visible.'):
      (this.en()?'Tap to center or drag the visible area. Use arrow keys to move.':'Pulsa para centrar o arrastra el área visible. Usa las flechas para moverla.');
  }
  protected overviewActions(){
    return this.overviewCanMove()?[{name:'left',label:this.en()?'Move left':'Mover a la izquierda'},{name:'right',label:this.en()?'Move right':'Mover a la derecha'},
      {name:'up',label:this.en()?'Move up':'Mover arriba'},{name:'down',label:this.en()?'Move down':'Mover abajo'},{name:'activate',label:this.en()?'Center overview':'Centrar vista'}]:[];
  }
  /** Center the main map on a normalized overview point. Never selects an item or changes zoom. */
  navigateOverview(point:XY,animate=true){
    const frame=this.frame();
    if(this.disposed||!frame||!this.overviewCanMove()||!point||![point.x,point.y].every(Number.isFinite))return;
    const camera=overviewCamera(frame,point,this.source().navigation);
    if(camera.panX===frame.camera.panX&&camera.panY===frame.camera.panY)return;
    if(animate)this.moveCamera(frame.camera,camera);
    else this.setCamera(camera);
  }
  /** Move by a fraction of the visible window, for keyboard and assistive actions. */
  overviewAction(action:string){
    const frame=this.frame();if(!frame||!this.overviewCanMove())return;
    if(action==='center'||action==='activate')return this.navigateOverview({x:.5,y:.5});
    const dx=action==='left'?-.25:action==='right'?.25:0,dy=action==='up'?-.25:action==='down'?.25:0;
    if(!dx&&!dy)return;
    this.navigateOverview({x:.5-frame.camera.panX/(frame.width*frame.camera.zoom)+dx/frame.camera.zoom,
      y:.5-frame.camera.panY/(frame.height*frame.camera.zoom)+dy/frame.camera.zoom});
  }
  /** Obtain an interruptible direct-manipulation session in normalized overview coordinates. */
  beginOverviewDrag(point:XY){
    const frame=this.frame();
    if(this.disposed||!frame||!this.overviewCanMove()||!point||![point.x,point.y].every(Number.isFinite))return;
    this.stop();
    const source=this.source(),generation=this.cameraGeneration,original=frame.camera,offset=overviewDragOffset(frame,point);
    let closed=false;
    const active=()=>{const current=this.frame();return !closed&&!this.disposed&&this.cameraGeneration===generation&&this.source()===source&&
      !!current&&current.width===frame.width&&current.height===frame.height&&current.camera.zoom===frame.camera.zoom;};
    return {
      move:(p:XY)=>{
        if(!active()||![p.x,p.y].every(Number.isFinite))return;
        const camera=overviewCamera(frame,{x:p.x+offset.x,y:p.y+offset.y},source.navigation),now=this.frame()!.camera;
        if(camera.panX!==now.panX||camera.panY!==now.panY)this.update({camera});
      },
      finish:(cancel=false)=>{
        if(!active())return;closed=true;
        const now=this.frame()!.camera;
        if(cancel&&(now.panX!==original.panX||now.panY!==original.panY))this.update({camera:original});
      },
    };
  }
  protected readonly overviewGesture=computed(()=>{
    // Worklets replaces the callback receiver even with runOnJS(true).
    const map=this;
    const state:{down?:XY;drag?:ReturnType<NativeMap['beginOverviewDrag']>;multi:boolean}={multi:false};
    const normalize=(e:XY)=>{const mini=map.overview();return mini&&{x:e.x/mini.width,y:e.y/mini.height};};
    const pan=Gesture.Pan().withTestId('overview-pan').minDistance(4).maxPointers(1).runOnJS(true)
      .onTouchesDown(e=>{if(e.allTouches.length>1){state.multi=true;state.drag?.finish(true);state.drag=undefined;}else state.multi=false;})
      .onBegin(e=>{state.down=normalize(e);})
      .onStart(()=>{if(state.down&&!state.multi)state.drag=map.beginOverviewDrag(state.down);})
      .onUpdate(e=>{if(e.numberOfPointers>1||state.multi)return;const p=normalize(e);if(p)state.drag?.move(p);})
      .onFinalize((e,ok)=>{state.drag?.finish(!ok||state.multi);state.drag=undefined;state.down=undefined;});
    const tap=Gesture.Tap().withTestId('overview-tap').maxDistance(8).runOnJS(true)
      .onTouchesDown(e=>{state.multi=e.allTouches.length>1;})
      .onEnd((e,ok)=>{if(ok&&!state.multi&&e.numberOfPointers<=1){const p=normalize(e);if(p)map.navigateOverview(p);}});
    return Gesture.Exclusive(pan,tap);
  });
  private readonly motion = linkedSignal<{origin:MapFrame;t:number}|undefined>(() => {
    this.source();
    return undefined;
  });
  private readonly positions = computed(() => {
    const frame=this.frame(), motion=this.motion();
    return frame && motion ? clusterPositions(motion.origin,frame,motion.t) : undefined;
  });
  protected readonly surface = computed(() => {
    const result=this.base();
    return result?.status==='ok' ? surfaceImage(result.value,this.model()) : undefined;
  });
  private readonly decorations=computed(()=>{
    const source=this.source();
    const explicit=this.captions()??source.captions;
    const showLabels=source.labels?.enabled===false ? false : source.showLabels??source.labels?.enabled;
    const captions=showLabels===false ? undefined : explicit ?? (showLabels
      ? this.available().map(r=>({id:r.id,text:r.name,target:{kind:'region' as const,id:r.id}})) : undefined);
    return {...source,annotationLayers:this.ownedNotes(),areaLayers:this.model().areaLayers,highlights:this.highlights()??source.highlights,
      showLabels,captions,charts:this.charts()??source.charts,
      tileLabels:showLabels!==false && source.tileLabels,
      lineLabels:showLabels!==false && source.lineLabels};
  });
  protected readonly notes=computed(()=>{
    const frame=this.frame();
    return frame?annotations(frame,this.decorations()):[];
  });
  private readonly liveDecorations=computed(()=>{
    const options=this.decorations();
    return options.itemAppearance&&this.hover()?{...options,hoveredItem:this.hover(),selectedItem:this.selection()}:options;
  });
  protected readonly layers=computed(()=>{
    const frame=this.frame();
    return frame && this.source().layerOrder?orderedLayers(frame,this.preview(),this.liveDecorations()):undefined;
  });
  protected readonly overlay = computed(() => {
    if(this.singleGlobe())return '';
    const frame = this.frame();
    return frame ? renderOverlay(frame, this.preview(), this.positions(), this.source().images, this.surface()?.id,this.liveDecorations()) : '';
  });
  private readonly insetPages=linkedSignal(()=>{this.source();this.hidden();return new Map<string,number>();});
  protected readonly insetKeys=computed(()=>{
    const source=this.source();
    if(!source.showInsetLegend||source.showLegend===false||source.trackRegions===false)return [];
    return this.frame()?.insets.flatMap(({id,name,frame})=>{
      // Core already applied the inset mask and the map's scale. Never rescale a subset.
      const rows=frame.baseFeatures.filter(r=>r.bounds&&!r.classHidden);
      if(!rows.length)return [];
      const pages=Math.ceil(rows.length/8);
      const page=Math.min(this.insetPages().get(id)??0,pages-1);
      return [{id,name,title:(this.en()?'Inset map · ':'Recuadro · ')+name,page,pages,rows:rows.slice(page*8,page*8+8)}];
    })??[];
  });
  protected pageInset(id:string,page:number,pages:number){
    if(page>=0&&page<pages)this.insetPages.update(current=>new Map(current).set(id,page));
  }
  private readonly available = computed(() => {
    const result = this.base();
    if (result?.status !== 'ok' || this.source().trackRegions===false) return [];
    const features = this.source().viewGeometry || this.globe() ? visibleMapFeatures(result.value) : result.value.baseFeatures;
    return features.filter(r => !r.classHidden && (!this.source().regionVisibility || !!r.bounds));
  });
  protected readonly linkedRegions = computed(() => {
    const children=this.source().children;
    return children?.size ? this.available().filter(region=>children.has(region.id)) : [];
  });
  // Match the measured plot, including when a phone is embedded in a wider page.
  protected readonly controlLayout=computed(()=>{
    const width=this.size()?.width??0;
    const columns=width>=680?4:width>=504?3:width>=300?2:1;
    const cell=Math.floor((width-8*(columns-1))/columns);
    const half=Math.floor((width-8)/2);
    const count=Math.min(80,Math.max(58,Math.floor(width/5)));
    const page=Math.floor((width-count-16)/2);
    const scene=this.frame();
    const rotate=scene?.coordinateSpace==='geographic'&&!!scene.baseFeatures.length&&!this.source().raster&&this.source().showRotateControl!==false;
    const split=rotate&&width<316;
    const step=split?half:48;
    const turn=split?half:Math.floor((width-120)*0.4);
    const reset=split?half:width-112-(rotate?turn+8:0);
    return {cell,half,count,page,step,turn,reset,rotate};
  });
  protected readonly page = linkedSignal(() => { this.source(); this.hidden(); return 0; });
  protected readonly pageCount = computed(() => Math.ceil(this.available().length / 8));
  protected readonly regions = computed(() => this.available().slice(this.page()*8, this.page()*8+8));

  protected movePage(delta: number) {
    this.page.update(page => Math.max(0, Math.min(this.pageCount()-1, page+delta)));
  }

  protected readonly images = computed(() => {
    const frame = this.frame();
    return frame ? imageBoxes(frame,this.source().images) : [];
  });
  protected readonly tiles = computed(() => {
    const frame=this.frame();
    return frame && this.decorations().tileLabels ? tileLabels(frame) : [];
  });
  protected rich(label:object) {
    return (label as {rich?:ReturnType<typeof mapCaptions>[number]['rich']}).rich;
  }
  protected readonly labels = computed(() => {
    const frame = this.frame();
    return frame ? [...mapCaptions(frame,this.decorations().captions,this.source().labels),...(this.decorations().lineLabels?lineLabels(frame):[])] : [];
  });
  protected readonly groups = computed(()=>{
    const frame=this.frame();
    return frame && this.decorations().showLabels!==false ? clusterLabels(frame,this.positions()) : [];
  });
  protected groupName(count: number) {
    return this.en() ? count+' points' : count+' puntos';
  }

  protected readonly areaPages = linkedSignal(() => { this.source(); return new Map<string,number>(); });
  protected pageAreas(id:string,step:number,total:number) {
    this.areaPages.update(pages=>new Map(pages).set(id,Math.max(0,
      Math.min((pages.get(id)??0)+step,Math.ceil(total/12)-1))));
  }
  readonly bubbleLegend=input<NativeMapData['bubbleLegend']>();
  private readonly bubbleResult=computed(()=>{
    const data=this.model(),override=this.atRoot()?this.bubbleLegend():undefined;
    try {return {value:bubblePanels(override===undefined?data:{...data,bubbleLegend:override},this.size(),this.formatData)};}
    catch(error) {return {error};}
  });
  protected readonly references=computed(()=>this.bubbleResult().value??new Map<string,never>());

  protected readonly sizesAbove=computed(()=>this.references().values().next().value?.layout.above??false);
  protected readonly membersOpen = linkedSignal(() => { this.level().view.selected; return false; });
  protected toggleMembers() { this.membersOpen.update(value => !value); }
  protected readonly pointPages = linkedSignal(() => { this.frame(); return new Map<string,number>(); });
  protected pagePoints(id:string, step:number, total:number) {
    this.pointPages.update(pages=>new Map(pages).set(id,
      Math.max(0,Math.min((pages.get(id)??0)+step,Math.ceil(total/24)-1))));
  }
  protected readonly memberPage = linkedSignal(() => { this.selection(); return 0; });
  protected pageMembers(step: number) {
    const count = this.selection()?.memberIds?.length ?? 0;
    this.memberPage.update(i=>Math.max(0,Math.min(i+step,Math.ceil(count/12)-1)));
  }
  protected readonly members = computed(() => {
    const selected = this.selection();
    if (selected?.kind !== 'point' || !selected.memberIds) return [];
    const layer = this.model().pointLayers?.find(p => p.id === selected.layerId);
    if (!layer) return [];
    const start = this.memberPage()*12;
    return selected.memberIds.slice(start,start+12).flatMap(id => getPreparedPoint(layer,id) ?? []);
  });

  protected expand(automatic=false) {
    const main=this.frame(),selected=this.selection();
    const frame=main&&getMapView(main,selected?.viewId);
    if (!frame || selected?.kind !== 'point' || !selected.memberIds) return;
    // Coincident original coordinates cannot be separated by any camera zoom.
    // Keep their cluster selected so the user can inspect the records instead.
    if(automatic&&(!selected.viewId||selected.viewId==='main')){
      const layer=this.model().pointLayers?.find(p=>p.id===selected.layerId);
      const first=layer&&getPreparedPoint(layer,selected.memberIds[0]!);
      if(layer&&first&&!first.placement&&selected.memberIds.every(id=>{
        const member=getPreparedPoint(layer,id);
        return !!member&&!member.placement&&member.coordinate[0]===first.coordinate[0]&&member.coordinate[1]===first.coordinate[1];
      }))return;
    }
    const camera = clusterCamera(frame, selected.layerId, selected.id);
    if (!camera) return;
    const next=limitClusterZoom(frame,camera,this.source().navigation?.maxClusterZoomFactor);
    if(next.zoom<=frame.camera.zoom+1e-6)return;
    if(selected.viewId && selected.viewId!=='main')this.moveInset(selected.viewId,frame.camera,next);
    else this.moveCamera(frame.camera,next,frame);
  }

  protected activeRegion(id:string,viewId?:string) {
    const matches=(target?:NativeMapTarget)=>target?.kind==='region'&&target.id===id&&
      (viewId===undefined||target.viewId===undefined||viewId===target.viewId);
    const set=this.decorations().highlights;
    return set?set.some(matches):matches(this.selection());
  }
  protected active(kind: 'tile' | 'point' | 'route' | 'area', layer: string, id: string) {
    const set=this.decorations().highlights;
    if(set && (kind==='point'||kind==='route')) return set.some(t=>t.kind===kind&&t.layerId===layer&&t.id===id);
    const active = this.selection();
    return active?.kind === kind && active.layerId === layer && active.id === id;
  }

  private readonly snapshots = new WeakMap<NativeMapSnapshot,readonly Level[]>();

  captureState(): NativeMapSnapshot {
    const {view,path}=this.level();
    const target=this.externalSelection()===undefined ? view.selected : this.externalSelection();
    const snapshot:NativeMapSnapshot=Object.freeze({
      path:Object.freeze([...path]), camera:Object.freeze({...this.camera()}),
      selection:target ? Object.freeze({...target}) : null, roll:view.roll,
      hiddenLayers:Object.freeze([...(view.hiddenLayers??[])]),
      legendPages:Object.freeze(Object.fromEntries(view.legendPages)),
      hiddenLayerClasses:Object.freeze(Object.fromEntries(Object.entries(view.layerMasks??{}).map(([id,mask])=>[id,Object.freeze([...mask])]))),
      hiddenClasses:Object.freeze([...view.hidden]),
      insets:Object.freeze([...this.insetCameras().values()].map(c=>Object.freeze({...c}))),
    });
    this.snapshots.set(snapshot,this.levels());
    return snapshot;
  }

  private invalidState(message:string) {
    return {status:'invalid',diagnostic:{code:'INVALID_VIEW_STATE',path:'view',message}} as const;
  }

  restoreState(snapshot:NativeMapSnapshot): MapResult<MapFrame> {
    if(this.disposed)return this.unavailable();
    const saved=this.snapshots.get(snapshot);
    if (!saved || saved[0].data.map!==this.data().map)
      return this.invalidState('Use a snapshot of this component and root map.');
    if (this.externalCamera() || this.externalSelection()!==undefined || this.insetZoom())
      return this.invalidState('Release controlled inputs before restoring local state.');
    const stack:Level[]=[];
    let data:NativeMapData|undefined=this.data();
    for (const previous of saved) {
      if (previous.path.length) data=data?.children?.get(previous.path.at(-1)!);
      if (!data || data.map!==previous.data.map || data.camera || data.insets?.some(i=>i.camera) ||
          data.selectedId!==undefined || data.selectedArea!==undefined)
        return this.invalidState('The drill path changed or is controlled.');
      stack.push({...previous,data});
    }
    const current=stack.at(-1)!;
    const size=this.size();
    if (!size) return this.unavailable();
    const view={...current.view,camera:snapshot.camera,selected:snapshot.selection??undefined};
    const root=stack.length===1;
    const model={...current.data,globeCenter:view.center??current.data.globeCenter,hiddenLayers:view.hiddenLayers,
      hiddenColorClasses:{...current.data.hiddenColorClasses,layers:view.layerMasks},
      ...(root ? {data:this.regionData()??current.data.data,areaLayers:this.areaLayers()??current.data.areaLayers,
        routeLayers:this.routeLayers()??current.data.routeLayers,pointLayers:this.pointLayers()??current.data.pointLayers}: {})};
    let checked=viewport(layout(model,size.width,size.height,view.roll,view.hidden),view.camera);
    for(const camera of snapshot.insets) checked=insetView(checked,camera);
    if (checked.status!=='ok') return checked;
    if (view.selected && !describe(checked.value,view.selected,current.path,{...model,annotationLayers:this.ownedNotes(),captions:this.captions()??model.captions}))
      return this.invalidState('The saved selection is no longer available.');
    this.stop();
    this.cancelInsets();
    this.selectionGeneration++;
    this.levels.set([...stack.slice(0,-1),{...current,view}]);
    this.insetCameras.set(new Map(snapshot.insets.map(camera=>[camera.id,camera])));
    this.tooltipHidden.set(false);
    this.touchSelection.set(undefined);
    this.notify({type:'restore'});
    return {status:'ok',value:this.frame()!};
  }

  private changeVisibility(patch:Pick<Partial<ViewState>,'hidden'|'hiddenLayers'|'layerMasks'>):MapResult<MapFrame> {
    const size=this.size();
    if (!size || !this.frame()) return this.unavailable();
    const model={...this.model(),hiddenLayers:patch.hiddenLayers??this.hiddenLayers(),
      hiddenColorClasses:{...this.model().hiddenColorClasses,layers:patch.layerMasks??this.layerMasks()}};
    const result=layout(model,size.width,size.height,this.roll(),patch.hidden??this.hidden());
    if (result.status==='invalid') return result;
    this.stop();
    this.update(patch);
    if (this.level().view.selected && !this.selection()) this.choose();
    return {status:'ok',value:this.frame()!};
  }

  setLayerVisibility(id:string,visible:boolean):MapResult<MapFrame> {
    if(this.disposed)return this.unavailable();
    const frame=this.frame();
    if (typeof visible!=='boolean'||!frame?.layers.some(layer=>layer.id===id))
      return this.invalidState('Unknown layer or invalid visibility.');
    const hidden=new Set(this.hiddenLayers());
    if(visible===!hidden.has(id))return {status:'ok',value:frame};
    if (visible) hidden.delete(id); else hidden.add(id);
    const hiddenLayers=Object.freeze([...hidden]);
    const result=this.changeVisibility({hiddenLayers});
    if (result.status==='ok') {
      this.notify({type:'visibility',hiddenLayers});
    }
    return result;
  }

  protected readonly steps=[-1,1];
  /** Presentation-only input. Changing orientation must not reset the view. */
  readonly colorLegend=input<NativeMapData['colorLegend']>();
  private readonly panelResult=computed(()=>{
    const frame=this.frame(),data=this.model();
    if(!frame)return {value:[]};
    const override=this.atRoot()?this.colorLegend():undefined;
    try {
      return {value:colorPanels(frame,override===undefined?data:{...data,colorLegend:override},this.hidden(),
        this.level().view.legendPages,this.formatData,this.en()?'No data':'Sin datos')};
    } catch(error) {return {error};}
  });
  protected readonly panels=computed(()=>this.panelResult().value??[]);
  protected readonly colorValue=computed(()=>{
    const item=this.preview();
    if(item)for(const panel of this.panels()){
      try {
        const value=panel.indicator?.(item);
        if(value)return {...value,panel:panel.id};
      }catch(error){untracked(()=>this.eventError.emit(error));}
    }
    return undefined;
  });
  private readonly gradientKeys=computed(()=>this.panels().map(()=>++gradientId));
  protected readonly gradientBars=computed(()=>{
    const value=this.colorValue(),width=this.size()?.width??0;
    return this.panels().map((panel,index)=>gradientBar(panel,width,this.gradientKeys()[index]!,
      value?.panel===panel.id?value.offset:undefined));
  });
  protected pageLabel(panel:ColorLegendPage) {
    return (this.en()?'Page ':'Página ')+(panel.page+1)+(this.en()?' of ':' de ')+panel.pageCount;
  }
  protected pageAction(step:number) {
    return step<0?(this.en()?'Previous':'Anterior'):(this.en()?'Next':'Siguiente');
  }
  getColorLegendPages():readonly ColorLegendPage[] {
    return this.panels().map(({id,context,page,pageCount,classCount})=>({id,context,page,pageCount,classCount}));
  }
  setColorLegendPage(id:string,page:number):MapResult<MapFrame> {
    if(this.disposed)return this.unavailable();
    const panel=panelById(this.panels(),id),frame=this.frame();
    if(!frame)return this.unavailable();
    if(!panel || !Number.isInteger(page) || page<0 || page>=panel.pageCount)
      return this.invalidState('Unknown color legend or invalid page.');
    if(page!==panel.page) {
      this.update({legendPages:new Map(this.level().view.legendPages).set(panel.id,page)});
      const change=Object.freeze({id:panel.id,context:panel.context,page,pageCount:panel.pageCount,classCount:panel.classCount});
      this.notify({type:'legendPage',change});
    }
    return {status:'ok',value:frame};
  }

  setColorClassVisibility(legendId:string,index:number,visible:boolean):MapResult<MapFrame> {
    if(this.disposed)return this.unavailable();
    return this.applyClass(panelById(this.panels(),legendId),index,visible,true);
  }

  private applyClass(panel:ColorLegendPanel|undefined,index:number,visible:boolean,apply:boolean):MapResult<MapFrame> {
    const frame=this.frame();
    if(!frame)return this.unavailable();
    if(!panel||typeof visible!=='boolean'||!Number.isInteger(index)||index<0||index>=panel.classCount)
      return this.invalidState('Unknown legend or class index.');
    // Prevent a controlled consumer echoing an accepted value from creating
    // another proposal. Shared axes may still have partially hidden members.
    const members=legendMembers(panel.context);
    const layers=this.model().hiddenColorClasses?.layers;
    const matches=(mask:readonly number[]=[])=>visible===!mask.includes(index);
    if((!members.regions||matches(this.hidden())) && members.layers.every(id=>matches(layers?.[id])))
      return {status:'ok',value:frame};
    const next=(current:readonly number[]=[])=>{
      const s=new Set(current);
      if(visible)s.delete(index);else s.add(index);
      return Object.freeze([...s].sort((a,b)=>a-b));
    };
    const hidden=members.regions?next(this.hidden()):this.hidden();
    const layerMasks={...layers,...Object.fromEntries(members.layers.map(id=>[id,next(layers?.[id])]))};
    const result:MapResult<MapFrame>=apply?this.changeVisibility({hidden,layerMasks}):{status:'ok',value:frame};
    if(result.status==='ok') {
      const change=Object.freeze({legendId:panel.key==='regions'?'regions':panel.id,
        classIndex:index,visible,context:panel.context,applied:apply,hiddenClassIndices:next(panel.hidden),
        hiddenClasses:Object.freeze({regions:hidden,layers:Object.freeze(layerMasks)})});
      this.notify({type:'colorClass',change,applied:apply});
    }
    return result;
  }

  protected toggleClass(panel:ColorLegendPanel,row:ColorLegendRow) {
    if(row.index!==undefined && panel.mode!=='disabled')
      this.applyClass(panel,row.index,!!row.hidden,panel.mode==='automatic');
  }

  private readonly accessibility = inject(Accessibility);
  private animation?: number;
  private cameraGeneration=0;
  private selectionGeneration=0;
  protected readonly pendingRoll = linkedSignal<number | undefined>(() => {
    this.gestureSpace();
    return undefined;
  });

  private updateRoll(angle:number,radians: number) {
    if (this.source().raster || !Number.isFinite(radians) || !this.source().map.features.length || this.source().map.coordinateSpace !== 'geographic') return;
    const roll = (angle + (radians % (2*Math.PI)) * (180 / Math.PI)) % 360;
    // Large geographic rotations reproject every vertex. Commit only the final angle.
    if (this.source().map.vertexCount > 5000) this.pendingRoll.set(roll);
    else this.applyRoll(roll);
  }

  constructor() {
    effect(()=>{
      const failure=this.panelResult().error??this.bubbleResult().error;
      if(failure)untracked(()=>this.eventError.emit(failure));
    });
    this.events.subscribe(event=>untracked(()=>this.source().onEvent?.(event)));
    this.events.subscribe(event=>{
      if(event.type==='selection' && event.item?.annotation){
        const note=event.item.annotation;
        untracked(()=>this.source().onAnnotationSelect?.(note));
      }
      if(event.type==='selection' && event.item?.kind==='marker'){
        const id=event.item.id;
        untracked(()=>this.source().onMarkerSelect?.(id));
      }
    },{types:['selection']});
    this.events.subscribe(event=>{
      if(event.type==='rasterTile')untracked(()=>this.source().onRasterTileEvent?.(event.event));
    },{types:['rasterTile']});
    // Deliver state outputs through the same FIFO as onEvent and subscribe.
    // A listener can issue a second command before the first dispatch ends.
    this.events.subscribe(event=>{
      if(this.disposed)return;
      untracked(()=>{
        switch(event.type){
          case 'visibility': this.layerVisibilityChange.emit(event.hiddenLayers); break;
          case 'legendPage': this.colorLegendPageChange.emit(event.change); break;
          case 'colorClass': this.colorClassVisibilityChange.emit(event.change); break;
          case 'camera':
            if(event.viewId!=='main')this.insetCameraChange.emit({id:event.viewId,...event.camera});
            break;
        }
      });
    },{types:['visibility','legendPage','colorClass','camera']});
    let loaded=false;
    let lastModel:NativeMapData|undefined;
    effect(()=>{
      const frame=this.frame(), model=this.model();
      if (!frame) return;
      untracked(()=>{
        if (!loaded) { loaded=true; this.notify({type:'load'}); }
        else if(model!==lastModel && lastModel) {
          const changed=dataChanges(lastModel,model);
          if(changed.length)this.notify({type:'data',sourceChanged:lastModel.map!==model.map,changed});
        }
        lastModel=model;
        this.notify({type:'render'});
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.disposed=true;
      this.editor()?.destroy();
      this.stop();
      this.cancelInsets();
      this.exportRegistry.destroy();
      this.notify({type:'destroy'});
    });
    effect(cleanup=>{
      const session=this.tileSession();
      if(session)cleanup(()=>session.dispose());
    });
    effect(()=>{
      const session=this.tileSession();
      if(!session)return;
      const frame=this.frame();
      untracked(()=>session.update(frame));
    });
    effect(()=>{
      const focus=this.focus(),size=this.size();
      this.source();
      if(focus===undefined || !size) return;
      untracked(()=>{
        const frame=this.frame();
        if (!frame) return;
        if (focus===null) return this.moveCamera(frame.camera,home(this.source()).camera);
        const camera=cameraForView(frame,focus.center,focus.zoom);
        if(camera.status==='ok') this.moveCamera(frame.camera,camera.value);
      });
    });
  }

  /** The current drill level and dynamic series, never the projected clusters. */
  exportCsv(source: NativeCsvSource = 'regions'): string {
    const frame = this.frame();
    if (!frame) return '';
    switch (source) {
      case 'regions': return exportMapCsv(frame);
      case 'points': return this.exportPointsCsv();
      case 'routes': return this.exportRoutesCsv();
      case 'tiles': return this.exportTilesCsv();
      case 'areas': return this.exportAreasCsv();
    }
  }

  exportPointsCsv() { return exportPointsCsv(this.model()); }
  exportAreasCsv() { return exportAreasCsv(this.model()); }
  exportTilesCsv() { return exportTilesCsv(this.model()); }
  exportRoutesCsv() { return exportRoutesCsv(this.model()); }

  private readonly plot = viewChild.required<ElementRef>('plot');
  private readonly engine = inject(HostEngine);

  /** Capture the plot only, through the app's native PNG module. */
  async exportPng(capture:NativePngCapture):Promise<string> {
    const frame=this.frame();
    if (!frame) throw Error('Map layout is not available.');
    const remote=this.source().raster?.remote;
    if (remote && !remote.allowExport) throw Error('The raster provider forbids export.');
    const result=await capturePng(capture,this.engine.tagOf?.(this.plot().nativeElement)??null);
    if (frame!==this.frame() || (remote && !remote.allowExport)) throw Error('Map changed during capture.');
    return result;
  }

  // A new style or tooltip object must not undo an in-progress annotation edit.
  private readonly ownedNotes=linkedSignal<NativeMapData,NativeMapData['annotationLayers']>({
    source:this.source,
    computation:(data,prior)=>prior&&prior.source.map===data.map&&prior.source.annotationLayers===data.annotationLayers
      ?prior.value:data.annotationLayers,
  });
  readonly annotationLayersChange=output<readonly PreparedAnnotationLayer[]>();
  getAnnotationLayers(){return this.ownedNotes()??[];}
  isDestroyed(){return this.disposed;}
  annotationSelectable(item:PlannedAnnotation){
    return this.selectable('annotation',item.layerId,item.id);
  }
  setAnnotationLayers(layers:readonly PreparedAnnotationLayer[]):MapResult<MapFrame>{
    const frame=this.frame();
    if(!frame||this.disposed)return this.unavailable();
    if(!Array.isArray(layers))return this.invalidTarget('Expected annotation layers.');
    const planned=getMapAnnotations(frame,{annotationLayers:layers});
    if(planned.status==='invalid')return planned;
    const next=Object.freeze([...layers]);
    this.editor()?.cancel('frame-changed');
    this.ownedNotes.set(next);
    const target=this.level().view.selected;
    if(target?.kind==='annotation'&&target.layerId!==undefined&&!this.selection())this.choose();
    this.annotationLayersChange.emit(next);
    return {status:'ok',value:frame};
  }
  importAnnotationsJson(input:string):MapResult<MapFrame>{
    if(this.disposed)return this.unavailable();
    const layers=readAnnotationsJson(input);
    return layers.status==='ok'?this.setAnnotationLayers(layers.value):layers;
  }
  private readonly editor=editorFor(this);
  private readonly shapeEditing=computed(()=>!!this.editor()?.touchEnabled()&&!this.editLayer());
  protected readonly shapeRows=computed(()=>{
    const frame=this.frame();
    if(!frame)return [];
    const editor=this.editor(),focus=editor?.selected(),preview=editor?.preview();
    const active=this.preview();
    return shapes(frame,this.ownedNotes()).map(item=>{
      const match=(row?:{id:string;layerId?:string}|null)=>row?.id===item.id&&row.layerId===item.layerId;
      return shapeDrawing(frame,preview&&match(preview)?preview:item,
        active?.kind==='annotation'&&match(active),match(focus));
    });
  });
  protected readonly mainShapes=computed(()=>this.shapeRows().filter(row=>row.item.viewId==='main'));
  protected activeShape(item:PlannedAnnotation){
    const target=this.selection();
    return target?.kind==='annotation'&&target.id===item.id&&target.layerId===item.layerId;
  }
  protected activateShape(item:PlannedAnnotation){
    this.activateItem({kind:'annotation',layerId:item.layerId,id:item.id,viewId:item.viewId});
  }

  exportAnnotationsJson() {
    return annotationsJson({...this.model(),annotationLayers:this.ownedNotes(),captions:this.captions()??this.source().captions});
  }

  exportColorLegendSvg():string {
    return legendSvg(this.panels().map(panel=>({name:panel.title,rows:panel.rows})));
  }

  exportBubbleLegendSvg():string {
    if (this.source().showLegend===false) return '';
    return legendSvg(this.frame()?.pointLayers.flatMap(layer=>{
      const ref=this.references().get(layer.id);
      return ref?[{name:ref.title,rows:ref.sizes}]:[];
    })??[]);
  }

  private readonly exportRegistry=new ExportRegistry();
  readonly registerExportLayer=this.exportRegistry.register.bind(this.exportRegistry);

  exportSvg(): string {
    const frame = this.frame();
    const options=this.decorations();
    if(!frame)return '';
    const level=this.level(), selection=this.selection(), raster=this.tileSession()?.raster??options.raster;
    const extensions=this.exportRegistry.collect(frame,()=>level===this.level() && frame===this.frame() && selection===this.selection() &&
      options===this.decorations() && raster===(this.tileSession()?.raster??options.raster));
    return renderMapSvg(frame,selection,{...options,raster},extensions);
  }

  protected measure(event: LayoutEvent) {
    const {width, height} = event.nativeEvent.layout;
    const previous = this.size();
    if (!Number.isFinite(width) || !Number.isFinite(height) || width<=0 || height<=0 ||
        (previous?.width === width && previous.height === height)) return;
    this.stop();
    this.cancelInsets();
    if (previous && this.selection()?.memberIds) this.choose();
    this.size.set({width, height});
    if (previous) this.notify({type:'resize',previous,size:{width,height}});
  }

  private readonly cameraControlled=(id:string)=>id==='main'?!!this.externalCamera():
    !!this.source().insets?.some(i=>i.id===id&&i.camera!==undefined);

  private synchronize(frame:MapFrame,origin:string,zoom:number) {
    // insetZoom is the existing two-way controller. Do not write into it
    // indirectly or let it override an independent map during a gesture.
    const bound=this.insetZoom()?.id;
    const peers=linkedCameras(frame,origin,zoom,id=>id===bound||this.cameraControlled(id));
    if(!peers.size)return;
    const cameras=new Map(this.insetCameras());
    for(const [id,camera] of peers){
      if(id==='main')continue;
      this.cancelInset(id);
      cameras.set(id,{id,...camera});
    }
    this.insetCameras.set(cameras);
    const main=peers.get('main');
    if(main){
      this.stop(true);
      this.update({camera:main},true);
    }
  }

  private update(patch: Partial<ViewState>,derived=false,link=true) {
    if(this.disposed)return;
    const requestedCamera=patch.camera;
    const applied=!this.externalCamera();
    if(link && requestedCamera && !derived && applied && this.source().navigation?.syncInsetZoom){
      const frame=this.frame();
      if(frame?.insets.length)this.synchronize(frame,'main',requestedCamera.zoom);
    }
    if (!applied && requestedCamera) {
      const {camera,...local}=patch;
      patch=local;
    }
    // Core can reuse a grid cell ID for different members after a camera change.
    const regroup = (patch.camera !== undefined || patch.roll !== undefined) &&
      !Object.hasOwn(patch, 'selected') && this.level().view.selected?.kind==='point' && this.selection()?.memberIds !== undefined;
    if (regroup) patch = {...patch, selected: undefined};
    this.levels.update(stack => {
      const current = stack.at(-1)!;
      return [...stack.slice(0, -1), {...current, view: {...current.view, ...patch}}];
    });
    if (regroup) {this.selectionGeneration++; this.selected.emit(undefined);}
    if (requestedCamera && !derived) {
      const generation=this.cameraGeneration;
      this.notify({type:'camera',viewId:'main',camera:requestedCamera,applied});
      if(!this.disposed&&generation===this.cameraGeneration)this.cameraChange.emit({...requestedCamera});
    }
  }

  getData() { return this.source().map; }
  getFrame() { return this.frame(); }

  private unavailable() {
    return {status:'invalid', diagnostic:{code:'NO_FRAME', path:'frame',
      message:this.disposed?'The map has been destroyed.':'The map needs a valid measured layout.'}} as const;
  }

  setCamera(camera: MapCamera): MapResult<MapFrame> {
    if(this.disposed)return this.unavailable();
    const frame = this.frame();
    if (!frame) return this.unavailable();
    const result = viewport({status:'ok',value:frame},camera);
    if (result.status==='ok') {
      this.stop();
      this.update({camera:result.value.camera});
      if(!this.externalCamera()&&this.source().navigation?.syncInsetZoom)return {status:'ok',value:this.frame()!};
    }
    return result;
  }

  private invalidTarget(message:string) {
    return {status:'invalid',diagnostic:{code:'INVALID_TARGET',path:'target',message}} as const;
  }

  private readonly insetAnimations=new Map<string,number>();

  private cancelInset(id:string) {
    const handle=this.insetAnimations.get(id);
    if(handle!==undefined)cancelAnimationFrame(handle);
    this.insetAnimations.delete(id);
  }

  private cancelInsets() {
    for(const id of this.insetAnimations.keys())this.cancelInset(id);
  }

  private moveInset(id:string,from:MapCamera,to:MapCamera,link=true,dropOverride=false) {
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const planned=withInsetCamera(frame,id,to);
    if(planned.status!=='ok')return planned;
    this.gestureRevision.update(n=>n+1);
    const source=this.source(),requested=source.navigation?.transitionDuration;
    const duration=requested!==undefined&&requested>=0&&requested<=1000?requested:300;
    if(!duration || this.cameraControlled(id) || this.accessibility.reduceMotion() || typeof requestAnimationFrame!=='function')
      { this.cancelInset(id); return this.applyInset(id,to,{link}); }
    this.cancelInset(id);
    const start=performance.now();
    // A native frame may already be queued when this transition is replaced.
    // Only the callback that scheduled the active handle may touch the view.
    let handle:number;
    const schedule=()=>{
      handle=requestAnimationFrame(tick);
      this.insetAnimations.set(id,handle);
    };
    const tick=()=>{
      if(this.insetAnimations.get(id)!==handle)return;
      if(source!==this.source())return this.cancelInset(id);
      const t=this.accessibility.reduceMotion()?1:Math.max(0,Math.min(1,(performance.now()-start)/duration));
      const progress=requested===undefined?t*(2-t):t;
      const mix=(a:number,b:number)=>a+(b-a)*progress;
      const result=this.applyInset(id,t===1?to:{zoom:mix(from.zoom,to.zoom),
        panX:mix(from.panX,to.panX),panY:mix(from.panY,to.panY)},{link});
      // A callback can start a different transition or explicitly set a camera.
      if(this.insetAnimations.get(id)!==handle)return;
      if(t===1||result.status!=='ok'){
        this.insetAnimations.delete(id);
        if(t===1&&result.status==='ok'&&dropOverride)this.dropInsetOverride(id);
      }
      else schedule();
    };
    schedule();
    return planned;
  }

  setInsetCamera(id:string,camera:MapCamera):MapResult<MapFrame> {
    if(this.disposed)return this.unavailable();
    return this.applyInset(id,camera,{command:true});
  }

  // A cancelled pinch must restore every linked camera exactly, including
  // peers that hit a zoom limit or started at a different scale.
  private cancelPinch(start:MapFrame,id:string) {
    if(this.source().navigation?.syncInsetZoom && !this.cameraControlled(id) && this.insetZoom()?.id!==id){
      const cameras=new Map(this.insetCameras());
      for(const inset of start.insets){
        if(!this.cameraControlled(inset.id)&&this.insetZoom()?.id!==inset.id)
          cameras.set(inset.id,{id:inset.id,...inset.frame.camera});
      }
      this.insetCameras.set(cameras);
      if(!this.externalCamera())this.update({camera:start.camera},true);
    }
    const original=getMapView(start,id);
    if(!original)return;
    if(id==='main')this.update({camera:original.camera});
    else this.applyInset(id,original.camera);
  }

  private applyInset(id:string,camera:MapCamera,{link=true,command=false}:{link?:boolean;command?:boolean}={}):MapResult<MapFrame> {
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const result=withInsetCamera(frame,id,camera);
    if(result.status==='ok'){
      // Commit controller ownership only after Core accepts the camera and
      // before notifying listeners that can start a replacement transition.
      if(command){
        this.cancelInset(id);
        this.gestureRevision.update(n=>n+1);
      }
      const actual=result.value.insets.find(i=>i.id===id)!.frame.camera;
      const next={id,...actual};
      const applied=!this.cameraControlled(id);
      if(applied){
        this.insetCameras.update(all=>new Map(all).set(id,next));
        if(link&&this.source().navigation?.syncInsetZoom)this.synchronize(frame,id,actual.zoom);
      }
      const value=applied&&this.source().navigation?.syncInsetZoom?this.frame()!:result.value;
      this.notify({type:'camera',viewId:id,camera:actual,applied});
      return {status:'ok',value};
    }
    return result;
  }

  setInsetView(id:string,center:Position,zoom?:number,animate=false):MapResult<MapCamera> {
    if(this.disposed)return this.unavailable();
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const view=frame.insets.find(i=>i.id===id);
    if(!view)return this.invalidTarget('Unknown inset.');
    const result=cameraForView(view.frame,center,zoom);
    if(result.status!=='ok')return result;
    const applied=this.navigate(view.frame,result.value,id,animate);
    return applied.status==='ok'?result:applied;
  }

  private navigate(view:MapFrame,camera:MapCamera,id:string,animate:boolean) {
    if(id!=='main')return animate?this.moveInset(id,view.camera,camera):this.setInsetCamera(id,camera);
    if(animate)this.moveCamera(view.camera,camera);
    else return this.setCamera(camera);
    return {status:'ok',value:view} as const;
  }

  zoomBy(factor:number,viewId='main',animate=false):MapResult<MapCamera> {
    if(this.disposed)return this.unavailable();
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const view=getMapView(frame,viewId);
    if(!view || !Number.isFinite(factor) || factor<=0)return this.invalidTarget('Unknown view or invalid zoom factor.');
    const camera=constrainPan(view,zoom(view,factor),this.source().navigation);
    const result=this.navigate(view,camera,viewId,animate);
    return result.status==='ok'?{status:'ok',value:camera}:result;
  }

  resetView(viewId='main',animate=false):MapResult<MapCamera> {
    if(this.disposed)return this.unavailable();
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const view=getMapView(frame,viewId);
    if(!view)return this.invalidTarget('Unknown view.');
    const reset=(f:MapFrame)=>({zoom:Math.max(f.cameraLimits[0],Math.min(f.cameraLimits[1],1)),panX:0,panY:0});
    const camera=reset(view);
    if(viewId==='main'){
      if(this.globe()||this.source().roll!==undefined)this.update({center:undefined,roll:home(this.source()).roll});
      if(!this.externalCamera()&&this.source().navigation?.syncInsetZoom&&frame.insets.length){
        // Reset each view to its own limits. Mirroring intermediate frames would cancel peer animations.
        this.stop();
        for(const {id,frame:child} of frame.insets){
          if(this.cameraControlled(id)||this.insetZoom()?.id===id)continue;
          this.cancelInset(id);
          if(animate)this.moveInset(id,child.camera,reset(child),false);
          else this.applyInset(id,reset(child),{link:false});
        }
        if(animate)this.moveCamera(view.camera,camera,undefined,undefined,false);
        else this.update({camera},false,false);
        return {status:'ok',value:camera};
      }
      if(!this.externalCamera())for(const i of frame.insets)this.resetView(i.id,animate);
    }
    const result=this.navigate(view,camera,viewId,animate);
    return result.status==='ok'?{status:'ok',value:camera}:result;
  }

  focusRegion(id:string,viewId?:string,animate=false):MapResult<MapCamera> {
    if(this.disposed)return this.unavailable();
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const key=viewId??(getMapFeature(frame,id,'main')?.bounds?'main':
      frame.insets.find(i=>getMapFeature(i.frame,id)?.bounds)?.id);
    const view=key&&getMapView(frame,key);
    const camera=view&&fitFeatureCamera(view,id);
    if(!view || !camera || !key || !describe(frame,{kind:'region',id,viewId:key},this.level().path) ||
       !this.selectable('region',undefined,id))return this.invalidTarget('Unavailable region.');
    this.choose({kind:'region',id,viewId:key});
    const result=this.navigate(view,camera,key,animate);
    return result.status==='ok'?{status:'ok',value:camera}:result;
  }

  activateItem(reference:NativeItemReference):MapResult<NativeMapSelection> {
    if(this.disposed)return this.unavailable();
    const frame=this.frame();
    if(!frame)return this.unavailable();
    const item=resolveReference(frame,reference,this.level().path,this.decorations());
    if(!item||!this.selectable(item.kind,'layerId' in item?item.layerId:undefined,item.id))
      return this.invalidTarget('Unknown or disabled item.');
    const {id,viewId}=item;
    this.activateTarget(item.kind==='annotation'?{kind:item.kind,id,viewId,layerId:item.layerId}:
      'layerId' in item?{kind:item.kind,id,viewId,layerId:item.layerId}:{kind:item.kind,id,viewId});
    return {status:'ok',value:item};
  }

  activateTile(layerId:string,id:string) {
    return this.activateItem({kind:'tile',layerId,id});
  }

  selectArea(layerId:string,id:string|null,viewId?:string) {
    if(id===null){
      const current=this.selection();
      if(current?.kind==='area'&&current.layerId===layerId&&(!viewId||viewId===(current.viewId??'main')))this.choose();
      return;
    }
    return this.activateItem({kind:'area',layerId,id,viewId});
  }

  protected readonly step=computed(()=>zoomFactor(this.source().navigation));

  /** Hand an in-flight transition to a gesture surface at its current camera. */
  stopCameraAnimation(viewId='main') {
    if(this.disposed)return;
    if(viewId!=='main')this.cancelInset(viewId);
    else if(this.animation!==undefined)this.stop();
  }

  /** Forward a recognized double tap in view-local pixels from a custom gesture surface. */
  doubleTap(point:XY,viewId='main',touch=true) {
    if(this.disposed||!this.doubleEnabled())return;
    const frame=this.frame();
    const view=frame&&getMapView(frame,viewId);
    if(!view)return;
    let next=doubleTapView(view,point,this.source().navigation,this.selectable('region')&&this.source().trackRegions!==false);
    if(next?.region&&!this.selectable('region',undefined,next.region))next=doubleTapView(view,point,this.source().navigation,false);
    if(!next)return;
    if(next.region)this.choose({kind:'region',id:next.region,viewId},touch);
    this.navigate(view,next.camera,viewId,true);
  }

  setView(center: Position, zoom?: number, animate=false): MapResult<MapCamera> {
    if(this.disposed)return this.unavailable();
    const frame = this.frame();
    if (!frame) return this.unavailable();
    const inset=Array.isArray(center)&&center.length===2&&center.every(Number.isFinite)?insetForCoordinate(frame,center):undefined;
    if(inset)return this.setInsetView(inset,center,zoom,animate);
    const result = cameraForView(frame,center,zoom);
    if (result.status==='ok') {
      if (animate) this.moveCamera(frame.camera,result.value);
      else this.setCamera(result.value);
    }
    return result;
  }

  fitBounds(bounds: Bounds, options?: FitBoundsOptions): MapResult<MapCamera> {
    if(this.disposed)return this.unavailable();
    const frame = this.frame();
    if (!frame) return this.unavailable();
    const result = fitMapBounds(frame,bounds,options);
    if (result.status==='ok') this.setCamera(result.value);
    return result;
  }

  private pointer(action:'move'|'activate'|'leave',point?:XY,item?:NativeMapSelection) {
    const frame=this.frame();
    if(!frame)return;
    const pixel=point && Object.freeze({x:point.x,y:point.y});
    const viewId=pixel?mapInsetAt(frame,pixel.x,pixel.y)?.id??'main':item?.viewId??'main';
    const source=pixel&&pixelToSourceCoordinate(frame,pixel.x,pixel.y,viewId);
    const projection=pixel&&pixelToProjected(frame,pixel.x,pixel.y,viewId);
    const sourceCoordinate=source&&Object.freeze([source[0],source[1]] as const);
    const projected=projection&&Object.freeze([projection[0],projection[1]] as const);
    this.notify({type:'pointer',action,viewId,item,pixel,pointerType:action==='activate'?'touch':'hover',
      projected,sourceCoordinate,
      coordinate:frame.coordinateSpace==='geographic'?sourceCoordinate:undefined});
  }

  private pointHover(target?: NativeMapTarget,point?:XY) {
    const previous = this.hover();
    if(point)this.tipPixel.set({x:point.x,y:point.y});
    else if(previous)this.tipPixel.set(undefined);
    if (previous?.id===target?.id && previous?.kind===target?.kind && previous?.viewId===target?.viewId &&
        (previous && 'layerId' in previous ? previous.layerId : undefined) ===
        (target && 'layerId' in target ? target.layerId : undefined) &&
        (previous?.kind!=='area' || target?.kind!=='area' || previous.surfaceValue===target.surfaceValue)) {
      if(point)this.pointer('move',point,target?this.preview():undefined);
      return;
    }
    this.hover.set(target);
    const item=target ? this.preview() : undefined;
    this.pointer(point?'move':'leave',point,item);
    if(!this.disposed)this.hovered.emit(item);
  }

  select(id?: string|null,viewId?:string) {
    this.choose(id == null ? undefined : {kind: 'region', id,...(viewId?{viewId}:{})});
  }

  selectTarget(target?:NativeMapTarget) { this.choose(target); }

  /** Activate a hit or accessible point entry, applying user-interaction zoom policy. */
  activateTarget(target?:NativeMapTarget,point?:XY,touch=false) { this.choose(target,touch,point,true); }

  protected choose(requested?: NativeMapTarget,touch=false,point?:XY,activate=touch) {
    if(this.disposed)return;
    // Snapshot before callbacks run. Callers may reuse the same target object.
    const target=requested ? {...requested} : undefined;
    if (target && !this.selectable(target.kind,'layerId' in target ? target.layerId : undefined,target.id)) return;
    this.stop();
    this.pointHover();
    if(this.disposed)return;
    const generation=++this.selectionGeneration,cameraGeneration=this.cameraGeneration,source=this.source();
    this.tipPixel.set(point?{x:point.x,y:point.y}:undefined);
    const applied=this.externalSelection()===undefined;
    const frame=this.frame();
    const item=target && frame ? describe(frame,target,this.level().path,this.decorations()) : undefined;
    this.touchSelection.set(touch&&item?tooltipSelectionKey(item):undefined);
    if (applied) this.update({selected:item ? target : undefined});
    this.tooltipHidden.set(false);
    if(point)this.pointer('activate',point,item);
    // A pointer or selection listener may synchronously select another entity,
    // reset the view, restore a snapshot or destroy this component.
    if(this.disposed||generation!==this.selectionGeneration)return;
    this.notify({type:'selection',item,applied});
    if(!this.disposed&&generation===this.selectionGeneration)this.selected.emit(item);
    if(!activate||!applied||this.disposed||generation!==this.selectionGeneration||
      cameraGeneration!==this.cameraGeneration||source!==this.source()||item?.kind!=='point')return;
    if(item.memberIds){if(source.clusterZoom!==false)this.expand(true);return;}
    if(!source.pointZoom)return;
    const viewId=item.viewId??'main',current=this.frame(),view=current&&getMapView(current,viewId);
    const camera=view&&pointCamera(view,item.layerId,item.id,zoomFactor(source.navigation));
    if(view&&camera)this.navigate(view,constrainPan(view,camera,source.navigation),viewId,true);
  }

  enter() {
    if(this.disposed)return;
    const current = this.level(), selected = this.selection();
    if (selected?.kind !== 'region') return;
    const id = selected.id;
    const data = current.data.children?.get(id);
    if (!data) return;
    this.stop();
    const open=()=>{
      // Save the parent's pre-transition viewport for the return action.
      this.selectionGeneration++;
      this.levels.update(stack => [...stack.slice(0,-1), current, {data,path:[...current.path,id],view:home(data)}]);
      this.selected.emit(undefined);
    };
    const frame=this.frame();
    const to=frame && current.data.animateDrilldown ? fitFeatureCamera(frame,id) : undefined;
    if (frame && to) this.moveCamera(frame.camera,to,undefined,open);
    else open();
  }

  back() {
    if(this.disposed)return;
    if (this.levels().length === 1) return;
    this.stop();
    this.selectionGeneration++;
    this.levels.update(stack => stack.slice(0, -1));
    this.selected.emit(this.selection());
  }

  private dropInsetOverride(id:string) {
    if(this.cameraControlled(id)||this.insetZoom()?.id===id)return;
    this.insetCameras.update(all=>{
      const next=new Map(all);next.delete(id);return next;
    });
  }

  reset(animate=false) {
    if(this.disposed)return;
    this.stop();
    this.cancelInsets();
    const generation=++this.selectionGeneration;
    this.pendingRoll.set(undefined);
    const state=home(this.source());
    const frame=this.frame();
    // Keep the programmatic reset immediate by default. A direct user action
    // uses the same camera timelines as the zoom controls, unless motion is reduced.
    if(animate&&frame&&!this.externalCamera()&&this.source().navigation?.transitionDuration!==0&&
       !this.accessibility.reduceMotion()&&typeof requestAnimationFrame==='function'){
      const {camera,...local}=state;
      this.update({...local,selected:undefined,center:undefined},false,false);
      const base=this.base(),current=this.frame();
      if(base?.status==='ok'&&current){
        for(const [id] of this.insetCameras()){
          if(this.cameraControlled(id)||this.insetZoom()?.id===id)continue;
          const from=current.insets.find(i=>i.id===id)?.frame.camera;
          const to=base.value.insets.find(i=>i.id===id)?.frame.camera;
          if(!from||!to||(from.zoom===to.zoom&&from.panX===to.panX&&from.panY===to.panY))this.dropInsetOverride(id);
          else this.moveInset(id,from,to,false,true);
        }
        this.moveCamera(current.camera,camera,undefined,undefined,false);
        if(!this.disposed&&generation===this.selectionGeneration)this.selected.emit(undefined);
        return;
      }
    }
    // Drop local overrides so each inset returns to its own initial camera.
    // The bound camera remains owned by the caller, even with linked zoom.
    const bound=this.insetZoom();
    if(this.insetCameras().size)this.insetCameras.set(bound?new Map([[bound.id,bound]]):new Map());
    this.update({...state, selected: undefined,center:undefined},false,false);
    // A camera listener can change the selection or unmount the map.
    if(!this.disposed&&generation===this.selectionGeneration)this.selected.emit(undefined);
  }

  /** Drive an orthographic drag from an external pointer surface. Offsets are
   * cumulative logical pixels from pointer-down, in the main map's axes. */
  beginGlobeDrag() {
    if(this.disposed || !this.spins() || !this.touchEnabled() || this.editLayer() || this.shapeEditing())return;
    const radius=this.frame()?.transform.scale;
    if(!radius || !Number.isFinite(radius))return;
    this.stop();
    const source=this.source(),generation=this.cameraGeneration;
    const original=this.level().view.center,center=this.center()??[0,0],roll=this.roll();
    let closed=false;
    const active=()=>!closed && !this.disposed && this.cameraGeneration===generation && this.source()===source;
    return {
      move:(dx:number,dy:number)=>{
        if(active() && Number.isFinite(dx) && Number.isFinite(dy))
          this.drawTurn(draggedCenter(center,roll,radius,dx,dy),radius);
      },
      finish:(cancel=false)=>{
        if(!active())return;
        closed=true;
        this.settleTurn(cancel);
        if(cancel && this.level().view.center!==original)this.update({center:original});
      },
    };
  }

  protected turn() {
    if(this.disposed)return;
    if(!this.globe()){
      this.stop();
      this.applyRoll((this.roll()+30)%360,true);
      return;
    }
    this.animateGlobeTurn();
  }

  // A relative button advances longitude, without changing zoom, pan or roll.
  // Repeated clicks retarget from the current rendered center and queue 30°
  // relative to the preceding destination. Other camera commands interrupt it.
  private globeTurnTarget?:{source:NativeMapData;center:Position};
  private animateGlobeTurn() {
    if(this.disposed||!this.frame())return;
    const source=this.source(),from=this.center()??[0,0] as Position;
    const target=this.globeTurnTarget?.source===source?this.globeTurnTarget.center:from;
    const to:Position=[target[0]+30,target[1]];
    this.stop();
    const requested=source.navigation?.transitionDuration;
    const duration=requested!==undefined&&requested>=0&&requested<=1000?requested:300;
    if(!duration||this.accessibility.reduceMotion()||typeof requestAnimationFrame!=='function') {
      this.update({center:to});return;
    }
    this.globeTurnTarget={source,center:to};
    const generation=this.cameraGeneration,start=performance.now();
    const tick=()=>{
      if(generation!==this.cameraGeneration)return;
      if(this.source()!==source)return this.stop();
      const t=this.accessibility.reduceMotion()?1:Math.min(1,(performance.now()-start)/duration);
      const progress=t*t*(3-2*t);
      this.update({center:[from[0]+(to[0]-from[0])*progress,from[1]+(to[1]-from[1])*progress]});
      if(generation!==this.cameraGeneration)return;
      this.animation=t<1?requestAnimationFrame(tick):undefined;
      if(t===1)this.globeTurnTarget=undefined;
    };
    this.animation=requestAnimationFrame(tick);
  }

  rotate(delta: number) {
    if(this.disposed)return;
    this.stop();
    if (!this.source().raster && Number.isFinite(delta) && this.source().map.coordinateSpace === 'geographic') {
      this.applyRoll((this.roll() + delta%360) % 360);
    }
  }

  private applyRoll(roll:number,step=false) {
    const plan=this.projectionPlan();
    if(!plan||!Number.isFinite(roll))return;
    let candidate=plan(roll);
    // A polygon touching a pole can make a single orientation ambiguous.
    // Only the relative button may advance to the next tick. An exact
    // controller or gesture request must never silently pick another angle.
    if(step&&candidate.status==='invalid'&&candidate.diagnostic.code==='UNSUPPORTED_ROTATED_GEOMETRY'){
      roll=(roll+30)%360;
      candidate=plan(roll);
    }
    if(candidate.status==='ok'&&this.frameFor(candidate))this.update({roll});
  }

  private stop(duringGesture=false) {
    if(!duringGesture)this.gestureRevision.update(n=>n+1);
    this.cameraGeneration++;
    this.globeTurnTarget=undefined;
    this.dragCenter.set(undefined);
    if (this.animation !== undefined) cancelAnimationFrame(this.animation);
    this.animation = undefined;
    this.animationScale.set(undefined);
    this.motion.set(undefined);
  }

  magnify(factor: number) {
    this.zoomBy(factor,'main',true);
  }

  private moveCamera(from: MapCamera, to: MapCamera, origin?: MapFrame, done?:()=>void, link=true) {
    if(this.disposed)return;
    this.stop();
    if (to.zoom === from.zoom && to.panX === from.panX && to.panY === from.panY) return done?.();
    const requested=this.source().navigation?.transitionDuration;
    const duration=requested!==undefined&&requested>=0&&requested<=1000 ? requested : origin || done ? 240 : 180;
    if (!duration || this.externalCamera() || this.accessibility.reduceMotion() || typeof requestAnimationFrame !== 'function') {
      if (done) done();
      else this.update({camera:to},false,link);
      return;
    }
    const start = performance.now(), source = this.source();
    this.animationScale.set(from.zoom);
    const generation=this.cameraGeneration;
    const tick = () => {
      if(generation!==this.cameraGeneration)return;
      if (source !== this.source()) return this.stop();
      const t = this.accessibility.reduceMotion() ? 1 : Math.min(1, (performance.now() - start) / duration);
      if (origin) this.motion.set(t<1 ? {origin,t} : undefined);
      const mix = (a: number, b: number) => a + (b - a) * t;
      this.update({camera: {zoom: mix(from.zoom, to.zoom), panX: mix(from.panX, to.panX), panY: mix(from.panY, to.panY)}},false,link);
      // A synchronous listener can replace the camera or destroy the host.
      if(generation!==this.cameraGeneration)return;
      this.animation = t < 1 ? requestAnimationFrame(tick) : undefined;
      if (t===1) {this.animationScale.set(undefined); done?.();}
    };
    this.animation = requestAnimationFrame(tick);
  }

  // Keep the recognizers stable throughout a pan. At normal zoom the page owns vertical drag.
  private readonly pinchZoom = linkedSignal<number | undefined>(()=>{this.gestureSpace();return undefined;});
  private readonly spins=computed(()=>this.globe() && this.source().navigation?.drag!=='pan');
  private readonly doubleEnabled=computed(()=>this.touchEnabled() && this.source().navigation?.doubleClick!==false && !this.editLayer() && !this.shapeEditing());
  private readonly canPan = computed(() => this.touchEnabled() && (this.source().touchInteraction==='map' ||
    this.shapeEditing() || !!this.editLayer() || this.spins() || (this.pinchZoom() ?? this.camera().zoom) > 1));
  protected readonly gestures = computed(() => this.createGestures());

  private createGestures() {
    // The Worklets transform replaces the callback receiver even on the JS thread.
    // Capture the component explicitly for every handler, including inset gestures.
    const map = this;
    // A twist can leave one stationary finger inside the tap recognizer on iOS.
    // Remember all contacts even when the last pointer-up reports one finger.
    const touch:{
      multi:boolean;radius:number;angle:number;
      panSpace?:object;pinchSpace?:object;rotation?:object;
      drag?:PointDrag;pan?:MapCamera;panFrame?:MapFrame;panCenter?:Position;pinch?:MapFrame;
    }={multi:false,radius:0,angle:0};
    const active=(space?:object)=>!map.disposed && space===map.gestureSpace();
    const double=Gesture.Tap().withTestId('map-double').numberOfTaps(2).maxDelay(250).maxDistance(8)
      .enabled(this.doubleEnabled()).runOnJS(true)
      .onEnd((e,ok)=>{if(ok && !touch.multi && e.numberOfPointers<=1)map.doubleTap(e);});
    return Gesture.Simultaneous(
      Gesture.Exclusive(double,Gesture.Tap().maxDistance(8).runOnJS(true)
      .onTouchesDown(e=>{touch.multi=e.allTouches.length>1;})
      .onEnd((event, success) => {
        if(touch.multi||event.numberOfPointers>1)return;
        const frame = map.frame();
        if (frame && success) {
          if (map.motion()) {map.stop(); return;}
          const chart=chartAt(frame,event,map.decorations().charts);
          if(chart) {map.chartSelected.emit(chart);return;}
          map.choose(targetAt(frame, event,map.surface(),map.decorations()),true,event);
        }
      })),
      Gesture.Hover().runOnJS(true).onUpdate(event => {
        const frame = map.frame();
        if (frame && !map.motion()) map.pointHover(targetAt(frame, event,map.surface(),map.decorations(),'hover'),event);
      }).onFinalize(() => map.pointHover()),
      (map.editLayer()||map.shapeEditing()?Gesture.Pan().activateAfterLongPress(260).minDistance(4):
        map.spins()?Gesture.Pan().activeOffsetX([-8,8]).failOffsetY([-15,15]):Gesture.Pan().minDistance(8))
        .enabled(map.canPan()).maxPointers(1).runOnJS(true)
        .onBegin(event=>{
          touch.drag=undefined;
          if(map.shapeEditing()){map.editor()?.begin(event);return;}
          const frame=map.frame(),layerId=map.editLayer();
          if(!frame||!layerId) return;
          const target=targetAt(frame,event);
          const coordinate=dragCoordinate(frame,event);
          if(coordinate && target?.kind==='point' && target.layerId===layerId)
            touch.drag={id:target.id,layerId,coordinate,phase:'move'};
        })
        .onStart(() => {
          map.stop(true); touch.panSpace=map.gestureSpace(); touch.panFrame=map.frame(); touch.pan = touch.panFrame?.camera;
          touch.panCenter=map.spins()?map.center()??[0,0]:undefined;
          // Radius is constant during a drag. Avoid forcing an orthographic
          // reprojection for each raw move before Angular paints the frame.
          touch.radius=touch.panCenter ? map.frame()?.transform.scale ?? 0 : 0;
        })
        .onUpdate(event => {
          if(map.disposed)return;
          if(map.shapeEditing()&&map.editor()?.isDragging()){
            if(event.numberOfPointers!==1)map.editor()?.cancel('multitouch');
            else if(touch.pan)map.editor()?.move(event);
            return;
          }
          if(map.editLayer()){
            const frame=map.frame();
            if(!frame || !touch.pan || !touch.drag || event.numberOfPointers!==1) return;
            const coordinate=dragCoordinate(frame,event);
            if(coordinate){
              touch.drag={...touch.drag,coordinate};
              map.pointDrag.emit(touch.drag);
            }
            return;
          }
          if(!active(touch.panSpace))return;
          if(touch.panCenter && touch.pan && event.numberOfPointers===1){
            const radius=touch.radius;
            if (!radius || !Number.isFinite(event.translationX) || !Number.isFinite(event.translationY)) return;
            map.drawTurn(draggedCenter(touch.panCenter,map.roll(),radius,event.translationX,event.translationY),radius);
            return;
          }
          if (touch.pan && event.numberOfPointers === 1 && Number.isFinite(event.translationX)
              && Number.isFinite(event.translationY) && touch.panFrame) map.update({camera: constrainPan(touch.panFrame,{
            zoom: touch.pan.zoom, panX: touch.pan.panX + event.translationX, panY: touch.pan.panY + event.translationY,
          },map.source().navigation)});
        }).onFinalize((event,success) => {
          if(map.disposed)return;
          const editing=map.editor()?.isDragging();
          if(editing){
            if(success&&touch.pan&&event.numberOfPointers<=1)map.editor()?.move(event,true);
            else map.editor()?.cancel();
          }
          const drag=touch.drag,frame=drag && map.frame();
          touch.drag=undefined;
          if(drag && touch.pan && frame){
            const coordinate=success?dragCoordinate(frame,event):undefined;
            map.pointDrag.emit({...drag,coordinate:coordinate??drag.coordinate,phase:coordinate?'commit':'cancel'});
          }
          const valid=active(touch.panSpace),pan=touch.pan,center=touch.panCenter;
          touch.panSpace=undefined; touch.panFrame=undefined; touch.pan=undefined; touch.panCenter=undefined;
          if(!valid)return;
          map.settleTurn(success===false);
          if(success===false && pan && !map.editLayer() && !editing){
            if(center)map.update({center});
            else map.update({camera:pan});
          }
        }),
      Gesture.Pinch().enabled(map.touchEnabled()).runOnJS(true)
        .onStart(() => { touch.multi=true; map.editor()?.cancel('multitouch'); map.settleTurn(); map.stop(true); touch.pinchSpace=map.gestureSpace(); touch.pan = undefined; touch.pinch = map.frame(); map.pinchZoom.set(touch.pinch?.camera.zoom); })
        .onUpdate(event => {
          if (active(touch.pinchSpace) && touch.pinch && event.scale > 0 && [event.scale, event.focalX, event.focalY].every(Number.isFinite)) {
            map.update({camera: constrainPan(touch.pinch,zoom(touch.pinch, event.scale, {x: event.focalX, y: event.focalY}),map.source().navigation)});
          }
        }).onFinalize((_,ok) => {
          const valid=active(touch.pinchSpace),start=touch.pinch;
          touch.pinchSpace=undefined; touch.pinch=undefined;
          if(!valid)return;
          if(ok===false && start)map.cancelPinch(start,'main');
          map.pinchZoom.set(undefined);
        }),
      Gesture.Rotation().enabled(map.touchEnabled()).runOnJS(true)
        .onStart(() => { touch.multi=true; map.settleTurn(); map.stop(true); touch.rotation=map.gestureSpace(); touch.angle = map.roll(); })
        .onUpdate(event => {if(active(touch.rotation))map.updateRoll(touch.angle,event.rotation);})
        .onFinalize((event, success) => {
          if(!active(touch.rotation))return;
          touch.rotation=undefined;
          if(success===false && touch.angle!==map.roll())map.applyRoll(touch.angle);
          if (success && map.pendingRoll() !== undefined) {
            map.updateRoll(touch.angle,event.rotation);
            map.applyRoll(map.pendingRoll()!);
          }
          map.pendingRoll.set(undefined);
        }),
    );
  }
}
