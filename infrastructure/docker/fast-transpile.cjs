#!/usr/bin/env node
'use strict';

/**
 * Low-memory production TypeScript-to-CommonJS emitter for Docker builds.
 *
 * Full `tsc -p tsconfig.json` loads ~575k lines of `.d.ts` definitions and uses
 * ~750-1000 MB RAM while type-checking inside small VPS containers. Since CI and
 * local verification run `tsc --noEmit`, Docker runtime containers only need
 * valid CommonJS `.js` (and NestJS `emitDecoratorMetadata` for `@bosla/api`)
 * produced in <4s with ~100 MB heap.
 */

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const REPO_ROOT = path.resolve(__dirname, '../..');

function walkTsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(fullPath, out);
      continue;
    }
    if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.d.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.test.ts')
    ) {
      out.push(fullPath);
    }
  }
  return out;
}

function transpileDir({ srcDir, outDir, decorators = false }) {
  const absSrc = path.join(REPO_ROOT, srcDir);
  const absOut = path.join(REPO_ROOT, outDir);
  fs.rmSync(absOut, { recursive: true, force: true });
  fs.mkdirSync(absOut, { recursive: true });

  const compilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true,
    resolveJsonModule: true,
    experimentalDecorators: decorators,
    emitDecoratorMetadata: decorators,
    sourceMap: false,
    declaration: false,
    declarationMap: false,
  };

  const files = walkTsFiles(absSrc);
  for (const file of files) {
    const sourceText = fs.readFileSync(file, 'utf8');
    const result = ts.transpileModule(sourceText, {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions,
    });

    const errors = (result.diagnostics || []).filter(
      (d) => d.category === ts.DiagnosticCategory.Error,
    );
    if (errors.length > 0) {
      const formatted = ts.formatDiagnosticsWithColorAndContext(errors, {
        getCurrentDirectory: () => REPO_ROOT,
        getCanonicalFileName: (f) => f,
        getNewLine: () => '\n',
      });
      throw new Error(`Transpile failed for ${file}:\n${formatted}`);
    }

    const rel = path.relative(absSrc, file).replace(/\.ts$/, '.js');
    const targetPath = path.join(absOut, rel);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, result.outputText, 'utf8');
  }

  return files.length;
}

function main() {
  const mode = (process.argv[2] || '').trim();
  const baseTargets = [
    { srcDir: 'packages/shared/src', outDir: 'packages/shared/dist', decorators: false },
    { srcDir: 'packages/config/src', outDir: 'packages/config/dist', decorators: false },
    { srcDir: 'packages/db/src', outDir: 'packages/db/dist', decorators: false },
    { srcDir: 'packages/db/prisma', outDir: 'packages/db/dist/seed', decorators: false },
  ];

  let targets;
  if (mode === 'api') {
    targets = [
      ...baseTargets,
      { srcDir: 'apps/api/src', outDir: 'apps/api/dist', decorators: true },
    ];
  } else if (mode === 'worker') {
    targets = [
      ...baseTargets,
      { srcDir: 'apps/worker/src', outDir: 'apps/worker/dist', decorators: false },
    ];
  } else if (mode === 'web') {
    targets = [
      { srcDir: 'packages/shared/src', outDir: 'packages/shared/dist', decorators: false },
      { srcDir: 'packages/ui/src', outDir: 'packages/ui/dist', decorators: false },
    ];
  } else {
    throw new Error(`Usage: node fast-transpile.cjs <api|worker|web> (got "${mode}")`);
  }

  const startedAt = Date.now();
  let totalFiles = 0;
  for (const target of targets) {
    totalFiles += transpileDir(target);
  }
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.log(`[fast-transpile] ${mode}: emitted ${totalFiles} files in ${elapsedSec}s`);
}

main();
