export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(value) + 'đ';
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace('.', ',') + '%';
}

export function formatPercentSigned(value: number, decimals = 1): string {
  const sign = value > 0 ? '+' : '';
  return sign + value.toFixed(decimals).replace('.', ',') + '%';
}

export function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
