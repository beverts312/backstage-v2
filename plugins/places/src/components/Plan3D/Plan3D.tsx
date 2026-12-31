import { ButtonIcon, Flex, Text, ToggleButton } from '@backstage/ui';
import {
  RemixiconComponentType,
  RiAddLine,
  RiArrowDownLine,
  RiArrowLeftLine,
  RiArrowRightLine,
  RiArrowUpLine,
  RiDragMoveLine,
  RiFullscreenLine,
  RiSubtractLine,
} from '@remixicon/react';
import { PlanLayerData } from '@beverts312/backstage-plugin-places-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FloorPlanRoom } from '../FloorPlan';
import { PlanLegend } from '../FloorPlan/PlanLegend';
import { getItemIcon } from '../FloorPlan/itemIcon';
import { MARKER } from '../FloorPlan/layout';
import { COLORS } from '../FloorPlan/planColors';
import { useElementWidth } from '../FloorPlan/useElementWidth';
import { useFillHeight } from '../FloorPlan/useFillHeight';
import { PlanScene } from './PlanScene';
import { Model3D, Placed, getPlaced } from './model';
import { Picked } from './pick';
import { DragMode, useControls } from './useControls';

const TURN_STEP = Math.PI / 8;
const TILT_STEP = Math.PI / 16;
const MOVE_STEP = 80;

export interface Plan3DProps {
  /** What this shows, for screen readers. */
  label: string;
  /** The same object until there is something else to show. */
  model: Model3D;
  /** With links that may differ from those in the model. */
  rooms: FloorPlanRoom[];
  highlighted: string[];
  /** Refs of the items to leave out. The same array until it changes. */
  hidden?: string[];
  /** Live data to show on the rooms and items. */
  layer?: PlanLayerData;
  /** A room was double-clicked. The first click selects it. */
  onOpenRoom?: (ref: string) => void;
  /** An item was clicked. The element is where its marker is. */
  onSelectItem?: (ref: string, marker: Element) => void;
  /** An item was double-clicked. */
  onOpenItem?: (ref: string) => void;
  /** It can't be shown, or no longer. */
  onFail: () => void;
}

/** The icons that items have, each once. */
function useIcons(model: Model3D) {
  return useMemo(() => {
    const iconOf = ({ item }: Placed) => getItemIcon(item.ref, item.type);
    const icons = [...new Set(getPlaced(model).map(iconOf))];
    return {
      icons,
      indexOf: (placed: Placed) => icons.indexOf(iconOf(placed)),
    };
  }, [model]);
}

/**
 * A building, floor or room in 3D. Screen readers and keyboards have the list
 * beside it. This file and what only it uses is loaded when it is first shown.
 */
export function Plan3D(props: Plan3DProps) {
  const {
    label,
    model,
    rooms,
    highlighted,
    hidden,
    layer,
    onOpenRoom,
    onSelectItem,
    onOpenItem,
    onFail,
  } = props;
  const navigate = useNavigate();
  const { ref: widthRef, width } = useElementWidth(640);
  const height = useFillHeight(width);
  const container = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const iconsRef = useRef<HTMLDivElement>(null);
  const { icons, indexOf } = useIcons(model);
  const [scene, setScene] = useState<PlanScene>();
  const [mode, setMode] = useState<DragMode>('turn');
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const hrefOf = (picked: Picked) =>
    picked.type === 'item'
      ? picked.placed.item.href
      : rooms.find(({ ref }) => ref === picked.ref)?.href;
  // The scene outlives renders, so it asks for the latest of these.
  const events = {
    hrefOf,
    navigate,
    onOpenRoom,
    onSelectItem,
    onOpenItem,
    onFail,
  };
  const latest = useRef(events);
  latest.current = events;

  useEffect(() => {
    const paths = [...iconsRef.current!.querySelectorAll('svg')].map(svg =>
      [...svg.querySelectorAll('path')]
        .map(path => path.getAttribute('d'))
        .join(' '),
    );
    let created: PlanScene;
    try {
      created = new PlanScene(
        container.current!,
        { model, icons: { paths, indexOf } },
        {
          canSelect: picked => Boolean(latest.current.hrefOf(picked)),
          onSelect: (picked, at) => {
            if (picked.type === 'room') {
              latest.current.navigate(latest.current.hrefOf(picked)!);
              return;
            }
            const marker = markerRef.current!;
            marker.style.left = `${at!.x - MARKER / 2}px`;
            marker.style.top = `${at!.y - MARKER / 2}px`;
            latest.current.onSelectItem?.(picked.placed.item.ref, marker);
          },
          onOpen: picked =>
            picked.type === 'room'
              ? latest.current.onOpenRoom?.(picked.ref)
              : latest.current.onOpenItem?.(picked.placed.item.ref),
          onLost: () => latest.current.onFail(),
        },
      );
    } catch {
      latest.current.onFail();
      return undefined;
    }
    setScene(created);
    // The theme can be changed on the page, or by the system.
    const refresh = () => created.refreshColors();
    const observer = new MutationObserver(refresh);
    for (const element of [document.documentElement, document.body]) {
      observer.observe(element, { attributes: true });
    }
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    scheme.addEventListener('change', refresh);
    return () => {
      observer.disconnect();
      scheme.removeEventListener('change', refresh);
      setScene(undefined);
      created.dispose();
    };
  }, [model, indexOf]);

  useEffect(() => {
    scene?.resize({ width, height });
  }, [scene, width, height]);
  useEffect(() => {
    scene?.setHighlighted(highlighted);
  }, [scene, highlighted]);
  useEffect(() => {
    scene?.setHidden(hidden ?? []);
  }, [scene, hidden]);
  useEffect(() => {
    scene?.setLayer(layer);
  }, [scene, layer]);
  useControls(scene, modeRef);

  const isMoving = mode === 'move';
  const arrow = (
    name: [turning: string, moving: string],
    Icon: RemixiconComponentType,
    x: number,
    y: number,
  ) => (
    <ButtonIcon
      size="small"
      variant="secondary"
      aria-label={isMoving ? name[1] : name[0]}
      icon={<Icon />}
      onPress={() =>
        isMoving
          ? // The camera goes there, so what is there goes the other way.
            scene?.move(-x * MOVE_STEP, y * MOVE_STEP, true)
          : scene?.turn(x * TURN_STEP, y * TILT_STEP, true)
      }
    />
  );

  return (
    <div ref={widthRef} style={{ width: '100%' }}>
      <div
        ref={container}
        role="img"
        aria-label={`${label}, in 3D`}
        style={{
          position: 'relative',
          height,
          overflow: 'hidden',
          background: COLORS.background,
          // One finger scrolls the page, unless it goes sideways or moves.
          touchAction: isMoving ? 'none' : 'pan-y',
          userSelect: 'none',
        }}
      >
        {/* Where the last clicked marker is, which is only in the canvas. */}
        <div
          ref={markerRef}
          style={{
            position: 'absolute',
            width: MARKER,
            height: MARKER,
            pointerEvents: 'none',
          }}
        />
      </div>
      <div ref={iconsRef} hidden>
        {icons.map((Icon, i) => (
          <Icon key={i} />
        ))}
      </div>
      <Flex
        mt="2"
        gap="2"
        justify="between"
        align="center"
        style={{ flexWrap: 'wrap' }}
      >
        <Flex direction="column" gap="2">
          {layer && <PlanLegend layer={layer} />}
          <Text variant="body-small" color="secondary">
            {isMoving ? 'Drag to move.' : 'Drag to turn.'}
          </Text>
        </Flex>
        <Flex
          gap="1"
          style={{ flexWrap: 'wrap' }}
          role="group"
          aria-label="Camera"
        >
          <ToggleButton
            size="small"
            aria-label="Move instead of turn"
            iconStart={<RiDragMoveLine />}
            isSelected={isMoving}
            onChange={isSelected => setMode(isSelected ? 'move' : 'turn')}
          />
          {arrow(['Turn left', 'Move left'], RiArrowLeftLine, -1, 0)}
          {arrow(['Turn right', 'Move right'], RiArrowRightLine, 1, 0)}
          {arrow(['Look from higher', 'Move up'], RiArrowUpLine, 0, 1)}
          {arrow(['Look from lower', 'Move down'], RiArrowDownLine, 0, -1)}
          <ButtonIcon
            size="small"
            variant="secondary"
            aria-label="Zoom in"
            icon={<RiAddLine />}
            onPress={() => scene?.zoom(1.5, undefined, true)}
          />
          <ButtonIcon
            size="small"
            variant="secondary"
            aria-label="Zoom out"
            icon={<RiSubtractLine />}
            onPress={() => scene?.zoom(1 / 1.5, undefined, true)}
          />
          <ButtonIcon
            size="small"
            variant="secondary"
            aria-label="Fit to view"
            icon={<RiFullscreenLine />}
            onPress={() => scene?.fit()}
          />
        </Flex>
      </Flex>
    </div>
  );
}
