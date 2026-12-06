import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";

declare const __FLEETWALA_GIT_COMMIT__: string | undefined;

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  const bakedCommit = typeof __FLEETWALA_GIT_COMMIT__ !== "undefined" ? __FLEETWALA_GIT_COMMIT__ : "";
  const commit =
    (process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || bakedCommit || "").trim().slice(0, 7) || "unknown";
  res.json({
    ...data,
    release: "fleetwala-v2",
    commit,
  });
});

export default router;
