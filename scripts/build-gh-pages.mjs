import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const stashDir = path.join(root, ".gh-pages-stash");

const serverOnlyTargets = [
  { src: path.join(root, "src/app/api"), bak: path.join(stashDir, "api") },
  { src: path.join(root, "src/proxy.ts"), bak: path.join(stashDir, "proxy.ts") },
  { src: path.join(root, "src/app/robots.ts"), bak: path.join(stashDir, "robots.ts") },
  { src: path.join(root, "src/app/sitemap.ts"), bak: path.join(stashDir, "sitemap.ts") },
  {
    src: path.join(root, "src/app/admin/orders/[id]"),
    bak: path.join(stashDir, "admin-orders-id"),
  },
  {
    src: path.join(root, "src/app/admin/products/[id]"),
    bak: path.join(stashDir, "admin-products-id"),
  },
  {
    src: path.join(root, "src/app/wishlist/shared/[token]"),
    bak: path.join(stashDir, "wishlist-shared-token"),
  },
];

function restore() {
  for (const item of serverOnlyTargets) {
    if (existsSync(item.bak)) {
      rmSync(item.src, { recursive: true, force: true });
      cpSync(item.bak, item.src, { recursive: true });
    }
  }
  rmSync(stashDir, { recursive: true, force: true });
}

rmSync(stashDir, { recursive: true, force: true });
mkdirSync(stashDir, { recursive: true });

try {
  for (const item of serverOnlyTargets) {
    if (existsSync(item.src)) {
      cpSync(item.src, item.bak, { recursive: true });
      rmSync(item.src, { recursive: true, force: true });
    }
  }

  rmSync(path.join(root, ".next"), { recursive: true, force: true });
  rmSync(path.join(root, "out"), { recursive: true, force: true });

  execSync("npx next build", {
    stdio: "inherit",
    env: {
      ...process.env,
      GITHUB_PAGES: "true",
      NEXT_PUBLIC_ADMIN_API_MODE: "mock",
    },
  });
} finally {
  restore();
}
