import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '@/app/AppContext';
import { LoginPage } from '@/features/auth/LoginPage';

function renderLogin(): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/login']}>
      <AppProvider>
        <LoginPage />
      </AppProvider>
    </MemoryRouter>
  );
}

describe('LoginPage', () => {
  it('renders one main landmark and a single page heading', () => {
    const html = renderLogin();
    expect(html).toMatch(/<main[^>]*id="main-content"/);
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(html).toContain('>Sign in to EduCRM</h1>');
  });

  it('renders the brand narrative and factual security pillars', () => {
    const html = renderLogin();
    expect(html).toContain('EduCRM');
    expect(html).toContain('One student, one pane. Zero exfiltration.');
    expect(html).toContain('Office network &amp; passkey gate');
    expect(html).toContain('Masked student PII by default');
    expect(html).toContain('Append-only audit trail');
  });

  it('renders the labelled account, email, and passkey controls', () => {
    const html = renderLogin();
    expect(html).toContain('for="signin-account"');
    expect(html).toContain('id="signin-account"');
    expect(html).toContain('for="signin-email"');
    expect(html).toMatch(/<input[^>]*id="signin-email"/);
    expect(html).toMatch(/<input[^>]*type="email"/);
    expect(html).toContain('value="riya.sharma@educrm.local"');
    expect(html).toContain('Riya Sharma · Counsellor');
    expect(html).toContain('Sign in with Passkey');
  });

  it('surfaces session limits, theme control, and passkey trust copy without dead recovery links', () => {
    const html = renderLogin();
    expect(html).toContain('aria-label="Switch to dark theme"');
    expect(html).toContain('Closing this tab ends your session.');
    expect(html).toContain('simulated WebAuthn passkey');
    expect(html).not.toMatch(/forgot password/i);
  });
});
