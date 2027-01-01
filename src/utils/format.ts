export function formatNumber(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPkr(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return 'PKR —';
  return `PKR ${formatNumber(value, digits)}`;
}

export function formatKw(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '— kW';
  return `${value.toFixed(digits)} kW`;
}

export function formatKwh(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '— kWh';
  return `${formatNumber(value, digits)} kWh`;
}

export function formatArea(value: number): string {
  if (!Number.isFinite(value)) return '— m²';
  return `${formatNumber(value, 0)} m²`;
}
