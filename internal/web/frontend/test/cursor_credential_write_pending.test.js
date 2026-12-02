// A Cursor KPI card shows a dot while credential writes are pending, because the
// OAuth refresh is blocked until they land; the last-known quota stays visible
// next to it, and the dot goes away once the writes are done.
import { afterEach, describe, expect, it } from 'vitest';
import { resetDashboard } from './dashboard.js';

const { renderProviderKPIHTML } = globalThis;

describe('the Cursor credential write dot', () => {
  afterEach(resetDashboard);

  it('shows while writes are pending and keeps the last-known quota visible', () => {
    const quota = { name: 'total_usage', cardPercent: 25, credentialWritesPending: true };

    const html = renderProviderKPIHTML([quota], 'cursor');

    expect(html).toContain('cursor-credential-write-dot');
    expect(html).toContain('title="Credential writes pending - OAuth refresh blocked"');
    expect(html).toContain('25.0%');
  });

  it('is gone once the writes are no longer pending', () => {
    const quota = { name: 'total_usage', cardPercent: 25, credentialWritesPending: false };

    expect(renderProviderKPIHTML([quota], 'cursor')).not.toContain('cursor-credential-write-dot');
  });
});
