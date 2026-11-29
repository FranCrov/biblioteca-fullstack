import { Router } from "express";

import type { AuthLike } from "../docs/auth-swagger.js";
import { buildSwaggerSpec, type SwaggerSpec } from "../docs/swagger.js";
import { docsHtml } from "../docs/ui.js";

export function createDocsRouter(provideAuth: () => AuthLike): Router {
  const router = Router();
  let spec: SwaggerSpec | undefined;

  router.get("/", (_req, res) => {
    res.type("html").send(docsHtml);
  });

  router.get("/swagger.json", (_req, res) => {
    spec ??= buildSwaggerSpec(provideAuth());
    res.json(spec);
  });

  return router;
}
