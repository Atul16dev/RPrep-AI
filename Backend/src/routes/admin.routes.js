const { Router } = require("express");
const { authUser, requireAdmin } = require("../middlewares/auth.middleware");
const { validateRequest } = require("../middlewares/validate.middleware");
const {
  adminUserIdParamsSchema,
  adminToggleBlockSchema,
  bugReportIdParamsSchema,
  adminUpdateBugStatusSchema,
  adminReviewIdParamsSchema,
  adminToggleReviewVisibilitySchema,
} = require("../validators/requestSchemas");
const adminController = require("../controllers/admin.controller");

const adminRouter = Router();

adminRouter.use(authUser, requireAdmin);

adminRouter.get("/overview", adminController.getAdminOverviewController);
adminRouter.get("/users", adminController.listAdminUsersController);
adminRouter.patch(
  "/users/:userId/block",
  validateRequest(adminToggleBlockSchema),
  adminController.toggleUserBlockController
);
adminRouter.post(
  "/users/:userId/reset-quota",
  validateRequest(adminUserIdParamsSchema),
  adminController.resetUserQuotaController
);
adminRouter.delete(
  "/users/:userId",
  validateRequest(adminUserIdParamsSchema),
  adminController.deleteAdminUserController
);

adminRouter.get("/usage", adminController.getAdminSystemUsageController);
adminRouter.post("/usage/purge-cache", adminController.purgeStaleCacheAndJobsController);

adminRouter.get("/feedback", adminController.listAdminFeedbackController);
adminRouter.patch(
  "/bugs/:bugId/status",
  validateRequest(adminUpdateBugStatusSchema),
  adminController.updateBugStatusController
);
adminRouter.delete(
  "/bugs/:bugId",
  validateRequest(bugReportIdParamsSchema),
  adminController.deleteAdminBugController
);
adminRouter.patch(
  "/reviews/:reviewId/visibility",
  validateRequest(adminToggleReviewVisibilitySchema),
  adminController.toggleReviewVisibilityController
);
adminRouter.delete(
  "/reviews/:reviewId",
  validateRequest(adminReviewIdParamsSchema),
  adminController.deleteAdminReviewController
);

module.exports = adminRouter;
