// next/server for the tests: a Request that knows its `nextUrl`, and a NextResponse that is a plain Response (enough for the route handlers).
export class NextRequest extends Request {
	get nextUrl() {
		return new URL(this.url);
	}
}
export const NextResponse = { json: (body, init) => Response.json(body, init) };
