import { Router, type IRouter } from "express";
import healthRouter from "./health";
import smsHookRouter from "./sms-hook";

const router: IRouter = Router();

router.use(healthRouter);
router.use(smsHookRouter);

export default router;
