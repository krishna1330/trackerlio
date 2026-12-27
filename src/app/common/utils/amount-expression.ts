export interface AmountExpressionResult {
  value: number | null;
  isExpression: boolean;
  error: string | null;
}

/**
 * Safely parses and evaluates an arithmetic expense expression supporting
 * +, -, *, /, unicode × / ÷, and parentheses without using eval().
 */
export function evaluateAmountExpression(raw: string | number | null | undefined): AmountExpressionResult {
  if (raw === null || raw === undefined) {
    return { value: null, isExpression: false, error: null };
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return { value: null, isExpression: false, error: 'Invalid number' };
    }
    return {
      value: Math.round(raw * 100) / 100,
      isExpression: false,
      error: null,
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null, isExpression: false, error: null };
  }

  // Strip currency symbol, thousands commas, and spaces; normalize × ÷
  const normalized = trimmed
    .replace(/₹/g, '')
    .replace(/,/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  const isExpression = /[+\-*/()]/.test(normalized.replace(/^-/, ''));

  if (!/^[0-9+\-*/().]+$/.test(normalized)) {
    return {
      value: null,
      isExpression: true,
      error: 'Use numbers and + - * / operators only',
    };
  }

  // Tokenize numbers, operators, and parentheses
  const tokens: string[] = [];
  let idx = 0;

  while (idx < normalized.length) {
    const ch = normalized[idx];
    if (/[+\-*/()]/.test(ch)) {
      tokens.push(ch);
      idx += 1;
      continue;
    }

    let numStr = '';
    let dotCount = 0;
    while (idx < normalized.length && /[0-9.]/.test(normalized[idx])) {
      if (normalized[idx] === '.') {
        dotCount += 1;
        if (dotCount > 1) {
          return { value: null, isExpression, error: 'Invalid decimal format' };
        }
      }
      numStr += normalized[idx];
      idx += 1;
    }

    if (numStr === '.') {
      return { value: null, isExpression, error: 'Invalid decimal point' };
    }
    tokens.push(numStr);
  }

  if (tokens.length === 0) {
    return { value: null, isExpression: false, error: null };
  }

  let pos = 0;

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;

    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos];
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;

    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos];
      pos += 1;
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) {
          divideByZero = true;
          return null;
        }
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    if (pos >= tokens.length) return null;
    const tok = tokens[pos];

    if (tok === '+' || tok === '-') {
      pos += 1;
      const val = parseFactor();
      if (val === null) return null;
      return tok === '-' ? -val : val;
    }

    if (tok === '(') {
      pos += 1;
      const inner = parseExpression();
      if (inner === null || tokens[pos] !== ')') {
        return null;
      }
      pos += 1;
      return inner;
    }

    if (/^\d*\.?\d+$/.test(tok)) {
      pos += 1;
      return Number(tok);
    }

    return null;
  };

  let divideByZero = false;
  const result = parseExpression();

  if (divideByZero) {
    return { value: null, isExpression, error: 'Cannot divide by zero' };
  }

  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return {
      value: null,
      isExpression,
      error: 'Incomplete or invalid expression',
    };
  }

  return {
    value: Math.round(result * 100) / 100,
    isExpression,
    error: null,
  };
}
