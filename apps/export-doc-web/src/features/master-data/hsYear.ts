export const hsYearRange = { min: 2000, max: 2200 };

export function validHsYear(year: unknown): year is number {
  return typeof year === "number" && Number.isInteger(year)
    && year >= hsYearRange.min && year <= hsYearRange.max;
}

export const hsYearError = `年份须为 ${hsYearRange.min} 至 ${hsYearRange.max} 年的整数。`;
