import { Router } from "express";

import { buildSwaggerSpec } from "../docs/swagger.js";
import { docsHtml } from "../docs/ui.js";

export function createDocsRouter(): Router {
  const router = Router();
  const spec = buildSwaggerSpec();

  router.get("/", (_req, res) => {
    res.type("html").send(docsHtml);
  });

  router.get("/swagger.json", (_req, res) => {
    res.json(spec);
  });

  return router;
}
