import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  ShapeUtils,
  Vector2,
  WebGLRenderer,
} from 'three';
import { Point, getArea } from '@beverts312/backstage-plugin-places-common';
import {
  PlanLayerData,
  PlanMark,
} from '@beverts312/backstage-plugin-places-react';
import { MARKER, PixelSize } from '../FloorPlan/layout';
import { COLORS, colorOf } from '../FloorPlan/planColors';
import { LabelLayer } from './LabelLayer';
import {
  FIELD_OF_VIEW,
  Orbit,
  between,
  eyeOf,
  fitOrbit,
  keepNear,
  moveBy,
  scaleAt,
  turnBy,
  zoomBy,
} from './camera';
import { Rgb, SceneColors, readColors } from './colors';
import { getWantedLabels } from './labels';
import { Markers } from './markers';
import {
  BOX_HEIGHT,
  Label,
  Model3D,
  Placed,
  Point3D,
  Surface,
  getCorners,
  getLabels,
  getPlaced,
  getSurfaces,
  perMeter,
} from './model';
import { Picked, markerAt, pick } from './pick';
import { Panel, getWalls } from './walls';

const ANIMATION_MS = 250;
/** In square pixels, so that markers cover up to half of a room. As in 2D. */
const SPACE_PER_MARKER = 2 * MARKER * MARKER;
/** In meters. */
const WALL_THICKNESS = 0.12;

/** Where the camera starts. Lower for several floors, to see into each. */
const DIRECTION = { turn: 0.45, tilt: 0.85 };
const STACKED_DIRECTION = { turn: 0.45, tilt: 0.42 };

const prefersStill = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Collects corners, as WebGL wants them. In its space, up is `y`. */
class Corners {
  private readonly values: number[] = [];

  add(...points: Point3D[]) {
    for (const { x, y, z } of points) {
      this.values.push(x, z, y);
    }
  }

  /** Two triangles, from its corners in order. */
  addQuad(a: Point3D, b: Point3D, c: Point3D, d: Point3D) {
    this.add(a, b, c, a, c, d);
  }

  addPanel({ from, to, bottom, top }: Panel) {
    this.addQuad(
      { ...from, z: bottom },
      { ...to, z: bottom },
      { ...to, z: top },
      { ...from, z: top },
    );
  }

  addFrame({ from, to, bottom, top }: Panel) {
    const corners = [
      { ...from, z: bottom },
      { ...to, z: bottom },
      { ...to, z: top },
      { ...from, z: top },
    ];
    corners.forEach((corner, i) => this.add(corner, corners[(i + 1) % 4]));
  }

  /** A flat strip along a line. */
  addStrip(from: Point, to: Point, z: number, width: number) {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (!length) {
      return;
    }
    const half = width / 2 / length;
    const [dx, dy] = [(to.x - from.x) * half, (to.y - from.y) * half];
    this.addQuad(
      { x: from.x - dx - dy, y: from.y - dy + dx, z },
      { x: to.x + dx - dy, y: to.y + dy + dx, z },
      { x: to.x + dx + dy, y: to.y + dy - dx, z },
      { x: from.x - dx + dy, y: from.y - dy - dx, z },
    );
  }

  get count() {
    return this.values.length / 3;
  }

  toGeometry() {
    return new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(new Float32Array(this.values), 3),
    );
  }
}

/** What an item with a size stands on, turned as it is. */
function boxOf({ item, position }: Placed, height: number): Point3D[] {
  const { width, depth } = item.size!;
  const angle = ((item.rotation ?? 0) * Math.PI) / 180;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([across, down]) => {
    const [x, y] = [(across * width) / 2, (down * depth) / 2];
    return {
      x: position.x + x * cos - y * sin,
      y: position.y + x * sin + y * cos,
      z: position.z - height,
    };
  });
}

export interface SceneContents {
  model: Model3D;
  icons: { paths: string[]; indexOf: (placed: Placed) => number };
}

export interface SceneEvents {
  /** Something was clicked. With the middle of its marker, if it is an item. */
  onSelect: (picked: Picked, marker?: Point) => void;
  /** It was double-clicked. */
  onOpen: (picked: Picked) => void;
  /** Whether something can be selected, for the pointer. */
  canSelect: (picked: Picked) => boolean;
  /** The browser took the graphics away. */
  onLost: () => void;
}

/**
 * Draws a model in 3D with WebGL, and lets it be turned, moved and zoomed. It draws
 * only when something changed. Throws if the browser can't do it.
 */
export class PlanScene {
  private readonly renderer: WebGLRenderer;
  private readonly labelLayer = new LabelLayer();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW);
  private readonly contents = new Group();

  private readonly surfaces: Surface[];
  private readonly placed: Placed[];
  /** Without what is hidden. */
  private shown: Placed[];
  private readonly labels: Label[];
  private readonly corners: Point3D[];
  private readonly home: Pick<Orbit, 'turn' | 'tilt'>;
  private readonly meter: number;
  private readonly markers: Markers;
  /** The corners of each surface in the geometry of all of them. */
  private readonly ranges: { start: number; count: number }[] = [];
  /** Of the items: the boxes, their edges and what holds them up. */
  private readonly boxes: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly edges: LineSegments;
  private readonly stems: LineSegments;
  private readonly ground: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly outline: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly painted: {
    material: Material & { color: Color };
    color: keyof SceneColors;
  }[] = [];
  private colors: SceneColors;

  private size: PixelSize = { width: 1, height: 1 };
  private orbit: Orbit;
  /** Whether everything is in view, and should stay so in another size. */
  private isFitted = true;
  private highlighted: string[] = [];
  private layer?: PlanLayerData;
  /** By how they are written, until the theme changes. */
  private readonly layerColors = new Map<string, Rgb>();
  private active?: Picked;
  /** What the last click was on, if it can be selected. */
  private selected?: Picked;
  /** How many items are in rooms that have no space for them. */
  private counts = new Map<string, number>();
  private frame?: number;
  private animation?: { from: Orbit; to: Orbit; start?: number };

  constructor(
    private readonly container: HTMLElement,
    { model, icons }: SceneContents,
    private readonly events: SceneEvents,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    // More is hardly visible, and slow on phones.
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.canvas.addEventListener('webglcontextlost', this.onLost);
    this.canvas.style.display = 'block';

    this.surfaces = getSurfaces(model);
    this.placed = getPlaced(model);
    this.shown = this.placed;
    this.labels = getLabels(model);
    this.corners = getCorners(model);
    this.home = model.floors.length > 1 ? STACKED_DIRECTION : DIRECTION;
    this.meter = perMeter(model.units);
    this.orbit = fitOrbit(this.corners, this.home, this.size);

    this.scene.add(this.contents);
    this.ground = this.addGround();
    this.addWalls(model);
    this.boxes = this.addMesh(new Corners(), 'background');
    this.boxes.material.setValues({
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.edges = this.addLines(new Corners(), 'detail');
    this.stems = this.addLines(new Corners(), 'detail');
    this.updateItems();
    this.outline = this.addMesh(new Corners(), 'active', { renderOrder: 2 });
    this.markers = new Markers(this.placed, icons);
    this.contents.add(this.markers.mesh);

    container.append(this.canvas, this.labelLayer.element);
    this.colors = readColors(container, COLORS);
    this.refreshColors();
  }

  get canvas() {
    return this.renderer.domElement;
  }

  /** Reads the colors of the theme again. */
  refreshColors() {
    this.colors = readColors(this.container, COLORS);
    this.layerColors.clear();
    for (const { material, color } of this.painted) {
      material.color.setRGB(...this.colors[color], SRGBColorSpace);
    }
    this.markers.setColors(this.colors);
    this.paint();
  }

  resize(size: PixelSize) {
    this.size = size;
    this.renderer.setSize(size.width, size.height);
    this.markers.setViewport(size.width, size.height);
    if (this.isFitted) {
      this.stop();
      this.orbit = fitOrbit(this.corners, this.home, size);
    }
    // Setting the size empties the canvas, so not in the next frame.
    this.draw();
  }

  /** The refs of the rooms to point out. */
  setHighlighted(refs: string[]) {
    this.highlighted = refs;
    this.paint();
  }

  /** The refs of the items to leave out. The camera stays where it is. */
  setHidden(refs: string[]) {
    const hidden = new Set(refs);
    this.shown = this.placed.filter(({ item }) => !hidden.has(item.ref));
    if (
      this.active?.type === 'item' &&
      hidden.has(this.active.placed.item.ref)
    ) {
      this.active = undefined;
    }
    this.updateItems();
    this.updateCounts();
    this.updateMarkers();
    this.paint();
  }

  /** The live data to show, which only changes colors and text. */
  setLayer(layer?: PlanLayerData) {
    this.layer = layer;
    this.paint();
  }

  /** Turns the camera, in radians. */
  turn(turn: number, tilt: number, isAnimated = false) {
    this.go(turnBy(this.destination, turn, tilt), isAnimated);
  }

  /** Moves what is there, in pixels. */
  move(dx: number, dy: number, isAnimated = false) {
    this.go(
      keepNear(moveBy(this.destination, dx, dy, this.size), this.corners),
      isAnimated,
    );
  }

  zoom(factor: number, anchor?: Point, isAnimated = false) {
    const { distance } = fitOrbit(this.corners, this.home, this.size);
    this.go(
      keepNear(
        zoomBy(
          this.destination,
          factor,
          this.size,
          { min: Math.min(distance, this.meter * 2), max: distance * 1.5 },
          anchor,
        ),
        this.corners,
      ),
      isAnimated,
    );
  }

  /** Back to where it started, with everything in view. */
  fit() {
    this.go(fitOrbit(this.corners, this.home, this.size), true);
    this.isFitted = true;
  }

  /** Points out what is at a pixel, or nothing. */
  hover(at?: Point) {
    const picked = at && this.pick(at);
    const keyOf = (some?: Picked) =>
      some && (some.type === 'item' ? some.placed.key : some.ref);
    if (keyOf(picked) !== keyOf(this.active)) {
      this.active = picked;
      this.paint();
    }
    this.canvas.style.cursor =
      picked && this.events.canSelect(picked) ? 'pointer' : 'grab';
  }

  select(at: Point) {
    const picked = this.pick(at);
    this.selected =
      picked && this.events.canSelect(picked) ? picked : undefined;
    if (this.selected) {
      this.events.onSelect(
        this.selected,
        this.selected.type === 'item'
          ? markerAt(
              this.selected.placed.position,
              this.orbit,
              this.size,
              MARKER,
            )
          : undefined,
      );
    }
  }

  /**
   * Opens what was just selected. Not what is at the pointer, as the view may have
   * another size since.
   */
  openSelected() {
    if (this.selected) {
      this.events.onOpen(this.selected);
    }
  }

  /** Frees everything, also in the graphics memory. */
  dispose() {
    this.stop();
    if (this.frame !== undefined) {
      cancelAnimationFrame(this.frame);
    }
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.contents.traverse((object: Object3D) => {
      if (object instanceof Mesh || object instanceof LineSegments) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    this.markers.dispose();
    this.renderer.dispose();
    // Otherwise the browser keeps it until it collects garbage.
    if (!this.renderer.getContext().isContextLost()) {
      this.renderer.forceContextLoss();
    }
    this.canvas.remove();
    this.labelLayer.element.remove();
  }

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.events.onLost();
  };

  private pick(at: Point) {
    return pick(at, this.orbit, this.size, {
      surfaces: this.surfaces,
      placed: this.shown.filter(entry => this.hasSpace(entry)),
      diameter: MARKER,
    });
  }

  private hasSpace({ room }: Placed) {
    return !room || !this.counts.has(room);
  }

  /** Where the camera is going, or is. */
  private get destination() {
    return this.animation?.to ?? this.orbit;
  }

  private go(to: Orbit, isAnimated: boolean) {
    this.isFitted = false;
    if (isAnimated && !prefersStill()) {
      this.animation = { from: this.orbit, to };
    } else {
      this.stop();
      this.orbit = to;
    }
    this.invalidate();
  }

  private stop() {
    this.animation = undefined;
  }

  /** Draws once, soon. Nothing is drawn unless this is called. */
  private invalidate() {
    this.frame ??= requestAnimationFrame(now => {
      this.frame = undefined;
      const { animation } = this;
      if (animation) {
        animation.start ??= now;
        const time = Math.min(1, (now - animation.start) / ANIMATION_MS);
        this.orbit = between(animation.from, animation.to, 1 - (1 - time) ** 3);
        if (time < 1) {
          this.invalidate();
        } else {
          this.stop();
        }
      }
      this.draw();
    });
  }

  private draw() {
    const { orbit, size, camera } = this;
    const eye = eyeOf(orbit);
    camera.aspect = size.width / size.height;
    const reach = this.corners.reduce(
      (most, { x, y, z }) =>
        Math.max(most, Math.hypot(x - eye.x, y - eye.y, z - eye.z)),
      1,
    );
    camera.near = Math.max(reach / 2000, this.meter * 0.1);
    camera.far = reach * 1.1;
    camera.position.set(eye.x, eye.z, eye.y);
    camera.lookAt(orbit.target.x, orbit.target.z, orbit.target.y);
    camera.updateProjectionMatrix();
    this.updateCounts();
    this.renderer.render(this.scene, camera);
    this.showLabels();
  }

  /** As in 2D, a room too small for its items shows how many it has. */
  private updateCounts() {
    // How large a room looks. It is the same from every side, so that nothing comes
    // and goes while turning.
    const perUnit =
      scaleAt(this.orbit, this.size) ** 2 * Math.sin(this.orbit.tilt);
    const rooms = this.surfaces.filter(({ room }) => room);
    const inRoom = new Map<string, number>();
    for (const { room } of this.shown) {
      inRoom.set(room ?? '', (inRoom.get(room ?? '') ?? 0) + 1);
    }
    const counts = new Map(
      (rooms.length > 1 ? rooms : []).flatMap(({ room, outline }) => {
        const count = inRoom.get(room!.ref) ?? 0;
        return count > 1 &&
          count * SPACE_PER_MARKER > getArea(outline) * perUnit
          ? [[room!.ref, count] as const]
          : [];
      }),
    );
    if ([...counts].join() !== [...this.counts].join()) {
      this.counts = counts;
      this.updateMarkers();
    }
  }

  private updateMarkers() {
    const shown = new Set(this.shown);
    this.markers.setShown(
      i => shown.has(this.placed[i]) && this.hasSpace(this.placed[i]),
    );
  }

  private showLabels() {
    const { orbit, size } = this;
    const placed = this.shown.filter(entry => this.hasSpace(entry));
    const markers = placed.map(({ position }) => {
      const { x, y } = markerAt(position, orbit, size, MARKER);
      return {
        x: x - MARKER / 2,
        y: y - MARKER / 2,
        width: MARKER,
        height: MARKER,
      };
    });
    const wanted = getWantedLabels({
      labels: this.labels,
      placed,
      surfaces: this.surfaces,
      counts: this.counts,
      layer: this.layer,
      active: this.active,
      highlighted: this.highlighted,
      orbit,
      size,
    });
    this.labelLayer.show(wanted, markers, size);
  }

  /** The color that the layer gives something, if it does. */
  private layerColorOf(mark?: PlanMark): Rgb | undefined {
    const color = colorOf(mark, this.layer?.scale);
    if (!color) {
      return undefined;
    }
    let rgb = this.layerColors.get(color);
    if (!rgb) {
      rgb = readColors(this.container, { color }).color;
      this.layerColors.set(color, rgb);
    }
    return rgb;
  }

  /** Colors what is in use or pointed out, and draws again. */
  private paint() {
    const { active, colors, ground } = this;
    const activeRoom = active?.type === 'room' ? active.ref : undefined;
    const color = new Color();
    const attribute = ground.geometry.getAttribute('color');
    const strips = new Corners();
    this.surfaces.forEach(({ room, outline, z }, i) => {
      const isInUse =
        room !== undefined &&
        (room.ref === activeRoom || this.highlighted.includes(room.ref));
      let fill: Rgb = room ? colors.room : colors.building;
      if (isInUse) {
        fill = colors.activeRoom;
      }
      // What is in use has another outline too.
      fill = (room && this.layerColorOf(this.layer?.rooms?.[room.ref])) ?? fill;
      if (isInUse) {
        outline.forEach((from, corner) =>
          strips.addStrip(
            from,
            outline[(corner + 1) % outline.length],
            z + this.meter * 0.01,
            WALL_THICKNESS * this.meter * 1.5,
          ),
        );
      }
      color.setRGB(...fill, SRGBColorSpace);
      const { start, count } = this.ranges[i];
      for (let corner = start; corner < start + count; corner++) {
        attribute.setXYZ(corner, color.r, color.g, color.b);
      }
    });
    attribute.needsUpdate = true;
    this.outline.geometry.dispose();
    this.outline.geometry = strips.toGeometry();
    this.outline.visible = strips.count > 0;
    this.markers.setFills(
      this.placed.map(({ item }) =>
        this.layerColorOf(this.layer?.items?.[item.ref]),
      ),
    );
    const activeKey = active?.type === 'item' ? active.placed.key : undefined;
    this.markers.setCurrent(i => {
      const { key, item } = this.placed[i];
      return key === activeKey || this.highlighted.includes(item.ref);
    });
    this.invalidate();
  }

  private addMesh(
    corners: Corners,
    color: keyof SceneColors,
    options: { opacity?: number; renderOrder?: number } = {},
  ) {
    const { opacity = 1, renderOrder = 0 } = options;
    const material = new MeshBasicMaterial({
      side: DoubleSide,
      opacity,
      transparent: opacity < 1,
      // So that what is behind it is drawn too.
      depthWrite: opacity === 1,
    });
    const mesh = new Mesh(corners.toGeometry(), material);
    mesh.renderOrder = renderOrder;
    mesh.frustumCulled = false;
    mesh.visible = corners.count > 0;
    this.painted.push({ material, color });
    this.contents.add(mesh);
    return mesh;
  }

  private addLines(corners: Corners, color: keyof SceneColors, dash?: number) {
    const material = dash
      ? new LineDashedMaterial({ dashSize: dash, gapSize: dash * 0.7 })
      : new LineBasicMaterial();
    const lines = new LineSegments(corners.toGeometry(), material);
    if (dash) {
      lines.computeLineDistances();
    }
    lines.visible = corners.count > 0;
    this.painted.push({ material, color });
    this.contents.add(lines);
    return lines;
  }

  private addGround() {
    const corners = new Corners();
    const edges = new Corners();
    for (const { outline, z, isOutdoor } of this.surfaces) {
      const start = corners.count;
      const points = outline.map(({ x, y }) => new Vector2(x, y));
      for (const triangle of ShapeUtils.triangulateShape(points, [])) {
        corners.add(...triangle.map(i => ({ ...outline[i], z })));
      }
      this.ranges.push({ start, count: corners.count - start });
      if (isOutdoor) {
        outline.forEach((from, i) =>
          edges.add(
            { ...from, z },
            { ...outline[(i + 1) % outline.length], z },
          ),
        );
      }
    }
    const geometry = corners.toGeometry();
    geometry.setAttribute(
      'color',
      new BufferAttribute(new Float32Array(corners.count * 3), 3),
    );
    const material = new MeshBasicMaterial({
      vertexColors: true,
      side: DoubleSide,
      // Behind the lines on it.
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    this.contents.add(mesh);
    this.addLines(edges, 'detail', this.meter * 0.4);
    return mesh;
  }

  private addWalls({ floors, units }: Model3D) {
    const sides = new Corners();
    const tops = new Corners();
    const panes = new Corners();
    const windowFrames = new Corners();
    const doorFrames = new Corners();
    const feet = new Corners();
    const thickness = WALL_THICKNESS * this.meter;
    // Below the floor that may be right on top of them.
    const gap = 0.02 * this.meter;
    for (const floor of floors) {
      const { walls, windows, doors } = getWalls(floor, units);
      const all = [...walls, ...windows, ...doors];
      walls.forEach(panel => sides.addPanel(panel));
      windows.forEach(panel => {
        panes.addPanel(panel);
        windowFrames.addFrame(panel);
      });
      doors.forEach(panel => doorFrames.addFrame(panel));
      for (const { from, to, bottom, top } of walls) {
        // The highest of what is above each other.
        const isTop = !all.some(
          other =>
            other.bottom >= top - 1e-6 &&
            other.from.x === from.x &&
            other.from.y === from.y &&
            other.to.x === to.x &&
            other.to.y === to.y,
        );
        if (isTop) {
          tops.addStrip(from, to, top - gap, thickness);
        }
        if (bottom === floor.elevation) {
          feet.add({ ...from, z: bottom }, { ...to, z: bottom });
        }
      }
      for (const { outline = [], height = floor.height } of floor.rooms) {
        for (const corner of outline) {
          feet.add(
            { ...corner, z: floor.elevation },
            { ...corner, z: floor.elevation + height - gap },
          );
        }
      }
    }
    this.addMesh(sides, 'wall', { opacity: 0.1, renderOrder: 1 });
    this.addMesh(panes, 'active', { opacity: 0.3, renderOrder: 1 });
    this.addMesh(tops, 'wall');
    this.addLines(windowFrames, 'active');
    this.addLines(doorFrames, 'wall');
    this.addLines(feet, 'detail');
  }

  private updateItems() {
    const boxes = new Corners();
    const edges = new Corners();
    const stems = new Corners();
    const height = BOX_HEIGHT * this.meter;
    for (const entry of this.shown) {
      const { item, position, floor } = entry;
      const low = position.z - (item.size ? height : 0);
      if (item.size) {
        const bottom = boxOf(entry, height);
        const top = bottom.map(corner => ({ ...corner, z: corner.z + height }));
        boxes.addQuad(top[0], top[1], top[2], top[3]);
        bottom.forEach((corner, i) => {
          const next = (i + 1) % 4;
          boxes.addQuad(corner, bottom[next], top[next], top[i]);
          edges.add(corner, bottom[next], top[i], top[next], corner, top[i]);
        });
      }
      // Shows what is below something that isn't on the floor.
      if (low > floor) {
        stems.add({ ...position, z: floor }, { ...position, z: low });
      }
    }
    for (const [object, corners] of [
      [this.boxes, boxes],
      [this.edges, edges],
      [this.stems, stems],
    ] as const) {
      object.geometry.dispose();
      object.geometry = corners.toGeometry();
      object.visible = corners.count > 0;
    }
  }
}
