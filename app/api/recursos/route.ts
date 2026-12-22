import { handle } from '@/lib/resources/api'

export function GET(request: Request) { return handle(request) }
export const POST = GET
