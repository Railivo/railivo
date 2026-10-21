import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { ApiError, apiResponse } from '@/lib/api';
import { ACCESS_COOKIE } from '@/lib/cookies';

/** Downloads a Tally file. The API checks the Accounts book permission and audits the export. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (kind !== 'masters' && kind !== 'vouchers') {
    return new NextResponse('Not found', { status: 404 });
  }
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return NextResponse.redirect(new URL('/login', request.url));
  try {
    const res = await apiResponse(
      `/accounts/tally/${kind}?${request.nextUrl.searchParams.toString()}`,
      { accessToken },
    );
    return new NextResponse(res.body, {
      headers: {
        'content-type': res.headers.get('content-type') ?? 'application/xml',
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
