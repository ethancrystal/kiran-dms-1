/**
 * Domain Terminology Dictionary for Bilingual Tooltips (English, Urdu Nastaliq, Roman Urdu).
 * Provides psychological comfort and accessibility for salon owners, sales reps, and office staff.
 */

export type DomainTermKey =
  | "balance"
  | "credit_limit"
  | "overdue"
  | "in_review"
  | "in_transit"
  | "delivered"
  | "shortfall"
  | "dispute"
  | "receipt"
  | "reorder";

export type TermDefinition = {
  key: DomainTermKey;
  en: string;
  ur: string;
  urRoman: string;
  explanation: string;
};

export const DOMAIN_TERMS: Record<DomainTermKey, TermDefinition> = {
  balance: {
    key: "balance",
    en: "Outstanding Balance",
    ur: "بقیہ واجب الادا رقم",
    urRoman: "Baqaya Wajibul-Ada",
    explanation: "Total amount currently owed by the salon for delivered orders.",
  },
  credit_limit: {
    key: "credit_limit",
    en: "Credit Limit",
    ur: "ادھار کی حد",
    urRoman: "Udhar ki hadd",
    explanation: "Maximum unpaid orders value allowed before requiring payment.",
  },
  overdue: {
    key: "overdue",
    en: "Overdue Amount",
    ur: "معیاد ختم شدہ رقم",
    urRoman: "Miyaad khatam shuda raqam",
    explanation: "Amount whose agreed payment grace period has expired.",
  },
  in_review: {
    key: "in_review",
    en: "Under Review",
    ur: "زیرِ جائزہ",
    urRoman: "Zere Jaiza",
    explanation: "Order or claim currently being reviewed by office management.",
  },
  in_transit: {
    key: "in_transit",
    en: "In Transit",
    ur: "راستے میں ہے",
    urRoman: "Raste mein hai",
    explanation: "Order dispatched from warehouse and on courier van.",
  },
  delivered: {
    key: "delivered",
    en: "Delivered",
    ur: "پہنچ گیا",
    urRoman: "Pohanch gaya",
    explanation: "Received and signed off at salon doorstep.",
  },
  shortfall: {
    key: "shortfall",
    en: "Stock Shortfall",
    ur: "اسٹاک کی کمی / طلب",
    urRoman: "Stock ki kami",
    explanation: "Customer demand that could not be filled due to warehouse stockout.",
  },
  dispute: {
    key: "dispute",
    en: "Product Dispute",
    ur: "خراب بوتل کا دعویٰ",
    urRoman: "Kharab bottle ka dawa",
    explanation: "Claim for damaged, leaking, or defective stock filed within 72 hours.",
  },
  receipt: {
    key: "receipt",
    en: "Cash Receipt",
    ur: "نقد وصولی کی رسید",
    urRoman: "Naqd ki raseed",
    explanation: "Verifiable digital receipt acknowledging payment received on the beat.",
  },
  reorder: {
    key: "reorder",
    en: "Reorder Usual",
    ur: "معمول کا آرڈر دوبارہ دیں",
    urRoman: "Mamool ka order dobara dein",
    explanation: "1-tap reorder pre-filling your salon's most purchased items.",
  },
};

export function getTerm(key: DomainTermKey): TermDefinition {
  return DOMAIN_TERMS[key];
}
