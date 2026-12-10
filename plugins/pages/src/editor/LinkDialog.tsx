import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  TextField,
} from '@backstage/ui';
import { Editor } from '@tiptap/react';
import { FormEvent, useEffect, useState } from 'react';

/** Whether a link may point at `href`: the protocols the content allows. */
export function isAllowedHref(href: string) {
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(href).protocol);
  } catch {
    return false;
  }
}

/** Adds, changes or removes the link on the selected text. */
export const LinkDialog = ({
  editor,
  isOpen,
  onOpenChange,
}: {
  editor: Editor;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const [href, setHref] = useState('');
  const [touched, setTouched] = useState(false);
  const current: string | undefined = editor.getAttributes('link').href;

  useEffect(() => {
    if (isOpen) {
      setHref(current ?? 'https://');
      setTouched(false);
    }
  }, [isOpen, current]);

  const valid = isAllowedHref(href.trim());
  const close = () => onOpenChange(false);

  const apply = (event?: FormEvent) => {
    event?.preventDefault();
    setTouched(true);
    if (!valid) {
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: href.trim() })
      .run();
    close();
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    close();
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={440}>
      <form onSubmit={apply}>
        <DialogHeader>{current ? 'Edit link' : 'Add link'}</DialogHeader>
        <DialogBody>
          <TextField
            label="URL"
            // Start typing in a dialog the user just opened.
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            value={href}
            onChange={setHref}
            isInvalid={touched && !valid}
            description={
              touched && !valid
                ? 'Enter an http, https or mailto URL.'
                : undefined
            }
          />
        </DialogBody>
        <DialogFooter>
          {current && (
            <Button variant="secondary" destructive onPress={remove}>
              Remove link
            </Button>
          )}
          <Button variant="secondary" onPress={close}>
            Cancel
          </Button>
          <Button type="submit">Apply</Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
