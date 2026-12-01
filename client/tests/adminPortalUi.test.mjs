import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

const CLIENT_ROOT = process.cwd();

describe('Admin Portal UI Corrections & EmptyState Regression Tests', () => {
  let viteServer;

  before(async () => {
    viteServer = await createServer({
      root: CLIENT_ROOT,
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'silent',
    });
  });

  after(async () => {
    await viteServer?.close();
  });

  it('EmptyState omits "Awaiting Backend Integration" by default and supports explicit custom badges', async () => {
    const { EmptyState } = await viteServer.ssrLoadModule('/src/components/ui/EmptyState.jsx');

    const defaultHtml = renderToStaticMarkup(
      React.createElement(EmptyState, {
        title: 'No notifications yet',
        description: 'Real notifications will appear here.',
      }),
    );
    assert.equal(defaultHtml.includes('Awaiting Backend Integration'), false);
    assert.equal(defaultHtml.includes('No notifications yet'), true);

    const customHtml = renderToStaticMarkup(
      React.createElement(EmptyState, {
        statusBadge: '404 — Page Not Found',
        title: 'Page missing',
      }),
    );
    assert.equal(customHtml.includes('404 — Page Not Found'), true);
    assert.equal(customHtml.includes('Awaiting Backend Integration'), false);
  });

  it('Admin pages and NotificationsPage never render "Awaiting Backend Integration" and use honest empty states', async () => {
    const filesToCheck = [
      'src/components/ui/EmptyState.jsx',
      'src/features/notifications/NotificationsPage.jsx',
      'src/features/admin/pages/AdminOverviewPage.jsx',
      'src/features/admin/pages/AdminCompanyVerificationPage.jsx',
      'src/features/admin/pages/AdminSkillsPage.jsx',
      'src/features/admin/pages/AdminLearningResourcesPage.jsx',
      'src/features/admin/pages/AdminAppealsPage.jsx',
      'src/features/admin/pages/AdminLateAppealsPage.jsx',
      'src/features/admin/pages/AdminUsersPage.jsx',
      'src/features/admin/pages/AdminJobModerationPage.jsx',
      'src/features/admin/pages/AdminAuditLogsPage.jsx',
      'src/features/admin/pages/AdminSecurityMonitoringPage.jsx',
      'src/features/admin/pages/AdminPlatformAnalyticsPage.jsx',
    ];

    for (const relPath of filesToCheck) {
      const source = await fs.readFile(path.join(CLIENT_ROOT, relPath), 'utf8');
      assert.equal(
        source.includes('Awaiting Backend Integration'),
        false,
        `${relPath} must not contain "Awaiting Backend Integration"`,
      );
    }

    const notifSource = await fs.readFile(
      path.join(CLIENT_ROOT, 'src/features/notifications/NotificationsPage.jsx'),
      'utf8',
    );
    assert.equal(notifSource.includes('statusBadge={null}'), true);
    assert.equal(notifSource.includes('No notifications yet'), true);
  });

  it('AdminOverviewPage, CompanyVerification, Skills, and LearningResources render and include required filter/count fixes', async () => {
    const [
      overviewSrc,
      companySrc,
      skillsSrc,
      resourcesSrc,
      overviewMod,
      companyMod,
      skillsMod,
      resourcesMod,
      notifMod,
    ] = await Promise.all([
      fs.readFile(
        path.join(CLIENT_ROOT, 'src/features/admin/pages/AdminOverviewPage.jsx'),
        'utf8',
      ),
      fs.readFile(
        path.join(CLIENT_ROOT, 'src/features/admin/pages/AdminCompanyVerificationPage.jsx'),
        'utf8',
      ),
      fs.readFile(path.join(CLIENT_ROOT, 'src/features/admin/pages/AdminSkillsPage.jsx'), 'utf8'),
      fs.readFile(
        path.join(CLIENT_ROOT, 'src/features/admin/pages/AdminLearningResourcesPage.jsx'),
        'utf8',
      ),
      viteServer.ssrLoadModule('/src/features/admin/pages/AdminOverviewPage.jsx'),
      viteServer.ssrLoadModule('/src/features/admin/pages/AdminCompanyVerificationPage.jsx'),
      viteServer.ssrLoadModule('/src/features/admin/pages/AdminSkillsPage.jsx'),
      viteServer.ssrLoadModule('/src/features/admin/pages/AdminLearningResourcesPage.jsx'),
      viteServer.ssrLoadModule('/src/features/notifications/NotificationsPage.jsx'),
    ]);

    // 1. Overview separates AdminLog count from All Platform Audit Logs count
    assert.equal(overviewSrc.includes('totalAdminLogsCount'), true);
    assert.equal(overviewSrc.includes('All Platform Audit Logs'), true);

    // 2. Company Verification defaults to All ('') and sets loading state on tab switch
    assert.match(companySrc, /useState\(['"]['"]\)/);
    assert.equal(companySrc.includes('setLoading(true);'), true);

    // 3. Skills handles empty Standard Skill Catalog and shows loading state on request filter switch
    assert.equal(skillsSrc.includes('No standard skills in catalog yet'), true);
    assert.equal(skillsSrc.includes('setRequestsLoading(true);'), true);

    // 4. Learning Resources sets loading state on filter switch
    assert.equal(resourcesSrc.includes('setLoading(true);'), true);

    // Verify all components mount/render cleanly under React SSR without runtime errors
    for (const Comp of [
      overviewMod.AdminOverviewPage,
      companyMod.AdminCompanyVerificationPage,
      skillsMod.AdminSkillsPage,
      resourcesMod.AdminLearningResourcesPage,
      notifMod.NotificationsPage,
    ]) {
      const markup = renderToStaticMarkup(
        React.createElement(MemoryRouter, null, React.createElement(Comp)),
      );
      assert.equal(markup.includes('Awaiting Backend Integration'), false);
    }
  });
});
