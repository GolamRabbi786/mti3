/**
 * Pure formatting helpers + live browser tab / desktop window title & animated
 * favicon controller for Maliha Travels International (MTI).
 *
 * Replaces the generic browser/Windows gray globe icon with the animated
 * prismatic MTI shield + golden wing + white jetliner logo, and gently animates
 * the tab/window title with the active travel section.
 */

export type TitleRouteKey =
  | 'home'
  | 'flights'
  | 'flight_checkout'
  | 'hotels'
  | 'hotel_details'
  | 'hotel_checkout'
  | 'tours'
  | 'tour_details'
  | 'visa'
  | 'giftcard'
  | 'payment'
  | 'deposit'
  | 'payments'
  | 'profile'
  | 'bookings'
  | 'saved'
  | 'reviews'
  | 'staff'
  | 'manager'
  | 'admin';

const ROUTE_LABELS: Record<TitleRouteKey, string> = {
  home: 'Flights, Hotels & Visa',
  flights: 'Live Flight Search',
  flight_checkout: 'Flight Booking',
  hotels: 'Hotel Search',
  hotel_details: 'Hotel Details',
  hotel_checkout: 'Hotel Booking',
  tours: 'Tours & Packages',
  tour_details: 'Tour Details',
  visa: 'Visa Services',
  giftcard: 'Gift Cards',
  payment: 'Secure Checkout',
  deposit: 'Wallet Deposit',
  payments: 'Payment History',
  profile: 'My Account',
  bookings: 'My Trips & E-Tickets',
  saved: 'Saved Trips',
  reviews: 'Traveler Reviews',
  staff: 'Staff Portal',
  manager: 'Manager Console',
  admin: 'Admin Command Center',
};

const TITLE_ACCENT_FRAMES = ['✦', '✈', '◆', '✨', '★', '🛫'];

const PRISM_PALETTE = [
  '#38BDF8', // sky
  '#FCCD03', // gold
  '#10B981', // emerald
  '#EC4899', // magenta
  '#8B5CF6', // violet
  '#F97316', // coral
];

export const BASE_BRAND_TITLE = 'Maliha Travels International — MTI';

export function getRouteTitleLabel(route: TitleRouteKey, serviceTab?: string): string {
  if (route === 'home' && serviceTab) {
    if (serviceTab === 'hotel') return 'Hotels & Resorts';
    if (serviceTab === 'tour') return 'Tours & Packages';
  }
  return ROUTE_LABELS[route] || ROUTE_LABELS.home;
}

export function formatAnimatedDocumentTitle(
  route: TitleRouteKey,
  frameIndex = 0,
  serviceTab?: string,
  animated = true,
): string {
  const section = getRouteTitleLabel(route, serviceTab);
  if (!animated) {
    return `${BASE_BRAND_TITLE} | ${section}`;
  }
  const safeIdx = ((Math.floor(frameIndex) % TITLE_ACCENT_FRAMES.length) + TITLE_ACCENT_FRAMES.length) % TITLE_ACCENT_FRAMES.length;
  const glyph = TITLE_ACCENT_FRAMES[safeIdx];
  return `${glyph} ${BASE_BRAND_TITLE} · ${section}`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderAnimatedFaviconDataUrl(frame: number, canvas: HTMLCanvasElement): string {
  const size = 64;
  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '/favicon-64x64.png';

  ctx.clearRect(0, 0, size, size);

  // Rotating colorful prism ring border
  const angle = (frame * 0.45) % (Math.PI * 2);
  const x1 = size / 2 + Math.cos(angle) * size * 0.55;
  const y1 = size / 2 + Math.sin(angle) * size * 0.55;
  const x2 = size / 2 - Math.cos(angle) * size * 0.55;
  const y2 = size / 2 - Math.sin(angle) * size * 0.55;

  const ringGrad = ctx.createLinearGradient(x1, y1, x2, y2);
  const c0 = PRISM_PALETTE[frame % PRISM_PALETTE.length];
  const c1 = PRISM_PALETTE[(frame + 2) % PRISM_PALETTE.length];
  const c2 = PRISM_PALETTE[(frame + 4) % PRISM_PALETTE.length];
  ringGrad.addColorStop(0, c0);
  ringGrad.addColorStop(0.5, c1);
  ringGrad.addColorStop(1, c2);

  drawRoundedRectPath(ctx, 1, 1, 62, 62, 16);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Inner royal navy aviation shield body
  const bgGrad = ctx.createLinearGradient(6, 6, 58, 58);
  bgGrad.addColorStop(0, '#00026E');
  bgGrad.addColorStop(0.52, '#1D4ED8');
  bgGrad.addColorStop(1, '#0E7490');
  drawRoundedRectPath(ctx, 4.5, 4.5, 55, 55, 13);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Subtle aurora glow highlight
  const glow = ctx.createRadialGradient(46, 16, 2, 46, 16, 30);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.58)');
  glow.addColorStop(0.55, 'rgba(236, 72, 153, 0.28)');
  glow.addColorStop(1, 'rgba(0, 2, 110, 0)');
  drawRoundedRectPath(ctx, 4.5, 4.5, 55, 55, 13);
  ctx.fillStyle = glow;
  ctx.fill();

  // Faceted golden wing "M" monogram (scaled cleanly to 64x64)
  const s = 64 / 72;
  ctx.save();
  ctx.scale(s, s);
  const wingGrad = ctx.createLinearGradient(14, 48, 54, 18);
  wingGrad.addColorStop(0, '#F59E0B');
  wingGrad.addColorStop(0.45, '#FCCD03');
  wingGrad.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(15, 50);
  ctx.lineTo(24.5, 25);
  ctx.lineTo(32.5, 38);
  ctx.lineTo(41, 22);
  ctx.lineTo(52, 17.5);
  ctx.lineTo(44.5, 32);
  ctx.lineTo(38, 46.5);
  ctx.lineTo(32, 43.5);
  ctx.lineTo(24.5, 36.5);
  ctx.lineTo(20, 50);
  ctx.closePath();
  ctx.fill();

  // Dual contrail arc
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(13, 45.5);
  ctx.quadraticCurveTo(33, 39, 55.5, 16.5);
  ctx.stroke();

  // Subtle floating jetliner + pulsing gold beacon
  const jetShift = Math.sin(frame * 0.65) * 1.4;
  ctx.save();
  ctx.translate(jetShift, -jetShift);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(57.5, 14);
  ctx.lineTo(47.2, 19.6);
  ctx.lineTo(41.2, 18.4);
  ctx.lineTo(39, 20.4);
  ctx.lineTo(44.5, 23.2);
  ctx.lineTo(42.5, 27.6);
  ctx.lineTo(44.8, 28.6);
  ctx.lineTo(49, 24.6);
  ctx.lineTo(54.4, 26.6);
  ctx.lineTo(56.2, 24.2);
  ctx.lineTo(52.3, 21.2);
  ctx.lineTo(58.5, 15.8);
  ctx.closePath();
  ctx.fill();

  // Pulsing gold star beacon
  const beaconR = 2.8 + (frame % 2) * 1.1;
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.arc(58.8, 13.8, beaconR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(58.8, 13.8, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();

  return canvas.toDataURL('image/png');
}

function getOrCreateFaviconLink(): HTMLLinkElement {
  let link = document.querySelector<HTMLLinkElement>('link[data-mti-dynamic-favicon="true"]');
  if (!link) {
    // Keep static icon tags clean; update/prepend our dynamic link
    link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/png';
    link.setAttribute('data-mti-dynamic-favicon', 'true');
    document.head.appendChild(link);
  }
  return link;
}

/**
 * Starts the live animated title + rotating rainbow-prism MTI logo favicon.
 * Returns a cleanup function.
 */
export function startBrowserTitleAnimation(
  route: TitleRouteKey,
  serviceTab?: string,
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined;
  }

  const prefersReduced =
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  let frame = 0;

  // Immediate first paint so the logo & title are live right away
  document.title = formatAnimatedDocumentTitle(route, 0, serviceTab, !prefersReduced);
  if (prefersReduced) {
    return () => undefined;
  }

  const canvas = document.createElement('canvas');
  const iconLink = getOrCreateFaviconLink();
  try {
    iconLink.href = renderAnimatedFaviconDataUrl(0, canvas);
  } catch {
    iconLink.href = '/favicon-64x64.png';
  }

  // Smooth, low-overhead cadence (1.1s) that looks lively without taxing CPU
  const timer = window.setInterval(() => {
    if (document.hidden) return;
    frame = (frame + 1) % 60;
    document.title = formatAnimatedDocumentTitle(route, frame, serviceTab, true);
    try {
      iconLink.href = renderAnimatedFaviconDataUrl(frame, canvas);
    } catch {
      // Fallback safely to static PNG favicon
    }
  }, 1100);

  return () => {
    window.clearInterval(timer);
  };
}
