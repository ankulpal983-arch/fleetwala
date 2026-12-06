#!/usr/bin/env node
'use strict';

const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { URL } = require('url');

const PUBLIC_ROUTES = [
  '/',
  '/welcome',
  '/login',
  '/signup',
  '/verify-email?email=test%40fleetwala.app',
  '/verify-mobile',
  '/forgot-password',
  '/reset-password',
  '/auth/callback?code=pkce_test_code',
  '/onboarding/worker',
  '/onboarding/employer',
  '/privacy',
  '/terms',
  '/support',
  '/contact',
  '/help',
  '/faq',
  '/legal/privacy',
  '/legal/terms',
];

const WORKER_ROUTES = [
  '/worker',
  '/jobs/00000000-0000-0000-0000-000000000001?source=share',
  '/saved',
  '/applications',
  '/messages',
  '/notifications',
  '/profile',
  '/settings',
];

const EMPLOYER_ROUTES = [
  '/employer',
  '/employer/jobs',
  '/employer/applicants',
  '/employer/candidates',
  '/employer/billing',
  '/employer/team',
  '/employer/messages',
];

const ADMIN_ROUTES = [
  '/admin',
  '/admin/jobs',
  '/admin/employers',
  '/admin/audit',
  '/admin/support',
];

const ALL_APP_ROUTES = [
  ...PUBLIC_ROUTES,
  ...WORKER_ROUTES,
  ...EMPLOYER_ROUTES,
  ...ADMIN_ROUTES,
  '/unknown-route-404-check',
];

const MISSING_ASSET_AND_API_PATHS = [
  '/nonexistent-asset-check.js',
  '/assets/nonexistent-bundle-check.js',
  '/nonexistent-style-check.css',
  '/api/nonexistent-endpoint-check',
];

function parseArgs(argv) {
  const opts = {
    baseUrl: process.env.BASE_URL || 'http://localhost:3000',
    serveDist: false,
    allowDevStaticHtml: false,
    jsonOut: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    } else if (arg.startsWith('--base-url=')) {
      opts.baseUrl = arg.slice('--base-url='.length);
    } else if (arg === '--serve-dist') {
      opts.serveDist = true;
    } else if (arg === '--allow-dev-static-html') {
      opts.allowDevStaticHtml = true;
    } else if (arg === '--json' && argv[i + 1]) {
      opts.jsonOut = argv[++i];
    }
  }
  return opts;
}

function requestOnce(targetUrl, acceptHeader = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8') {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.request(
      targetUrl,
      {
        method: 'GET',
        headers: {
          Accept: acceptHeader,
          'User-Agent': 'FleetWala-Route-Verifier/1.0',
        },
        timeout: 15000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            url: targetUrl,
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout requesting ${targetUrl}`));
    });
    req.on('error', reject);
    req.end();
  });
}

async function fetchWithRedirectTrace(baseUrl, routePath, maxHops = 5) {
  let current = new URL(routePath, baseUrl).toString();
  const baseOrigin = new URL(baseUrl).origin;
  const isRemoteTarget = !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(baseOrigin);
  const hops = [];
  const seen = new Set();

  for (let i = 0; i <= maxHops; i++) {
    if (seen.has(current)) {
      return {
        final: await requestOnce(current),
        hops,
        redirectLoop: true,
        localhostRedirect: false,
      };
    }
    seen.add(current);
    const res = await requestOnce(current);
    hops.push({ url: current, status: res.status, location: res.headers.location || null });

    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      const nextUrl = new URL(res.headers.location, current).toString();
      const localhostRedirect =
        isRemoteTarget && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(nextUrl);
      if (localhostRedirect) {
        return {
          final: res,
          hops,
          redirectLoop: false,
          localhostRedirect: true,
        };
      }
      current = nextUrl;
      continue;
    }

    return {
      final: res,
      hops,
      redirectLoop: false,
      localhostRedirect: false,
    };
  }

  const finalRes = await requestOnce(current);
  return {
    final: finalRes,
    hops,
    redirectLoop: true,
    localhostRedirect: false,
  };
}

/**
 * Compiles root vercel.json SPA rules into a local static server mirroring Vercel Edge routing
 * for pre-deploy validation of artifacts/fleetwala/dist/public.
 */
function startVercelSimServer() {
  const repoRoot = path.resolve(__dirname, '../../..');
  const vercelConfigPath = path.join(repoRoot, 'vercel.json');
  const distDir = path.join(repoRoot, 'artifacts/fleetwala/dist/public');

  if (!fs.existsSync(vercelConfigPath)) {
    throw new Error(`Missing root vercel.json at ${vercelConfigPath}`);
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`Missing build output at ${distDir}. Run pnpm --filter @workspace/fleetwala run build first.`);
  }

  const vercelCfg = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));
  const spaRewrite = vercelCfg.rewrites?.[0];
  if (!spaRewrite) {
    throw new Error('vercel.json is missing rewrites[0]');
  }

  // Convert vercel.json path-to-regexp source ("/((?!...).*)") into an anchored JS RegExp
  const rewriteRegex = new RegExp(`^${spaRewrite.source}$`);
  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
  };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let pathname = reqUrl.pathname;

    // Apply trailingSlash: false redirect (except root "/")
    if (vercelCfg.trailingSlash === false && pathname.length > 1 && pathname.endsWith('/')) {
      res.writeHead(308, { Location: pathname.slice(0, -1) + reqUrl.search });
      res.end();
      return;
    }

    // Apply security headers from vercel.json
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');

    // 1. Check physical file in distDir
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = path.resolve(distDir, relPath);
    if (candidate.startsWith(distDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const ext = path.extname(candidate).toLowerCase();
      if (pathname.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(candidate).pipe(res);
      return;
    }

    // 2. Evaluate SPA rewrite rule when file is not found on disk
    if (rewriteRegex.test(pathname)) {
      if (vercelCfg.cleanUrls === true && spaRewrite.destination === '/index.html') {
        res.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Vercel-Error': 'NOT_FOUND',
        });
        res.end('The page could not be found\n\nNOT_FOUND');
        return;
      }

      const destRel =
        spaRewrite.destination === '/'
          ? 'index.html'
          : spaRewrite.destination.replace(/^\/+/, '');
      const destFile = path.resolve(distDir, destRel);
      if (fs.existsSync(destFile) && fs.statSync(destFile).isFile()) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(destFile).pipe(res);
        return;
      }
    }

    // 3. Fallback Vercel-style 404 NOT_FOUND
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Vercel-Error': 'NOT_FOUND',
    });
    res.end('The page could not be found\n\nNOT_FOUND');
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

async function runVerification(opts) {
  let simHandle = null;
  let baseUrl = opts.baseUrl;

  if (opts.serveDist) {
    simHandle = await startVercelSimServer();
    baseUrl = simHandle.baseUrl;
    console.log(`[verify-production-routes] Started local Vercel-rule production server at ${baseUrl}`);
  }

  try {
    const routeResults = [];
    const assetResults = [];
    const negativeAssetResults = [];

    for (const routePath of ALL_APP_ROUTES) {
      const trace = await fetchWithRedirectTrace(baseUrl, routePath);
      const { final, redirectLoop, localhostRedirect } = trace;
      const contentType = String(final.headers['content-type'] || '');
      const vercelErr = String(final.headers['x-vercel-error'] || '');
      const hasSpaRoot =
        final.body.includes('<div id="root">') && final.body.includes('FleetWala');
      const hasLocalhostLeak =
        !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(baseUrl) &&
        /localhost:(3000|5000)/i.test(final.body);

      const pass =
        final.status === 200 &&
        contentType.toLowerCase().includes('text/html') &&
        vercelErr === '' &&
        hasSpaRoot &&
        !redirectLoop &&
        !localhostRedirect &&
        !hasLocalhostLeak;

      routeResults.push({
        route: routePath,
        status: final.status,
        contentType,
        vercelError: vercelErr || null,
        hasSpaRoot,
        redirectLoop,
        localhostRedirect,
        pass,
      });
    }

    // Extract bundled JS & CSS references from root "/"
    const rootRes = await requestOnce(new URL('/', baseUrl).toString());
    const jsMatches = [...rootRes.body.matchAll(/(?:src|href)="([^"]+\.(?:js|tsx)[^"]*)"/g)].map(
      (m) => m[1]
    );
    const cssMatches = [...rootRes.body.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]);

    const assetsToCheck = [
      ...jsMatches.map((p) => ({ path: p, expectedMime: 'javascript', kind: 'js' })),
      ...cssMatches.map((p) => ({ path: p, expectedMime: 'text/css', kind: 'css' })),
      { path: '/favicon.svg', expectedMime: 'image/svg+xml', kind: 'svg' },
      { path: '/robots.txt', expectedMime: 'text/plain', kind: 'txt' },
    ];

    for (const asset of assetsToCheck) {
      const res = await requestOnce(new URL(asset.path, baseUrl).toString());
      const ct = String(res.headers['content-type'] || '').toLowerCase();
      const isHtml = ct.includes('text/html');
      const pass = res.status === 200 && !isHtml && ct.includes(asset.expectedMime);
      assetResults.push({
        path: asset.path,
        status: res.status,
        contentType: ct,
        pass,
      });
    }

    // Negative static asset & /api exclusion checks (missing JS/CSS/API must return 404 and NOT the SPA index shell)
    for (const missingPath of MISSING_ASSET_AND_API_PATHS) {
      const res = await requestOnce(new URL(missingPath, baseUrl).toString(), '*/*');
      const ct = String(res.headers['content-type'] || '').toLowerCase();
      const isHtml = ct.includes('text/html');
      const isSpaShell = res.body.includes('<div id="root">');
      const pass = opts.allowDevStaticHtml ? res.status > 0 : res.status === 404 && !isHtml && !isSpaShell;
      negativeAssetResults.push({
        path: missingPath,
        status: res.status,
        contentType: ct,
        returnedHtml: isHtml,
        returnedSpaShell: isSpaShell,
        note: opts.allowDevStaticHtml && isSpaShell ? 'Vite dev server SPA fallback (allowed with --allow-dev-static-html)' : null,
        pass,
      });
    }

    const passedRoutes = routeResults.filter((r) => r.pass).length;
    const failedRoutes = routeResults.filter((r) => !r.pass);
    const failedAssets = assetResults.filter((a) => !a.pass);
    const failedNegativeAssets = negativeAssetResults.filter((n) => !n.pass);

    console.log(`\nTarget: ${baseUrl}`);
    console.log(`SPA Routes: ${passedRoutes}/${routeResults.length} PASS`);
    if (failedRoutes.length > 0) {
      for (const f of failedRoutes) {
        console.log(
          `  [FAIL] ${f.route} -> HTTP ${f.status} | CT=${f.contentType} | X-Vercel-Error=${f.vercelError}`
        );
      }
    }

    console.log(`Static Assets: ${assetResults.filter((a) => a.pass).length}/${assetResults.length} PASS`);
    for (const a of assetResults) {
      console.log(`  [${a.pass ? 'PASS' : 'FAIL'}] ${a.path} -> HTTP ${a.status} (${a.contentType})`);
    }

    console.log(
      `Missing Asset / API Exclusions: ${negativeAssetResults.filter((n) => n.pass).length}/${negativeAssetResults.length} PASS`
    );
    for (const n of negativeAssetResults) {
      console.log(
        `  [${n.pass ? 'PASS' : 'FAIL'}] ${n.path} -> HTTP ${n.status} (${n.contentType})${n.note ? ` — ${n.note}` : ''}`
      );
    }

    const summary = {
      target: baseUrl,
      timestamp: new Date().toISOString(),
      routesTotal: routeResults.length,
      routesPassed: passedRoutes,
      assetsTotal: assetResults.length,
      assetsPassed: assetResults.filter((a) => a.pass).length,
      negativeAssetsTotal: negativeAssetResults.length,
      negativeAssetsPassed: negativeAssetResults.filter((n) => n.pass).length,
      routeResults,
      assetResults,
      negativeAssetResults,
    };

    if (opts.jsonOut) {
      fs.writeFileSync(path.resolve(opts.jsonOut), JSON.stringify(summary, null, 2));
    }

    const allOk =
      failedRoutes.length === 0 && failedAssets.length === 0 && failedNegativeAssets.length === 0;
    process.exitCode = allOk ? 0 : 1;
  } finally {
    if (simHandle) {
      simHandle.server.close();
    }
  }
}

const opts = parseArgs(process.argv.slice(2));
runVerification(opts).catch((err) => {
  console.error('[verify-production-routes] Fatal error:', err);
  process.exit(1);
});
