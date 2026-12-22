import { revalidatePath } from "next/cache";

export function revalidateStorefrontCatalogue(
  slugs: string[] = [],
  brandSlugs: string[] = []
): void {
  try {
    revalidatePath("/");
    revalidatePath("/search");
    revalidatePath("/offers");
    revalidatePath("/compare");
    revalidatePath("/brands");
    revalidatePath("/racket-finder");
    revalidatePath("/court-kit-builder");
    revalidatePath("/studio");
    revalidatePath("/wishlist");
    revalidatePath("/sitemap.xml");
    revalidatePath("/collections/[slug]", "page");
    revalidatePath("/brands/[slug]", "page");
    revalidatePath("/products/[slug]", "page");
    for (const slug of slugs) {
      if (slug) revalidatePath(`/products/${slug}`);
    }
    for (const bSlug of brandSlugs) {
      if (bSlug) revalidatePath(`/brands/${bSlug}`);
    }
  } catch {
    // No-op when invoked outside a Next.js request/cache context
  }
}
