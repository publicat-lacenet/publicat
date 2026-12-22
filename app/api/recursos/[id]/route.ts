import { handle } from '@/lib/resources/api'

export async function GET(request: Request, { params }: { params: Promise<{id: string}> }) {
  return handle(request, (await params).id)
}
export const PATCH = GET
export const DELETE = GET
