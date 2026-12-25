import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  deleteProject,
  getProjectById,
  initializeDatabase,
  listAllProjectsFull,
  listProjects,
  recordAiHistory,
  saveProject,
} from './server/db.ts';
import { buildMysqlDump } from './server/sqlExport.ts';
import {
  claimInitialAdminPassword,
  getAuthStatus,
  verifyAdminPassword,
} from './server/authStore.ts';
import {
  createRateLimiter,
  createSessionToken,
  extractBearerToken,
  isAllowedOrigin,
  sanitizeId,
  verifySessionToken,
} from './server/security.ts';
import { buildAiPrompt, parseBlueprintJson } from './src/robotics/blueprint.ts';
import { ARCHETYPE_CATALOG_LIST, MATERIAL_LIST } from './src/robotics/catalog.ts';
import type { RobotProject } from './src/robotics/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Baseline HTTP security headers (iframe-safe: intentionally omits X-Frame-Options / frame-ancestors 'none')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (isProduction) {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "connect-src 'self' blob: data:",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; '),
    );
  }
  if (req.path.startsWith('/api') || req.path.startsWith('/ert/api')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

app.use(express.json({ limit: '2mb' }));

// Graceful JSON syntax / payload size errors without leaking stack traces
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === 'object') {
    const typed = err as { type?: string; status?: number };
    if (typed.type === 'entity.too.large' || typed.status === 413) {
      res.status(413).json({ error: 'حجم داده‌های ارسالی بیش از حد مجاز است (حداکثر ۲ مگابایت).' });
      return;
    }
    if (err instanceof SyntaxError && typed.status === 400) {
      res.status(400).json({ error: 'ساختار JSON ارسالی نامعتبر است.' });
      return;
    }
  }
  next(err);
});

const generalApiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 120,
  message: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً یک دقیقه صبر کنید.',
});
const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  message: 'تعداد تلاش‌های احراز هویت بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
});
const exportLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: 'تعداد درخواست‌های دریافت پشتیبان بیش از حد مجاز است.',
});
const aiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  message: 'تعداد درخواست‌های تولید هوشمند بیش از حد مجاز است.',
});

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function originGuard(req: Request, res: Response, next: NextFunction) {
  if (!MUTATING_METHODS.has(req.method)) {
    next();
    return;
  }
  const host = req.get('host');
  const origin = req.get('origin');
  if (!isAllowedOrigin(origin, host, process.env.APP_URL)) {
    res.status(403).json({ error: 'درخواست از مبدأ غیرمجاز مسدود شد.' });
    return;
  }
  next();
}

async function requireProtectedAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const status = await getAuthStatus();
    if (!status.protectionEnabled) {
      next();
      return;
    }
    const token = extractBearerToken(req.headers.authorization);
    const verified = verifySessionToken(token);
    if (!verified.valid) {
      res.status(401).json({
        error: 'برای انجام این عملیات ابتدا رمز مدیریت را وارد کنید.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(500).json({ error: 'خطا در بررسی دسترسی مدیریت.' });
  }
}

const vec3Schema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const partSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  type: z.string().trim().min(1).max(64),
  sku: z.string().trim().max(80).optional(),
  modelCode: z.string().trim().max(80).optional(),
  category: z.enum(['chassis', 'drive', 'sensor', 'electronics', 'custom']),
  position: vec3Schema,
  rotation: vec3Schema,
  scale: vec3Schema,
  dimensionsMm: z
    .object({
      width: z.number().finite().positive().max(2500).optional(),
      height: z.number().finite().positive().max(2500).optional(),
      depth: z.number().finite().positive().max(2500).optional(),
    })
    .optional(),
  material: z.string().trim().min(1).max(64),
  color: hexColorSchema.optional(),
  massG: z.number().finite().min(0).max(500000),
  unitPriceToman: z.number().finite().min(0).max(500_000_000),
  powerMa: z.number().finite().min(0).max(200000),
  notes: z.string().max(300).optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  importedAssetId: z.string().max(120).optional(),
  importedFileName: z.string().max(160).optional(),
});

const customBomSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  category: z.enum(['chassis', 'drive', 'sensor', 'electronics', 'custom']),
  quantity: z.number().int().min(1).max(10000),
  unitMassG: z.number().finite().min(0).max(500000),
  unitPriceToman: z.number().finite().min(0).max(500_000_000),
  powerMa: z.number().finite().min(0).max(200000),
  notes: z.string().max(300).optional(),
});

const projectPayloadSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).default(''),
  category: z.string().trim().min(1).max(64).default('custom'),
  parts: z.array(partSchema).max(200),
  customBom: z.array(customBomSchema).max(200).default([]),
  createdAt: z.string().max(40).optional(),
  updatedAt: z.string().max(40).optional(),
});

const aiRequestSchema = z.object({
  idea: z.string().trim().min(3).max(1500),
  mode: z.enum(['replace', 'merge']).default('replace'),
  complexity: z.enum(['simple', 'balanced', 'detailed']).default('balanced'),
  scaleCm: z.number().finite().min(10).max(300).default(35),
});

const setupPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

const loginPasswordSchema = z.object({
  password: z.string().min(1).max(128),
});

// Mount API routes both at /api and /ert/api for seamless subfolder deployment
function registerApiRoutes(prefix: string) {
  app.use(prefix, generalApiLimiter, originGuard);

  app.get(`${prefix}/auth/status`, async (req, res) => {
    try {
      const status = await getAuthStatus();
      const token = extractBearerToken(req.headers.authorization);
      const authenticated = status.protectionEnabled
        ? verifySessionToken(token).valid
        : false;
      res.json({
        protectionEnabled: status.protectionEnabled,
        source: status.source,
        authenticated,
      });
    } catch (error) {
      console.error('Failed to read auth status:', error);
      res.status(500).json({ error: 'خطا در دریافت وضعیت امنیت.' });
    }
  });

  app.post(`${prefix}/auth/setup`, authLimiter, async (req, res) => {
    const parsed = setupPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'رمز مدیریت باید حداقل ۸ کاراکتر باشد.' });
      return;
    }
    try {
      const created = await claimInitialAdminPassword(parsed.data.password);
      if (!created) {
        res.status(409).json({
          error: 'رمز مدیریت قبلاً تنظیم شده است. لطفاً برای ورود از رمز فعلی استفاده کنید.',
        });
        return;
      }
      const token = createSessionToken('admin');
      res.status(201).json({
        token,
        protectionEnabled: true,
        source: 'claimed',
        authenticated: true,
      });
    } catch (error) {
      console.error('Failed to claim admin password:', error);
      res.status(500).json({ error: 'خطا در فعال‌سازی قفل مدیریت.' });
    }
  });

  app.post(`${prefix}/auth/login`, authLimiter, async (req, res) => {
    const parsed = loginPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'لطفاً رمز مدیریت را وارد کنید.' });
      return;
    }
    try {
      const status = await getAuthStatus();
      if (!status.protectionEnabled) {
        res.status(409).json({ error: 'هنوز رمز مدیریتی تنظیم نشده است.' });
        return;
      }
      const valid = await verifyAdminPassword(parsed.data.password);
      if (!valid) {
        res.status(401).json({ error: 'رمز مدیریت نادرست است.' });
        return;
      }
      const token = createSessionToken('admin');
      res.json({
        token,
        protectionEnabled: true,
        source: status.source,
        authenticated: true,
      });
    } catch (error) {
      console.error('Failed to verify admin password:', error);
      res.status(500).json({ error: 'خطا در بررسی رمز مدیریت.' });
    }
  });

  app.post(`${prefix}/auth/logout`, authLimiter, (_req, res) => {
    res.json({ ok: true });
  });

  app.get(`${prefix}/projects`, async (_req, res) => {
    try {
      const items = await listProjects();
      res.json({ projects: items });
    } catch (error) {
      console.error('Failed to list projects:', error);
      res.status(500).json({ error: 'خطا در دریافت لیست پروژه‌ها از پایگاه داده.' });
    }
  });

  app.get(`${prefix}/projects/:id`, async (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'شناسه پروژه نامعتبر است.' });
      return;
    }
    try {
      const project = await getProjectById(id);
      if (!project) {
        res.status(404).json({ error: 'پروژه مورد نظر پیدا نشد.' });
        return;
      }
      res.json({ project });
    } catch (error) {
      console.error('Failed to get project:', error);
      res.status(500).json({ error: 'خطا در بارگذاری پروژه.' });
    }
  });

  app.post(`${prefix}/projects`, requireProtectedAuth, async (req, res) => {
    const parsed = projectPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'اطلاعات پروژه نامعتبر است.' });
      return;
    }
    try {
      const saved = await saveProject(parsed.data as RobotProject);
      res.status(201).json({ project: saved });
    } catch (error) {
      console.error('Failed to create project:', error);
      const status =
        error instanceof Error && error.message.includes('سقف مجاز') ? 409 : 500;
      res.status(status).json({
        error:
          status === 409
            ? (error as Error).message
            : 'خطا در ذخیره پروژه در پایگاه داده.',
      });
    }
  });

  app.put(`${prefix}/projects/:id`, requireProtectedAuth, async (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'شناسه پروژه نامعتبر است.' });
      return;
    }
    const parsed = projectPayloadSchema.safeParse({ ...req.body, id });
    if (!parsed.success) {
      res.status(400).json({ error: 'اطلاعات پروژه نامعتبر است.' });
      return;
    }
    try {
      const saved = await saveProject(parsed.data as RobotProject);
      res.json({ project: saved });
    } catch (error) {
      console.error('Failed to update project:', error);
      const status =
        error instanceof Error && error.message.includes('سقف مجاز') ? 409 : 500;
      res.status(status).json({
        error:
          status === 409
            ? (error as Error).message
            : 'خطا در به‌روزرسانی پروژه.',
      });
    }
  });

  app.delete(`${prefix}/projects/:id`, requireProtectedAuth, async (req, res) => {
    const id = sanitizeId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'شناسه پروژه نامعتبر است.' });
      return;
    }
    try {
      const deleted = await deleteProject(id);
      if (!deleted) {
        res.status(404).json({ error: 'پروژه یافت نشد.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to delete project:', error);
      res.status(500).json({ error: 'خطا در حذف پروژه.' });
    }
  });

  app.get(`${prefix}/export/mysql`, exportLimiter, requireProtectedAuth, async (req, res) => {
    try {
      let projectId: string | null = null;
      if (req.query.projectId !== undefined) {
        if (typeof req.query.projectId !== 'string') {
          res.status(400).json({ error: 'شناسه پروژه نامعتبر است.' });
          return;
        }
        projectId = sanitizeId(req.query.projectId);
        if (!projectId) {
          res.status(400).json({ error: 'شناسه پروژه نامعتبر است.' });
          return;
        }
      }

      let projects: RobotProject[] = [];
      if (projectId) {
        const single = await getProjectById(projectId);
        if (!single) {
          res.status(404).json({ error: 'پروژه مورد نظر پیدا نشد.' });
          return;
        }
        projects = [single];
      } else {
        projects = await listAllProjectsFull();
      }
      const sql = buildMysqlDump(projects, process.env.MYSQL_DATABASE || 'razi_robotic_studio');
      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="razi-robotic-mysql-backup.sql"`,
      );
      res.send(sql);
    } catch (error) {
      console.error('Failed to export MySQL dump:', error);
      res.status(500).json({ error: 'خطا در تولید فایل پشتیبان MySQL.' });
    }
  });

  app.post(`${prefix}/ai/generate-blueprint`, aiLimiter, requireProtectedAuth, async (req, res) => {
    const parsed = aiRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'لطفاً توضیح ربات را کامل‌تر وارد کنید.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          'سرویس تولید مستقیم در حال حاضر فعال نیست. می‌توانید پرامپت آماده را کپی کرده و در هر هوش مصنوعی دلخواه قرار دهید، سپس JSON را پایین وارد کنید.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = buildAiPrompt({
        userIdea: parsed.data.idea,
        mode: parsed.data.mode,
        complexity: parsed.data.complexity,
        scaleCm: parsed.data.scaleCm,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        store: false,
        system_instruction:
          'You are a senior mechanical and robotics CAD engineer. Respond strictly with valid JSON matching the provided schema. Keep all names, descriptions, and notes in concise natural Persian. Ensure all wheels rest at Y=0 and chassis/electronics are mechanically aligned without floating.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              description: { type: 'string' },
              category: { type: 'string' },
              parts: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    type: {
                      type: 'string',
                      enum: ARCHETYPE_CATALOG_LIST.map((p) => p.type),
                    },
                    position: {
                      type: 'array',
                      items: { type: 'number' },
                    },
                    rotation: {
                      type: 'array',
                      items: { type: 'number' },
                    },
                    scale: {
                      type: 'array',
                      items: { type: 'number' },
                    },
                    dimensionsMm: {
                      type: 'object',
                      properties: {
                        width: { type: 'number' },
                        height: { type: 'number' },
                        depth: { type: 'number' },
                      },
                    },
                    material: {
                      type: 'string',
                      enum: MATERIAL_LIST.map((m) => m.id),
                    },
                    color: { type: 'string' },
                    massG: { type: 'number' },
                    unitPriceToman: { type: 'number' },
                    powerMa: { type: 'number' },
                    notes: { type: 'string' },
                  },
                  required: ['name', 'type', 'position', 'material'],
                },
              },
            },
            required: ['name', 'parts'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '';
      const validation = parseBlueprintJson(rawJson);
      if (!validation.ok) {
        res.status(422).json({ error: validation.error || 'خروجی معتبر دریافت نشد.', rawJson });
        return;
      }
      void recordAiHistory(null, parsed.data.idea, rawJson);
      res.json({ rawJson });
    } catch (error) {
      console.error('AI blueprint generation error:', error);
      res.status(502).json({
        error:
          'تولید مستقیم با خطا مواجه شد. می‌توانید پرامپت را کپی کرده و در هوش مصنوعی دلخواه استفاده کنید.',
      });
    }
  });
}

registerApiRoutes('/api');
registerApiRoutes('/ert/api');

async function startServer() {
  await initializeDatabase();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use('/ert', express.static(distDir));
    app.get(/^(?!\/api|\/ert\/api).*/, (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Razi Robotic Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
