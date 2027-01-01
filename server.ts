import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

// Shared Gemini client initialized strictly on the server
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    aiAvailable: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

interface ScanBillRequest {
  imageBase64?: string;
  mimeType?: string;
}

const BILL_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    customerName: { type: 'string', description: 'গ্রাহকের নাম (Customer name exactly as written, empty string if unreadable)' },
    customerNumber: { type: 'string', description: 'গ্রাহক নম্বর / Consumer No. (digits/code, empty string if unreadable)' },
    mobileNumber: { type: 'string', description: 'মোবাইল নম্বর যদি বিলে থাকে (empty string if absent or unreadable)' },
    smsAccountNumber: { type: 'string', description: 'বিল/SMS অ্যাকাউন্ট নম্বর (PBS SMS Account No., empty string if unreadable)' },
    meterNumber: { type: 'string', description: 'মিটার নম্বর (Meter No., empty string if unreadable)' },
    address: { type: 'string', description: 'গ্রাহকের সম্পূর্ণ ঠিকানা বা গ্রাম (Address, empty string if unreadable)' },
    officeName: { type: 'string', description: 'পল্লী বিদ্যুৎ সমিতি বা অফিসের নাম (e.g., ঢাকা পল্লী বিদ্যুৎ সমিতি-১, empty string if unreadable)' },
    billMonthYear: { type: 'string', description: 'বিলের মাস ও বছর YYYY-MM ফরম্যাটে (empty string if unreadable)' },
    billMonthLabel: { type: 'string', description: 'বিলে লেখা মাস ও বছরের নাম যেমন জানুয়ারি ২০২৫ (empty string if unreadable)' },
    billNumber: { type: 'string', description: 'বিল নম্বর / Bill No. (empty string if absent or unreadable)' },
    billAmount: { type: ['number', 'null'], description: 'মূল বিলের পরিমাণ / Net payable before due date (number only, null if unreadable)' },
    lateFee: { type: ['number', 'null'], description: 'বিলম্ব মাশুল / Late fee or surcharge (number only, null if unreadable or absent)' },
    totalWithLateFee: { type: ['number', 'null'], description: 'বিলম্ব মাশুলসহ মোট বিল (number only, null if unreadable)' },
    dueDate: { type: 'string', description: 'বিল দেওয়ার শেষ তারিখ YYYY-MM-DD ফরম্যাটে (empty string if unreadable)' },
    unitsUsed: { type: ['number', 'null'], description: 'ব্যবহৃত বিদ্যুতের ইউনিট / Consumed kWh (number only, null if unreadable)' },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'বাংলায় সতর্কবার্তা যে কোন ঘরগুলো অস্পষ্ট বা যাচাই করা প্রয়োজন',
    },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
      description: 'সামগ্রিক ছবির স্পষ্টতা ও পাঠযোগ্যতা',
    },
  },
  required: [
    'customerName',
    'customerNumber',
    'mobileNumber',
    'smsAccountNumber',
    'meterNumber',
    'address',
    'officeName',
    'billMonthYear',
    'billMonthLabel',
    'billNumber',
    'billAmount',
    'lateFee',
    'totalWithLateFee',
    'dueDate',
    'unitsUsed',
    'warnings',
    'confidence',
  ],
};

app.post('/api/scan-bill', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType } = (req.body || {}) as ScanBillRequest;
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'বিলের ছবির ডেটা পাওয়া যায়নি।' });
      return;
    }

    const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const normalizedMime = mimeType && allowedMime.includes(mimeType.toLowerCase())
      ? (mimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : mimeType.toLowerCase())
      : 'image/jpeg';

    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    if (!cleanBase64 || cleanBase64.length < 100) {
      res.status(400).json({ error: 'ছবিটি বৈধ নয়। দয়া করে আবার পরিষ্কার ছবি আপলোড করুন।' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI বিল স্ক্যান সেবা এই মুহূর্তে কনফিগার করা নেই। আপনি লোকাল OCR অথবা ম্যানুয়াল এন্ট্রি ব্যবহার করতে পারেন।',
      });
      return;
    }

    const systemInstruction = `তুমি বাংলাদেশের পল্লী বিদ্যুৎ (BREB / Palli Bidyut Samity) বিদ্যুৎ বিলের ছবি থেকে তথ্য শনাক্ত করার একজন অত্যন্ত সতর্ক ও নির্ভুল OCR বিশেষজ্ঞ।

কঠোর নিয়ম:
1. কখনোই কোনো তথ্য অনুমান (guess) বা তৈরি (fabricate) করবে না।
2. যে তথ্যটি পরিষ্কারভাবে পড়া যাচ্ছে না, টেক্সটের ঘর হলে খালি স্ট্রিং "" এবং সংখ্যার ঘর হলে null দেবে।
3. যেসব ঘর অস্পষ্ট, আংশিক কাটা, বা যাচাই করা দরকার, সেগুলোর তালিকা warnings অ্যারেতে সহজ বাংলায় লিখে দেবে।
4. বিল/SMS অ্যাকাউন্ট নম্বর সাধারণত 13 সংখ্যার হয়; যদি কোনো সংখ্যা অস্পষ্ট থাকে তবে খালি রাখো এবং warnings এ জানাও।
5. তারিখ পেলে YYYY-MM-DD এবং মাস-বছর পেলে YYYY-MM ফরম্যাটে দাও। বাংলা সংখ্যা (০-৯) থাকলে ইংরেজি সংখ্যা (0-9) হিসেবে কনভার্ট করে নম্বর ও তারিখ দাও।
6. বিলম্ব মাশুল (Late fee / LPS) আলাদা লেখা থাকলে সেটি lateFee তে দাও, এবং মোট বিলম্বসহ বিল totalWithLateFee তে দাও।`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: [
        {
          type: 'image',
          mime_type: normalizedMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'এই বাংলাদেশের পল্লী বিদ্যুৎ বিলের ছবি থেকে সকল দৃশ্যমান তথ্য নির্ভুলভাবে বের করো। যা পড়া যাবে না তা খালি রাখো এবং warnings এ জানাও।',
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BILL_SCAN_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'AI থেকে কোনো ফলাফল পাওয়া যায়নি। দয়া করে আবার চেষ্টা করুন।' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({ ok: true, data: parsed, engine: 'gemini' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'অজানা ত্রুটি';
    console.error('Bill scan API error:', message);
    const statusCode =
      message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : message.includes('403') || message.includes('API_KEY_INVALID')
        ? 403
        : 500;
    const userMessage =
      statusCode === 429
        ? 'AI স্ক্যানের ফ্রি কোটা সাময়িকভাবে শেষ হয়েছে। লোকাল OCR অথবা ম্যানুয়াল এন্ট্রি ব্যবহার করুন।'
        : statusCode === 403
        ? 'AI স্ক্যান কী যাচাই করা যায়নি। Settings > Secrets প্যানেল পরীক্ষা করুন।'
        : 'বিল স্ক্যান করতে সমস্যা হয়েছে। অনুগ্রহ করে পরিষ্কার ছবি দিয়ে পুনরায় চেষ্টা করুন অথবা লোকাল OCR ব্যবহার করুন।';
    res.status(statusCode).json({ error: userMessage, details: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API endpoint not found' });
        return;
      }
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`পল্লী বাজার বিল সেবা server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
