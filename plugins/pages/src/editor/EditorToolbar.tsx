import {
  ButtonIcon,
  Flex,
  Menu,
  MenuItem,
  MenuTrigger,
  ToggleButton,
} from '@backstage/ui';
import {
  RiAlignCenter,
  RiAlignLeft,
  RiAlignRight,
  RiAttachment2,
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
  RiBold,
  RiCodeBoxLine,
  RiCodeLine,
  RiDoubleQuotesL,
  RiH1,
  RiH2,
  RiH3,
  RiImageAddLine,
  RiItalic,
  RiLink,
  RiListCheck2,
  RiListOrdered,
  RiListUnordered,
  RiSeparator,
  RiStrikethrough,
  RiTable2,
  RiUnderline,
} from '@remixicon/react';
import { Editor, useEditorState } from '@tiptap/react';
import { ReactElement, useRef, useState } from 'react';
import { LinkDialog } from './LinkDialog';

const Toggle = ({
  label,
  icon,
  active,
  disabled,
  onToggle,
}: {
  label: string;
  icon: ReactElement;
  active: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) => (
  <ToggleButton
    size="small"
    aria-label={label}
    iconStart={icon}
    isSelected={active}
    isDisabled={disabled}
    onChange={onToggle}
  />
);

const Action = ({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: ReactElement;
  disabled?: boolean;
  onPress: () => void;
}) => (
  <ButtonIcon
    size="small"
    variant="tertiary"
    aria-label={label}
    icon={icon}
    isDisabled={disabled}
    onPress={onPress}
  />
);

const Separator = () => (
  <span
    aria-hidden
    style={{
      width: 1,
      alignSelf: 'stretch',
      background: 'var(--bui-border-1)',
    }}
  />
);

/** A button that opens the file picker and passes on the chosen files. */
const UploadAction = ({
  label,
  icon,
  accept,
  onFiles,
}: {
  label: string;
  icon: ReactElement;
  accept?: string;
  onFiles: (files: File[]) => void;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Action
        label={label}
        icon={icon}
        onPress={() => input.current?.click()}
      />
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        hidden
        data-testid={`${label} input`}
        onChange={event => {
          const files = [...(event.target.files ?? [])];
          // Let the same file be chosen again.
          event.target.value = '';
          if (files.length > 0) {
            onFiles(files);
          }
        }}
      />
    </>
  );
};

/** Formatting controls for the page editor. */
export const EditorToolbar = ({
  editor,
  onUpload,
}: {
  editor: Editor;
  /** Uploads files to the page and inserts them at the cursor. */
  onUpload?: (files: File[]) => void;
}) => {
  const [linkOpen, setLinkOpen] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      taskList: e.isActive('taskList'),
      blockquote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      alignCenter: e.isActive({ textAlign: 'center' }),
      alignRight: e.isActive({ textAlign: 'right' }),
      table: e.isActive('table'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();
  const inCode = state.codeBlock;

  return (
    <Flex
      role="toolbar"
      aria-label="Formatting"
      gap="1"
      align="center"
      style={{ flexWrap: 'wrap' }}
      // Keep focus, and with it the cursor, in the editor when a button is
      // clicked. Keyboard users still reach the buttons with Tab.
      onMouseDown={event => event.preventDefault()}
    >
      <Action
        label="Undo"
        icon={<RiArrowGoBackLine />}
        disabled={!state.canUndo}
        onPress={() => chain().undo().run()}
      />
      <Action
        label="Redo"
        icon={<RiArrowGoForwardLine />}
        disabled={!state.canRedo}
        onPress={() => chain().redo().run()}
      />
      <Separator />
      <Toggle
        label="Heading 1"
        icon={<RiH1 />}
        active={state.h1}
        onToggle={() => chain().toggleHeading({ level: 1 }).run()}
      />
      <Toggle
        label="Heading 2"
        icon={<RiH2 />}
        active={state.h2}
        onToggle={() => chain().toggleHeading({ level: 2 }).run()}
      />
      <Toggle
        label="Heading 3"
        icon={<RiH3 />}
        active={state.h3}
        onToggle={() => chain().toggleHeading({ level: 3 }).run()}
      />
      <Separator />
      <Toggle
        label="Bold"
        icon={<RiBold />}
        active={state.bold}
        disabled={inCode}
        onToggle={() => chain().toggleBold().run()}
      />
      <Toggle
        label="Italic"
        icon={<RiItalic />}
        active={state.italic}
        disabled={inCode}
        onToggle={() => chain().toggleItalic().run()}
      />
      <Toggle
        label="Underline"
        icon={<RiUnderline />}
        active={state.underline}
        disabled={inCode}
        onToggle={() => chain().toggleUnderline().run()}
      />
      <Toggle
        label="Strikethrough"
        icon={<RiStrikethrough />}
        active={state.strike}
        disabled={inCode}
        onToggle={() => chain().toggleStrike().run()}
      />
      <Toggle
        label="Inline code"
        icon={<RiCodeLine />}
        active={state.code}
        disabled={inCode}
        onToggle={() => chain().toggleCode().run()}
      />
      <Toggle
        label="Link"
        icon={<RiLink />}
        active={state.link}
        disabled={inCode}
        onToggle={() => setLinkOpen(true)}
      />
      <Separator />
      <Toggle
        label="Bulleted list"
        icon={<RiListUnordered />}
        active={state.bulletList}
        onToggle={() => chain().toggleBulletList().run()}
      />
      <Toggle
        label="Numbered list"
        icon={<RiListOrdered />}
        active={state.orderedList}
        onToggle={() => chain().toggleOrderedList().run()}
      />
      <Toggle
        label="Task list"
        icon={<RiListCheck2 />}
        active={state.taskList}
        onToggle={() => chain().toggleTaskList().run()}
      />
      <Toggle
        label="Quote"
        icon={<RiDoubleQuotesL />}
        active={state.blockquote}
        onToggle={() => chain().toggleBlockquote().run()}
      />
      <Toggle
        label="Code block"
        icon={<RiCodeBoxLine />}
        active={state.codeBlock}
        onToggle={() => chain().toggleCodeBlock().run()}
      />
      <Separator />
      <Toggle
        label="Align left"
        icon={<RiAlignLeft />}
        active={!state.alignCenter && !state.alignRight}
        onToggle={() => chain().unsetTextAlign().run()}
      />
      <Toggle
        label="Align center"
        icon={<RiAlignCenter />}
        active={state.alignCenter}
        onToggle={() => chain().setTextAlign('center').run()}
      />
      <Toggle
        label="Align right"
        icon={<RiAlignRight />}
        active={state.alignRight}
        onToggle={() => chain().setTextAlign('right').run()}
      />
      <Separator />
      <Action
        label="Divider"
        icon={<RiSeparator />}
        onPress={() => chain().setHorizontalRule().run()}
      />
      <MenuTrigger>
        <ButtonIcon
          size="small"
          variant="tertiary"
          aria-label="Table"
          icon={<RiTable2 />}
        />
        <Menu
          onAction={key => {
            const commands: Record<string, () => void> = {
              insert: () =>
                chain()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .run(),
              addRowAfter: () => chain().addRowAfter().run(),
              addColumnAfter: () => chain().addColumnAfter().run(),
              deleteRow: () => chain().deleteRow().run(),
              deleteColumn: () => chain().deleteColumn().run(),
              deleteTable: () => chain().deleteTable().run(),
            };
            commands[String(key)]?.();
          }}
          disabledKeys={
            state.table
              ? ['insert']
              : [
                  'addRowAfter',
                  'addColumnAfter',
                  'deleteRow',
                  'deleteColumn',
                  'deleteTable',
                ]
          }
        >
          <MenuItem id="insert">Insert table</MenuItem>
          <MenuItem id="addRowAfter">Add row</MenuItem>
          <MenuItem id="addColumnAfter">Add column</MenuItem>
          <MenuItem id="deleteRow">Delete row</MenuItem>
          <MenuItem id="deleteColumn">Delete column</MenuItem>
          <MenuItem id="deleteTable" color="danger">
            Delete table
          </MenuItem>
        </Menu>
      </MenuTrigger>
      {onUpload && (
        <>
          <Separator />
          <UploadAction
            label="Insert image"
            icon={<RiImageAddLine />}
            accept="image/*"
            onFiles={onUpload}
          />
          <UploadAction
            label="Attach file"
            icon={<RiAttachment2 />}
            onFiles={onUpload}
          />
        </>
      )}
      <LinkDialog
        editor={editor}
        isOpen={linkOpen}
        onOpenChange={setLinkOpen}
      />
    </Flex>
  );
};
