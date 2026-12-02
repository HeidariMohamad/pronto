export function normalizeSemesterId(id) {
  const text = String(id);
  return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : id;
}

export function sameSemesterContent(a, b) {
  const comparable = value => JSON.stringify([value.name, value.startDate, value.endDate, value.targets || []]);
  return comparable(a) === comparable(b);
}
