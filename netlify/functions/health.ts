export default async (): Promise<Response> => {
  const aiAvailable = Boolean(
    typeof process !== 'undefined' &&
      process.env &&
      (process.env.GEMINI_API_KEY || '').trim().length > 0
  );

  return new Response(
    JSON.stringify({
      ok: true,
      aiAvailable,
      runtime: 'netlify-functions',
      timestamp: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
};

export const config = {
  path: '/api/health',
};
