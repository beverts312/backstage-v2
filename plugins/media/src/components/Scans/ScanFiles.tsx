import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Cell,
  Column,
  Flex,
  Row,
  SearchField,
  Select,
  TableBody,
  TableHeader,
  TableRoot,
  Text,
} from '@backstage/ui';
import {
  MediaAssetType,
  MediaScan,
  MediaScanFileList,
} from '@beverts312/backstage-plugin-media-common';
import { useEffect, useRef, useState } from 'react';
import useDebounce from 'react-use/esm/useDebounce';
import { mediaApiRef } from '../../api';
import { formatSize } from '../../format';
import { messageOf } from '../EditAsset/useSave';
import {
  ImportAssetsDialog,
  MediaImportFile,
} from '../ImportAsset/ImportAssetsDialog';
import { fileNameOf } from '../ImportAsset/ImportForm';
import { formatTime } from './ScanStatus';

const PAGE_SIZE = 200;
/** The most that the backend gives at once. */
const MAX_LIMIT = 1000;

const TYPES = [
  { id: 'all', label: 'All types' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'image', label: 'Image' },
];
const LABELS = new Map(TYPES.map(({ id, label }) => [id, label]));

/** What a scan found, to choose from and import. */
export function ScanFiles(props: {
  scan: MediaScan;
  /** The bucket. Undefined until it is loaded. */
  entity?: Entity;
  /** Called when an import starts, and when it is done. */
  onChange: () => void;
}) {
  const { scan, entity, onChange } = props;
  const { id, found } = scan;
  const mediaApi = useApi(mediaApiRef);
  const [type, setType] = useState('all');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useDebounce(() => setSearch(text.trim()), 250, [text]);
  const [list, setList] = useState<MediaScanFileList>();
  const [error, setError] = useState<Error>();
  const [isLoading, setIsLoading] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [importing, setImporting] = useState<MediaImportFile[]>();
  const latest = useRef(0);
  const loaded = useRef(0);
  loaded.current = list?.files.length ?? 0;

  async function load(before?: MediaScanFileList) {
    const call = ++latest.current;
    setIsLoading(true);
    try {
      const page = await mediaApi.getScanFiles(id, {
        ...(type !== 'all' && { type: type as MediaAssetType }),
        ...(search && { search }),
        ...(before
          ? { after: before.nextAfter, limit: PAGE_SIZE }
          : // As many as there are, so that none go away.
            {
              limit: Math.min(Math.max(loaded.current, PAGE_SIZE), MAX_LIMIT),
            }),
      });
      if (call === latest.current) {
        setList({
          ...page,
          files: [...(before?.files ?? []), ...page.files],
        });
        setError(undefined);
      }
    } catch (e) {
      if (call === latest.current) {
        setError(e as Error);
      }
    } finally {
      if (call === latest.current) {
        setIsLoading(false);
      }
    }
  }

  // What can't be seen shouldn't be selected.
  useEffect(() => setSelected(new Set()), [type, search]);
  useEffect(() => {
    // Not a DOM node, so the cleanup has to see the current value.
    const counter = latest;
    load();
    return () => {
      counter.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaApi, id, type, search, found]);

  const files = list?.files ?? [];
  const chosen = files.filter(({ path }) => selected.has(path));
  const isFiltered = type !== 'all' || search !== '';
  if (!found && !files.length && !error && !importing) {
    return null; // The scan says so already.
  }
  return (
    <Flex direction="column" gap="4">
      <Flex align="end" gap="3" style={{ flexWrap: 'wrap' }}>
        <Select
          aria-label="Type"
          options={TYPES}
          selectedKey={type}
          onSelectionChange={key => setType(String(key ?? 'all'))}
        />
        <SearchField
          aria-label="Search files"
          placeholder="Folder or file name"
          value={text}
          onChange={setText}
        />
        <Text color="secondary" role="status">
          {chosen.length} selected
        </Text>
        <Button
          isDisabled={!chosen.length || !entity}
          onPress={() =>
            setImporting(chosen.map(({ path }) => ({ key: path })))
          }
        >
          Import selected
        </Button>
      </Flex>
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="The files can't be loaded right now"
          description={messageOf(error)}
        />
      )}
      {list && !files.length && !isLoading && (
        <Text as="p">
          {isFiltered
            ? 'No files match these filters.'
            : 'All files that it found are in the library now.'}
        </Text>
      )}
      {files.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <TableRoot
            aria-label="Files that aren't in the library"
            style={{ minWidth: 800 }}
            selectionMode="multiple"
            selectedKeys={chosen.map(({ path }) => path)}
            onSelectionChange={keys =>
              setSelected(
                new Set(
                  keys === 'all'
                    ? files.map(({ path }) => path)
                    : [...keys].map(String),
                ),
              )
            }
          >
            <TableHeader>
              <Column id="name" isRowHeader style={{ width: '35%' }}>
                Name
              </Column>
              <Column id="folder" style={{ width: '30%' }}>
                Folder
              </Column>
              <Column id="type">Type</Column>
              <Column id="size">Size</Column>
              <Column id="updated">Modified</Column>
            </TableHeader>
            <TableBody>
              {files.map(file => {
                const name = fileNameOf(file.path);
                return (
                  <Row key={file.path} id={file.path} textValue={file.path}>
                    <Cell>
                      <Text style={{ overflowWrap: 'anywhere' }}>{name}</Text>
                    </Cell>
                    <Cell>
                      <Text
                        color="secondary"
                        style={{ overflowWrap: 'anywhere' }}
                      >
                        {file.path.slice(0, -name.length) || '—'}
                      </Text>
                    </Cell>
                    <Cell>
                      <Text>{LABELS.get(file.type)}</Text>
                    </Cell>
                    <Cell>
                      <Text>{formatSize(file.size)}</Text>
                    </Cell>
                    <Cell>
                      <Text>{formatTime(file.updated)}</Text>
                    </Cell>
                  </Row>
                );
              })}
            </TableBody>
          </TableRoot>
        </div>
      )}
      {list?.nextAfter !== undefined && (
        <Flex align="center" gap="3">
          <Button
            variant="secondary"
            isPending={isLoading}
            onPress={() => load(list)}
          >
            Load more
          </Button>
          <Text variant="body-small" color="secondary">
            {files.length.toLocaleString()} are shown. Only these can be
            selected.
          </Text>
        </Flex>
      )}
      {importing && entity && (
        <ImportAssetsDialog
          entity={entity}
          objects={importing}
          onDone={done => {
            const keys = new Set(done.map(({ key }) => key));
            setSelected(
              current => new Set([...current].filter(key => !keys.has(key))),
            );
            onChange();
          }}
          onClose={() => setImporting(undefined)}
        />
      )}
    </Flex>
  );
}
