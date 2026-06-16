export function maskTraceData({ data }) {
  if (typeof data === "string") {
    return data
      .replace(/\b(?:sk|pk)-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_KEY]")
      .replace(
        /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
        "[REDACTED_EMAIL]",
      )
      .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, "[REDACTED_PHONE]");
  }

  if (Array.isArray(data)) {
    return data.map((value) => maskTraceData({ data: value }));
  }

  if (data && typeof data === "object") {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        key,
        /authorization|api[-_]?key|password|secret|token/i.test(key)
          ? "[REDACTED]"
          : maskTraceData({ data: value }),
      ]),
    );
  }

  return data;
}