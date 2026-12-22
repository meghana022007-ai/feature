import { format } from "date-fns";

/**
 * Exact decimal-string conversion from INR rupees to integer paise without
 * IEEE-754 floating-point drift (e.g., "4961.25" -> 496125, "19.99" -> 1999).
 */
export function rupeesToPaise(raw: string | number): number {
  const str = typeof raw === "number" ? raw.toString() : raw.trim();
  const normalized = str.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid monetary amount: "${raw}"`);
  }
  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  if (fracPart.length > 2 && /[1-9]/.test(fracPart.slice(2))) {
    throw new Error(
      `Monetary amount "${raw}" exceeds 2 decimal places (paise precision).`
    );
  }
  const paiseDigits = (fracPart + "00").slice(0, 2);
  const absPaise = Number(wholePart) * 100 + Number(paiseDigits);
  if (!Number.isSafeInteger(absPaise)) {
    throw new Error(`Monetary amount "${raw}" is out of safe integer range.`);
  }
  return negative ? -absPaise : absPaise;
}

/**
 * Exact paise to rupees numeric conversion (preserves fractional rupees).
 */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/**
 * Formats integer paise in Indian rupee format preserving exact fractional paise
 * when non-zero and omitting trailing .00 for whole rupee values:
 * 496125 -> ₹4,961.25 | 496100 -> ₹4,961
 */
export function formatInrSmart(paise: number): string {
  const hasFraction = paise % 100 !== 0;
  const rupees = paise / 100;
  const formatted = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  return `₹${formatted}`;
}

/**
 * Formats integer paise in Indian rupee format: ₹1,23,456.00
 */
export function formatInr(paise: number): string {
  const rupees = paise / 100;
  const formatted = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `₹${formatted}`;
}

/**
 * Compact Indian rupee format without trailing .00: ₹1,23,456
 */
export function formatInrWhole(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString("en-IN")}`;
}

/**
 * Formats integer paise in Indian rupee format: Rs 1,23,456.00
 */
export function formatRs(paise: number): string {
  const rupees = paise / 100;
  const formatted = rupees.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `Rs ${formatted}`;
}

/**
 * Compact Indian rupee format without trailing .00 for tight cells when desired.
 */
export function formatRsWhole(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `Rs ${rupees.toLocaleString("en-IN")}`;
}

/**
 * Formats date strictly as `14 Jan 2026`
 */
export function formatAdminDate(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "dd MMM yyyy");
}

/**
 * Formats date & time as `14 Jan 2026, 14:30`
 */
export function formatAdminDateTime(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "dd MMM yyyy, HH:mm");
}

/**
 * Formats an Indian mobile number as `+91 98450 22110`
 */
export function formatIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  if (ten.length === 10) {
    return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;
  }
  return raw;
}
