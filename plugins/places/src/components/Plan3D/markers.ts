import {
  BufferAttribute,
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { MARKER } from '../FloorPlan/layout';
import { Rgb, SceneColors } from './colors';
import { Placed } from './model';

/** The pixels of an icon in the texture. */
const TILE = 64;
/** The size that Remix icons are drawn at. */
const ICON_VIEW = 24;

const VERTEX = /* glsl */ `
attribute vec3 offset;
attribute float icon;
attribute float missing;
attribute float shown;
attribute float current;
attribute vec4 fill;
uniform vec2 viewport;
uniform float diameter;
varying vec2 at;
varying float vIcon;
varying float vMissing;
varying float vCurrent;
varying vec4 vFill;
void main() {
  at = position.xy;
  vIcon = icon;
  vMissing = missing;
  vCurrent = current;
  vFill = fill;
  gl_Position = projectionMatrix * viewMatrix * vec4(offset, 1.0);
  // Always the same size, and above its point as a pin on a map.
  vec2 pixels = position.xy * (diameter + 2.0) + vec2(0.0, diameter / 2.0 + 2.0);
  gl_Position.xy += pixels * 2.0 / viewport * gl_Position.w;
  if (shown < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D icons;
uniform float iconCount;
uniform float diameter;
uniform vec3 background;
uniform vec3 activeBackground;
uniform vec3 detail;
uniform vec3 activeDetail;
uniform vec3 text;
varying vec2 at;
varying float vIcon;
varying float vMissing;
varying float vCurrent;
varying vec4 vFill;
void main() {
  float radius = length(at) * (diameter + 2.0);
  float edge = diameter / 2.0;
  if (radius > edge) discard;
  float isCurrent = step(0.5, vCurrent);
  float border = smoothstep(-0.5, 0.5, radius - (edge - 1.0 - 1.5 * isCurrent));
  if (vMissing > 0.5) {
    border *= step(0.5, fract(atan(at.y, at.x) * 14.0 / 6.2832));
  }
  vec3 color = mix(mix(background, activeBackground, isCurrent), vFill.rgb, vFill.a);
  // The icon is in the middle, a little over half as large.
  vec2 inIcon = at * (diameter + 2.0) / 16.0 + 0.5;
  if (all(greaterThan(inIcon, vec2(0.0))) && all(lessThan(inIcon, vec2(1.0)))) {
    float ink = texture2D(icons, vec2((vIcon + inIcon.x) / iconCount, inIcon.y)).a;
    color = mix(color, text, ink);
  }
  gl_FragColor = vec4(mix(color, mix(detail, activeDetail, isCurrent), border), 1.0);
}`;

/** One texture with all icons side by side, from the paths of their SVGs. */
function drawIcons(paths: string[]): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * Math.max(1, paths.length);
  canvas.height = TILE;
  const context = canvas.getContext('2d')!;
  paths.forEach((path, i) => {
    context.setTransform(TILE / ICON_VIEW, 0, 0, TILE / ICON_VIEW, i * TILE, 0);
    context.fill(new Path2D(path));
  });
  return new CanvasTexture(canvas);
}

/**
 * The markers of all items. They are drawn at once, so that hundreds are as fast
 * as one.
 */
export class Markers {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly shown: InstancedBufferAttribute;
  private readonly current: InstancedBufferAttribute;
  /** Colors of their own, with 1 as the fourth value if there is one. */
  private readonly fill: InstancedBufferAttribute;

  constructor(
    placed: Placed[],
    /** The path of each icon, and which of them each item has. */
    icons: { paths: string[]; indexOf: (placed: Placed) => number },
  ) {
    const geometry = new InstancedBufferGeometry();
    geometry.instanceCount = placed.length;
    geometry.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([
          -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
        ]),
        3,
      ),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const each = (toValues: (entry: Placed) => number[], size: number) =>
      new InstancedBufferAttribute(
        new Float32Array(placed.flatMap(toValues)),
        size,
      );
    geometry.setAttribute(
      'offset',
      each(({ position: { x, y, z } }) => [x, z, y], 3),
    );
    geometry.setAttribute(
      'icon',
      each(entry => [icons.indexOf(entry)], 1),
    );
    geometry.setAttribute(
      'missing',
      each(({ item }) => [item.isMissing ? 1 : 0], 1),
    );
    this.shown = each(() => [1], 1);
    this.current = each(() => [0], 1);
    this.fill = each(() => [0, 0, 0, 0], 4);
    geometry.setAttribute('shown', this.shown);
    geometry.setAttribute('current', this.current);
    geometry.setAttribute('fill', this.fill);

    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        icons: { value: drawIcons(icons.paths) },
        iconCount: { value: Math.max(1, icons.paths.length) },
        viewport: { value: new Vector2(1, 1) },
        diameter: { value: MARKER },
        background: { value: new Vector3() },
        activeBackground: { value: new Vector3() },
        detail: { value: new Vector3() },
        activeDetail: { value: new Vector3() },
        text: { value: new Vector3() },
      },
      // After the walls, which can be seen through.
      transparent: true,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  setColors(colors: SceneColors) {
    const { uniforms } = this.mesh.material;
    uniforms.background.value.set(...colors.background);
    uniforms.activeBackground.value.set(...colors.activeRoom);
    uniforms.detail.value.set(...colors.detail);
    uniforms.activeDetail.value.set(...colors.active);
    uniforms.text.value.set(...colors.text);
  }

  setViewport(width: number, height: number) {
    this.mesh.material.uniforms.viewport.value.set(width, height);
  }

  setShown(isShown: (i: number) => boolean) {
    this.update(this.shown, isShown);
  }

  /** Gives some of them another color. */
  setFills(fills: (Rgb | undefined)[]) {
    fills.forEach((fill, i) => {
      const [r, g, b] = fill ?? [0, 0, 0];
      this.fill.setXYZW(i, r, g, b, fill ? 1 : 0);
    });
    this.fill.needsUpdate = true;
  }

  setCurrent(isCurrent: (i: number) => boolean) {
    this.update(this.current, isCurrent);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.uniforms.icons.value.dispose();
    this.mesh.material.dispose();
  }

  private update(
    attribute: InstancedBufferAttribute,
    isSet: (i: number) => boolean,
  ) {
    for (let i = 0; i < attribute.count; i++) {
      attribute.setX(i, isSet(i) ? 1 : 0);
    }
    attribute.needsUpdate = true;
  }
}
