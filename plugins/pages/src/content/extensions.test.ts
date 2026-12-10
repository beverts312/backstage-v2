import { pageContentSchema } from '@beverts312/backstage-plugin-pages-common';
import { Editor } from '@tiptap/core';
import { RICH_CONTENT } from '../__testUtils__';
import { createPagesExtensions } from './extensions';

function editorWith(content = RICH_CONTENT) {
  return new Editor({
    extensions: createPagesExtensions({
      editable: true,
      placeholder: 'Start writing…',
    }),
    content,
  });
}

/**
 * The backend rejects content outside its schema, so whatever the editor
 * produces has to fit it or autosave would fail.
 */
describe('createPagesExtensions', () => {
  it('produces content the backend accepts, unchanged', () => {
    const editor = editorWith();
    const json = editor.getJSON();
    expect(pageContentSchema.safeParse(json).error).toBeUndefined();
    expect(json.content).toHaveLength(RICH_CONTENT.content!.length);
    editor.destroy();
  });

  it('produces content the backend accepts after every toolbar command', () => {
    const editor = editorWith({ type: 'doc', content: [] });
    const chain = () => editor.chain().focus('end');
    chain().insertContent('Hello').run();
    editor.commands.selectAll();
    chain().toggleBold().toggleItalic().toggleUnderline().toggleStrike().run();
    chain().setLink({ href: 'https://example.com' }).run();
    chain().setTextAlign('center').run();
    for (const command of [
      () => chain().toggleHeading({ level: 1 }).run(),
      () => chain().toggleBulletList().run(),
      () => chain().toggleOrderedList().run(),
      () => chain().toggleTaskList().run(),
      () => chain().toggleBlockquote().run(),
      () => chain().toggleCodeBlock().run(),
      () => chain().setHorizontalRule().run(),
      () =>
        chain().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run(),
      () => chain().addRowAfter().addColumnAfter().run(),
      () => chain().insertContent({ type: 'paragraph' }).toggleCode().run(),
    ]) {
      command();
      const result = pageContentSchema.safeParse(editor.getJSON());
      expect(result.error).toBeUndefined();
    }
    editor.destroy();
  });

  it('opens links on click only when reading', () => {
    const link = (editable: boolean) =>
      createPagesExtensions({ editable }).find(e => e.name === 'link')!.options
        .openOnClick;
    expect(link(false)).toBe(true);
    expect(link(true)).toBe(false);
  });

  it('shows a placeholder only when editing', () => {
    const names = (editable: boolean) =>
      createPagesExtensions({ editable, placeholder: 'Write' }).map(
        e => e.name,
      );
    expect(names(true)).toContain('placeholder');
    expect(names(false)).not.toContain('placeholder');
  });
});
