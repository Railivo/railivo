import { ApiError, apiResponse } from '@/lib/api';

/**
 * A private file from local storage, by its signed, short-lived token (decision 0018). With R2
 * the API hands out presigned R2 links instead, and this route isn't used.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.length > 2000) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const res = await apiResponse(`/public/files/${token}`);
    return new Response(res.body, {
      headers: {
        'content-type': res.headers.get('content-type') ?? 'application/octet-stream',
        'cache-control': 'private, max-age=900',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    const status = error instanceof ApiError && error.status === 404 ? 404 : 502;
    return new Response(status === 404 ? 'This link has expired' : 'Could not load the file', {
      status,
    });
  }
}
