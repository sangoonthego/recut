import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const source = (path: string) => readFileSync(resolve('src', path), 'utf8');
const imports = (path: string) => {
  const tree = ts.createSourceFile(path, source(path), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return tree.statements.filter(ts.isImportDeclaration).map(n => (n.moduleSpecifier as ts.StringLiteral).text);
};

describe('Phase6 actual architecture responsibility regression', () => {
  it('uses the actual router from App, not an unused parallel route tree', () => {
    expect(source('App.tsx')).toContain('<AppRouter');
    const router = source('app/router/AppRouter.tsx');
    expect(router).toContain('<ProductStagePage');
    expect(router).toContain('<CreativeAnglePage');
    expect(router).toContain('<ControlScriptPage');
    expect(router).toContain('<GenerationUnavailablePage');
    expect(router).toContain('projects/demo/script');
  });
  it('mounts once through bootstrap and the existing Query/theme/error providers', () => {
    expect(source('main.tsx')).toContain('startFrontend(');
    expect(source('app/bootstrap/start-frontend.tsx')).toContain('createRoot(container)');
    expect(source('app/bootstrap/start-frontend.tsx')).toContain('<AppProviders>');
    const providers = source('app/providers/AppProviders.tsx');
    for (const name of ['QueryClientProvider', 'ReCutThemeProvider', 'AppErrorBoundary', 'normalizeUnknownError']) expect(providers).toContain(name);
  });
  it.each(['product', 'creative-setup'])('keeps %s presentation free from async command orchestration', feature => {
    const page = feature === 'product' ? 'AnalyzePage' : 'CreativeSettingsPage';
    const controller = feature === 'product' ? 'useProductReview' : 'useSetupEditor';
    const text = source(`features/${feature}/pages/${page}.tsx`);
    expect(text).toContain(`${controller}()`);
    expect(text).not.toMatch(/mutateAsync|async\s|new AbortController/);
  });
  it('keeps all actual feature models pure and independent of demo or public wire types', () => {
    for (const feature of ['product', 'creative-setup', 'creative-angle']) {
      const dir = `features/${feature}/model`;
      const files = readdirSync(resolve('src', dir)).filter(f => f.endsWith('.ts'));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) for (const name of imports(`${dir}/${file}`)) {
        expect(name).not.toMatch(/react|tanstack|api|contracts|data|store|queries|pages|ui/);
      }
    }
  });
  it('has one technical transport and error class while retaining localized safe UI copy', () => {
    expect(source('api/client.ts')).toContain('requestJson(');
    expect(source('api/client.ts')).not.toMatch(/fetch\(|JSON\.parse|AbortController/);
    expect(source('infrastructure/http/transport.ts')).toContain('response.text()');
    expect(source('infrastructure/http/errors.ts')).toContain('class PublicApiError');
    expect(source('api/errors.ts')).not.toContain('class PublicApiError');
    expect(source('api/errors.ts')).toContain('toUserFacingError');
    for (const file of ['transport.ts', 'errors.ts']) for (const name of imports(`infrastructure/http/${file}`)) {
      expect(name).not.toMatch(/@\/api|features|pages|store|data|app\//);
    }
  });
  it('composes workflow readiness from intentional public feature surfaces', () => {
    const entries = imports('app/layouts/GenerationWorkflowShell.tsx').filter(p => p.startsWith('@/features/'));
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) expect(entry).toMatch(/^@\/features\/[^/]+$/);
    for (const feature of ['product', 'creative-setup', 'creative-angle', 'generation-workflow']) {
      expect(source(`features/${feature}/index.ts`)).not.toContain('export *');
    }
  });
  it('removes obsolete touched source locations rather than duplicating source trees', () => {
    for (const path of ['pages/AnalyzePage.tsx', 'pages/CreativeSettingsPage.tsx', 'pages/CreativeAnglePage.tsx', 'layout/AppShell.tsx', 'layout/GenerationWorkflowShell.tsx', 'api/product-profile-hooks.ts', 'api/creative-setup-hooks.ts', 'api/creative-angle-hooks.ts']) {
      expect(existsSync(resolve('src', path)), path).toBe(false);
    }
  });
});
