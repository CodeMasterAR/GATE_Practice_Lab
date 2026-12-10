// Scientific calculator expression evaluator (no eval). No DOM access.

const FUNCTIONS = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'log2', 'sqrt', 'cbrt'];

function tokenize(text) {
  const source = text.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .replace(/π/g, 'pi').replace(/√/g, 'sqrt');
  const pattern = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|(log2|[A-Za-z]+)|([-+*/^!()]))/y;
  const tokens = [];
  let end = 0;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const [, number, name, symbol] = match;
    if (number) tokens.push({ type: 'number', value: Number(number) });
    else if (name) tokens.push({ type: 'name', value: name.toLowerCase() });
    else tokens.push({ type: 'symbol', value: symbol });
    end = pattern.lastIndex;
  }
  if (source.slice(end).trim()) throw new Error('Unknown character');
  return tokens;
}

function factorial(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('n! needs a whole number 0 to 170');
  let result = 1;
  for (let i = 2; i <= n; i += 1) result *= i;
  return result;
}

function apply(name, x, degrees) {
  const toRad = degrees ? Math.PI / 180 : 1;
  const clean = (v) => (Math.abs(v) < 1e-12 ? 0 : v);
  switch (name) {
    case 'sin': return clean(Math.sin(x * toRad));
    case 'cos': return clean(Math.cos(x * toRad));
    case 'tan':
      if (clean(Math.cos(x * toRad)) === 0) throw new Error('tan is undefined here');
      return clean(Math.tan(x * toRad));
    case 'asin': return Math.asin(x) / toRad;
    case 'acos': return Math.acos(x) / toRad;
    case 'atan': return Math.atan(x) / toRad;
    case 'ln': return Math.log(x);
    case 'log': return Math.log10(x);
    case 'log2': return Math.log2(x);
    case 'sqrt': return Math.sqrt(x);
    default: return Math.cbrt(x);
  }
}

export function evaluate(text, { degrees = true, ans = 0 } = {}) {
  const tokens = tokenize(text);
  let pos = 0;
  const peek = () => tokens[pos];
  const isSymbol = (s) => peek()?.type === 'symbol' && peek().value === s;

  function expression() {
    let value = term();
    while (isSymbol('+') || isSymbol('-')) {
      const op = tokens[pos++].value;
      const right = term();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  function term() {
    let value = unary();
    for (;;) {
      if (isSymbol('*') || isSymbol('/')) {
        const op = tokens[pos++].value;
        const right = unary();
        if (op === '/' && right === 0) throw new Error('Cannot divide by zero');
        value = op === '*' ? value * right : value / right;
      } else if (peek()?.type === 'name' || isSymbol('(')) {
        value *= unary(); // implicit multiplication: 2pi, 3(4+1)
      } else {
        return value;
      }
    }
  }

  // Unary minus binds looser than ^, so -2^2 is -4.
  function unary() {
    if (isSymbol('-')) { pos += 1; return -unary(); }
    if (isSymbol('+')) { pos += 1; return unary(); }
    return power();
  }

  function power() {
    const base = postfix();
    if (!isSymbol('^')) return base;
    pos += 1;
    return base ** unary(); // right associative
  }

  function postfix() {
    let value = primary();
    while (isSymbol('!')) { pos += 1; value = factorial(value); }
    return value;
  }

  function group() {
    const value = expression();
    if (isSymbol(')')) pos += 1;
    else if (peek()) throw new Error('Missing )');
    return value; // closing brackets at the very end are optional
  }

  function primary() {
    const token = tokens[pos++];
    if (!token) throw new Error('Incomplete expression');
    if (token.type === 'number') return token.value;
    if (token.value === '(') return group();
    if (token.type === 'name') {
      if (token.value === 'pi') return Math.PI;
      if (token.value === 'e') return Math.E;
      if (token.value === 'ans') return ans;
      if (FUNCTIONS.includes(token.value)) {
        if (!isSymbol('(')) throw new Error(`Use ${token.value}( … )`);
        pos += 1;
        return apply(token.value, group(), degrees);
      }
    }
    throw new Error('Check the expression');
  }

  const result = expression();
  if (pos < tokens.length) throw new Error('Check the expression');
  if (!Number.isFinite(result)) throw new Error('Result is undefined or too large');
  return result;
}

export function formatResult(value) {
  return String(Number(value.toPrecision(12)));
}
