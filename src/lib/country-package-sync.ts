import { prisma } from "./prisma.ts";

type PackageDb = Pick<typeof prisma, "countryPackage">;

export function matchesCountry(countryName: string, countryCode: string, targetStr: string): boolean {
  const cn = (countryName || "").trim().toLowerCase();
  const code = (countryCode || "").trim().toLowerCase();
  const tn = (targetStr || "").trim().toLowerCase();

  if (!tn || (!cn && !code)) return false;
  if (cn === tn || code === tn) return true;

  if (cn.includes("saudi") || code === "sa" || code === "ksa") {
    return tn.includes("saudi") || tn === "sa" || tn === "ksa";
  }
  if (cn.includes("dubai") || code === "ae" || code === "uae") {
    return tn.includes("dubai") || tn.includes("uae") || tn.includes("emirates") || tn === "ae";
  }
  // Word-boundary match: a plain substring test also matches "Romania".
  const isOman = (v: string) => /\boman\b/.test(v);
  if (isOman(cn) || code === "om") {
    return isOman(tn) || tn === "om";
  }
  if (cn.includes("qatar") || code === "qa") {
    return tn.includes("qatar") || tn === "qa";
  }
  if (cn.includes("malta") || code === "mt") {
    return tn.includes("malta") || tn === "mt";
  }

  // Whole-word containment only ("Saudi" vs "Saudi Arabia" style); never raw substrings like "man" in "Romania".
  const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [shorter, longer] = cn.length <= tn.length ? [cn, tn] : [tn, cn];
  return shorter.length >= 4 && new RegExp(`(^|[^a-z0-9])${escape(shorter)}($|[^a-z0-9])`).test(longer);
}

// Statuses the demand PATCH/POST can set that must not be sold as a package.
const REMOVE_PACKAGE_STATUSES = ["Expired", "Cancelled"];
const INACTIVE_PACKAGE_STATUSES = ["Draft", "On Hold", "Completed"];

/** Packages created for a demand carry an exact "[Demand: <demandNo>]" marker in their description. */
async function findDemandPackage(demandNo: string, db: PackageDb = prisma) {
  const marker = `[Demand: ${demandNo}]`;
  const candidates = await db.countryPackage.findMany({
    where: { OR: [{ description: { contains: marker } }, { description: { contains: `(${demandNo})` } }] },
  });
  return candidates.find((pkg) => {
    const description = pkg.description ?? "";
    return description.includes(marker) || description.includes(`(${demandNo})`);
  }) ?? null;
}

/**
 * Finds the matching Country record from the database for a given country name or code
 */
export async function findCountryByString(countryStr: string) {
  if (!countryStr || !countryStr.trim()) return null;
  const target = countryStr.trim();
  const countries = await prisma.country.findMany();

  return countries.find((c) => matchesCountry(c.name, c.code, target)) || null;
}

/**
 * Synchronizes a single Demand record into that specific destination country's CountryPackage.
 * If the demand belongs to Saudi Arabia, it is ONLY added to Saudi Arabia.
 * The package name matches the Demand name/title ("work demand name same thakbe").
 */
export async function syncDemandToCountryPackage(demandId: string) {
  try {
    const demand = await prisma.demand.findUnique({
      where: { id: demandId },
      include: { company: true },
    });
    if (!demand) return;

    const rate = demand.visaRate ? Number(demand.visaRate) : 0;
    const demandIdentifier = demand.demandNo;
    const demandTag = `[Demand: ${demandIdentifier}]`;

    // Package name must match the demand title / position
    const packageName = (
      demand.title ||
      `${demand.company?.name || "Company"} ${demand.profession || "Work Demand"}`
    ).trim();

    const existingPackage = await findDemandPackage(demandIdentifier);

    // A cleared/zero rate or an Expired/Cancelled demand must not leave a sellable package behind.
    if (!(rate > 0) || REMOVE_PACKAGE_STATUSES.includes(demand.status)) {
      if (existingPackage) {
        await prisma.countryPackage.delete({ where: { id: existingPackage.id } }).catch((error) => {
          console.error(`Could not remove package for demand ${demandIdentifier}; deactivating instead.`, error);
          return prisma.countryPackage.update({ where: { id: existingPackage.id }, data: { active: false } });
        });
      }
      return;
    }
    const sellable = !INACTIVE_PACKAGE_STATUSES.includes(demand.status);
    if (!sellable) {
      if (existingPackage) await prisma.countryPackage.update({ where: { id: existingPackage.id }, data: { active: false } });
      return;
    }

    // Match country
    const country = await findCountryByString(demand.country);
    if (!country) return;

    const desc = `Work & Demand quota package for ${packageName} (${demandIdentifier}) ${demandTag}`;

    if (existingPackage) {
      await prisma.countryPackage.update({
        where: { id: existingPackage.id },
        data: {
          countryId: country.id, // Moves to new country if demand's country changed
          name: packageName,
          price: rate,
          description: desc,
          active: true,
        },
      });
    } else {
      // Check if there is an unlinked generic "Works & Demands Quota Package" in this country
      const oldGeneric = await prisma.countryPackage.findFirst({
        where: {
          countryId: country.id,
          name: "Works & Demands Quota Package",
        },
      });

      if (oldGeneric) {
        await prisma.countryPackage.update({
          where: { id: oldGeneric.id },
          data: {
            name: packageName,
            price: rate,
            description: desc,
            active: true,
          },
        });
      } else {
        await prisma.countryPackage.create({
          data: {
            countryId: country.id,
            name: packageName,
            price: rate,
            description: desc,
            isDefault: false,
            active: true,
          },
        });
      }
    }
  } catch (error) {
    console.error(`Failed to sync demand ${demandId} to country package:`, error);
  }
}

/**
 * Removes the corresponding CountryPackage when a Demand is deleted
 */
export async function removeDemandCountryPackage(demandNo: string, db?: PackageDb) {
  if (!demandNo) return;
  // With a caller-supplied transaction client errors propagate so the demand delete rolls back too.
  if (db) {
    const existingPackage = await findDemandPackage(demandNo, db);
    if (existingPackage) await db.countryPackage.delete({ where: { id: existingPackage.id } });
    return;
  }
  try {
    const existingPackage = await findDemandPackage(demandNo);
    if (existingPackage) await prisma.countryPackage.delete({ where: { id: existingPackage.id } });
  } catch (error) {
    console.error(`Failed to remove country package for demand ${demandNo}:`, error);
  }
}

/**
 * Ensures all active demands in the database are synced to their respective countries' packages,
 * and purges any cross-country or orphaned quota packages.
 */
export async function syncAllDemandsToCountryPackages() {
  try {
    const demands = await prisma.demand.findMany({
      include: { company: true },
    });

    const activeDemandNos = new Set<string>();

    for (const demand of demands) {
      activeDemandNos.add(demand.demandNo);
      await syncDemandToCountryPackage(demand.id);
    }

    // Clean up any packages referencing demands that no longer exist
    const packagesWithDemandTag = await prisma.countryPackage.findMany({
      where: {
        description: { contains: "[Demand: " },
      },
    });

    for (const pkg of packagesWithDemandTag) {
      const match = pkg.description?.match(/\[Demand:\s*([^\]]+)\]/);
      if (match && match[1]) {
        const dNo = match[1].trim();
        if (!activeDemandNos.has(dNo)) {
          await prisma.countryPackage.delete({ where: { id: pkg.id } }).catch(() => {});
        }
      }
    }

    // Clean up any generic "Works & Demands Quota Package" lingering in countries without demands
    const orphanGenerics = await prisma.countryPackage.findMany({
      where: {
        name: "Works & Demands Quota Package",
      },
      include: { country: true },
    });

    for (const orphan of orphanGenerics) {
      const hasMatchingDemand = demands.some(
        (d) =>
          orphan.country &&
          matchesCountry(orphan.country.name, orphan.country.code, d.country) &&
          d.visaRate &&
          Number(d.visaRate) > 0
      );
      if (!hasMatchingDemand) {
        await prisma.countryPackage.delete({ where: { id: orphan.id } }).catch(() => {});
      }
    }
  } catch (error) {
    console.error("Failed to run syncAllDemandsToCountryPackages:", error);
  }
}
