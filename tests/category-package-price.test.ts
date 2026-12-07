import test from "node:test";
import assert from "node:assert/strict";
import { countryPackagePrice } from "../src/lib/country-package-price.ts";
import { selectPackageForCategory } from "../src/lib/package-selection.ts";

const countries = [
  { name: "Russia", code: "RU", packages: [
    { name: "General", price: 200000, isDefault: true },
    { name: "plumber", price: 350000 },
    { name: "Electrician", price: 400000 },
    { name: "Welder", price: 500000, active: false },
    { name: "Free Training", price: 0 },
  ] },
  { name: "Qatar", code: "QA", packages: [{ name: "plumber", price: 250000, isDefault: true }] },
];

test("matches country before category and uses the category price before the country default", () => {
  assert.equal(countryPackagePrice(countries, "Russia", "plumber"), 350000);
  assert.equal(countryPackagePrice(countries, "RU", " PLUMBER "), 350000);
  assert.equal(countryPackagePrice(countries, "Qatar", "plumber"), 250000);
  assert.equal(countryPackagePrice(countries, "Russia", "Electrician"), 400000);
});

test("falls back to country default when a category is missing or inactive", () => {
  assert.equal(countryPackagePrice(countries, "Russia", "Driver"), 200000);
  assert.equal(countryPackagePrice(countries, "Russia", "Welder"), 200000);
  assert.equal(countryPackagePrice(countries, "Russia"), 200000);
});

test("preserves zero category prices and returns zero for unconfigured destinations", () => {
  assert.equal(countryPackagePrice(countries, "Russia", "Free Training"), 0);
  assert.equal(countryPackagePrice(countries, "Oman", "plumber"), 0);
  assert.equal(countryPackagePrice([{ name: "Russia", code: "RU", packages: [] }], "Russia", "plumber"), 0);
});

test("client package selection uses the same category precedence, including custom categories", () => {
  const packages = [
    { name: "General", price: 100, isDefault: true },
    { name: "Custom  Trade", price: 200 },
    { name: "Custom Trade", price: 300, isDefault: true },
  ];
  assert.equal(selectPackageForCategory(packages, "custom trade")?.price, 300);
  assert.equal(selectPackageForCategory(packages, "unknown")?.price, 100);
});
