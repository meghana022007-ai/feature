import { z } from "zod";
import { ProductCategorySchema } from "@/lib/api/types";
import { isSafeUrl } from "@/lib/security/sanitize";

export const ImportSpecsSchema = z
  .object({
    weight: z.string().trim().optional(),
    balance: z.string().trim().optional(),
    flex: z.string().trim().optional(),
    level: z.string().trim().optional(),
    playStyle: z.string().trim().optional(),
    accessoryGroup: z.string().trim().optional(),
    minTensionLbs: z.number().finite().positive().optional(),
    maxTensionLbs: z.number().finite().positive().optional(),
    recommendedTension: z.string().trim().optional(),
    variantTensionLimits: z
      .record(
        z.string(),
        z.object({
          minLbs: z.number().finite().positive(),
          maxLbs: z.number().finite().positive(),
        })
      )
      .optional(),
    material: z.string().trim().optional(),
    frameMaterial: z.string().trim().optional(),
    shaftMaterial: z.string().trim().optional(),
    cushioning: z.string().trim().optional(),
    stability: z.string().trim().optional(),
    outsole: z.string().trim().optional(),
    upperMaterial: z.string().trim().optional(),
    dimensions: z.string().trim().optional(),
    compartments: z.string().trim().optional(),
    shoeCompartment: z.string().trim().optional(),
    thermalProtection: z.string().trim().optional(),
    intendedUsage: z.string().trim().optional(),
    featherType: z.string().trim().optional(),
    corkType: z.string().trim().optional(),
    speed: z.string().trim().optional(),
    gauge: z.string().trim().optional(),
    length: z.string().trim().optional(),
    sizeRange: z.string().trim().optional(),
    width: z.string().trim().optional(),
    courtType: z.string().trim().optional(),
    fit: z.string().trim().optional(),
    capacity: z.string().trim().optional(),
    gripType: z.string().trim().optional(),
    spec: z.string().trim().optional(),
    factoryStringing: z.enum(["unstrung", "strung"]).optional(),
    externalRef: z.string().trim().optional(),
    taxConfirmed: z.boolean().optional(),
    attributes: z.record(z.string(), z.string()).optional(),
  })
  .strict();

export const ImportRowSchema = z.object({
  productName: z.string().trim().min(2, "Product name must be at least 2 characters"),
  brand: z.string().trim().min(1, "Brand is required"),
  series: z.string().trim().optional().default(""),
  category: ProductCategorySchema,
  subcategory: z.string().trim().max(80).optional(),
  sku: z.string().trim().min(2, "SKU must be at least 2 characters"),
  barcode: z.string().trim().optional().default(""),
  colour: z.string().trim().optional().default("Standard"),
  colourHex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Colour hex must be #RRGGBB")
    .optional(),
  sizeOrSpec: z.string().trim().optional().default("Standard"),
  priceRs: z.coerce
    .number()
    .positive("Price must be greater than 0"),
  compareAtPriceRs: z.coerce.number().positive().nullable().optional(),
  costPriceRs: z
    .union([
      z.literal(""),
      z.null(),
      z.undefined(),
      z.coerce.number().nonnegative("Cost price cannot be negative"),
    ])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? undefined : v)),
  stockQty: z.coerce
    .number()
    .int("Stock quantity must be a whole integer")
    .nonnegative("Stock quantity cannot be negative"),
  onlineAllocation: z.coerce
    .number()
    .int("Online allocation must be a whole integer")
    .nonnegative("Online allocation cannot be negative")
    .optional(),
  safetyBuffer: z.coerce.number().int().nonnegative().optional(),
  lowStockThreshold: z.coerce.number().int().nonnegative().optional(),
  hsnCode: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine(
      (v) => v === "" || /^[a-z0-9]{4,8}$/i.test(v),
      "HSN code must be 4 to 8 alphanumeric digits when provided"
    ),
  gstRatePercent: z
    .union([z.literal(""), z.null(), z.undefined(), z.coerce.number()])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? undefined : v))
    .refine(
      (v) => v === undefined || [0, 5, 12, 18, 28].includes(v),
      "GST rate must be 0, 5, 12, 18, or 28%"
    ),
  taxConfirmed: z.boolean().optional(),
  parentKey: z.string().trim().max(120).optional(),
  slug: z.string().trim().max(180).optional(),
  externalRef: z.string().trim().max(120).optional(),
  description: z.string().trim().max(4000).optional(),
  highlights: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
  specs: ImportSpecsSchema.optional(),
  /** Private internal research / rights metadata kept separate from customer-facing specs. */
  internalMeta: z
    .object({
      rawNameBackup: z.string().trim().max(240).optional(),
      imageRightsStatus: z.string().trim().max(120).optional(),
      previousUnverifiedImages: z.array(z.string().trim().max(500)).max(20).optional(),
    })
    .passthrough()
    .optional(),
  images: z.array(z.string().refine(isSafeUrl, "Invalid image URL.")).max(10).optional(),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
});

export type ImportNormalizedRow = z.infer<typeof ImportRowSchema>;

export interface CsvParseResult {
  headers: string[];
  rows: Array<Record<string, string>>;
}

export function parseCsvText(csvText: string): CsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }

  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const cols = splitLine(line);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] ?? "";
    });
    return rec;
  });

  return { headers, rows };
}

export interface ImportValidationRowError {
  rowNumber: number; // 1-based data row (excluding header)
  sku: string;
  field: string;
  message: string;
}

export interface ImportValidationResult {
  validRows: ImportNormalizedRow[];
  errors: ImportValidationRowError[];
}

export function validateMappedImportRows(
  rawRows: Array<Record<string, string>>,
  columnMap: Record<keyof ImportNormalizedRow, string>,
  existingSkus: Set<string> = new Set()
): ImportValidationResult {
  const validRows: ImportNormalizedRow[] = [];
  const errors: ImportValidationRowError[] = [];
  const seenSkusInBatch = new Set<string>();

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    const candidate: Record<string, string> = {};
    for (const [targetField, sourceHeader] of Object.entries(columnMap)) {
      candidate[targetField] = sourceHeader ? raw[sourceHeader] ?? "" : "";
    }

    const parsed = ImportRowSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          rowNumber,
          sku: candidate.sku || "(missing SKU)",
          field: String(issue.path[0] ?? "row"),
          message: issue.message,
        });
      }
      return;
    }

    const skuUpper = parsed.data.sku.toUpperCase();
    if (seenSkusInBatch.has(skuUpper)) {
      errors.push({
        rowNumber,
        sku: parsed.data.sku,
        field: "sku",
        message: `Duplicate SKU "${parsed.data.sku}" within import file`,
      });
      return;
    }
    if (
      parsed.data.costPriceRs !== undefined &&
      parsed.data.costPriceRs > parsed.data.priceRs
    ) {
      errors.push({
        rowNumber,
        sku: parsed.data.sku,
        field: "costPriceRs",
        message: "Cost price exceeds selling price",
      });
      return;
    }
    if (
      parsed.data.compareAtPriceRs !== undefined &&
      parsed.data.compareAtPriceRs !== null &&
      parsed.data.compareAtPriceRs < parsed.data.priceRs
    ) {
      errors.push({
        rowNumber,
        sku: parsed.data.sku,
        field: "compareAtPriceRs",
        message: "MRP (compare-at price) cannot be less than selling price",
      });
      return;
    }

    // Existing SKUs are allowed for upserts, but track batch uniqueness
    void existingSkus;
    seenSkusInBatch.add(skuUpper);
    validRows.push(parsed.data);
  });

  return { validRows, errors };
}

export const SAMPLE_PRODUCT_IMPORT_CSV = [
  "productName,brand,series,category,sku,barcode,colour,sizeOrSpec,priceRs,costPriceRs,stockQty,hsnCode,gstRatePercent",
  "Yonex Astrox 99 Pro,Yonex,Astrox,racquets,FB-RAC-991-4U,8901234569911,Cherry Sunburst,4U G5,16990,11500,14,9506,12",
  "Li-Ning Blade Pro V2,Li-Ning,Blade Pro,shoes,FB-SHO-209-9,8901234562099,White Gold,UK 9,6490,4200,9,6404,12",
  "Victor Super Dry Overgrip,Victor,Aero Cushion,grips,FB-GRP-118-3PK,8901234561188,Neon Yellow,3-Pack,390,210,45,9506,12",
].join("\n");
