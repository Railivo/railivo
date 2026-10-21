import type { CompanyProfileDto } from '@railivo/shared';

type Company = Pick<CompanyProfileDto, 'brandName' | 'legalName' | 'logoUrl' | 'letterheadUrl'>;

/** The company's name on printed documents, with its logo when one is uploaded. */
export function CompanyName({
  company,
  className = 'text-xl font-extrabold leading-tight',
}: {
  company: Company;
  className?: string;
}) {
  const name = company.brandName ?? company.legalName;
  if (!company.logoUrl) return <p className={className}>{name}</p>;
  return (
    <div className="flex items-center gap-2">
      {/* biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser */}
      <img src={company.logoUrl} alt="" className="h-[12mm] w-auto max-w-[30mm] object-contain" />
      <p className={className}>{name}</p>
    </div>
  );
}

/**
 * The company block at the top left of bills, quotations, receipts and notes: the uploaded
 * letterhead if there is one (it carries the name, address and GSTIN), otherwise the text.
 */
export function CompanyBlock({
  company,
  children,
}: {
  company: Company;
  children: React.ReactNode;
}) {
  if (!company.letterheadUrl) return <div>{children}</div>;
  return (
    <div className="min-w-0 flex-1">
      {/* biome-ignore lint/performance/noImgElement: short-lived private links can't go through the image optimiser */}
      <img
        src={company.letterheadUrl}
        alt={company.brandName ?? company.legalName}
        className="max-h-[32mm] w-full object-contain object-left"
      />
    </div>
  );
}
