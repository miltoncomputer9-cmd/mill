const BILL_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    customerName: {
      type: 'string',
      description: 'গ্রাহকের নাম (Customer name exactly as written, empty string if unreadable)',
    },
    customerNumber: {
      type: 'string',
      description: 'গ্রাহক নম্বর / Consumer No. (digits/code, empty string if unreadable)',
    },
    mobileNumber: {
      type: 'string',
      description: 'মোবাইল নম্বর যদি বিলে থাকে (empty string if absent or unreadable)',
    },
    smsAccountNumber: {
      type: 'string',
      description: 'বিল/SMS অ্যাকাউন্ট নম্বর (PBS SMS Account No., empty string if unreadable)',
    },
    meterNumber: {
      type: 'string',
      description: 'মিটার নম্বর (Meter No., empty string if unreadable)',
    },
    address: {
      type: 'string',
      description: 'গ্রাহকের সম্পূর্ণ ঠিকানা বা গ্রাম (Address, empty string if unreadable)',
    },
    officeName: {
      type: 'string',
      description: 'পল্লী বিদ্যুৎ সমিতি বা অফিসের নাম (e.g., ঢাকা পল্লী বিদ্যুৎ সমিতি-১, empty string if unreadable)',
    },
    billMonthYear: {
      type: 'string',
      description: 'বিলের মাস ও বছর YYYY-MM ফরম্যাটে (empty string if unreadable)',
    },
    billMonthLabel: {
      type: 'string',
      description: 'বিলে লেখা মাস ও বছরের নাম যেমন জানুয়ারি ২০২৫ (empty string if unreadable)',
    },
    billNumber: {
      type: 'string',
      description: 'বিল নম্বর / Bill No. (empty string if absent or unreadable)',
    },
    billAmount: {
      type: ['number', 'null'],
      description: 'মূল বিলের পরিমাণ / Net payable before due date (number only, null if unreadable)',
    },
    lateFee: {
      type: ['number', 'null'],
      description: 'বিলম্ব মাশুল / Late fee or surcharge (number only, null if unreadable or absent)',
    },
    totalWithLateFee: {
      type: ['number', 'null'],
      description: 'বিলম্ব মাশুলসহ মোট বিল (number only, null if unreadable)',
    },
    dueDate: {
      type: 'string',
      description: 'বিল দেওয়ার শেষ তারিখ YYYY-MM-DD ফরম্যাটে (empty string if unreadable)',
    },
    unitsUsed: {
      type: ['number', 'null'],
      description: 'ব্যবহৃত বিদ্যুতের ইউনিট / Consumed kWh (number only, null if unreadable)',
    },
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

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getGeminiApiKey(): string {
  const raw = typeof process !== 'undefined' && process.env ? process.env.GEMINI_API_KEY : '';
  return (raw || '').trim();
}

export default async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'শুধু POST অনুরোধ অনুমোদিত।' }, 405);
  }

  try {
    const body = (await req.json().catch(() => null)) as {
      imageBase64?: string;
      mimeType?: string;
    } | null;

    if (!body || !body.imageBase64 || typeof body.imageBase64 !== 'string') {
      return jsonResponse({ error: 'বিলের ছবির ডেটা পাওয়া যায়নি।' }, 400);
    }

    const { imageBase64, mimeType } = body;
    const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const normalizedMime =
      mimeType && allowedMime.includes(mimeType.toLowerCase())
        ? mimeType.toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : mimeType.toLowerCase()
        : 'image/jpeg';

    const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    if (!cleanBase64 || cleanBase64.length < 100) {
      return jsonResponse(
        { error: 'ছবিটি বৈধ নয়। দয়া করে পরিষ্কার ছবি দিয়ে পুনরায় চেষ্টা করুন।' },
        400
      );
    }

    // Netlify Free Functions limit request payloads to ~6 MB
    if (cleanBase64.length > 5_500_000) {
      return jsonResponse(
        { error: 'ছবির সাইজ অনেক বড়। দয়া করে ছবিটি ক্রপ বা ছোট করে আবার চেষ্টা করুন।' },
        413
      );
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            'Netlify সাইটে GEMINI_API_KEY পাওয়া যায়নি। Site configuration → Environment variables-এ GEMINI_API_KEY যোগ করে Trigger deploy করুন।',
        },
        503
      );
    }

    // Dynamic import avoids esbuild CJS/ESM dynamic-require issues when externalized on Netlify
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });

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
      return jsonResponse(
        { error: 'AI থেকে কোনো ফলাফল পাওয়া যায়নি। দয়া করে আবার চেষ্টা করুন।' },
        502
      );
    }

    const parsed = JSON.parse(rawText);
    return jsonResponse({ ok: true, data: parsed, engine: 'gemini' }, 200);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err || 'Unknown error');
    console.error('Netlify scan-bill error:', message.slice(0, 300));

    const statusCode =
      message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : message.includes('401') ||
          message.includes('403') ||
          message.includes('API_KEY_INVALID') ||
          message.includes('API key not valid')
        ? 403
        : message.includes('400') && message.toLowerCase().includes('image')
        ? 400
        : 500;

    const userMessage =
      statusCode === 429
        ? 'AI স্ক্যানের ফ্রি কোটা সাময়িকভাবে শেষ হয়েছে। ফ্রি স্মার্ট OCR অথবা ম্যানুয়াল এন্ট্রি ব্যবহার করুন।'
        : statusCode === 403
        ? 'Netlify-এর GEMINI_API_KEY সঠিক নয় বা অনুমোদিত নয়। Environment variables পরীক্ষা করুন।'
        : statusCode === 400
        ? 'ছবিটি AI পড়তে পারেনি। দয়া করে পরিষ্কার JPG/PNG ছবি দিয়ে পুনরায় চেষ্টা করুন।'
        : 'AI বিল স্ক্যান করতে সমস্যা হয়েছে। ছবিটি আরও স্পষ্ট করে পুনরায় চেষ্টা করুন অথবা ফ্রি স্মার্ট OCR ব্যবহার করুন।';

    return jsonResponse({ error: userMessage }, statusCode);
  }
};

// Netlify Functions v2 custom routing: serves POST /api/scan-bill directly
export const config = {
  path: '/api/scan-bill',
};
