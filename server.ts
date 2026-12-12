import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  searchBrandIcons,
  fetchProxiedBrandIcon,
  type BrandIconFilterSource,
} from './server/brandIcons';
import { createRateLimiter, registerAdminAuthRoutes } from './server/adminAuth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  // Trust Heroku's reverse proxy router for accurate protocol/IP headers
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Baseline browser security headers (intentionally omits X-Frame-Options for embedded preview support)
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  // Health check endpoint for uptime monitors
  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      status: 'ok',
      uptime: Math.floor(process.uptime()),
    });
  });

  // Server-side admin console authentication endpoints
  registerAdminAuthRoutes(app);

  // Per-IP rate limit on brand icon lookup/proxy endpoints
  const brandIconsRateLimit = createRateLimiter({
    windowMs: 60 * 1000,
    max: 120,
    message: 'Too many icon requests. Please pause briefly and try again.',
  });
  app.use('/api/brand-icons', brandIconsRateLimit);

  // Open-source brand icon search (Dashboard Icons, LobeHub AI, Simple Icons)
  app.get('/api/brand-icons/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawSource = typeof req.query.source === 'string' ? req.query.source.toLowerCase() : 'all';
      const validSources: ReadonlySet<string> = new Set(['all', 'dashboard', 'lobehub', 'simple']);
      if (!validSources.has(rawSource)) {
        res.status(400).json({ error: 'Invalid source filter.' });
        return;
      }
      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 80) : 48;

      const result = await searchBrandIcons(q, rawSource as BrandIconFilterSource, limit);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).json(result);
    } catch (err: unknown) {
      const statusCode = (err as Error & { statusCode?: number })?.statusCode || 502;
      const message =
        err instanceof Error && err.message ? err.message : 'Failed to search brand icons.';
      console.error('[BrandIcons Search Error]', err);
      res.status(statusCode).json({ error: message });
    }
  });

  // Same-origin brand icon proxy for safe canvas rendering without CORS issues
  app.get('/api/brand-icons/asset', async (req: Request, res: Response) => {
    try {
      const { body, contentType, isSvg } = await fetchProxiedBrandIcon({
        source: req.query.source,
        slug: req.query.slug,
        format: req.query.format,
        color: req.query.color,
      });

      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (isSvg) {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; sandbox; style-src 'unsafe-inline'"
        );
      }
      res.status(200).send(body);
    } catch (err: unknown) {
      const statusCode = (err as Error & { statusCode?: number })?.statusCode || 502;
      const message =
        err instanceof Error && err.message ? err.message : 'Failed to fetch brand icon asset.';
      if (statusCode >= 500) {
        console.error('[BrandIcons Asset Error]', err);
      }
      res.status(statusCode).json({ error: message });
    }
  });

  if (!isProduction) {
    // Development mode: mount Vite dev middleware inside Express
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production mode (Heroku): serve built static assets from dist/
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');

    if (!fs.existsSync(indexHtmlPath)) {
      console.error(
        'Missing dist/index.html. Run "npm run build" before starting the production server.'
      );
      process.exit(1);
    }

    // Serve static files with smart cache headers
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );

    // Ensure unknown API endpoints return JSON 404 rather than HTML
    app.all('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API route not found' });
    });

    // SPA fallback: serve index.html for all client-side routes
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(
      `Couponify server listening on http://0.0.0.0:${port} (${
        isProduction ? 'production' : 'development'
      })`
    );
  });

  // Graceful shutdown for Heroku dyno cycling (SIGTERM) and local interrupts
  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down server gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
