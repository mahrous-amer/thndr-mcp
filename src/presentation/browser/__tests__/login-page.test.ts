import { describe, expect, it } from 'vitest';
import { renderLoginPage } from '../login-page';

describe('renderLoginPage', () => {
  const page = renderLoginPage('abc123');

  it('runs only the nonce-tagged inline script and loads nothing from the internet', () => {
    expect(page).toContain('<script nonce="abc123">');
    expect(page.match(/<script/g)).toHaveLength(1);
    expect(page).not.toMatch(/(?:href|src)="https?:/);
    expect(page).not.toMatch(/url\(["']?https?:/);
    expect(page).toContain('src: url("font.woff2") format("woff2")');
  });

  it('renders the approval QR as a CSP-safe data: image, never via innerHTML', () => {
    expect(page).toContain("img.src = 'data:image/svg+xml,' + encodeURIComponent(state.qrSvg);");
    expect(page).toContain('container.replaceChildren(img);');
    expect(page).not.toContain('innerHTML');
  });

  it('labels itself as the unofficial thndr-mcp, not as Thndr', () => {
    expect(page).toContain('<title>thndr-mcp · Log in to Thndr</title>');
    expect(page).toContain('Unofficial community tool · not affiliated with Thndr');
  });

  it('says next to the form that it is unofficial, runs locally and collects no data', () => {
    const notice =
      /<p class="notice" id="notice">([\s\S]*?)<\/p>/.exec(page)?.[1]?.replace(/\s+/g, ' ') ?? '';
    expect(notice).toContain('<strong>Unofficial</strong> — not affiliated with Thndr.');
    expect(notice).toContain('Everything runs locally on your computer and thndr-mcp collects no data');
    const disclaimer =
      /<p class="notice" id="disclaimer">([\s\S]*?)<\/p>/.exec(page)?.[1]?.replace(/\s+/g, ' ') ?? '';
    expect(disclaimer).toContain('<strong>Not financial advice.</strong>');
    expect(disclaimer).toContain(
      'To the extent the law allows, the maintainers accept no liability for losses',
    );
    expect(notice).toContain(
      'your email and code go only to thndr-mcp on this machine, which sends them straight to Thndr.',
    );
  });

  it('keeps the escapes of its script regular expressions (it lives in a template literal)', () => {
    expect(page).toContain(String.raw`.replace(/^✔\s*/, '')`);
    expect(page).toContain(String.raw`/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g`);
  });

  it('labels every input and announces approval progress', () => {
    expect(page).toContain('<label for="email-input">');
    expect(page).toContain('<label for="code-input">');
    expect(page).toContain('id="approval-status" aria-live="polite"');
    expect(page).toContain('prefers-reduced-motion');
  });

  it('follows the system theme until the header button pins light or dark', () => {
    expect(page).toContain('<button class="theme" id="theme" type="button">');
    expect(page).toMatch(/:root \{ color-scheme: dark;/);
    expect(page).toMatch(/:root\[data-theme="light"\] \{ color-scheme: light;/);
    expect(page).toMatch(
      /@media \(prefers-color-scheme: light\) \{ :root:not\(\[data-theme="dark"\]\) \{ color-scheme: light;/,
    );
    expect(page).toContain("'Switch to light mode' : 'Switch to dark mode'");
  });

  it('strips whitespace pasted into the email and code fields', () => {
    expect(page).toContain("for (const id of ['email-input', 'code-input'])");
    expect(page).toContain(String.raw`const clean = input.value.replace(/\s+/g, '');`);
    expect(page).toContain("post('email', { email: $('email-input').value.trim() })");
    expect(page).toContain(String.raw`post('code', { code: $('code-input').value.replace(/\s+/g, '') })`);
  });

  it('adapts to phone screens', () => {
    expect(page).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(page).toContain('@media (max-width: 520px)');
  });
});
