"use client";
/**
 * Dispatch brand marks: exact vector geometry from the Dispatch logo system (v1.0, Oct 2026).
 *
 * DO NOT redraw, trace, simplify or hand-edit these paths, and do not run them through SVGO.
 * Symbol: 2 shapes on an 8×8 module grid (48-unit master). Wordmark: Geist SemiBold, outlined,
 * tracking −15/1000 em, with the symbol's 1:4 seam cut into the D's counter.
 *
 * Colour rules
 *  - tone="brand"    symbol #3382F9 (var --dispatch-primary), wordmark var(--dispatch-wordmark)
 *  - tone="mono"     everything currentColor (one flat colour)
 *  - tone="gradient" symbol indigo → violet → fuchsia. Only on #0A041A (app icon, login hero, OG).
 *  - Signal colours (#6DC786, #F79009) never go inside the logo.
 * Clear space = ¼ of the symbol's height on every side. Minimums: symbol 16px,
 * horizontal 88px wide, tagline 160px wide, stacked 56px wide.
 */
import * as React from "react";

export const DISPATCH_COLORS = {
  ink: "#0A041A",
  primary: "#3382F9",
  surfaceDark: "#0B0F1C",
  surfaceLight: "#F6F8FC",
  signalGreen: "#6DC786",
  signalAmber: "#F79009",
  glow: ["#4F46E5", "#7C3AED", "#A21CAF"],
  taglineOnLight: "#5B6478",
  taglineOnDark: "#8B93A7",
} as const;

/** Symbol, 48 × 48 master (stem + bowl). */
export const SYMBOL_VIEWBOX = "0 0 48 48";
export const SYMBOL_STEM_PATH = "M0 0H12L18 24L12 48H0Z";
export const SYMBOL_BOWL_PATH = "M18 0H24A24 24 0 0 1 24 48H18L24 24Z";
export const SYMBOL_PATH = SYMBOL_STEM_PATH + SYMBOL_BOWL_PATH;

/** Wordmark in font units (cap height 710, baseline y = 0). */
export const WORDMARK_VIEWBOX = "80 -719 4001 869";
export const WORDMARK_PATH =
  "M80 0L80 -710L316 -710Q486 -710 577.5 -617.5Q669 -525 669 -354Q669 -184 579 -92Q489 0 322 0ZM210 -113L316 -113Q535 -113 535 -354Q535 -597 316 -597L210 -597L270.5 -355ZM772 0L772 -534L900 -534L900 0ZM770 -605L770 -719L903 -719L903 -605ZM1233 12Q1111 12 1051 -39Q991 -90 985 -168L1116 -174Q1123 -132 1149.5 -109Q1176 -86 1234 -86Q1279 -86 1302.5 -100.5Q1326 -115 1326 -146Q1326 -164 1317.5 -176Q1309 -188 1284.5 -197Q1260 -206 1213 -215Q1132 -229 1086 -249.5Q1040 -270 1021.5 -301Q1003 -332 1003 -378Q1003 -452 1060.5 -499Q1118 -546 1229 -546Q1306 -546 1355.5 -521.5Q1405 -497 1430.5 -456.5Q1456 -416 1460 -366L1330 -360Q1328 -398 1304 -423Q1280 -448 1227 -448Q1182 -448 1158.5 -430Q1135 -412 1135 -382Q1135 -350 1157.5 -334.5Q1180 -319 1240 -309Q1322 -297 1370 -276Q1418 -255 1438.5 -223.5Q1459 -192 1459 -148Q1459 -71 1397.5 -29.5Q1336 12 1233 12ZM1544 150L1544 -534L1667 -534L1669 -454Q1692 -499 1734 -522.5Q1776 -546 1829 -546Q1905 -546 1955.5 -508.5Q2006 -471 2031 -407.5Q2056 -344 2056 -267Q2056 -190 2030.5 -127Q2005 -64 1954.5 -26Q1904 12 1828 12Q1777 12 1735.5 -10.5Q1694 -33 1672 -73L1672 150ZM1798 -92Q1856 -92 1889.5 -138.5Q1923 -185 1923 -267Q1923 -349 1889.5 -395.5Q1856 -442 1798 -442Q1740 -442 1706 -398Q1672 -354 1672 -267Q1672 -180 1705.5 -136Q1739 -92 1798 -92ZM2303 12Q2219 12 2168 -26Q2117 -64 2117 -134Q2117 -203 2160 -242Q2203 -281 2291 -298L2468 -333Q2468 -447 2365 -447Q2319 -447 2292 -425.5Q2265 -404 2256 -364L2126 -370Q2142 -454 2204 -500Q2266 -546 2365 -546Q2479 -546 2537.5 -488.5Q2596 -431 2596 -324L2596 -130Q2596 -109 2603.5 -101Q2611 -93 2626 -93L2643 -93L2643 0Q2626 4 2596 4Q2553 4 2523 -14Q2493 -32 2485 -81L2485 -82Q2465 -40 2416.5 -14Q2368 12 2303 12ZM2329 -81Q2393 -81 2430.5 -118Q2468 -155 2468 -216L2468 -246L2330 -218Q2287 -209 2268.5 -191.5Q2250 -174 2250 -146Q2250 -81 2329 -81ZM2881 0Q2801 0 2763.5 -36.5Q2726 -73 2726 -153L2726 -435L2642 -435L2642 -534L2726 -534L2726 -659L2854 -659L2854 -534L2995 -534L2995 -435L2854 -435L2854 -165Q2854 -127 2870.5 -113Q2887 -99 2920 -99L2995 -99L2995 0ZM3297 12Q3217 12 3158 -22.5Q3099 -57 3066.5 -120Q3034 -183 3034 -267Q3034 -351 3066.5 -414Q3099 -477 3158 -511.5Q3217 -546 3297 -546Q3399 -546 3466.5 -493Q3534 -440 3546 -345L3414 -338Q3406 -389 3374.5 -415.5Q3343 -442 3297 -442Q3235 -442 3201 -396Q3167 -350 3167 -267Q3167 -184 3201 -138Q3235 -92 3297 -92Q3344 -92 3375.5 -119Q3407 -146 3414 -203L3546 -197Q3535 -101 3467.5 -44.5Q3400 12 3297 12ZM3620 0L3620 -710L3748 -710L3748 -463Q3770 -505 3810 -525.5Q3850 -546 3900 -546Q3989 -546 4035 -489.5Q4081 -433 4081 -343L4081 0L3953 0L3953 -312Q3953 -442 3862 -442Q3809 -442 3778.5 -408Q3748 -374 3748 -309L3748 0Z";

/** "COLD EMAIL SENDING" in Geist Mono Medium, positioned for the tagline lockup. */
export const TAGLINE_PATH =
  "M1486.8 430Q1465.2 430 1450.4 418.8Q1435.5 407.5 1427.8 386.8Q1420 366 1420 337.5Q1420 308.8 1427.8 287.9Q1435.5 267 1450.4 255.8Q1465.2 244.5 1486.8 244.5Q1511 244.5 1527.5 260.4Q1544 276.2 1549.5 305.2L1522 306.8Q1518.2 288.2 1508.9 278.6Q1499.5 269 1486.8 269Q1467.5 269 1457.4 286.9Q1447.2 304.8 1447.2 337.5Q1447.2 370.2 1457.4 387.9Q1467.5 405.5 1486.8 405.5Q1500.5 405.5 1510.2 395Q1520 384.5 1523.2 364.2L1550.5 365.5Q1546 396 1529.1 413Q1512.2 430 1486.8 430ZM1661 430Q1629.2 430 1612.1 406Q1595 382 1595 337.5Q1595 292.8 1612.1 268.6Q1629.2 244.5 1661 244.5Q1692.8 244.5 1709.9 268.6Q1727 292.8 1727 337.5Q1727 382 1709.9 406Q1692.8 430 1661 430ZM1661 405.5Q1679.8 405.5 1689.8 388.4Q1699.8 371.2 1699.8 337.5Q1699.8 303.8 1689.8 286.4Q1679.8 269 1661 269Q1642.2 269 1632.2 286.4Q1622.2 303.8 1622.2 337.5Q1622.2 371.2 1632.2 388.4Q1642.2 405.5 1661 405.5ZM1785.5 426L1785.5 248.5L1811.8 248.5L1811.8 401.2L1896.5 401.2L1896.5 426ZM1956.8 426L1956.8 248.5L2000 248.5Q2023.5 248.5 2040.9 258.9Q2058.2 269.2 2067.6 289.1Q2077 309 2077 337.5Q2077 366 2067.6 385.8Q2058.2 405.5 2040.9 415.8Q2023.5 426 2000 426ZM1983 401.2L1999.2 401.2Q2023.2 401.2 2036.5 385.4Q2049.8 369.5 2049.8 337.5Q2049.8 305.5 2036.5 289.4Q2023.2 273.2 1999.2 273.2L1983 273.2ZM2308 426L2308 248.5L2417 248.5L2417 273.2L2334.2 273.2L2334.2 325L2414 325L2414 349L2334.2 349L2334.2 401.2L2419 401.2L2419 426ZM2526 404.5L2498.2 289L2498.2 426L2473 426L2473 248.5L2508 248.5L2536 363.2L2564 248.5L2599 248.5L2599 426L2573.8 426L2573.8 289L2546 404.5ZM2642 426L2694 248.5L2728 248.5L2780 426L2752.8 426L2740 379.8L2682 379.8L2669.2 426ZM2711 275.8L2688.8 355.5L2733.2 355.5ZM2830.5 426L2830.5 401.2L2873 401.2L2873 273.2L2830.5 273.2L2830.5 248.5L2941.5 248.5L2941.5 273.2L2899 273.2L2899 401.2L2941.5 401.2L2941.5 426ZM3010.5 426L3010.5 248.5L3036.8 248.5L3036.8 401.2L3121.5 401.2L3121.5 426ZM3413.2 430Q3394 430 3379.6 422.2Q3365.2 414.5 3356.8 400.6Q3348.2 386.8 3346.8 368.2L3373.8 366.5Q3376.2 385.5 3386.8 395.5Q3397.2 405.5 3414.2 405.5Q3430.5 405.5 3439.4 399.1Q3448.2 392.8 3448.2 380.8Q3448.2 373 3444.6 367.2Q3441 361.5 3431.1 356.5Q3421.2 351.5 3402.5 346.2Q3384.2 341.2 3372.9 334.9Q3361.5 328.5 3356.1 319.1Q3350.8 309.8 3350.8 296Q3350.8 273 3366.6 258.8Q3382.5 244.5 3410.5 244.5Q3438.2 244.5 3454 260.4Q3469.8 276.2 3472.2 302L3445.2 303.5Q3443.2 288.2 3434.5 278.6Q3425.8 269 3409.8 269Q3395 269 3386.4 276Q3377.8 283 3377.8 294.8Q3377.8 302.5 3381.2 307.5Q3384.8 312.5 3393.5 316.5Q3402.2 320.5 3418 324.8Q3439.2 330.5 3451.8 338Q3464.2 345.5 3469.8 355.9Q3475.2 366.2 3475.2 380.8Q3475.2 395.5 3467.5 406.6Q3459.8 417.8 3445.9 423.9Q3432 430 3413.2 430ZM3533 426L3533 248.5L3642 248.5L3642 273.2L3559.2 273.2L3559.2 325L3639 325L3639 349L3559.2 349L3559.2 401.2L3644 401.2L3644 426ZM3703 426L3703 248.5L3735 248.5L3793.2 388.8L3793.2 248.5L3819 248.5L3819 426L3787 426L3728.8 285.8L3728.8 426ZM3881.8 426L3881.8 248.5L3925 248.5Q3948.5 248.5 3965.9 258.9Q3983.2 269.2 3992.6 289.1Q4002 309 4002 337.5Q4002 366 3992.6 385.8Q3983.2 405.5 3965.9 415.8Q3948.5 426 3925 426ZM3908 401.2L3924.2 401.2Q3948.2 401.2 3961.5 385.4Q3974.8 369.5 3974.8 337.5Q3974.8 305.5 3961.5 289.4Q3948.2 273.2 3924.2 273.2L3908 273.2ZM4055.5 426L4055.5 401.2L4098 401.2L4098 273.2L4055.5 273.2L4055.5 248.5L4166.5 248.5L4166.5 273.2L4124 273.2L4124 401.2L4166.5 401.2L4166.5 426ZM4228 426L4228 248.5L4260 248.5L4318.2 388.8L4318.2 248.5L4344 248.5L4344 426L4312 426L4253.8 285.8L4253.8 426ZM4460.8 430Q4441.5 430 4426.8 419.4Q4412 408.8 4403.5 388.2Q4395 367.8 4395 337.5Q4395 308.8 4403 287.9Q4411 267 4425.9 255.8Q4440.8 244.5 4461.5 244.5Q4486.5 244.5 4502.8 260.5Q4519 276.5 4524.8 303.2L4497.5 305Q4493.8 288.8 4484.9 279Q4476 269.2 4461.8 269.2Q4442.8 269.2 4432.5 287Q4422.2 304.8 4422.2 337.5Q4422.2 370.2 4432.9 387.8Q4443.5 405.2 4463 405.2Q4480.2 405.2 4490.1 392.4Q4500 379.5 4500.8 358.2L4461.8 358.2L4461.8 335.5L4525 335.5L4525 426L4503.8 426L4503 403.2Q4497.2 415.2 4486.9 422.6Q4476.5 430 4460.8 430Z";

export const LOCKUPS = {
  horizontal: { viewBox: "0 -828.3333 5184.3333 978.3333", ratio: 5.29915, symbolTransform: "translate(0 -828.3333) scale(19.7222)", wordmarkX: 1103.3333, gradient: { x1: "0", y1: "39.4444", x2: "946.6667", y2: "-749.4444" } },
  tagline: { viewBox: "0 -710 5421 1136", ratio: 4.77201, symbolTransform: "translate(0 -710) scale(23.6667)", wordmarkX: 1340, gradient: { x1: "0", y1: "331.3333", x2: "1136", y2: "-615.3333" } },
  stacked: { viewBox: "80 -3076.6667 4001 3226.6667", ratio: 1.23998, symbolTransform: "translate(1173.2778 -3076.6667) scale(39.4444)", wordmarkX: 0, gradient: { x1: "1173.2778", y1: "-1341.1111", x2: "3066.6111", y2: "-2918.8889" } },
} as const;

export type DispatchTone = "brand" | "mono" | "gradient";
export type DispatchLockup = keyof typeof LOCKUPS;

type SvgProps = Omit<React.SVGProps<SVGSVGElement>, "children" | "width" | "height" | "viewBox">;

const BRAND_FILL = "var(--dispatch-primary, #3382F9)";
const WORDMARK_FILL = "var(--dispatch-wordmark, currentColor)";
const TAGLINE_FILL = "var(--dispatch-tagline, currentColor)";

function useGradientId(prefix: string) {
  const raw = React.useId();
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function a11y(title: string | undefined) {
  return title
    ? ({ role: "img", "aria-label": title } as const)
    : ({ "aria-hidden": true, focusable: "false" } as const);
}

function GlowStops() {
  return (
    <>
      <stop offset="0" stopColor="#4F46E5" />
      <stop offset="0.5" stopColor="#7C3AED" />
      <stop offset="1" stopColor="#A21CAF" />
    </>
  );
}

export interface DispatchSymbolProps extends SvgProps {
  /** Rendered size in px (square). Use integers for crisp edges; 16, 24, 32, 48… are pixel-exact. */
  size?: number;
  tone?: DispatchTone;
  /** Accessible name. Pass "" when a visible "Dispatch" label sits next to it. */
  title?: string;
}

/** The standalone mark. */
export function DispatchSymbol({ size = 24, tone = "brand", title = "Dispatch", ...rest }: DispatchSymbolProps) {
  const gid = useGradientId("dispatch-symbol");
  const fill = tone === "gradient" ? `url(#${gid})` : tone === "mono" ? "currentColor" : BRAND_FILL;
  return (
    <svg width={size} height={size} viewBox={SYMBOL_VIEWBOX} {...a11y(title)} {...rest}>
      {tone === "gradient" && (
        <defs>
          <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" y1="44" x2="48" y2="4">
            <GlowStops />
          </linearGradient>
        </defs>
      )}
      <path fill={fill} d={SYMBOL_PATH} />
    </svg>
  );
}

export interface DispatchWordmarkProps extends SvgProps {
  /** Rendered height in px (cap height ≈ 0.82 × height). */
  height?: number;
  /** "brand" uses var(--dispatch-wordmark); "mono" uses currentColor. */
  tone?: Exclude<DispatchTone, "gradient">;
  title?: string;
}

/** The wordmark on its own. */
export function DispatchWordmark({ height = 20, tone = "brand", title = "Dispatch", ...rest }: DispatchWordmarkProps) {
  const width = Math.round(height * (4001 / 869) * 100) / 100;
  return (
    <svg width={width} height={height} viewBox={WORDMARK_VIEWBOX} {...a11y(title)} {...rest}>
      <path fill={tone === "mono" ? "currentColor" : WORDMARK_FILL} d={WORDMARK_PATH} />
    </svg>
  );
}

export interface DispatchLogoProps extends SvgProps {
  variant?: DispatchLockup;
  /** Rendered height in px. Width follows the lockup's fixed ratio. */
  height?: number;
  tone?: DispatchTone;
  title?: string;
}

/** Symbol + wordmark lockups: "horizontal" | "tagline" | "stacked". */
export function DispatchLogo({ variant = "horizontal", height = 24, tone = "brand", title = "Dispatch", ...rest }: DispatchLogoProps) {
  const L = LOCKUPS[variant];
  const gid = useGradientId("dispatch-logo");
  const width = Math.round(height * L.ratio * 100) / 100;
  const mono = tone === "mono";
  const markFill = tone === "gradient" ? `url(#${gid})` : mono ? "currentColor" : BRAND_FILL;
  return (
    <svg width={width} height={height} viewBox={L.viewBox} {...a11y(title)} {...rest}>
      {tone === "gradient" && (
        <defs>
          <linearGradient id={gid} gradientUnits="userSpaceOnUse" {...L.gradient}>
            <GlowStops />
          </linearGradient>
        </defs>
      )}
      <path transform={L.symbolTransform} fill={markFill} d={SYMBOL_PATH} />
      <path transform={`translate(${L.wordmarkX} 0)`} fill={mono ? "currentColor" : WORDMARK_FILL} d={WORDMARK_PATH} />
      {variant === "tagline" && <path fill={mono ? "currentColor" : TAGLINE_FILL} d={TAGLINE_PATH} />}
    </svg>
  );
}

export interface DispatchNavChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Chip size in px. 28 is the navbar size; the symbol inside is 16px (pixel-exact). */
  size?: number;
  title?: string;
}

/** Blue rounded-square chip with a white symbol, for navbars and collapsed sidebars. */
export function DispatchNavChip({ size = 28, title = "Dispatch", style, ...rest }: DispatchNavChipProps) {
  const inner = Math.round((size * 16) / 28 / 8) * 8 || 8; // keep the symbol on whole-pixel modules
  return (
    <span
      {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.25),
        background: BRAND_FILL,
        color: "#FFFFFF",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        ...style,
      }}
      {...rest}
    >
      <DispatchSymbol size={inner} tone="mono" title="" />
    </span>
  );
}
