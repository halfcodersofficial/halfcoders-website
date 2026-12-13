/**
 * The offer popup (components/shared/OfferModal): the current campaign, in one
 * place.
 *
 * It takes itself down after `endsAt`. Keep that on the coupon's own end date
 * (Admin → Coupons), or visitors are sent to a code that no longer works. For
 * the next campaign, change the code, the picture and the words below.
 */
export const OFFER = {
    /** The coupon the popup hands over (Admin → Coupons). */
    code: "DEC-16-HC",
    /** Last moment the popup shows: the coupon's end, Bangladesh time. */
    endsAt: "2026-12-31T23:59:00+06:00",
    /**
     * The whole popup is this one picture, drawn at 2200 × 1240 with its own
     * "Claim Offer" button in it. Served by Cloudinary, resized per screen.
     */
    image: {
        cloud: "dvq3pcykn",
        version: "v1797160508",
        file: "Victory_Day_Offer_Modal_-_Half_Coders_2200x1240_clyitj.png",
        width: 2200,
        height: 1240,
    },
    /** Where the picture's own button is, in % of the picture: it lights up and takes the hover. */
    button: { left: 38.68, top: 70.65, width: 22.64, height: 9.11 },
    /** Read out to screen readers: the popup's name, what it says, and the link's words. */
    title: "বিজয় দিবসের অফার",
    description: "মহান বিজয় দিবস উপলক্ষে Half Coders-এর সব কোর্সে ১৬% ছাড়। কুপন কোড DEC-16-HC চেকআউটে নিজে থেকেই যোগ হয়ে যাবে।",
    linkLabel: "Claim Offer: বিজয়ের আনন্দে সব কোর্সে ১৬% ছাড়",
} as const;

/** Whether the campaign is still on. */
export const isOfferLive = (now = Date.now()) => now <= new Date(OFFER.endsAt).getTime();

const WIDTHS = [720, 1100, 1500, 2200] as const;

/** The picture at `width` px, in whatever format the browser takes best (WebP/AVIF). */
export const offerImageUrl = (width: number) => {
    const { cloud, version, file } = OFFER.image;
    return `https://res.cloudinary.com/${cloud}/image/upload/f_auto,q_auto,w_${width}/${version}/${file}`;
};

export const OFFER_SRCSET = WIDTHS.map((width) => `${offerImageUrl(width)} ${width}w`).join(", ");

/** The popup is at most 62rem (992px) wide; below that, nearly the screen's width. */
export const OFFER_SIZES = "(min-width: 1040px) 992px, 94vw";
