import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { ApiError, apiResponse } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/cookies';

/**
 * Downloads a saved report as Excel or CSV. The browser asks the web server, which fetches the file
 * from the API with the user's session; the API checks permissions and audits the export.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse('Not found', { status: 404 });
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return NextResponse.redirect(new URL('/login', request.url));
  const query = request.nextUrl.searchParams.toString();
  try {
    const res = await apiResponse(`/saved-reports/${id}/export?${query}`, {
      accessToken,
    });
    return new NextResponse(res.body, {
      headers: {
        'content-type': res.headers.get('content-type') ?? 'application/octet-stream',
        'content-disposition': res.headers.get('content-disposition') ?? 'attachment',
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    const message =
      error instanceof ApiError ? error.message : 'The export failed. Please try again.';
    return new NextResponse(message, {
      status,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
}
