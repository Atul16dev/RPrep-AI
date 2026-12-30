/**
 * Express middleware for validating req.params, req.query, and req.body with Zod schemas.
 * Stores parsed results on req.validated without overwriting read-only Express 5 getters.
 */
function validateRequest({ body, params, query } = {}) {
  return (req, res, next) => {
    const validated = { ...(req.validated || {}) };

    const checks = [
      { key: "params", schema: params, value: req.params || {} },
      { key: "query", schema: query, value: req.query || {} },
      { key: "body", schema: body, value: req.body || {} },
    ];

    for (const { key, schema, value } of checks) {
      if (!schema) continue;
      const result = schema.safeParse(value);
      if (!result.success) {
        const firstIssue = result.error.issues[0];
        return res.status(400).json({
          message: firstIssue?.message || "Invalid request payload",
          errors: result.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        });
      }

      validated[key] = result.data;
      if (key === "body") {
        req.body = result.data;
      }
    }

    req.validated = validated;
    return next();
  };
}

module.exports = { validateRequest };
