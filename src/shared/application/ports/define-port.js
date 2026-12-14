export function definePort(name, methods) {
  const port = Object.freeze({
    name,
    methods: Object.freeze([...methods]),
    assert(adapter) {
      const missing = port.methods.filter((method) => typeof adapter?.[method] !== 'function');
      if (missing.length > 0) {
        throw new TypeError(`${adapter?.constructor?.name ?? 'Adapter'} does not implement ${name}: missing ${missing.join(', ')}`);
      }
      return adapter;
    }
  });
  return port;
}
