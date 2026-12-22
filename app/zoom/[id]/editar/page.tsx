import ZoomEditor from '@/app/components/zoom/ZoomEditor'

export default async function EditZoomPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <ZoomEditor sequenceId={id} />
}
