import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';
import { DatabaseWakeSubmit } from './save-button.tsx';

describe('DatabaseWakeSubmit', () => {
  it('keeps the save button disabled while the database is waking', () => {
    const html = renderToStaticMarkup(<DatabaseWakeSubmit waking>Save</DatabaseWakeSubmit>);

    expect(html).toContain('disabled=""');
    expect(html).toContain('Waking up the database…');
    expect(html).toContain('Save');
  });

  it('enables the save button once the database is ready', () => {
    const html = renderToStaticMarkup(<DatabaseWakeSubmit>Save</DatabaseWakeSubmit>);

    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain('Waking up the database…');
    expect(html).toContain('Save');
  });
});
