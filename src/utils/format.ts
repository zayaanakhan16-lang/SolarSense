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

export function formatCompactPkr(value: number): string {
  if (!Number.isFinite(value)) return 'PKR —';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `PKR ${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `PKR ${(value / 1000).toFixed(0)}k`;
  return formatPkr(value);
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

export function formatPct(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—%';
  return `${value.toFixed(digits)}%`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
