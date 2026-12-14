import { ValidationError } from '../../../../domain/errors.js';

export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const issues = [];
    for (const [source, schema] of Object.entries(schemas)) {
      const result = schema.safeParse(req[source] ?? {});
      if (result.success) {
        validated[source] = result.data;
      } else {
        issues.push(...result.error.issues.map((issue) => ({ campo: [source, ...issue.path].join('.'), mensaje: issue.message })));
      }
    }
    if (issues.length > 0) throw new ValidationError('Los datos enviados no son válidos', issues);
    req.validated = validated;
    next();
  };
}
