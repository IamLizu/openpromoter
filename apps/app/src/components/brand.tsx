import type { ReactElement, ReactNode, SVGProps } from "react";

/*
 * Brand marks, shown only to say what OpenPromoter connects to or pays out through. Each name is a
 * trademark of its owner. Same marks as the website (openpromoter-site components/brand.tsx): Simple
 * Icons (CC0-1.0) at 24px, in the text colour.
 */
type P = SVGProps<SVGSVGElement> & { size?: number; mono?: boolean };
type Mark = (props: P) => ReactElement;

const PATHS = {
  Stripe:
    "M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z",
  PayPal:
    "M15.607 4.653H8.941L6.645 19.251H1.82L4.862 0h7.995c3.754 0 6.375 2.294 6.473 5.513-.648-.478-2.105-.86-3.722-.86m6.57 5.546c0 3.41-3.01 6.853-6.958 6.853h-2.493L11.595 24H6.74l1.845-11.538h3.592c4.208 0 7.346-3.634 7.153-6.949a5.24 5.24 0 0 1 2.848 4.686M9.653 5.546h6.408c.907 0 1.942.222 2.363.541-.195 2.741-2.655 5.483-6.441 5.483H8.714Z",
  Wise: "M6.488 7.469 0 15.05h11.585l1.301-3.576H7.922l3.033-3.507.01-.092L8.993 4.48h8.873l-6.878 18.925h4.706L24 .595H2.543l3.945 6.874Z",
} as const;

function simple(name: keyof typeof PATHS): Mark {
  return ({ size = 16, mono: _mono, ...rest }) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}

export const StripeMark = simple("Stripe");
export const PayPalMark = simple("PayPal");
export const WiseMark = simple("Wise");

/** Provider or payout method id to its mark and colour. */
export const BRANDS: Record<string, { mark: Mark; color: string }> = {
  stripe: { mark: StripeMark, color: "text-fg" },
  paypal: { mark: PayPalMark, color: "text-fg" },
  wise: { mark: WiseMark, color: "text-fg" },
};

/** A brand's mark, or nothing for an unknown id. */
export function BrandIcon({
  brand,
  size = 16,
  className = "",
}: {
  brand: string;
  size?: number;
  className?: string;
}) {
  const b = BRANDS[brand];
  if (!b) return null;
  const M = b.mark;
  return <M size={size} className={`shrink-0 ${b.color} ${className}`} />;
}

/** A card title with the brand's mark before the name. */
export function BrandTitle({ brand, children }: { brand: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <BrandIcon brand={brand} size={16} />
      {children}
    </span>
  );
}
