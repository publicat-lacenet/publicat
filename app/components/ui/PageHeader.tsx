interface PageHeaderProps {
  title: string;
  description?: string;
  stackActions?: boolean;
  action?: React.ReactNode;
}

export default function PageHeader({ title, description, action, stackActions }: PageHeaderProps) {
  return (
    <div className="mb-8">
      <div className={stackActions ? "flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between" : "flex items-start justify-between"}>
        <div>
          <h1 className="text-2xl sm:text-4xl font-bold font-[family-name:var(--font-montserrat)] text-[var(--color-dark)] mb-2">
            {title}
          </h1>
          {description && (
            <p className="text-base font-[family-name:var(--font-inter)] text-[var(--color-gray)]">
              {description}
            </p>
          )}
        </div>
        {action && (
          <div className={stackActions ? "lg:shrink-0" : undefined}>
            {action}
          </div>
        )}
      </div>
    </div>
  );
}
