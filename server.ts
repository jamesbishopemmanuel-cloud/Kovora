import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_PUBLIC_KEY = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
if (!SUPABASE_URL || !SUPABASE_PUBLIC_KEY) throw new Error('Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY.');
const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const PORT = Number(process.env.PORT) || 3000;
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
const FLW_SECRET_KEY = (process.env.FLW_SECRET_KEY || '').trim();
const FLW_PUBLIC_KEY = (process.env.FLW_PUBLIC_KEY || '').trim();
const FLW_WEBHOOK_HASH = (process.env.FLW_WEBHOOK_HASH || '').trim();
const DOWNLOAD_SECRET =
  (process.env.DOWNLOAD_TOKEN_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

const STORAGE_ROOT = path.resolve(__dirname, 'storage');
const UPLOAD_DIR = path.resolve(STORAGE_ROOT, 'uploads');
const META_DIR = path.resolve(STORAGE_ROOT, 'meta');
const VERIFIED_DIR = path.resolve(STORAGE_ROOT, 'verified_tx');

for (const dir of [STORAGE_ROOT, UPLOAD_DIR, META_DIR, VERIFIED_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

function safeResolve(baseDir: string, fileName: string): string | null {
  if (!fileName || typeof fileName !== 'string') return null;
  if (!/^[a-zA-Z0-9._\-]+$/.test(fileName)) return null;
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function signToken(payload: string): string {
  return crypto.createHmac('sha256', DOWNLOAD_SECRET).update(payload).digest('hex');
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function mintDownloadTicket(fileId: string, uid: string): string {
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 365;
  const body = `${fileId}.${uid}.${expiresAt}`;
  const sig = signToken(body);
  return Buffer.from(`${body}.${sig}`, 'utf8').toString('base64url');
}

function verifyDownloadTicket(ticket: string, fileId: string, uid: string): boolean {
  try {
    const decoded = Buffer.from(ticket, 'base64url').toString('utf8');
    const parts = decoded.split('.');
    if (parts.length !== 4) return false;
    const [tFileId, tUid, tExpStr, tSig] = parts;
    const tExp = Number(tExpStr);
    if (!Number.isFinite(tExp) || Date.now() > tExp) return false;
    if (tFileId !== fileId || tUid !== uid) return false;
    const expected = signToken(`${tFileId}.${tUid}.${tExpStr}`);
    return safeCompare(expected, tSig);
  } catch {
    return false;
  }
}

interface AuthedRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    name?: string;
    emailVerified?: boolean;
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return;
  }
  try {
    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error || !data.user) throw new Error('Invalid Supabase access token.');
    const decoded = data.user;
    req.user = {
      uid: decoded.id,
      email: decoded.email,
      name: decoded.user_metadata?.full_name || decoded.user_metadata?.name,
      emailVerified: Boolean(decoded.email_confirmed_at),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

const ALLOWED_MIME_EXTENSIONS = new Set([
  '.pdf', '.epub', '.zip', '.rar', '.7z', '.docx', '.doc', '.pptx', '.ppt',
  '.xlsx', '.xls', '.csv', '.txt', '.md', '.png', '.jpg', '.jpeg', '.webp',
  '.svg', '.mp4', '.mov', '.mp3', '.wav', '.fig', '.sketch', '.psd', '.ai',
  '.json',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_MIME_EXTENSIONS.has(ext) ? ext : '.bin';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_MIME_EXTENSIONS.has(ext)) {
      cb(new Error(`Unsupported file extension: ${ext || 'unknown'}`));
      return;
    }
    cb(null, true);
  },
});

const initPaymentSchema = z.object({
  txRef: z.string().min(6).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  amountNgn: z.number().positive().max(50000000),
  customerEmail: z.string().email().max(200),
  customerName: z.string().min(1).max(120),
  productTitle: z.string().min(1).max(140),
  productId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  storeSlug: z.string().min(3).max(60).regex(/^[a-z0-9\-]+$/),
  redirectUrl: z.string().url().max(500).optional(),
  currency: z.enum(['NGN', 'USD', 'GBP', 'EUR']).optional(),
});

const verifyPaymentSchema = z.object({
  transactionId: z.string().min(1).max(100),
  txRef: z.string().min(6).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  expectedAmountNgn: z.number().positive().max(50000000),
  fileId: z.string().max(128).optional(),
});

const resolveAccountSchema = z.object({
  accountNumber: z.string().regex(/^\d{10}$/),
  bankCode: z.string().min(2).max(20),
});

const initiateTransferSchema = z.object({
  withdrawalId: z.string().min(4).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  bankCode: z.string().min(2).max(20),
  accountNumber: z.string().regex(/^\d{10}$/),
  amountNgn: z.number().positive().max(100000000),
  narration: z.string().min(2).max(100),
  reference: z.string().min(4).max(100).regex(/^[a-zA-Z0-9_\-]+$/),
});

const refundSchema = z.object({
  transactionId: z.string().regex(/^\d+$/),
  amountNgn: z.number().positive().max(50000000).optional(),
});

const freeGrantSchema = z.object({
  fileId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
});

interface FileMeta {
  fileId: string;
  storedName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  ownerId: string;
  createdAt: string;
}

// Cache FX rates for 1 hour so international currency display stays fast
let cachedRates: { base: 'NGN'; rates: Record<string, number>; fetchedAt: number; live: boolean } | null = null;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// ---------- Health & Gateway Status ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'kavora-api' });
});

app.get('/api/payments/status', (_req, res) => {
  res.json({
    flutterwaveConfigured: Boolean(FLW_SECRET_KEY),
    hasPublicKey: Boolean(FLW_PUBLIC_KEY),
    webhookConfigured: Boolean(FLW_WEBHOOK_HASH),
    payoutsEnabled: Boolean(FLW_SECRET_KEY),
    currency: 'NGN',
    supportedCurrencies: ['NGN', 'USD', 'GBP', 'EUR'],
  });
});

app.get('/api/rates', async (_req, res) => {
  if (cachedRates && Date.now() - cachedRates.fetchedAt < 3600_000) {
    res.json(cachedRates);
    return;
  }
  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/NGN');
    if (fxRes.ok) {
      const fx = (await fxRes.json()) as { result?: string; rates?: Record<string, number> };
      if (fx.result === 'success' && fx.rates) {
        cachedRates = {
          base: 'NGN',
          rates: {
            NGN: 1,
            USD: fx.rates.USD || 0,
            GBP: fx.rates.GBP || 0,
            EUR: fx.rates.EUR || 0,
          },
          fetchedAt: Date.now(),
          live: true,
        };
        res.json(cachedRates);
        return;
      }
    }
  } catch {
    // Graceful NGN-only fallback if FX endpoint unreachable
  }
  res.json({
    base: 'NGN',
    rates: { NGN: 1 },
    fetchedAt: Date.now(),
    live: false,
  });
});

// ---------- Secure Digital File Storage ----------
app.post('/api/files/upload', requireAuth, (req: AuthedRequest, res: Response) => {
  upload.single('file')(req, res, (err: unknown) => {
    if (err) {
      const message = err instanceof Error ? err.message : 'File upload failed.';
      res.status(400).json({ error: message });
      return;
    }
    if (!req.file || !req.user) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }

    const fileId = crypto.randomUUID();
    const safeOriginal = path
      .basename(req.file.originalname || 'download')
      .replace(/[^\w.\- ]+/g, '_')
      .slice(0, 180);

    const meta: FileMeta = {
      fileId,
      storedName: req.file.filename,
      originalName: safeOriginal,
      mimeType: req.file.mimetype || 'application/octet-stream',
      sizeBytes: req.file.size,
      ownerId: req.user.uid,
      createdAt: new Date().toISOString(),
    };

    const metaPath = safeResolve(META_DIR, `${fileId}.json`);
    if (!metaPath) {
      res.status(500).json({ error: 'Failed to prepare file metadata.' });
      return;
    }
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');

    res.status(201).json({
      fileId,
      fileName: meta.originalName,
      fileSizeBytes: meta.sizeBytes,
      fileMimeType: meta.mimeType,
    });
  });
});

// List files owned by authenticated creator (Digital Downloads manager)
app.get('/api/files', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const files: Omit<FileMeta, 'storedName'>[] = [];
  for (const name of fs.readdirSync(META_DIR)) {
    if (!name.endsWith('.json')) continue;
    const p = safeResolve(META_DIR, name);
    if (!p) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(p, 'utf8')) as FileMeta;
      if (meta.ownerId === req.user.uid) {
        files.push({
          fileId: meta.fileId,
          originalName: meta.originalName,
          mimeType: meta.mimeType,
          sizeBytes: meta.sizeBytes,
          ownerId: meta.ownerId,
          createdAt: meta.createdAt,
        });
      }
    } catch {
      // skip corrupted metadata
    }
  }
  files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ files });
});

app.post('/api/files/free-grant', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = freeGrantSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid file request.' });
    return;
  }
  const metaPath = safeResolve(META_DIR, `${parsed.data.fileId}.json`);
  if (!metaPath || !fs.existsSync(metaPath)) {
    res.status(404).json({ error: 'File not found in server storage.' });
    return;
  }
  const ticket = mintDownloadTicket(parsed.data.fileId, req.user.uid);
  res.json({ downloadToken: ticket });
});

app.get('/api/files/:fileId', requireAuth, (req: AuthedRequest, res: Response) => {
  const fileId = String(req.params.fileId || '');
  if (!/^[a-zA-Z0-9_\-]+$/.test(fileId) || !req.user) {
    res.status(400).json({ error: 'Invalid file identifier.' });
    return;
  }
  const metaPath = safeResolve(META_DIR, `${fileId}.json`);
  if (!metaPath || !fs.existsSync(metaPath)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  let meta: FileMeta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as FileMeta;
  } catch {
    res.status(500).json({ error: 'Could not read file metadata.' });
    return;
  }

  const token = String(req.query.token || '');
  const isOwner = meta.ownerId === req.user.uid;
  const isTicketValid = token ? verifyDownloadTicket(token, fileId, req.user.uid) : false;

  if (!isOwner && !isTicketValid) {
    res.status(403).json({ error: 'You do not have access to download this file.' });
    return;
  }

  const targetPath = safeResolve(UPLOAD_DIR, meta.storedName);
  if (!targetPath || !fs.existsSync(targetPath)) {
    res.status(404).json({ error: 'Stored file missing on server.' });
    return;
  }

  res.setHeader('Content-Type', meta.mimeType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${meta.originalName.replace(/"/g, '')}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  fs.createReadStream(targetPath).pipe(res);
});

// ---------- Flutterwave Payments, Verification, Transfers & Refunds ----------
app.post('/api/flutterwave/initialize', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!FLW_SECRET_KEY) {
    res.status(503).json({
      error: 'Flutterwave secret key (FLW_SECRET_KEY) is not configured in server Secrets.',
      code: 'FLW_NOT_CONFIGURED',
    });
    return;
  }

  const parsed = initPaymentSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid payment initialization payload.' });
    return;
  }

  const { txRef, amountNgn, customerEmail, customerName, productTitle, productId, storeSlug, redirectUrl } =
    parsed.data;

  let safeRedirect = `${APP_URL}?payment=callback&tx_ref=${encodeURIComponent(txRef)}`;
  if (redirectUrl) {
    try {
      const requested = new URL(redirectUrl);
      const allowedHost = new URL(APP_URL).host;
      if (
        (requested.protocol === 'https:' || requested.protocol === 'http:') &&
        (requested.host === allowedHost || requested.host === req.get('host'))
      ) {
        safeRedirect = requested.toString();
      }
    } catch {
      // keep default
    }
  }

  try {
    const flwRes = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: txRef,
        amount: Math.round(amountNgn),
        currency: 'NGN',
        redirect_url: safeRedirect,
        customer: {
          email: customerEmail,
          name: customerName,
        },
        customizations: {
          title: 'Kavora Commerce',
          description: productTitle.slice(0, 120),
        },
        meta: {
          productId,
          storeSlug,
          buyerUid: req.user.uid,
        },
      }),
    });

    const payload = (await flwRes.json()) as {
      status?: string;
      message?: string;
      data?: { link?: string };
    };

    if (!flwRes.ok || payload.status !== 'success' || !payload.data?.link) {
      res.status(502).json({
        error: payload.message || 'Flutterwave rejected payment initialization.',
      });
      return;
    }

    res.json({ paymentLink: payload.data.link, txRef });
  } catch {
    res.status(502).json({ error: 'Unable to reach Flutterwave payment gateway.' });
  }
});

app.post('/api/flutterwave/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!FLW_SECRET_KEY) {
    res.status(503).json({
      error: 'Flutterwave secret key (FLW_SECRET_KEY) is not configured.',
      code: 'FLW_NOT_CONFIGURED',
    });
    return;
  }

  const parsed = verifyPaymentSchema.safeParse(req.body);
  if (!parsed.success || !req.user) {
    res.status(400).json({ error: 'Invalid verification request.' });
    return;
  }

  const { transactionId, txRef, expectedAmountNgn, fileId } = parsed.data;
  if (!/^\d+$/.test(transactionId)) {
    res.status(400).json({ error: 'Invalid Flutterwave transaction ID format.' });
    return;
  }

  try {
    const flwRes = await fetch(
      `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
      { headers: { Authorization: `Bearer ${FLW_SECRET_KEY}` } }
    );

    const payload = (await flwRes.json()) as {
      status?: string;
      message?: string;
      data?: {
        id?: number;
        tx_ref?: string;
        status?: string;
        currency?: string;
        amount?: number;
      };
    };

    if (!flwRes.ok || payload.status !== 'success' || !payload.data) {
      res.status(400).json({ error: payload.message || 'Transaction verification failed.' });
      return;
    }

    const tx = payload.data;
    if (
      tx.status !== 'successful' ||
      tx.currency !== 'NGN' ||
      tx.tx_ref !== txRef ||
      Number(tx.amount) < expectedAmountNgn
    ) {
      res.status(400).json({
        error: 'Payment verification mismatch (status, currency, reference, or amount).',
      });
      return;
    }

    const verificationSignature = signToken(`flw.${tx.id}.${txRef}.${tx.amount}.${req.user.uid}`);
    const downloadToken = fileId ? mintDownloadTicket(fileId, req.user.uid) : '';

    const recordPath = safeResolve(VERIFIED_DIR, `${txRef}.json`);
    if (recordPath) {
      fs.writeFileSync(
        recordPath,
        JSON.stringify(
          {
            txRef,
            flutterwaveTxId: String(tx.id),
            amountNgn: tx.amount,
            currency: tx.currency,
            buyerUid: req.user.uid,
            verifiedAt: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf8'
      );
    }

    res.json({
      verified: true,
      flutterwaveTxId: String(tx.id),
      amountNgn: Number(tx.amount),
      currency: tx.currency,
      verificationSignature,
      downloadToken,
    });
  } catch {
    res.status(502).json({ error: 'Unable to verify transaction with Flutterwave.' });
  }
});

// Admin-triggered real Flutterwave payout transfer (never fakes success)
app.post('/api/flutterwave/initiate-transfer', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!req.user?.emailVerified || req.user.email !== 'jamesbishopemmanuel299@gmail.com') {
    res.status(403).json({ error: 'Only verified administrators can initiate bank payouts.' });
    return;
  }
  if (!FLW_SECRET_KEY) {
    res.status(503).json({
      error: 'Flutterwave secret key (FLW_SECRET_KEY) is not configured. Process payout manually or add Secrets.',
      code: 'FLW_NOT_CONFIGURED',
    });
    return;
  }
  const parsed = initiateTransferSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payout transfer details.' });
    return;
  }

  try {
    const flwRes = await fetch('https://api.flutterwave.com/v3/transfers', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_bank: parsed.data.bankCode,
        account_number: parsed.data.accountNumber,
        amount: Math.round(parsed.data.amountNgn),
        narration: parsed.data.narration,
        currency: 'NGN',
        reference: parsed.data.reference,
        debit_currency: 'NGN',
      }),
    });
    const payload = (await flwRes.json()) as {
      status?: string;
      message?: string;
      data?: { id?: number; status?: string; reference?: string };
    };
    if (!flwRes.ok || payload.status !== 'success' || !payload.data) {
      res.status(502).json({
        error: payload.message || 'Flutterwave transfer rejected.',
      });
      return;
    }
    res.json({
      transferId: String(payload.data.id || ''),
      status: String(payload.data.status || 'NEW').toLowerCase(),
      reference: payload.data.reference || parsed.data.reference,
    });
  } catch {
    res.status(502).json({ error: 'Unable to reach Flutterwave Transfers API.' });
  }
});

// Admin-triggered real Flutterwave refund
app.post('/api/flutterwave/refund', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!req.user?.emailVerified || req.user.email !== 'jamesbishopemmanuel299@gmail.com') {
    res.status(403).json({ error: 'Only verified administrators can issue refunds.' });
    return;
  }
  if (!FLW_SECRET_KEY) {
    res.status(503).json({
      error: 'Flutterwave secret key (FLW_SECRET_KEY) is not configured.',
      code: 'FLW_NOT_CONFIGURED',
    });
    return;
  }
  const parsed = refundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid refund request.' });
    return;
  }

  try {
    const flwRes = await fetch(
      `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(parsed.data.transactionId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${FLW_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(parsed.data.amountNgn ? { amount: Math.round(parsed.data.amountNgn) } : {}),
      }
    );
    const payload = (await flwRes.json()) as { status?: string; message?: string; data?: { id?: number; status?: string } };
    if (!flwRes.ok || payload.status !== 'success') {
      res.status(502).json({ error: payload.message || 'Flutterwave refund request failed.' });
      return;
    }
    res.json({ refunded: true, refundId: String(payload.data?.id || ''), status: payload.data?.status || 'completed' });
  } catch {
    res.status(502).json({ error: 'Unable to reach Flutterwave Refund API.' });
  }
});

app.post('/api/flutterwave/webhook', (req: Request, res: Response) => {
  if (!FLW_WEBHOOK_HASH) {
    res.status(503).json({ error: 'Webhook hash not configured.' });
    return;
  }
  const incomingHash = String(req.headers['verif-hash'] || '');
  if (!incomingHash || !safeCompare(incomingHash, FLW_WEBHOOK_HASH)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const event = req.body as {
    event?: string;
    data?: { id?: number; tx_ref?: string; reference?: string; status?: string; amount?: number; currency?: string };
  };
  if ((event?.event === 'charge.completed' || event?.event === 'transfer.completed') && event.data) {
    const refKey = String(event.data.tx_ref || event.data.reference || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 120);
    if (refKey) {
      const recordPath = safeResolve(VERIFIED_DIR, `webhook_${event.event.replace('.', '_')}_${refKey}.json`);
      if (recordPath) {
        fs.writeFileSync(
          recordPath,
          JSON.stringify(
            {
              event: event.event,
              reference: refKey,
              flutterwaveId: String(event.data.id || ''),
              status: event.data.status,
              amount: event.data.amount,
              currency: event.data.currency,
              receivedAt: new Date().toISOString(),
            },
            null,
            2
          ),
          'utf8'
        );
      }
    }
  }
  res.status(200).json({ received: true });
});

app.get('/api/flutterwave/banks', requireAuth, async (_req: AuthedRequest, res: Response) => {
  if (!FLW_SECRET_KEY) {
    res.status(503).json({
      error: 'Flutterwave API key required to fetch live Nigerian banks list.',
      code: 'FLW_NOT_CONFIGURED',
    });
    return;
  }
  try {
    const flwRes = await fetch('https://api.flutterwave.com/v3/banks/NG', {
      headers: { Authorization: `Bearer ${FLW_SECRET_KEY}` },
    });
    const payload = (await flwRes.json()) as {
      status?: string;
      data?: { id: number; code: string; name: string }[];
    };
    if (!flwRes.ok || payload.status !== 'success') {
      res.status(502).json({ error: 'Could not load banks from Flutterwave.' });
      return;
    }
    const sorted = (payload.data || []).sort((a, b) => a.name.localeCompare(b.name));
    res.json({ banks: sorted });
  } catch {
    res.status(502).json({ error: 'Network error reaching Flutterwave.' });
  }
});

app.post('/api/flutterwave/resolve-account', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!FLW_SECRET_KEY) {
    res.status(503).json({
      error: 'Flutterwave API key required to verify bank account names.',
      code: 'FLW_NOT_CONFIGURED',
    });
    return;
  }
  const parsed = resolveAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid 10-digit NUBAN account number and bank code.' });
    return;
  }
  try {
    const flwRes = await fetch('https://api.flutterwave.com/v3/accounts/resolve', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${FLW_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_number: parsed.data.accountNumber,
        account_bank: parsed.data.bankCode,
      }),
    });
    const payload = (await flwRes.json()) as {
      status?: string;
      message?: string;
      data?: { account_number?: string; account_name?: string };
    };
    if (!flwRes.ok || payload.status !== 'success' || !payload.data?.account_name) {
      res.status(400).json({ error: payload.message || 'Could not resolve account name.' });
      return;
    }
    res.json({
      accountNumber: payload.data.account_number,
      accountName: payload.data.account_name,
    });
  } catch {
    res.status(502).json({ error: 'Network error verifying account.' });
  }
});

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kavora server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start Kavora server:', err);
  process.exit(1);
});
