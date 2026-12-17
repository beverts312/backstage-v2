import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Skeleton,
  Text,
  TextField,
} from '@backstage/ui';
import {
  Page,
  PageLabel,
  labelSchema,
} from '@beverts312/backstage-plugin-pages-common';
import { RiLockLine } from '@remixicon/react';
import { FormEvent, useEffect, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../../api';
import { errorMessage } from './errorMessage';

/** Whether two lists hold the same labels, in any order. */
function sameLabels(a: string[], b: string[]) {
  return a.length === b.length && a.every(label => b.includes(label));
}

/**
 * Sets a page's labels. Protected labels show a lock and can only be changed
 * by their owners; anyone may set standard labels, including new ones.
 */
export const LabelsDialog = ({
  page,
  isOpen,
  onOpenChange,
  onSaved,
}: {
  page: Page;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (page: Page) => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const known = useAsync(
    async () => (isOpen ? (await pagesApi.listLabels()).items : []),
    [pagesApi, isOpen],
  );
  const [selected, setSelected] = useState<string[]>(page.labels);
  const [added, setAdded] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    if (isOpen) {
      setSelected(page.labels);
      setAdded([]);
      setDraft('');
      setError(undefined);
    }
  }, [isOpen, page.labels]);

  // Every label to offer: the known ones, the page's own, and new ones.
  const options = new Map<string, PageLabel>();
  for (const label of known.value ?? []) {
    options.set(label.name, label);
  }
  for (const name of [...page.labels, ...added]) {
    if (!options.has(name)) {
      options.set(name, { name, protected: false, canSet: true });
    }
  }
  const sorted = [...options.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  const parsedDraft = labelSchema.safeParse(draft);
  const draftError =
    draft.trim() !== '' && !parsedDraft.success
      ? parsedDraft.error.issues[0].message
      : undefined;

  const toggle = (name: string, on: boolean) =>
    setSelected(current =>
      on ? [...current, name] : current.filter(label => label !== name),
    );

  const addDraft = () => {
    if (!parsedDraft.success) {
      return;
    }
    const name = parsedDraft.data;
    const existing = options.get(name);
    if (existing && !existing.canSet) {
      setError(new Error(`Only the owner of '${name}' can set it`));
      return;
    }
    setError(undefined);
    setAdded(current =>
      current.includes(name) ? current : [...current, name],
    );
    setSelected(current =>
      current.includes(name) ? current : [...current, name],
    );
    setDraft('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      const updated = await pagesApi.updatePage(page.id, { labels: selected });
      onOpenChange(false);
      onSaved(updated);
    } catch (e) {
      setError(e as Error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={480}>
      <form onSubmit={save}>
        <DialogHeader>Labels for “{page.title}”</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            {known.loading ? (
              <Skeleton width="100%" height={80} />
            ) : (
              <Flex direction="column" gap="2">
                {sorted.length === 0 && (
                  <Text color="secondary">No labels yet. Add one below.</Text>
                )}
                {sorted.map(label => (
                  <Flex key={label.name} direction="column">
                    <Checkbox
                      isSelected={selected.includes(label.name)}
                      isDisabled={!label.canSet}
                      onChange={on => toggle(label.name, on)}
                    >
                      {label.name}
                      {label.protected && (
                        <RiLockLine
                          size={14}
                          aria-label="Protected"
                          style={{ marginLeft: 4 }}
                        />
                      )}
                    </Checkbox>
                    {label.protected && (
                      <Text variant="body-small" color="secondary">
                        {label.description ? `${label.description}. ` : ''}
                        Only {label.ownerRef} can set it.
                      </Text>
                    )}
                  </Flex>
                ))}
              </Flex>
            )}
            <Flex gap="2" align="end">
              <div style={{ flex: 1 }}>
                <TextField
                  label="Add a label"
                  description="Lowercase letters, digits and hyphens"
                  value={draft}
                  onChange={setDraft}
                  isInvalid={draftError !== undefined}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      // Add the label, not submit the whole form.
                      event.preventDefault();
                      addDraft();
                    }
                  }}
                />
              </div>
              <Button
                variant="secondary"
                isDisabled={!parsedDraft.success}
                onPress={addDraft}
              >
                Add
              </Button>
            </Flex>
            {draftError && (
              <Text variant="body-small" color="danger">
                {draftError}
              </Text>
            )}
            {error && (
              <Alert
                status="danger"
                title={`Could not save the labels: ${errorMessage(error)}`}
              />
            )}
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            isDisabled={sameLabels(selected, page.labels)}
            isPending={saving}
          >
            Save
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
