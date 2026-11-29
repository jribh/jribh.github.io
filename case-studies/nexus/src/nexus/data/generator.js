const YEARS = ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];
// Year-by-year shape: how profits and the number of sales grow.
const PROFIT_SHAPE = [0.42, 0.53, 0.38, 0.69, 0.77, 0.91, 0.87, 1.0];
const COUNT_SHAPE = [0.3, 0.44, 0.51, 0.54, 0.61, 0.75, 0.91, 0.96];
const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const LOCATIONS = [
  { location: "Delhi", province: "Delhi NCR", country: "India", continent: "Asia" },
  { location: "Mumbai", province: "Maharashtra", country: "India", continent: "Asia" },
  { location: "Shanghai", province: "Shanghai", country: "China", continent: "Asia" },
  { location: "Beijing", province: "Beijing", country: "China", continent: "Asia" },
  { location: "Tokyo", province: "Kanto", country: "Japan", continent: "Asia" },
  { location: "Osaka", province: "Kansai", country: "Japan", continent: "Asia" },
  { location: "New York", province: "New York", country: "United States", continent: "America" },
  { location: "Chicago", province: "Illinois", country: "United States", continent: "America" },
  { location: "São Paulo", province: "São Paulo", country: "Brazil", continent: "America" },
  { location: "Berlin", province: "Berlin", country: "Germany", continent: "Europe" },
  { location: "Paris", province: "Île-de-France", country: "France", continent: "Europe" },
  { location: "Sydney", province: "New South Wales", country: "Australia", continent: "Oceania" },
  { location: "Auckland", province: "Auckland", country: "New Zealand", continent: "Oceania" },
];

const UNITS = [
  { unit: "Credit", fund: "Alpha" },
  { unit: "Rates", fund: "Alpha" },
  { unit: "Equities", fund: "Beta" },
  { unit: "Commodities", fund: "Kappa" },
  { unit: "FX", fund: "Beta" },
  { unit: "Macro", fund: "Sigma" },
  { unit: "Systematic", fund: "Kappa" },
  { unit: "Ventures", fund: "Sigma" },
];

const CUSTOMERS = ["Apple", "Toyota", "Siemens", "Unilever", "Tata", "Alibaba", "Petrobras", "Nestlé", "Samsung", "Shell"];

/**
 * A fixed, repeatable number in [0, 1) for each combination of inputs (a murmur3-style
 * integer mix). Not random: the same inputs always give the same value.
 */
function unit(...parts) {
  let h = 0x811c9dc5;
  for (const p of parts) {
    let k = Math.imul(p + 1, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    k = Math.imul(k, 0x1b873593);
    h ^= k;
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  h ^= parts.length;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

function buildRows() {
  const rows = [];
  YEARS.forEach((year, yi) => {
    for (let m = 0; m < 12; m++) {
      LOCATIONS.forEach((loc, li) => {
        UNITS.forEach((bu, ui) => {
          // The share of combinations that trade each year shapes the count of sales.
          if (unit(yi, m, li, ui, 1) > COUNT_SHAPE[yi]) return;
          const perSale = PROFIT_SHAPE[yi] / COUNT_SHAPE[yi];
          const swing = 0.75 + 0.5 * unit(yi, m, li, ui, 2);
          const profits = round(perSale * swing, 2);
          const sales = Math.round(10 + 50 * unit(yi, m, li, ui, 3));
          const dayOfMonth = 1 + Math.floor(27 * unit(yi, m, li, ui, 4));
          rows.push({
            day: `${year}-${String(m + 1).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`,
            month: `${year}-${String(m + 1).padStart(2, "0")}`,
            quarter: `${year} Q${Math.floor(m / 3) + 1}`,
            year,
            continent: loc.continent,
            country: loc.country,
            province: loc.province,
            location: loc.location,
            business_unit: bu.unit,
            fund: bu.fund,
            customer: CUSTOMERS[Math.floor(unit(li, ui, 5) * CUSTOMERS.length)],
            profits,
            revenue: round(profits * (5 + 3 * unit(yi, m, li, ui, 6)), 2),
            sales,
            delta: round(100 * unit(yi, m, li, ui, 7), 1),
            omega: round(50 + 50 * unit(yi, m, li, ui, 8), 1),
            gamma: round(30 * unit(yi, m, li, ui, 9), 1),
          });
        });
      });
    }
  });
  return rows;
}

export const ROWS = buildRows();

// Added for the app (not part of the verbatim generator): value orders for DOMAIN.
export { YEARS, MONTH_LABELS, LOCATIONS, UNITS, CUSTOMERS };
