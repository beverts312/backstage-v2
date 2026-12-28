import {
  Button,
  ButtonIcon,
  Flex,
  Menu,
  MenuItem,
  MenuTrigger,
  Switch,
} from '@backstage/ui';
import {
  RiAddLine,
  RiArrowDownSLine,
  RiDownloadLine,
  RiFullscreenLine,
  RiListUnordered,
  RiNodeTree,
  RiSubtractLine,
} from '@remixicon/react';
import { GraphEdgeKind } from '../../graph/resourceGraph';
import { EDGE_STYLES } from './edgeStyles';
import { ImageFormat } from './exportImage';

export function DiagramToolbar(props: {
  kinds: GraphEdgeKind[];
  hiddenKinds: ReadonlySet<GraphEdgeKind>;
  onHiddenKindsChange: (hidden: ReadonlySet<GraphEdgeKind>) => void;
  /** Whether to show what isn't in the catalog. Not set if there is none. */
  showMissing?: boolean;
  onShowMissingChange: (show: boolean) => void;
  isList: boolean;
  onIsListChange: (isList: boolean) => void;
  /** Not set while there is no diagram to zoom. */
  zoom?: {
    canZoomIn: boolean;
    canZoomOut: boolean;
    zoomIn: () => void;
    zoomOut: () => void;
    fit: () => void;
  };
  onExport: (format: ImageFormat) => void;
}) {
  const { kinds, hiddenKinds, showMissing, isList, zoom } = props;
  return (
    <Flex gap="2" align="center" style={{ flexWrap: 'wrap' }}>
      {kinds.length > 0 && (
        <MenuTrigger>
          <Button
            variant="secondary"
            size="small"
            iconEnd={<RiArrowDownSLine />}
          >
            Connections
          </Button>
          <Menu
            aria-label="Connections to show"
            selectionMode="multiple"
            selectedKeys={kinds.filter(kind => !hiddenKinds.has(kind))}
            onSelectionChange={keys =>
              props.onHiddenKindsChange(
                new Set(
                  keys === 'all' ? [] : kinds.filter(kind => !keys.has(kind)),
                ),
              )
            }
          >
            {kinds.map(kind => (
              <MenuItem key={kind} id={kind}>
                {EDGE_STYLES[kind].label}
              </MenuItem>
            ))}
          </Menu>
        </MenuTrigger>
      )}
      {showMissing !== undefined && (
        <Switch
          label="Show resources not in the catalog"
          isSelected={showMissing}
          onChange={props.onShowMissingChange}
        />
      )}
      <Flex gap="1" align="center" style={{ marginLeft: 'auto' }}>
        {zoom && (
          <>
            <ButtonIcon
              variant="secondary"
              size="small"
              aria-label="Zoom in"
              icon={<RiAddLine />}
              isDisabled={!zoom.canZoomIn}
              onPress={zoom.zoomIn}
            />
            <ButtonIcon
              variant="secondary"
              size="small"
              aria-label="Zoom out"
              icon={<RiSubtractLine />}
              isDisabled={!zoom.canZoomOut}
              onPress={zoom.zoomOut}
            />
            <ButtonIcon
              variant="secondary"
              size="small"
              aria-label="Show all"
              icon={<RiFullscreenLine />}
              isDisabled={!zoom.canZoomOut}
              onPress={zoom.fit}
            />
            <MenuTrigger>
              <ButtonIcon
                variant="secondary"
                size="small"
                aria-label="Download"
                icon={<RiDownloadLine />}
              />
              <Menu onAction={key => props.onExport(key as ImageFormat)}>
                <MenuItem id="svg">Download as SVG</MenuItem>
                <MenuItem id="png">Download as PNG</MenuItem>
              </Menu>
            </MenuTrigger>
          </>
        )}
        <ButtonIcon
          variant="secondary"
          size="small"
          aria-label={isList ? 'Show as diagram' : 'Show as list'}
          icon={isList ? <RiNodeTree /> : <RiListUnordered />}
          onPress={() => props.onIsListChange(!isList)}
        />
      </Flex>
    </Flex>
  );
}
