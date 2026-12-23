import EyeWithRays from './EyeWithRays'

export default function ZoomCover({ src, compact = false }: {
  src?: string | null
  compact?: boolean
}) {
  return (
    <div className={`flex min-w-0 items-center justify-center bg-[#F6F7F8] ${
      compact ? 'aspect-video' : 'h-[clamp(180px,56vw,300px)] md:h-auto'
    }`}>
      {src ? (
        // URL privada signada. La imatge és decorativa al costat del títol.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          className={`w-full object-scale-down object-center ${compact ? 'h-full' : 'h-full max-h-[300px] md:h-[300px]'}`}
        />
      ) : (
        <EyeWithRays aria-hidden className="h-12 w-12 text-[#0F7F7B]" />
      )}
    </div>
  )
}
