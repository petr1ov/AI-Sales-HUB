export function formatRub(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('ru-RU')} ₽`;
}

export function formatNowTime(): string {
  const d = new Date();
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function formatNowDateTime(): string {
  const d = new Date();
  const date = d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const time = d.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${date} ${time}`;
}

export function formatShortDate(isoOrStr: string): string {
  if (!isoOrStr) return '';
  const d = new Date(isoOrStr);
  if (Number.isNaN(d.getTime())) return isoOrStr;
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function getScoreTone(score: number): {
  textClass: string;
  barColor: string;
  label: string;
} {
  if (score >= 85) {
    return { textClass: 'text-emerald-700', barColor: '#16A34A', label: 'Отлично' };
  }
  if (score >= 65) {
    return { textClass: 'text-amber-700', barColor: '#D97706', label: 'Требует внимания' };
  }
  return { textClass: 'text-rose-700', barColor: '#DC2626', label: 'Критично' };
}
